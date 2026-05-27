'use server';

import { db, admin } from '@/lib/firebase-admin';
import { HealthLog, SocialChatSummary } from '@/lib/types';
import { ai } from '@/ai/genkit';
import { z } from 'genkit';

/**
 * Constant for the shared shared inbox identifier.
 * All users now use this ID to view and manage social chats collaboratively.
 */
const SHARED_ADMIN_ID = "system_admin";

/**
 * Fetches chat summaries.
 * If branchId is provided, it returns only conversations linked to that specific branch.
 */
export async function getChatHistories(branchId?: string) {
  try {
    let queryRef = db.collection('social_chat_summaries');
    
    // If branchId is specified, filter by linkedBranchId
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

      // Keep the most recent summary for each social user
      if (!existing || currentUpdatedAt > existingUpdatedAt) {
        historiesMap.set(sId, {
          ...data,
          id: docSnap.id,
          updatedAt: data.updatedAt?.toDate()?.toISOString() || new Date().toISOString()
        });
      }
    });

    const histories = Array.from(historiesMap.values());

    // Sort by updatedAt descending
    return histories.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error: any) {
    console.error("Error fetching shared histories:", error);
    return [];
  }
}

/**
 * Fetches messages for a specific conversation by aggregating all history paths for that user.
 * This ensures collaborative viewing regardless of which webhook or admin handled the message.
 */
export async function getChatMessages(socialUserId: string, userId?: string) {
  try {
    // 1. Find all history documents for this social user across all admin paths
    const historiesSnap = await db.collection('users').doc(socialUserId)
      .collection('chatHistories')
      .get();
    
    if (historiesSnap.empty) return [];

    let allMessages: any[] = [];

    // 2. Fetch messages from each history path in parallel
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

    // 3. Deduplicate by ID and sort by timestamp
    const uniqueMessages = Array.from(new Map(allMessages.map(m => [m.id, m])).values());
    return uniqueMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  } catch (error: any) {
    console.error("Error fetching aggregated messages:", error);
    return [];
  }
}

/**
 * Fetches health logs for a specific social user.
 */
export async function getSocialUserHealthLogs(socialUserId: string, type?: 'food' | 'inbody' | 'smartwatch' | 'chemistry' | 'cbc' | 'bloodtest' | 'other'): Promise<HealthLog[]> {
    try {
        const snapshot = await db.collection('users').doc(socialUserId).collection('health_logs')
            .get();
        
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
            // bloodtest is the union of (bloodtest + legacy chemistry + legacy cbc) so users see everything in one tab
            const acceptedTypes = type === 'bloodtest'
                ? new Set(['bloodtest', 'chemistry', 'cbc'])
                : new Set([type]);
            return logs.filter(log => acceptedTypes.has(log.type)).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        }

        return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    } catch (error) {
        console.error("Error fetching social user health logs:", error);
        return [];
    }
}

/**
 * Link a member to a social chat in the shared inbox.
 */
export async function linkMemberToChat(params: {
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
    // 1. Find ALL summary documents for this social user
    const summariesSnap = await db.collection('social_chat_summaries')
      .where('socialUserId', '==', socialUserId)
      .get();
    
    await db.runTransaction(async (t) => {
      // Update existing summaries
      summariesSnap.docs.forEach(docSnap => {
        const updateData: any = {
          linkedContactId: contactId,
          linkedRelationId: relationId,
          linkedBranchId: branchId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };
        // Preserve or update metadata if provided
        if (userName) updateData.userName = userName;
        if (avatarUrl) updateData.avatarUrl = avatarUrl;
        if (platform) updateData.platform = platform;

        t.set(docSnap.ref, updateData, { merge: true });
      });

      // Also ensure the "system_admin" one exists and is fully populated
      const sharedSummaryId = `${SHARED_ADMIN_ID}_${socialUserId}`;
      const sharedSummaryRef = db.collection('social_chat_summaries').doc(sharedSummaryId);
      
      const sharedUpdateData: any = {
        socialUserId: socialUserId,
        linkedContactId: contactId,
        linkedRelationId: relationId,
        linkedBranchId: branchId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };
      if (userName) sharedUpdateData.userName = userName;
      if (avatarUrl) sharedUpdateData.avatarUrl = avatarUrl;
      if (platform) sharedUpdateData.platform = platform;

      t.set(sharedSummaryRef, sharedUpdateData, { merge: true });

      // Update customer progress
      const progressRef = db.collection('customer_progress').doc(contactId);
      t.set(progressRef, {
        socialUserId: socialUserId,
        id: contactId
      }, { merge: true });
    });

    return { success: true };
  } catch (error: any) {
    console.error("Link Member to Chat Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Unlink a member from the shared social chat.
 */
export async function unlinkMemberFromChat(params: {
  userId: string;
  socialUserId: string;
  contactId: string;
}) {
  const { socialUserId, contactId } = params;

  try {
    const summariesSnap = await db.collection('social_chat_summaries')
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

      const progressRef = db.collection('customer_progress').doc(contactId);
      t.update(progressRef, {
        socialUserId: admin.firestore.FieldValue.delete()
      });
    });

    return { success: true };
  } catch (error: any) {
    console.error("Unlink Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Reparses a health log's analysis text to extract structured data.
 */
export async function reparseHealthLogData(params: {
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
            // Chemistry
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
            // CBC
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

        // Force zero for missing fields based on type (skip for bloodtest — keep sparse)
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

        const userLogRef = db.collection('users').doc(socialUserId).collection('health_logs').doc(logId);
        await userLogRef.update({ data });

        if (contactId) {
            const memberLogSnap = await db.collection('customer_progress').doc(contactId).collection('health_logs')
                .where('timestamp', '==', (await userLogRef.get()).data()?.timestamp)
                .limit(1)
                .get();
            
            if (!memberLogSnap.empty) {
                await memberLogSnap.docs[0].ref.update({ data });
            }
        }

        return { success: true };
    } catch (error: any) {
        console.error("Reparse Error:", error);
        return { success: false, error: error.message };
    }
}
