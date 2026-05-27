'use server';

import { db, admin } from '@/lib/firebase-admin';
import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const SHARED_ADMIN_ID = "system_admin";

export async function sendSocialReply(params: {
  userId: string; // The SpaceGym Admin UID (who performs the action)
  socialUserId: string; // line_... or facebook_...
  platform: 'line' | 'facebook';
  content: string;
}) {
  const { userId, socialUserId, platform, content } = params;

  try {
    // 1. Get Admin Name for display
    const userDoc = await db.collection('employees').doc(userId).get();
    let adminName = "Admin"; // Default name
    if (userDoc.exists) {
        const userData = userDoc.data();
        const fullName = `${userData?.firstName || ''} ${userData?.lastName || ''}`.trim();
        if (fullName) {
            adminName = fullName;
        }
    }

    const settingsSnap = await db.collection('settings').doc('social_chatbot_config').get();
    const globalSettings = settingsSnap.exists ? settingsSnap.data() : null;

    if (platform === 'line') {
      const lineToken = globalSettings?.socialChatbot?.lineToken;
      if (!lineToken) throw new Error("Missing Global LINE Token. Please ask Superadmin to configure.");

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
        throw new Error(err.message || "Failed to send to LINE");
      }

    } else if (platform === 'facebook') {
      const fbToken = globalSettings?.socialChatbot?.fbToken;
      if (!fbToken) throw new Error("Missing Global Facebook Token. Please ask Superadmin to configure.");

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
        throw new Error(err.message || "Failed to send to Facebook");
      }
    }

    // Save message to SHARED_ADMIN_ID path so all users can see it
    const historyRef = db.collection('users').doc(socialUserId).collection('chatHistories').doc(SHARED_ADMIN_ID);
    const summaryRef = db.collection('social_chat_summaries').doc(`${SHARED_ADMIN_ID}_${socialUserId}`);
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
        content: content, 
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        type: 'text',
        isManual: true,
        repliedBy: userId,
        senderName: adminName // Store actual login user name
      });
    });

    return { success: true };
  } catch (error: any) {
    console.error("Send Reply Error:", error);
    return { success: false, error: error.message };
  }
}
