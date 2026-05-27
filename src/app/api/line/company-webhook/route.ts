/**
 * LINE Company Webhook (My Company)
 * --------------------------------------------------------------
 * Clone ของ /api/line/webhook/route.ts แต่ใช้ Firestore collections
 * แยกขาดของบริษัท (ตามที่ตกลงในระบบ My Company):
 *
 *   settings/social_chatbot_config        ->  settings/social_company_chatbot_config
 *   social_chat_summaries                 ->  social_chat_summaries_company
 *   users/{id}/chatHistories              ->  users_company/{id}/chatHistories
 *   users/{id}/health_logs                ->  users_company/{id}/health_logs
 *   customer_progress                     ->  customer_progress_company
 *   shared admin id (system_admin)        ->  company_admin
 *
 * ใช้กับ LINE OA ของบริษัทเท่านั้น โดยตั้ง Webhook URL ใน LINE
 * Developers Console เป็น: <BASE_URL>/api/line/company-webhook
 */

import { NextRequest, NextResponse } from 'next/server';
import { db, storage } from '@/lib/firebase-admin';
import { generateSocialReply } from '@/ai/flows/social-chatbot-flow';
import { autoAnalyzeAndSaveSlip } from '@/actions/slip-actions';
import { getCompanyKnowledgeBaseText } from '@/actions/data-bot-company-actions';
import {
  getPositionsForSocialUserId,
  getCompanyKnowledgeBaseTextForPosition,
} from '@/actions/company-position-actions';
import admin from 'firebase-admin';
import { format } from 'date-fns';

