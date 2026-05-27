'use server';

/**
 * Social Company Chat Actions
 * --------------------------------------------------------------
 * Clone ของ src/actions/social-chat-actions.ts และ send-social-reply.ts
 * แต่ใช้ Firestore collections แยกขาดของบริษัท (My Company):
 *
 *   social_chat_summaries          ->  social_chat_summaries_company
 *   users/{id}/chatHistories       ->  users_company/{id}/chatHistories
 *   users/{id}/health_logs         ->  users_company/{id}/health_logs
 *   customer_progress              ->  customer_progress_company
 *   settings/social_chatbot_config ->  settings/social_company_chatbot_config
 *
 * ไม่กระทบกับระบบเดิมของสาขา/พนักงาน (Branch scope)
 */

import { db, admin } from '@/lib/firebase-admin';
import { HealthLog } from '@/lib/types';
import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const SHARED_COMPANY_ADMIN_ID = "company_admin";

// ============================================================
// Collection name constants (Company scope)
// ============================================================
const SUMMARIES_COL = 'social_chat_summaries_company';
const USERS_COL = 'users_company';
const PROGRESS_COL = 'customer_progress_company';
const SETTINGS_DOC = 'social_company_chatbot_config';

// ============================================================
// getCompanyChatHistories
// ============================================================
export async function getCompanyChatHistories(branchId?: string) {
  try {
    const queryRef = db.collection(SUMMARIES_COL);

    let snapshot;
    if (branchId) {
      snapshot = await queryRef.where('linkedBranchId', '==', branchId).get();
    } else {
      snapshot = await queryRef.get();
    }

    if (snapshot.empty) return [];

    const historiesMap = new Map<string, any>();

    snapshot.docs.forEach(docSnap => {
      const data = docSnap.data();
      const sId = data.socialUserId;
      if (!sId) return;

      const currentUpdatedAt = data.updatedAt?.toDate()?.getTime() || 0;
      const existing = historiesMap.get(sId);
      const existingUpdatedAt = existing ? new Date(existing.updatedAt).getTime() : 0;

      if (!existing || currentUpdatedAt > existingUpdatedAt) {
        historiesMap.set(sId, {
          ...data,
          id: docSnap.id,
          updatedAt: data.updatedAt?.toDate()?.toISOString() || new Date().toISOString()
        });
      }
    });

    const histories = Array.from(historiesMap.values());
    return histories.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error: any) {
    console.error("[Company] Error fetching histories:", error);
    return [];
  }
}

// ============================================================
// getCompanyChatMessages
// ============================================================
export async function getCompanyChatMessages(socialUserId: string, userId?: string) {
  try {
    const historiesSnap = await db.collection(USERS_COL).doc(socialUserId)
      .collection('chatHistories')
      .get();

    if (historiesSnap.empty) return [];

    let allMessages: any[] = [];

    const messagePromises = historiesSnap.docs.map(hDoc => hDoc.ref.collection('messages').get());
    const messageSnaps = await Promise.all(messagePromises);

    messageSnaps.forEach(snap => {
      snap.docs.forEach(mDoc => {
        const data = mDoc.data();
        allMessages.push({
          id: mDoc.id,
          ...data,
          timestamp: data.timestamp?.toDate()?.toISOString() || new Date().toISOString()
        });
      });
    });

    const uniqueMessages = Array.from(new Map(allMessages.map(m => [m.id, m])).values());
    return uniqueMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  } catch (error: any) {
    console.error("[Company] Error fetching messages:", error);
    return [];
  }
}

// ============================================================
// getCompanySocialUserHealthLogs
// ============================================================
export async function getCompanySocialUserHealthLogs(
  socialUserId: string,
  type?: 'food' | 'inbody' | 'smartwatch' | 'chemistry' | 'cbc' | 'bloodtest' | 'other'
): Promise<HealthLog[]> {
  try {
    const snapshot = await db.collection(USERS_COL).doc(socialUserId).collection('health_logs').get();
    if (snapshot.empty) return [];

    const logs = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        timestamp: data.timestamp?.toDate()?.toISOString() || new Date().toISOString()
      } as HealthLog;
    });

    if (type) {
      const acceptedTypes = type === 'bloodtest'
        ? new Set(['bloodtest', 'chemistry', 'cbc'])
        : new Set([type]);
      return logs
        .filter(log => acceptedTypes.has(log.type))
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error) {
    console.error("[Company] Error fetching health logs:", error);
    return [];
  }
}

