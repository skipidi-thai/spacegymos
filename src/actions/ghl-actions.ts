
'use server';

import { collection, doc, writeBatch, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase-admin'; // Using Admin SDK for server-side operations
import type { Branch, GHLContact, GhlOpportunity, GHLUser } from '@/lib/types';

// Helper function to fetch data from GHL API with error handling.
async function fetchGHLPage(url: string, accessToken: string) {
    const headers = {
        'Authorization': `Bearer ${accessToken.trim()}`,
        'Version': '2021-07-28',
        'Accept': 'application/json'
    };
    try {
        const response = await fetch(url, { method: 'GET', headers: headers });
        if (!response.ok) {
            const errData = await response.json().catch(() => ({ message: `HTTP Error: ${response.status}` }));
            throw new Error(errData.message || `An unknown error occurred while fetching from GHL API.`);
        }
        return await response.json();
    } catch (error: any) {
        throw new Error(`Failed to fetch from GHL: ${error.message}`);
    }
}

// Generic function to update a specific collection by finding missing items.
async function updateMissingItems(
    branchId: string,
    endpoint: string,
    collectionName: string,
    dataKey: string,
    accessToken: string,
    locationId: string,
) {
    const firestore = db;
    const collectionRef = firestore.collection(`branches/${branchId}/${collectionName}`);
    const snapshot = await collectionRef.select().get();
    const existingIds = new Set(snapshot.docs.map(d => d.id));

    const newItemsToSync: any[] = [];
    let foundExisting = false;
    let nextUrl: string | null = `https://services.leadconnectorhq.com/${endpoint}?locationId=${locationId.trim()}&limit=100`;

    while (nextUrl && !foundExisting) {
        const data = await fetchGHLPage(nextUrl, accessToken);
        const items = data[dataKey] || [];
        if (items.length === 0) break;

        for (const item of items) {
            if (existingIds.has(item.id)) {
                foundExisting = true;
                break;
            }
            newItemsToSync.push(item);
        }
        if (!foundExisting) {
            nextUrl = data.meta?.nextPageUrl;
        }
    }

    if (newItemsToSync.length > 0) {
        const batchSize = 400;
        for (let i = 0; i < newItemsToSync.length; i += batchSize) {
            const batch = firestore.batch();
            const chunk = newItemsToSync.slice(i, i + batchSize);
            chunk.forEach(item => {
                if (item.id) {
                    const docRef = collectionRef.doc(item.id);
                    batch.set(docRef, item, { merge: true });
                }
            });
            await batch.commit();
        }
    }
    
    return newItemsToSync.length;
}

// Exported functions, now correctly defined as async functions.
export async function updateMissingContactsForBranch(branch: Branch) {
    return updateMissingItems(branch.id, 'contacts/', 'ghl_contacts', 'contacts', branch.opportunitiesV2ApiKey!, branch.opportunitiesLocationId!);
}
export async function updateMissingOpportunitiesForBranch(branch: Branch) {
    return updateMissingItems(branch.id, 'opportunities/search', 'ghl_opportunities', 'opportunities', branch.opportunitiesV2ApiKey!, branch.opportunitiesLocationId!);
}
export async function updateMissingUsersForBranch(branch: Branch) {
    return updateMissingItems(branch.id, 'users/', 'ghl_users', 'users', branch.opportunitiesV2ApiKey!, branch.opportunitiesLocationId!);
}
