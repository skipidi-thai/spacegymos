
import { NextRequest, NextResponse } from 'next/server';
import { db, storage } from '@/lib/firebase-admin';
import { generateSocialReply } from '@/ai/flows/social-chatbot-flow';
import { autoAnalyzeAndSaveSlip } from '@/actions/slip-actions';
import admin from 'firebase-admin';
import { format } from 'date-fns';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const events = body.events || [];
    if (events.length === 0) return NextResponse.json({ message: 'ok' });

    // CHANGED: Fetch token from global settings document
    let userId = "system_admin";
    let lineToken = "";

    try {
      const settingsSnap = await db.collection('settings').doc('social_chatbot_config').get();
      if (settingsSnap.exists) {
        lineToken = settingsSnap.data()?.socialChatbot?.lineToken || "";
        // Keep tracking of which admin account updated this last if needed
        const updatedBy = settingsSnap.data()?.socialChatbot?.updatedBy;
        if (updatedBy) userId = updatedBy;
      }
    } catch (err) {
      console.error("❌ Global setting lookup failed for LINE webhook:", err);
    }

    if (!lineToken) {
      console.error(`LINE Webhook Error: No configured token found in global settings`);
      return NextResponse.json({ error: 'Not configured' }, { status: 200 });
    }

    for (const event of events) {
      if (event.type === 'message') {
        const senderId = event.source.userId;
        const socialUserId = `line_${senderId}`;
        const replyToken = event.replyToken;
        let userMessage = "";
        let imageDataUri = undefined;
        let firestoreContent = "";
        let publicImageUrl = null;

        // Get User Profile from LINE
        const profileRes = await fetch(`https://api.line.me/v2/bot/profile/${senderId}`, {
          headers: { 'Authorization': `Bearer ${lineToken}` }
        });
        const profile = profileRes.ok ? await profileRes.json() : { displayName: 'LINE User', pictureUrl: '' };

        if (event.message.type === 'text') {
          userMessage = event.message.text;
          firestoreContent = userMessage;
        } else if (event.message.type === 'image') {
          const messageId = event.message.id;
          const imageRes = await fetch(`https://api-data.line.me/v2/bot/message/${messageId}/content`, {
            headers: { 'Authorization': `Bearer ${lineToken}` }
          });

          if (imageRes.ok) {
            const buffer = Buffer.from(await imageRes.arrayBuffer());
            const fileName = `social-uploads/${userId}/line/${messageId}.jpg`;
            const file = storage.bucket().file(fileName);
            await file.save(buffer, { contentType: 'image/jpeg' });
            await file.makePublic();
            publicImageUrl = `https://storage.googleapis.com/${storage.bucket().name}/${fileName}`;
            firestoreContent = `[[img:${publicImageUrl}]]`;
            imageDataUri = `data:image/jpeg;base64,${buffer.toString('base64')}`;
          }
        }

        if (!firestoreContent) continue;

        const summaryRef = db.collection('social_chat_summaries').doc(`${userId}_${socialUserId}`);
        const userRef = db.collection('users').doc(socialUserId);
        const historyRef = userRef.collection('chatHistories').doc(userId);
        const messagesRef = historyRef.collection('messages');

        await db.runTransaction(async (t) => {
          const summaryData = {
            adminId: userId,
            platform: 'line',
            socialUserId: socialUserId,
            userName: profile.displayName || 'LINE User',
            avatarUrl: profile.pictureUrl || '',
            lastMessage: firestoreContent,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          };
          t.set(summaryRef, summaryData, { merge: true });
          t.set(userRef, { userName: profile.displayName || 'LINE User', avatarUrl: profile.pictureUrl || '', platform: 'line', updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
          t.set(historyRef, { id: userId, ...summaryData }, { merge: true });
          t.set(messagesRef.doc(), { role: 'user', content: firestoreContent, timestamp: admin.firestore.FieldValue.serverTimestamp(), type: event.message.type === 'image' ? 'image' : 'text' });
        });

        // Add Context Data if Linked
        let contextDataStr = undefined;
        let customerDetailsStr = undefined;
        let appointmentsStr = undefined;
        let chatHistoryArray = undefined;

        try {
            const currentSummarySnap = await summaryRef.get();
            const summaryData = currentSummarySnap.data();
            const linkedContactId = summaryData?.linkedContactId;
            const branchId = summaryData?.linkedBranchId;

            if (linkedContactId) {
                // Fetch progress data
                const progressSnap = await db.collection('customer_progress').doc(linkedContactId).get();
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

                // Fetch GHL Appointments
                if (branchId) {
                    const apptsSnap = await db.collection('branches').doc(branchId).collection('ghl_appointments').where('contactId', '==', linkedContactId).get();
                    if (!apptsSnap.empty) {
                        const appts = apptsSnap.docs.map(d => d.data());
                        const sortedAppts = appts.sort((a, b) => {
                            const dateA = a.startTime ? new Date(a.startTime).getTime() : 0;
                            const dateB = b.startTime ? new Date(b.startTime).getTime() : 0;
                            return dateB - dateA; // descending
                        }).slice(0, 10); // last 10
                        appointmentsStr = sortedAppts.map((app: any) => {
                            const dateStr = app.startTime ? format(new Date(app.startTime), 'dd MMM yyyy เวลา HH:mm') : 'ไม่ระบุ';
                            return `- หัวข้อ/คลาส: ${app.title || 'ไม่ระบุ'} \n  วันที่: ${dateStr}\n  สถานะ: ${app.appointmentStatus || app.status}`;
                        }).join('\n\n');
                    } else {
                        appointmentsStr = 'ไม่มีข้อมูลการนัดหมาย';
                    }
                }
            }

            // Fetch recent chat history
            const historySnap = await messagesRef.orderBy('timestamp', 'desc').limit(10).get();
            if (!historySnap.empty) {
                chatHistoryArray = historySnap.docs.map(d => ({
                    role: d.data().role,
                    content: d.data().content
                })).reverse(); // chronological
            }

        } catch(err) {
            console.error("Error fetching context for AI:", err);
        }

        const aiResponse = await generateSocialReply({ 
            message: userMessage, 
            platform: 'line', 
            imageDataUri: imageDataUri,
            contextData: contextDataStr,
            customerDetails: customerDetailsStr,
            appointmentsData: appointmentsStr,
            chatHistory: chatHistoryArray as any
        });

        // Debug logging
        console.log(`[LINE Webhook] AI Response Category: ${aiResponse.category}`);
        console.log(`[LINE Webhook] AI Response Data keys: ${aiResponse.data ? Object.keys(aiResponse.data).join(',') : 'none'}`);
        console.log(`[LINE Webhook] hasImage: ${!!imageDataUri}`);

        await fetch('https://api.line.me/v2/bot/message/reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${lineToken}` },
          body: JSON.stringify({ replyToken: replyToken, messages: [{ type: 'text', text: aiResponse.reply }] })
        });

        await db.runTransaction(async (t) => {
          t.update(summaryRef, { lastMessage: aiResponse.reply, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
          t.set(messagesRef.doc(), { role: 'assistant', content: aiResponse.reply, timestamp: admin.firestore.FieldValue.serverTimestamp(), type: 'text' });
        });

        // ── AUTO SLIP DETECTION ─────────────────────────────────────────
        // If the user sent an image that the main classifier marked as
        // "other" (i.e. not food/inbody/smartwatch/bloodtest), try analysing
        // it as a financial slip. Works just like the food/inbody auto-flow
        // — no buttons, fully automatic, runs in the background.
        if (imageDataUri && aiResponse.category === 'other') {
          const currentSummarySnap2 = await summaryRef.get();
          const linkedContactId = currentSummarySnap2.exists
            ? currentSummarySnap2.data()?.linkedContactId
            : null;
          const userName = profile.displayName || 'LINE User';

          // Fire-and-forget: don't block the reply. We still await briefly so
          // Vercel/Cloud Functions don't kill the request, but errors are
          // swallowed because this is a best-effort enrichment.
          try {
            const slipRes = await autoAnalyzeAndSaveSlip({
              imageDataUri,
              socialUserId,
              userName,
              contactId: linkedContactId || null,
              source: 'line_webhook_auto',
              createdBy: 'line_webhook',
            });
            if (slipRes.success && slipRes.record) {
              console.log(
                `[LINE Webhook] ✅ Auto slip detected: ${slipRes.record.slipType} = ฿${slipRes.record.totalAmount ?? '-'}`
              );
            } else {
              // Not a slip / illegible — totally fine, just log.
              console.log(
                `[LINE Webhook] Image was not a slip: ${slipRes.error ?? 'unknown'}`
              );
            }
          } catch (e) {
            console.warn('[LINE Webhook] Auto slip analysis errored:', e);
          }
        }

        if (aiResponse.category !== 'other') {
            const currentSummarySnap2 = await summaryRef.get();
            const linkedContactId = currentSummarySnap2.exists ? currentSummarySnap2.data()?.linkedContactId : null;
            const logData = { type: aiResponse.category, data: aiResponse.data || {}, analysis: aiResponse.reply, source: 'line_chatbot', platform: 'line', timestamp: admin.firestore.FieldValue.serverTimestamp(), imageUrl: publicImageUrl };

            // BLOOD TEST (combined Chemistry + CBC): Keep ONE doc per day, merge data fields, append images
            // Also catch legacy categories chemistry/cbc and treat as bloodtest
            const isBloodTest = aiResponse.category === 'bloodtest' || aiResponse.category === 'chemistry' || aiResponse.category === 'cbc';
            if (isBloodTest) {
                // Normalize to bloodtest type for storage
                const storeType = 'bloodtest';
                logData.type = storeType;

                const now = new Date();
                const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

                // Helper: find existing bloodtest doc within today and MERGE fields
                // Also subsume legacy chemistry/cbc docs into single bloodtest doc
                const upsertToCollection = async (collectionRef: any) => {
                    try {
                        // Query all relevant types (bloodtest + legacy chemistry + legacy cbc)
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
                                if (ts && ts >= startOfDay && ts <= endOfDay) {
                                    todayDocs.push(doc);
                                }
                            });
                        };
                        collectIfToday(btSnap);
                        collectIfToday(chemSnap);
                        collectIfToday(cbcSnap);

                        if (todayDocs.length > 0) {
                            // Merge all today's docs (legacy chemistry, cbc, plus existing bloodtest) into the primary one
                            const primary = todayDocs[0];
                            const others = todayDocs.slice(1);
                            const primaryData = primary.data();

                            // Merge data fields from all docs + new AI data
                            const mergedData: any = { ...(primaryData.data || {}) };
                            others.forEach(d => {
                                const od = d.data().data || {};
                                Object.keys(od).forEach(k => {
                                    if (mergedData[k] === undefined || mergedData[k] === null || mergedData[k] === 0 || mergedData[k] === '-') {
                                        mergedData[k] = od[k];
                                    }
                                });
                            });
                            // New AI data wins for fields it explicitly extracted
                            const newData = aiResponse.data || {};
                            Object.keys(newData).forEach(k => {
                                const v = (newData as any)[k];
                                if (v !== undefined && v !== null && v !== 0 && v !== '-') {
                                    mergedData[k] = v;
                                }
                            });

                            // Merge imageUrls (preserve all images from prior docs & new ones)
                            const collectImages = (d: any): string[] => {
                                const data = d.data ? d.data() : d;
                                if (Array.isArray(data.imageUrls)) return data.imageUrls;
                                if (data.imageUrl) return [data.imageUrl];
                                return [];
                            };
                            const allImages = new Set<string>();
                            collectImages(primary).forEach((u: string) => allImages.add(u));
                            others.forEach(d => collectImages(d).forEach((u: string) => allImages.add(u)));
                            if (publicImageUrl) allImages.add(publicImageUrl);

                            // Update primary doc
                            await primary.ref.update({
                                type: 'bloodtest',
                                data: mergedData,
                                analysis: aiResponse.reply,
                                timestamp: admin.firestore.FieldValue.serverTimestamp(),
                                imageUrls: Array.from(allImages),
                                imageUrl: publicImageUrl || primaryData.imageUrl || null,
                                source: 'line_chatbot',
                                platform: 'line'
                            });

                            // Delete duplicate legacy docs after merging
                            for (const d of others) {
                                try { await d.ref.delete(); } catch (e) { console.warn('Failed to delete legacy doc:', e); }
                            }

                            console.log(`[LINE Webhook] Merged bloodtest log: ${primary.id}, deleted ${others.length} duplicates, total images: ${allImages.size}`);
                        } else {
                            const newDoc = await collectionRef.add({
                                ...logData,
                                imageUrls: publicImageUrl ? [publicImageUrl] : []
                            });
                            console.log(`[LINE Webhook] Created new bloodtest log: ${newDoc.id}`);
                        }
                    } catch (err: any) {
                        console.error(`[LINE Webhook] Bloodtest upsert failed:`, err.message);
                        await collectionRef.add({
                            ...logData,
                            imageUrls: publicImageUrl ? [publicImageUrl] : []
                        });
                    }
                };

                await upsertToCollection(userRef.collection('health_logs'));
                if (linkedContactId) {
                    await upsertToCollection(db.collection('customer_progress').doc(linkedContactId).collection('health_logs'));
                }
            } else {
                // Default behaviour: create a new log entry each time
                await userRef.collection('health_logs').add(logData);
                if (linkedContactId) {
                    await db.collection('customer_progress').doc(linkedContactId).collection('health_logs').add(logData);
                }
            }
        }
      }
    }
    return NextResponse.json({ message: 'ok' });
  } catch (error: any) {
    console.error("Unified LINE Webhook Error:", error);
    return NextResponse.json({ error: error.message }, { status: 200 });
  }
}
