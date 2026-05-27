import { NextResponse } from 'next/server';
import { db, admin } from '@/lib/firebase-admin';
 
/**
 * Helper to get value from object regardless of key case and trim whitespace
 */
function getValue(obj: any, targetKey: string) {
  if (!obj) return undefined;
  const lowerTarget = targetKey.toLowerCase().trim();
  for (const k in obj) {
    if (k.toLowerCase().trim() === lowerTarget) return obj[k];
  }
  return undefined;
}
 
/**
 * Webhook handler for InBody Cloud Sync.
 * When triggered, performs a full Manual Pull flow:
 * 1. GetDateTimes for the member's phone number
 * 2. GetInBodyData for each datetime found
 * Matches exactly what the "Fetch Data" button does but runs on the server.
 */
export async function POST(request: Request) {
  try {
    // 1. Get InBody Configuration from Firestore (using Admin SDK)
    const configSnap = await db.collection('settings').doc('inbody').get();
    const config = configSnap.exists ? configSnap.data() : null;
 
    if (!config || !config.apiKey || !config.account) {
      console.error('Webhook Error: InBody API not configured in settings.');
      return NextResponse.json({ error: 'API not configured.' }, { status: 403 });
    }
 
    const apiKey: string = config.apiKey.trim();
    const account: string = config.account.trim();
 
    const headers = {
      'Content-Type': 'application/json',
      'Account': account,
      'API-KEY': apiKey,
    };
 
    // 2. Validate Webhook Secret (Recommended Security)
    const secretFromHeader = request.headers.get('X-InBody-Secret');
    const expectedSecret = config.webhookSecret;
    if (expectedSecret && secretFromHeader !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
 
    // 3. Parse Incoming Payload
    const payload = await request.json();
    const { UserID, TelHP } = payload;
 
    if (!TelHP) {
      return NextResponse.json({ error: 'Missing TelHP in payload' }, { status: 400 });
    }
 
    console.log(`[Webhook] Received Cloud Sync for TelHP: ${TelHP}. Starting Manual Pull flow...`);
 
    // 4. Step 1 of Manual Pull: Get all DateTimes for this member
    let dates: string[] = [];
    try {
      const dtResponse = await fetch(`https://apiind.lookinbody.com/inbody/GetDateTimes`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ usertoken: TelHP }),
        cache: 'no-store',
      });
 
      if (!dtResponse.ok) {
        const errText = await dtResponse.text();
        throw new Error(`GetDateTimes failed (${dtResponse.status}): ${errText}`);
      }
 
      const dtData = await dtResponse.json();
      if (!Array.isArray(dtData) || dtData.length === 0) {
        throw new Error('No measurement history found for this member.');
      }
 
      dates = dtData;
    } catch (err: any) {
      console.error('[Webhook] GetDateTimes error:', err.message);
      await db.collection('inBodyWebhookLogs').add({
        UserID: UserID || TelHP,
        receivedAt: Date.now(),
        status: 'failed_get_datetimes',
        syncMethod: 'cloud_sync',
        rawData: payload,
        error: err.message,
      });
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
 
    // 5. Step 2 of Manual Pull: Fetch data for each datetime (last 20 only)
    const recentDates = dates.slice(-20);
    const results: any[] = [];
    const rawResults: any[] = [];
 
    for (const timestamp of recentDates) {
      try {
        const dataResponse = await fetch(`https://apiind.lookinbody.com/inbody/GetInBodyData`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ usertoken: TelHP, datetimes: timestamp }),
          cache: 'no-store',
        });
 
        if (!dataResponse.ok) continue;
 
        const item = await dataResponse.json();
        const result = Array.isArray(item) ? item[0] : item;
        if (!result) continue;
 
        rawResults.push(result);
 
        const mapped = {
          weight: parseFloat(getValue(result, 'WT') || getValue(result, 'Weight') || 0),
          skeletalMuscleMass: parseFloat(getValue(result, 'SMM') || 0),
          bodyFatMass: parseFloat(getValue(result, 'BFM') || 0),
          pbf: parseFloat(getValue(result, 'PBF') || 0),
          bmi: parseFloat(getValue(result, 'BMI') || 0),
          bmr: parseFloat(getValue(result, 'BMR') || 0),
          testDate: getValue(result, 'TestDate') || getValue(result, 'TestDate/Time') || timestamp,
          mobileNumber: getValue(result, 'MobileNumber') || TelHP,
          name: getValue(result, 'Name') || 'Member',
          height: parseFloat(getValue(result, 'Height') || getValue(result, 'HT') || 0),
          age: parseInt(getValue(result, 'AGE') || getValue(result, 'Age') || 0),
          raw: result,
        };
 
        results.push(mapped);
      } catch (err) {
        console.warn(`[Webhook] Failed to fetch data for datetime ${timestamp}:`, err);
      }
    }
 
    if (results.length === 0) {
      await db.collection('inBodyWebhookLogs').add({
        UserID: UserID || TelHP,
        receivedAt: Date.now(),
        status: 'failed_no_data_fetched',
        syncMethod: 'cloud_sync',
        rawData: payload,
        error: 'All datetime fetches returned empty or failed.',
      });
      return NextResponse.json({ error: 'Failed to fetch any measurement data.' }, { status: 502 });
    }
 
    // 6. Save all records to inBodyScans (using Admin SDK)
    const savedIds: string[] = [];
 
    for (const item of results) {
      const cleanDate = item.testDate.replace(/[^0-9]/g, '');
      const scanId = `sc_${TelHP}_${cleanDate}`;
      const scanRef = db.collection('inBodyScans').doc(scanId);
 
      await scanRef.set({
        ...item,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        syncMethod: 'cloud_webhook_auto',
      }, { merge: true });
 
      savedIds.push(scanId);
    }
 
    // 7. Log Success
    await db.collection('inBodyWebhookLogs').add({
      UserID: UserID || TelHP,
      receivedAt: Date.now(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      status: 'success',
      syncMethod: 'cloud_sync',
      rawData: rawResults,
      recordsSaved: results.length,
    });
 
    console.log(`[Webhook] Success for ${TelHP}: saved ${results.length} records.`);
    return NextResponse.json({ success: true, recordsSaved: results.length, ids: savedIds });
 
  } catch (error: any) {
    console.error('[Webhook] Unhandled error:', error);
    try {
      await db.collection('inBodyWebhookLogs').add({
        receivedAt: Date.now(),
        status: 'error',
        error: error.message,
        syncMethod: 'cloud_sync',
      });
    } catch (logErr) {
      console.error('Failed to log error to Firestore:', logErr);
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
 
export async function GET() {
  return NextResponse.json({ status: 'Webhook endpoint active' });
}