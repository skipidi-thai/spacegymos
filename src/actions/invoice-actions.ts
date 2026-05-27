
'use server';

import { db } from '@/lib/firebase-admin';
import type { GHLInvoice } from '@/lib/types';

/**
 * Fetches all invoices for a specific member in a branch.
 * Bypasses client-side security rules by using the Admin SDK.
 */
export async function getMemberInvoices(branchId: string, contactId: string): Promise<GHLInvoice[]> {
  try {
    if (!branchId || !contactId) return [];

    const snapshot = await db.collection('branches')
      .doc(branchId)
      .collection('ghl_invoices')
      .where('contactDetails.id', '==', contactId)
      .get();
    
    if (snapshot.empty) return [];

    const invoices = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        // Ensure total is a number for the client
        total: parseFloat(data.total as any) || 0,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt
      } as GHLInvoice;
    });

    // Sort by createdAt descending in memory
    return invoices.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

  } catch (error: any) {
    console.error("Error fetching member invoices via Admin SDK:", error);
    return [];
  }
}