// === Company-scope constants =====================================
const SHARED_ADMIN_ID = 'company_admin';
const SETTINGS_DOC = 'social_company_chatbot_config';
const SETTINGS_FIELD = 'socialCompanyChatbot';
const SUMMARIES_COL = 'social_chat_summaries_company';
const USERS_COL = 'users_company';
const PROGRESS_COL = 'customer_progress_company';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const events = body.events || [];
    if (events.length === 0) return NextResponse.json({ message: 'ok' });

    let userId = SHARED_ADMIN_ID;
    let lineToken = '';

    try {
      const settingsSnap = await db.collection('settings').doc(SETTINGS_DOC).get();
      if (settingsSnap.exists) {
        lineToken = settingsSnap.data()?.[SETTINGS_FIELD]?.lineToken || '';
        const updatedBy = settingsSnap.data()?.[SETTINGS_FIELD]?.updatedBy;
        if (updatedBy) userId = updatedBy;
      }
    } catch (err) {
      console.error('❌ [Company] settings lookup failed for LINE webhook:', err);
    }

    if (!lineToken) {
      console.error(`[Company LINE Webhook] No configured token in settings/${SETTINGS_DOC}`);
      return NextResponse.json({ error: 'Not configured' }, { status: 200 });
    }

    for (const event of events) {
      if (event.type !== 'message') continue;

      const senderId = event.source.userId;
      const socialUserId = `line_${senderId}`;
      const replyToken = event.replyToken;
      let userMessage = '';
      let imageDataUri: string | undefined = undefined;
      let firestoreContent = '';
      let publicImageUrl: string | null = null;

      // Get User Profile from LINE
      const profileRes = await fetch(`https://api.line.me/v2/bot/profile/${senderId}`, {
        headers: { Authorization: `Bearer ${lineToken}` },
      });
      const profile = profileRes.ok
        ? await profileRes.json()
        : { displayName: 'LINE User', pictureUrl: '' };

      if (event.message.type === 'text') {
        userMessage = event.message.text;
        firestoreContent = userMessage;
      } else if (event.message.type === 'image') {
        const messageId = event.message.id;
        const imageRes = await fetch(
          `https://api-data.line.me/v2/bot/message/${messageId}/content`,
          { headers: { Authorization: `Bearer ${lineToken}` } }
        );

        if (imageRes.ok) {
          const buffer = Buffer.from(await imageRes.arrayBuffer());
          // เก็บภายใต้โฟลเดอร์แยกของ Company เพื่อไม่ปนกับสาขา
          const fileName = `social-uploads/company/${userId}/line/${messageId}.jpg`;
          const file = storage.bucket().file(fileName);
          await file.save(buffer, { contentType: 'image/jpeg' });
          await file.makePublic();
          publicImageUrl = `https://storage.googleapis.com/${storage.bucket().name}/${fileName}`;
          firestoreContent = `[[img:${publicImageUrl}]]`;
          imageDataUri = `data:image/jpeg;base64,${buffer.toString('base64')}`;
        }
      }

      if (!firestoreContent) continue;

      // === ALL writes go to *_company collections ============================
      const summaryRef = db.collection(SUMMARIES_COL).doc(`${userId}_${socialUserId}`);
      const userRef = db.collection(USERS_COL).doc(socialUserId);
      const historyRef = userRef.collection('chatHistories').doc(userId);
      const messagesRef = historyRef.collection('messages');

      await db.runTransaction(async (t) => {
        const summaryData = {
          adminId: userId,
          platform: 'line',
          socialUserId,
          userName: profile.displayName || 'LINE User',
          avatarUrl: profile.pictureUrl || '',
          lastMessage: firestoreContent,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        t.set(summaryRef, summaryData, { merge: true });
        t.set(
          userRef,
          {
            userName: profile.displayName || 'LINE User',
            avatarUrl: profile.pictureUrl || '',
            platform: 'line',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        t.set(historyRef, { id: userId, ...summaryData }, { merge: true });
        t.set(messagesRef.doc(), {
          role: 'user',
          content: firestoreContent,
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          type: event.message.type === 'image' ? 'image' : 'text',
        });
      });

      // === Context for AI (uses Company progress collection) ==============
      let contextDataStr: string | undefined = undefined;
      let customerDetailsStr: string | undefined = undefined;
      let appointmentsStr: string | undefined = undefined;
      let chatHistoryArray: any | undefined = undefined;

      try {
        const currentSummarySnap = await summaryRef.get();
        const summaryData = currentSummarySnap.data();
        const linkedContactId = summaryData?.linkedContactId;
        const branchId = summaryData?.linkedBranchId;

        if (linkedContactId) {
          const progressSnap = await db.collection(PROGRESS_COL).doc(linkedContactId).get();
          const progressData = progressSnap.exists ? progressSnap.data() : null;

          contextDataStr = `
              วันนี้คือวันที่: ${format(new Date(), 'dd MMM yyyy')}
              แพ็กเกจ/คอร์สปัจจุบัน: ${progressData?.course || 'ไม่มีข้อมูล'}
              ซื้อมาทั้งหมด: ${progressData?.purchased || 0} ครั้ง
              เข้าเรียนแล้ว: ${progressData?.attended || 0} ครั้ง
              จำนวนครั้งคงเหลือ: ${progressData?.remaining || 0} ครั้ง
              สถานะการเข้าเรียน: ${progressData?.progress || 'ไม่มีข้อมูล'}
              วันที่เริ่มสมาชิก: ${progressData?.membershipStartDate ? format(new Date(progressData.membershipStartDate), 'dd MMM yyyy') : 'ไม่มีข้อมูล'}
              วันที่หมดอายุ: ${progressData?.membershipEndDate ? format(new Date(progressData.membershipEndDate), 'dd MMM yyyy') : 'ไม่มีข้อมูล'}
          `.trim();

          // GHL appointments ยังคงอ่านจาก branches/<id>/ghl_appointments เดิม
          // เพราะ source data จริงอยู่ใน GHL ไม่ใช่ของ "company collection"
          if (branchId) {
            const apptsSnap = await db
              .collection('branches')
              .doc(branchId)
              .collection('ghl_appointments')
              .where('contactId', '==', linkedContactId)
              .get();
            if (!apptsSnap.empty) {
              const appts = apptsSnap.docs.map((d) => d.data());
              const sortedAppts = appts
                .sort((a, b) => {
                  const dateA = a.startTime ? new Date(a.startTime).getTime() : 0;
                  const dateB = b.startTime ? new Date(b.startTime).getTime() : 0;
                  return dateB - dateA;
                })
                .slice(0, 10);
              appointmentsStr = sortedAppts
                .map((app: any) => {
                  const dateStr = app.startTime
                    ? format(new Date(app.startTime), 'dd MMM yyyy เวลา HH:mm')
                    : 'ไม่ระบุ';
                  return `- หัวข้อ/คลาส: ${app.title || 'ไม่ระบุ'} \n  วันที่: ${dateStr}\n  สถานะ: ${app.appointmentStatus || app.status}`;
                })
                .join('\n\n');
            } else {
              appointmentsStr = 'ไม่มีข้อมูลการนัดหมาย';
            }
          }
        }

        const historySnap = await messagesRef.orderBy('timestamp', 'desc').limit(10).get();
        if (!historySnap.empty) {
          chatHistoryArray = historySnap.docs
            .map((d) => ({ role: d.data().role, content: d.data().content }))
            .reverse();
        }
      } catch (err) {
        console.error('[Company LINE Webhook] Context fetch error:', err);
      }

      // === Inject Company Knowledge Base (.md docs from Data Bot Company) ===
      //
      // ถ้า socialUserId ถูก link เข้า "position card" ของฟีเจอร์
      // การเข้าถึงข้อมูลของพนักงาน (/company-employee-access) แล้ว
      // → ใช้ KB เฉพาะ position นั้น (เอกสารใน position + เอกสาร global)
      // ถ้าไม่ → ใช้ KB ทั่วไปทั้งหมด (พฤติกรรมเดิม)
      let kbText = '';
      let positionContextNote = '';
      try {
        const linkedPositions = await getPositionsForSocialUserId(socialUserId);
        if (linkedPositions.length > 0) {
          // เลือก position แรกที่เจอ (ปกติ 1 social user ควรอยู่ใน position เดียว)
          const primary = linkedPositions[0];
          kbText = await getCompanyKnowledgeBaseTextForPosition(primary.id, 12000);
          positionContextNote = `\n\n--- ตำแหน่งหน้าที่ของพนักงาน ---\nพนักงานคนนี้ถูกจัดอยู่ในตำแหน่ง "${primary.label}" ให้ตอบโดยอ้างอิงข้อมูลที่เกี่ยวข้องกับตำแหน่งนี้เป็นหลัก`;
          if (linkedPositions.length > 1) {
            const others = linkedPositions.slice(1).map((p) => p.label).join(', ');
            positionContextNote += ` (ตำแหน่งเสริม: ${others})`;
          }
          console.log(
            `[Company LINE Webhook] Using position-scoped KB for ${socialUserId} → ${primary.id}`
          );
        } else {
          kbText = await getCompanyKnowledgeBaseText(12000);
        }
      } catch (e) {
        console.warn('[Company LINE Webhook] KB fetch failed:', e);
        // fallback แบบเดิม
        try {
          kbText = await getCompanyKnowledgeBaseText(12000);
        } catch {
          kbText = '';
        }
      }

      // รวม knowledge base + customer details + position note เข้าด้วยกัน
      const mergedCustomerDetails = [
        kbText ? `--- Company Knowledge Base ---${kbText}` : '',
        positionContextNote || '',
        customerDetailsStr || '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const aiResponse = await generateSocialReply({
        message: userMessage,
        platform: 'line',
        imageDataUri,
        contextData: contextDataStr,
        customerDetails: mergedCustomerDetails || undefined,
        appointmentsData: appointmentsStr,
        chatHistory: chatHistoryArray as any,
        isCompany: true,
      });

      console.log(
        `[Company LINE Webhook] AI Response Category: ${aiResponse.category} | KB chars: ${kbText.length}`
      );

      await fetch('https://api.line.me/v2/bot/message/reply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lineToken}`,
        },
        body: JSON.stringify({
          replyToken,
          messages: [{ type: 'text', text: aiResponse.reply }],
        }),
      });

      await db.runTransaction(async (t) => {
        t.update(summaryRef, {
          lastMessage: aiResponse.reply,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        t.set(messagesRef.doc(), {
          role: 'assistant',
          content: aiResponse.reply,
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          type: 'text',
        });
      });

      // === AUTO SLIP DETECTION (writes go to slip collections globally) ===
      if (imageDataUri && aiResponse.category === 'other') {
        const currentSummarySnap2 = await summaryRef.get();
        const linkedContactId = currentSummarySnap2.exists
          ? currentSummarySnap2.data()?.linkedContactId
          : null;
        const userName = profile.displayName || 'LINE User';

        try {
          const slipRes = await autoAnalyzeAndSaveSlip({
            imageDataUri,
            socialUserId,
            userName,
            contactId: linkedContactId || null,
            source: 'line_company_webhook_auto',
            createdBy: 'line_company_webhook',
          });
          if (slipRes.success && slipRes.record) {
            console.log(
              `[Company LINE Webhook] ✅ Auto slip: ${slipRes.record.slipType} = ฿${slipRes.record.totalAmount ?? '-'}`
            );
          }
        } catch (e) {
          console.warn('[Company LINE Webhook] Auto slip analysis errored:', e);
        }
      }

      // === Health logs (writes to USERS_COL/{id}/health_logs) ===========
      if (aiResponse.category !== 'other') {
        const currentSummarySnap2 = await summaryRef.get();
        const linkedContactId = currentSummarySnap2.exists
          ? currentSummarySnap2.data()?.linkedContactId
          : null;
        const logData: any = {
          type: aiResponse.category,
          data: aiResponse.data || {},
          analysis: aiResponse.reply,
          source: 'line_company_chatbot',
          platform: 'line',
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          imageUrl: publicImageUrl,
        };

        const isBloodTest =
          aiResponse.category === 'bloodtest' ||
          aiResponse.category === 'chemistry' ||
          aiResponse.category === 'cbc';

        if (isBloodTest) {
          logData.type = 'bloodtest';
          const now = new Date();
          const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

          const upsertToCollection = async (collectionRef: any) => {
            try {
              const [btSnap, chemSnap, cbcSnap] = await Promise.all([
                collectionRef.where('type', '==', 'bloodtest').get(),
                collectionRef.where('type', '==', 'chemistry').get(),
                collectionRef.where('type', '==', 'cbc').get(),
              ]);

              const todayDocs: any[] = [];
              const collectIfToday = (snap: any) => {
                snap.forEach((doc: any) => {
                  const data = doc.data();
                  let ts: Date | null = null;
                  if (data.timestamp) {
                    if (typeof data.timestamp.toDate === 'function') ts = data.timestamp.toDate();
                    else if (typeof data.timestamp === 'string') ts = new Date(data.timestamp);
                  }
                  if (ts && ts >= startOfDay && ts <= endOfDay) todayDocs.push(doc);
                });
              };
              collectIfToday(btSnap);
              collectIfToday(chemSnap);
              collectIfToday(cbcSnap);

              if (todayDocs.length > 0) {
                const primary = todayDocs[0];
                const others = todayDocs.slice(1);
                const primaryData = primary.data();

                const mergedData: any = { ...(primaryData.data || {}) };
                others.forEach((d) => {
                  const od = d.data().data || {};
                  Object.keys(od).forEach((k) => {
                    if (
                      mergedData[k] === undefined ||
                      mergedData[k] === null ||
                      mergedData[k] === 0 ||
                      mergedData[k] === '-'
                    ) {
                      mergedData[k] = od[k];
                    }
                  });
                });
                const newData = aiResponse.data || {};
                Object.keys(newData).forEach((k) => {
                  const v = (newData as any)[k];
                  if (v !== undefined && v !== null && v !== 0 && v !== '-') {
                    mergedData[k] = v;
                  }
                });

                const collectImages = (d: any): string[] => {
                  const data = d.data ? d.data() : d;
                  if (Array.isArray(data.imageUrls)) return data.imageUrls;
                  if (data.imageUrl) return [data.imageUrl];
                  return [];
                };
                const allImages = new Set<string>();
                collectImages(primary).forEach((u: string) => allImages.add(u));
                others.forEach((d) => collectImages(d).forEach((u: string) => allImages.add(u)));
                if (publicImageUrl) allImages.add(publicImageUrl);

                await primary.ref.update({
                  type: 'bloodtest',
                  data: mergedData,
                  analysis: aiResponse.reply,
                  timestamp: admin.firestore.FieldValue.serverTimestamp(),
                  imageUrls: Array.from(allImages),
                  imageUrl: publicImageUrl || primaryData.imageUrl || null,
                  source: 'line_company_chatbot',
                  platform: 'line',
                });

                for (const d of others) {
                  try {
                    await d.ref.delete();
                  } catch (e) {
                    console.warn('[Company LINE Webhook] Failed to delete legacy doc:', e);
                  }
                }
              } else {
                await collectionRef.add({
                  ...logData,
                  imageUrls: publicImageUrl ? [publicImageUrl] : [],
                });
              }
            } catch (err: any) {
              console.error('[Company LINE Webhook] Bloodtest upsert failed:', err.message);
              await collectionRef.add({
                ...logData,
                imageUrls: publicImageUrl ? [publicImageUrl] : [],
              });
            }
          };

          await upsertToCollection(userRef.collection('health_logs'));
          if (linkedContactId) {
            await upsertToCollection(
              db.collection(PROGRESS_COL).doc(linkedContactId).collection('health_logs')
            );
          }
        } else {
          await userRef.collection('health_logs').add(logData);
          if (linkedContactId) {
            await db
              .collection(PROGRESS_COL)
              .doc(linkedContactId)
              .collection('health_logs')
              .add(logData);
          }
        }
      }
    }

    return NextResponse.json({ message: 'ok' });
  } catch (error: any) {
    console.error('[Company LINE Webhook] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 200 });
  }
}
