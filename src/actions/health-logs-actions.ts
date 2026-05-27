
'use server';

import { db } from '@/lib/firebase-admin';
import type { HealthLog } from '@/lib/types';

/**
 * Fetches the latest health logs for each category for a specific member.
 * Bypasses client-side security rules by using the Admin SDK.
 */
export async function getLatestHealthLogs(contactId: string): Promise<{ inbody: HealthLog | null, food: HealthLog | null, smartwatch: HealthLog | null }> {
  try {
    const logsRef = db.collection('customer_progress').doc(contactId).collection('health_logs');
    
    const categories = ['inbody', 'food', 'smartwatch'];
    const results: Record<string, HealthLog | null> = { inbody: null, food: null, smartwatch: null };

    for (const cat of categories) {
      const snap = await logsRef
        .where('type', '==', cat)
        .orderBy('timestamp', 'desc')
        .limit(1)
        .get();
      
      if (!snap.empty) {
        const doc = snap.docs[0];
        const data = doc.data();
        results[cat] = {
          id: doc.id,
          type: data.type,
          data: data.data,
          analysis: data.analysis,
          source: data.source,
          platform: data.platform,
          imageUrl: data.imageUrl,
          timestamp: data.timestamp?.toDate()?.toISOString() || new Date().toISOString()
        } as HealthLog;
      }
    }

    return results as { inbody: HealthLog | null, food: HealthLog | null, smartwatch: HealthLog | null };
  } catch (error: any) {
    console.error("Error fetching health logs via Admin SDK:", error);
    return { inbody: null, food: null, smartwatch: null };
  }
}
