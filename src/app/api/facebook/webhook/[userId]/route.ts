
import { NextRequest, NextResponse } from 'next/server';
import { db, admin } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

// Shared verify token for legacy, but prefers branchId from URL
const VERIFY_TOKEN = 'B8CjCLCZWsPYdfsj7TnMR9rmye92'; 

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId: branchId } = await params; // Treating the [userId] param as branchId
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && (token === VERIFY_TOKEN || token === branchId)) {
    console.log(`✅ Webhook Verified successfully for Branch: ${branchId}`);
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  console.warn(`❌ Verification failed for Branch: ${branchId}`);
  return new Response('Forbidden', { status: 403 });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId: branchId } = await params;

  try {
    const body = await request.json();
    console.log(`📩 Webhook Received Payload for Branch ${branchId}:`, JSON.stringify(body, null, 2));

    processWebhookInBackground(branchId, body).catch((err) => {
      console.error('❌ Background Task Error:', err);
    });

    return NextResponse.json({ success: true }, { status: 200 });

  } catch (error: any) {
    console.error('❌ Global Webhook error:', error);
    return NextResponse.json({ success: true }, { status: 200 }); 
  }
}

async function processWebhookInBackground(branchId: string, body: any) {
  try {
    await db.collection('webhook_logs').add({
      userId: branchId, // Storing branchId in the userId field for consistency
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      method: 'POST_RAW',
      payload: body,
      status: 'received'
    });
  } catch (logErr) {
    console.error('❌ Failed to log webhook:', logErr);
  }

  if (body.object === 'page') {
    let META_ACCESS_TOKEN = '';
    try {
      // ✅ Now fetching from branches collection
      const branchSnap = await db.collection('branches').doc(branchId).get();
      if (branchSnap.exists && branchSnap.data()?.socialChatbot?.fbToken) {
        META_ACCESS_TOKEN = branchSnap.data()?.socialChatbot.fbToken;
      }
    } catch (err) {
      console.error('❌ Could not fetch branch settings:', err);
    }

    for (const entry of body.entry) {
      if (!entry.changes) continue;
      for (const change of entry.changes) {
        if (change.field === 'leadgen') {
          const leadgenId = change.value.leadgen_id;
          const formId = change.value.form_id;
          
          let name = 'Meta Lead';
          let email = 'N/A';
          let phone = 'N/A';
          let formResponses: Record<string, any> = {
            meta_leadgen_id: leadgenId,
            meta_form_id: formId,
            received_at: new Date().toISOString(),
            branch_id: branchId
          };

          if (META_ACCESS_TOKEN) {
            try {
              const response = await fetch(
                `https://graph.facebook.com/v21.0/${leadgenId}?access_token=${META_ACCESS_TOKEN}`
              );

              if (response.ok) {
                const leadData = await response.json();

                if (!leadData || !leadData.field_data) {
                  console.warn(`⚠️ No field_data found for: ${leadgenId}`, leadData);
                } else {
                  leadData.field_data.forEach((field: { name: string; values: string[] }) => {
                    const value = field.values[0];
                    const fieldName = field.name.toLowerCase();
                    formResponses[field.name] = value;
                    
                    if (fieldName.includes('full_name') || fieldName.includes('name')) name = value;
                    if (fieldName.includes('email')) email = value;
                    if (fieldName.includes('phone')) phone = value;
                  });
                }
              } else {
                const errData = await response.json();
                console.error('❌ Meta API Error Response:', JSON.stringify(errData, null, 2));
              }
            } catch (err) {
              console.error('❌ Meta Graph API Call failed:', err);
            }
          } else {
            console.warn(`⚠️ No META_ACCESS_TOKEN found for Branch: ${branchId}`);
          }

          const leadData = {
            metaLeadId: leadgenId,
            branchId: branchId,
            name,
            email,
            phone,
            source: `Meta Ads (Form: ${formId})`,
            formResponses,
            status: 'New',
            createdAt: new Date().toISOString(),
          };

          // Save lead data
          await db.collection('meta_leads').doc(leadgenId).set(leadData, { merge: true });
          console.log(`✅ Successfully saved lead data for: ${leadgenId} at Branch: ${branchId}`);
        }
      }
    }
  }
}
