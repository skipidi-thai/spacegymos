/**
 * Facebook Company Webhook (My Company)
 * --------------------------------------------------------------
 * Clone ของ /api/facebook/webhook แต่ใช้สำหรับเพจของบริษัท
 * - GET verify ใช้ verify token แยก
 * - POST log/process leads ลง collection `meta_leads_company`
 *
 * ตั้งใน Meta App ของเพจบริษัทเป็น: <BASE_URL>/api/facebook/company-webhook
 */

import { NextRequest, NextResponse } from 'next/server';
import { db, admin } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

const VERIFY_TOKEN = 'CompanyB8CjCLCZ_2026';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log(`✅ Company Facebook Webhook Verified successfully`);
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  console.warn(`❌ Company Facebook Verification failed`);
  return new Response('Forbidden', { status: 403 });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    console.log(`📩 Company Webhook Received:`, JSON.stringify(body, null, 2));

    processCompanyWebhookInBackground(body).catch((err) => {
      console.error('❌ Company background task error:', err);
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error('❌ Company FB webhook error:', error);
    return NextResponse.json({ success: true }, { status: 200 });
  }
}

async function processCompanyWebhookInBackground(body: any) {
  const pageId = body.entry?.[0]?.id;
  if (!pageId) {
    console.warn('⚠️ No Page ID in Company payload');
    return;
  }

  // อ่าน FB token จาก settings ระดับบริษัท
  let metaAccessToken = '';
  try {
    const settingsSnap = await db
      .collection('settings')
      .doc('social_company_chatbot_config')
      .get();
    if (settingsSnap.exists) {
      metaAccessToken = settingsSnap.data()?.socialCompanyChatbot?.fbToken || '';
    }
  } catch (err) {
    console.error('❌ Company FB settings lookup failed:', err);
  }

  // Log event ใน webhook_logs_company
  try {
    await db.collection('webhook_logs_company').add({
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      method: 'POST_RAW_COMPANY',
      payload: body,
      status: 'received',
    });
  } catch (logErr) {
    console.error('❌ Failed to log company webhook:', logErr);
  }

  if (body.object === 'page') {
    for (const entry of body.entry) {
      if (!entry.changes) continue;
      for (const change of entry.changes) {
        if (change.field === 'leadgen') {
          const leadgenId = change.value.leadgen_id;
          const formId = change.value.form_id;

          let name = 'Meta Lead (Company)';
          let email = 'N/A';
          let phone = 'N/A';
          const formResponses: Record<string, any> = {
            meta_leadgen_id: leadgenId,
            meta_form_id: formId,
            received_at: new Date().toISOString(),
            scope: 'company',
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
              console.error('❌ Company Meta Graph API failed:', err);
            }
          }

          const leadData = {
            metaLeadId: leadgenId,
            scope: 'company',
            name,
            email,
            phone,
            source: `Meta Ads Company (Form: ${formId})`,
            formResponses,
            status: 'New',
            createdAt: new Date().toISOString(),
          };

          await db.collection('meta_leads_company').doc(leadgenId).set(leadData, { merge: true });
        }
      }
    }
  }
}
