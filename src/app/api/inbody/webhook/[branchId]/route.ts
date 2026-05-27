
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
 * Webhook handler for InBody Cloud Sync (Branch-specific).
 * URL: /api/inbody/webhook/[branchId]
 */
export async function POST(
    request: Request,
    { params }: { params: Promise<{ branchId: string }> }
) {
  const { branchId } = await params;

  try {
    // 1. Get Branch Configuration from Firestore (using Admin SDK)
    const branchSnap = await db.collection('branches').doc(branchId).get();
    const branchData = branchSnap.exists ? branchSnap.data() : null;
    const config = branchData?.inbody;
 
    if (!config || !config.apiKey || !config.account) {
      console.error(`[Webhook] Branch ${branchId}: InBody API not configured.`);
      return NextResponse.json({ error: 'Branch API not configured.' }, { status: 403 });
    }
 
    const apiKey: string = config.apiKey.trim();
    const account: string = config.account.trim();
 
    // 2. Validate Webhook Secret
    const secretFromHeader = request.headers.get('X-InBody-Secret');
    const expectedSecret = config.webhookSecret;
    if (expectedSecret && secretFromHeader !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized secret' }, { status: 401 });
    }
 
    // 3. Parse Incoming Payload
    const payload = await request.json();
    const { UserID, TelHP } = payload;
    const userToken = TelHP || UserID;
 
    if (!userToken) {
      return NextResponse.json({ error: 'Missing User identification in payload' }, { status: 400 });
    }
 
    console.log(`[Webhook] Branch ${branchId}: Received sync for ${userToken}.`);
 
    // 4. Fetch History from InBody Cloud
    let dates: string[] = [];
    try {
      const dtResponse = await fetch(`https://apiind.lookinbody.com/inbody/GetDateTimes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Account': account,
          'API-KEY': apiKey,
        },
        body: JSON.stringify({ usertoken: userToken }),
        cache: 'no-store',
      });
 
      if (!dtResponse.ok) {
        const errText = await dtResponse.text();
        throw new Error(`GetDateTimes failed (${dtResponse.status}): ${errText}`);
      }
 
      const dtData = await dtResponse.json();
      if (Array.isArray(dtData)) {
        dates = dtData;
      }
    } catch (err: any) {
      console.error('[Webhook] GetDateTimes error:', err.message);
      await db.collection('branches').doc(branchId).collection('inbody_logs').add({
        UserID: userToken,
        receivedAt: Date.now(),
        status: 'failed_get_datetimes',
        syncMethod: 'cloud_sync_webhook',
        rawData: payload,
        error: err.message,
      });
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
 
    // 5. Fetch data for each recent datetime
    const recentDates = dates.slice(-20);
    const results: any[] = [];
    const rawResults: any[] = [];
 
    for (const timestamp of recentDates) {
      try {
        const dataResponse = await fetch(`https://apiind.lookinbody.com/inbody/GetInBodyData`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Account': account,
            'API-KEY': apiKey,
          },
          body: JSON.stringify({ usertoken: userToken, datetimes: timestamp }),
          cache: 'no-store',
        });
 
        if (!dataResponse.ok) continue;
 
        const item = await dataResponse.json();
        const result = Array.isArray(item) ? item[0] : item;
        if (!result) continue;
 
        rawResults.push(result);
 
        results.push({
          weight: parseFloat(getValue(result, 'WT') || getValue(result, 'Weight') || 0),
          skeletalMuscleMass: parseFloat(getValue(result, 'SMM') || 0),
          bodyFatMass: parseFloat(getValue(result, 'BFM') || 0),
          pbf: parseFloat(getValue(result, 'PBF') || 0),
          bmi: parseFloat(getValue(result, 'BMI') || 0),
          bmr: parseFloat(getValue(result, 'BMR') || 0),
          testDate: getValue(result, 'TestDate') || getValue(result, 'TestDate/Time') || timestamp,
          mobileNumber: getValue(result, 'MobileNumber') || userToken,
          name: getValue(result, 'Name') || 'Member',
          height: parseFloat(getValue(result, 'Height') || getValue(result, 'HT') || 0),
          age: parseInt(getValue(result, 'AGE') || getValue(result, 'Age') || 0),
          raw: result,
        });
      } catch (err) {
        console.warn(`[Webhook] Failed fetch for ${timestamp}:`, err);
      }
    }
 
    // 6. Save to Branch subcollection
    const savedIds: string[] = [];
    const scansRef = db.collection('branches').doc(branchId).collection('inbody_scans');
 
    for (const item of results) {
      const cleanDate = item.testDate.replace(/[^0-9]/g, '');
      const scanId = `sc_${item.mobileNumber}_${cleanDate}`;
      await scansRef.doc(scanId).set({
        ...item,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        syncMethod: 'cloud_webhook_auto',
      }, { merge: true });
      savedIds.push(scanId);
    }
 
    // 7. Log Success
    await db.collection('branches').doc(branchId).collection('inbody_logs').add({
      UserID: userToken,
      receivedAt: Date.now(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      status: 'success',
      syncMethod: 'cloud_sync_webhook',
      rawData: rawResults,
      recordsSaved: results.length,
    });
 
    return NextResponse.json({ success: true, branchId, recordsSaved: results.length, ids: savedIds });
 
  } catch (error: any) {
    console.error(`[Webhook] Branch ${branchId} Error:`, error);
    try {
      await db.collection('branches').doc(branchId).collection('inbody_logs').add({
        receivedAt: Date.now(),
        status: 'error',
        error: error.message,
        syncMethod: 'cloud_sync_webhook',
      });
    } catch (logErr) {}
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
 
export async function GET() {
  return NextResponse.json({ status: 'Webhook endpoint active' });
}