// ============================================================
// linkCompanyMemberToChat
// ============================================================
export async function linkCompanyMemberToChat(params: {
  userId: string;
  socialUserId: string;
  contactId: string;
  relationId: string;
  branchId: string;
  userName?: string;
  avatarUrl?: string;
  platform?: string;
}) {
  const { socialUserId, contactId, relationId, branchId, userName, avatarUrl, platform } = params;

  try {
    const summariesSnap = await db.collection(SUMMARIES_COL)
      .where('socialUserId', '==', socialUserId)
      .get();

    await db.runTransaction(async (t) => {
      summariesSnap.docs.forEach(docSnap => {
        const updateData: any = {
          linkedContactId: contactId,
          linkedRelationId: relationId,
          linkedBranchId: branchId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };
        if (userName) updateData.userName = userName;
        if (avatarUrl) updateData.avatarUrl = avatarUrl;
        if (platform) updateData.platform = platform;

        t.set(docSnap.ref, updateData, { merge: true });
      });

      const sharedSummaryId = `${SHARED_COMPANY_ADMIN_ID}_${socialUserId}`;
      const sharedSummaryRef = db.collection(SUMMARIES_COL).doc(sharedSummaryId);

      const sharedUpdateData: any = {
        socialUserId,
        linkedContactId: contactId,
        linkedRelationId: relationId,
        linkedBranchId: branchId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };
      if (userName) sharedUpdateData.userName = userName;
      if (avatarUrl) sharedUpdateData.avatarUrl = avatarUrl;
      if (platform) sharedUpdateData.platform = platform;

      t.set(sharedSummaryRef, sharedUpdateData, { merge: true });

      const progressRef = db.collection(PROGRESS_COL).doc(contactId);
      t.set(progressRef, { socialUserId, id: contactId }, { merge: true });
    });

    return { success: true };
  } catch (error: any) {
    console.error("[Company] Link Error:", error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// unlinkCompanyMemberFromChat
// ============================================================
export async function unlinkCompanyMemberFromChat(params: {
  userId: string;
  socialUserId: string;
  contactId: string;
}) {
  const { socialUserId, contactId } = params;

  try {
    const summariesSnap = await db.collection(SUMMARIES_COL)
      .where('socialUserId', '==', socialUserId)
      .get();

    await db.runTransaction(async (t) => {
      summariesSnap.docs.forEach(docSnap => {
        t.update(docSnap.ref, {
          linkedContactId: admin.firestore.FieldValue.delete(),
          linkedRelationId: admin.firestore.FieldValue.delete(),
          linkedBranchId: admin.firestore.FieldValue.delete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
      });

      const progressRef = db.collection(PROGRESS_COL).doc(contactId);
      t.update(progressRef, {
        socialUserId: admin.firestore.FieldValue.delete()
      });
    });

    return { success: true };
  } catch (error: any) {
    console.error("[Company] Unlink Error:", error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// reparseCompanyHealthLogData
// ============================================================
export async function reparseCompanyHealthLogData(params: {
  logId: string;
  socialUserId: string;
  analysisText: string;
  type: 'food' | 'inbody' | 'smartwatch' | 'chemistry' | 'cbc' | 'bloodtest';
  contactId?: string | null;
}) {
  const { logId, socialUserId, analysisText, type, contactId } = params;

  try {
    const schema = z.object({
      weight: z.number().optional(),
      bmi: z.number().optional(),
      bmr: z.number().optional(),
      smm: z.number().optional(),
      pbf: z.number().optional(),
      calories: z.number().optional(),
      protein: z.number().optional(),
      carbs: z.number().optional(),
      fat: z.number().optional(),
      heartRate: z.number().optional(),
      hrv: z.number().optional(),
      sleep: z.number().optional(),
      steps: z.number().optional(),
      glucoseFasting: z.number().optional(),
      hba1c: z.number().optional(),
      estimateAverageGlucose: z.number().optional(),
      bun: z.number().optional(),
      creatinine: z.number().optional(),
      egfr: z.number().optional(),
      uricAcid: z.number().optional(),
      totalCholesterol: z.number().optional(),
      hdlCholesterol: z.number().optional(),
      ldlCholesterol: z.number().optional(),
      triglyceride: z.number().optional(),
      sgotAst: z.number().optional(),
      sgptAlt: z.number().optional(),
      alkalinePhosphatase: z.number().optional(),
      rbcCount: z.number().optional(),
      hemoglobin: z.number().optional(),
      hematocrit: z.number().optional(),
      mcv: z.number().optional(),
      rdw: z.number().optional(),
      wbcCount: z.number().optional(),
      neutrophil: z.number().optional(),
      lymphocyte: z.number().optional(),
      monocyte: z.number().optional(),
      eosinophil: z.number().optional(),
      basophil: z.number().optional(),
      lymphocyteCount: z.number().optional(),
      plateletCount: z.number().optional(),
      mpv: z.number().optional(),
      rbcMorphology: z.string().optional()
    });

    const prompt = `Extract numeric health data from this analysis text: "${analysisText}". Type: ${type}. Return as JSON.`;

    const response = await ai.generate({
      prompt,
      output: { schema }
    });

    const data = response.output();
    if (!data) throw new Error("No data extracted");

    const numericFields: Record<string, string[]> = {
      food: ['calories', 'protein', 'carbs', 'fat'],
      inbody: ['weight', 'bmi', 'bmr', 'smm', 'pbf'],
      smartwatch: ['heartRate', 'hrv', 'sleep', 'steps']
    };

    (numericFields[type] || []).forEach(f => {
      if (data[f as keyof typeof data] === undefined || data[f as keyof typeof data] === null) {
        (data as any)[f] = 0;
      }
    });

    const userLogRef = db.collection(USERS_COL).doc(socialUserId).collection('health_logs').doc(logId);
    await userLogRef.update({ data });

    if (contactId) {
      const memberLogSnap = await db.collection(PROGRESS_COL).doc(contactId).collection('health_logs')
        .where('timestamp', '==', (await userLogRef.get()).data()?.timestamp)
        .limit(1)
        .get();

      if (!memberLogSnap.empty) {
        await memberLogSnap.docs[0].ref.update({ data });
      }
    }

    return { success: true };
  } catch (error: any) {
    console.error("[Company] Reparse Error:", error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// sendCompanySocialReply
// ============================================================
export async function sendCompanySocialReply(params: {
  userId: string;
  socialUserId: string;
  platform: 'line' | 'facebook';
  content: string;
}) {
  const { userId, socialUserId, platform, content } = params;

  try {
    const userDoc = await db.collection('employees').doc(userId).get();
    let adminName = "Admin";
    if (userDoc.exists) {
      const userData = userDoc.data();
      const fullName = `${userData?.firstName || ''} ${userData?.lastName || ''}`.trim();
      if (fullName) adminName = fullName;
    }

    // ใช้ settings document แยกของบริษัท
    const settingsSnap = await db.collection('settings').doc(SETTINGS_DOC).get();
    const globalSettings = settingsSnap.exists ? settingsSnap.data() : null;

    if (platform === 'line') {
      const lineToken = globalSettings?.socialCompanyChatbot?.lineToken;
      if (!lineToken) throw new Error("Missing Company LINE Token. Please configure Social Company Chatbot.");

      const senderId = socialUserId.replace('line_', '');

      const response = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${lineToken}`
        },
        body: JSON.stringify({
          to: senderId,
          messages: [{ type: 'text', text: `${adminName}: ${content}` }]
        })
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || "Failed to send to LINE (Company)");
      }
    } else if (platform === 'facebook') {
      const fbToken = globalSettings?.socialCompanyChatbot?.fbToken;
      if (!fbToken) throw new Error("Missing Company Facebook Token. Please configure Social Company Chatbot.");

      const senderId = socialUserId.replace('facebook_', '');

      const response = await fetch(`https://graph.facebook.com/v21.0/me/messages?access_token=${fbToken}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: senderId },
          message: { text: `${adminName}: ${content}` }
        })
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || "Failed to send to Facebook (Company)");
      }
    }

    // บันทึก message ลง collection แยกของ Company
    const historyRef = db.collection(USERS_COL).doc(socialUserId).collection('chatHistories').doc(SHARED_COMPANY_ADMIN_ID);
    const summaryRef = db.collection(SUMMARIES_COL).doc(`${SHARED_COMPANY_ADMIN_ID}_${socialUserId}`);
    const messagesRef = historyRef.collection('messages');

    await db.runTransaction(async (t) => {
      t.set(summaryRef, {
        lastMessage: content,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      t.set(historyRef, {
        lastMessage: content,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      t.set(messagesRef.doc(), {
        role: 'assistant',
        content,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        type: 'text',
        isManual: true,
        repliedBy: userId,
        senderName: adminName
      });
    });

    return { success: true };
  } catch (error: any) {
    console.error("[Company] Send Reply Error:", error);
    return { success: false, error: error.message };
  }
}
