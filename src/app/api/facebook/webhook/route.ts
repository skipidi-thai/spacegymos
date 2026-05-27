
import { NextRequest, NextResponse } from 'next/server';
import { db, admin } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

const VERIFY_TOKEN = 'B8CjCLCZWsPYdfsj7TnMR9rmye92'; 

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log(`✅ Unified Facebook Webhook Verified successfully`);
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  console.warn(`❌ Unified Facebook Verification failed`);
  return new Response('Forbidden', { status: 403 });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    console.log(`📩 Unified Webhook Received Payload:`, JSON.stringify(body, null, 2));

    processWebhookInBackground(body).catch((err) => {
      console.error('❌ Background Task Error:', err);
    });

    return NextResponse.json({ success: true }, { status: 200 });

  } catch (error: any) {
    console.error('❌ Global Webhook error:', error);
    return NextResponse.json({ success: true }, { status: 200 }); 
  }
}

async function processWebhookInBackground(body: any) {
  // We need to find which branch this corresponds to based on the Page ID or other metadata in the payload
  const pageId = body.entry?.[0]?.id;
  
  if (!pageId) {
    console.warn("⚠️ No Page ID found in payload");
    return;
  }

  // Find branch matching this Page ID
  let branchId = "system";
  let metaAccessToken = "";
  
  try {
    const branchesSnap = await db.collection('branches').where('socialChatbot.fbPageId', '==', pageId).limit(1).get();
    if (!branchesSnap.empty) {
      const branchDoc = branchesSnap.docs[0];
      branchId = branchDoc.id;
      metaAccessToken = branchDoc.data().socialChatbot?.fbToken || "";
    }
  } catch (err) {
    console.error("❌ Branch lookup failed:", err);
  }

  // Log the event
  try {
    await db.collection('webhook_logs').add({
      userId: branchId,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      method: 'POST_RAW_UNIFIED',
      payload: body,
      status: 'received'
    });
  } catch (logErr) {
    console.error('❌ Failed to log webhook:', logErr);
  }

  if (body.object === 'page') {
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

          if (metaAccessToken) {
            try {
              const response = await fetch(
                `https://graph.facebook.com/v21.0/${leadgenId}?access_token=${metaAccessToken}`
              );

              if (response.ok) {
                const leadData = await response.json();
                if (leadData?.field_data) {
                  leadData.field_data.forEach((field: { name: string; values: string[] }) => {
                    const value = field.values[0];
                    const fieldName = field.name.toLowerCase();
                    formResponses[field.name] = value;
                    if (fieldName.includes('full_name') || fieldName.includes('name')) name = value;
                    if (fieldName.includes('email')) email = value;
                    if (fieldName.includes('phone')) phone = value;
                  });
                }
              }
            } catch (err) {
              console.error('❌ Meta Graph API Call failed:', err);
            }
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

          await db.collection('meta_leads').doc(leadgenId).set(leadData, { merge: true });
        }
      }
    }
  }
}
