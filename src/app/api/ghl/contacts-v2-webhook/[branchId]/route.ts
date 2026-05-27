import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase-admin';

export async function POST(req: Request, context: any) {
    try {
        const branchId = context.params.branchId;
        if (!branchId) {
            return NextResponse.json({ error: 'Branch ID is required' }, { status: 400 });
        }

        // 1. Validate branch and webhook status
        const branchDoc = await db.collection('branches').doc(branchId).get();
        const branchData = branchDoc.data();
        
        if (!branchDoc.exists) {
             return NextResponse.json({ error: 'Branch not found' }, { status: 404 });
        }

        // เช็คว่า webhook ของฝั่งใดฝั่งหนึ่งเปิดอยู่ ก็ให้ทำงานต่อ
        const isV2Connected = branchData?.ghlContactsV2WebhookConnected;
        const isV1Connected = branchData?.ghlContactsWebhookConnected;

        if (!isV2Connected && !isV1Connected) {
             return NextResponse.json({ 
                 error: 'Contacts Webhooks are currently disconnected for this branch.' 
             }, { status: 403 });
        }

        // 2. Parse incoming JSON payload
        let payload;
        try {
            payload = await req.json();
        } catch (e) {
            return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
        }

        // 3. Extract contact data from various possible payload structures
        let contactData = payload.contact || payload.data?.contact || payload;

        // 4. Determine the contact ID
        const contactId = contactData.id || contactData.contact_id;
        
        if (!contactId) {
             console.warn('Webhook payload missing Contact ID:', payload);
             return NextResponse.json({ error: 'Missing contact ID in payload' }, { status: 400 });
        }

        // 5. Prepare and normalize the data for Firestore
        const now = new Date().toISOString();
        
        // Create a mutable copy of the contact data
        const updateData: { [key: string]: any } = { ...contactData };

        // --- START OF ROBUST FIXES ---

        // A. Handle dateAdded: Preserve existing or use incoming (DO NOT overwrite on update unless empty)
        // **CRITICAL FIX:** If this is an update, we should NOT trust the dateAdded in the webhook 
        // if it's different from what we already have, OR if it looks like "now"
        const incomingDate = updateData.dateAdded || updateData.date_added;
        
        // Let's remove dateAdded from the updateData for now, 
        // and we will handle it carefully below during the batch operation.
        delete updateData.dateAdded;
        delete updateData.date_added;
        delete updateData.createdAt;

        // B. Handle locationId: Always prioritize the system's value from branch data
        const locationIdToUse = branchData.contactsLocationId || updateData.locationId || updateData.location_id || '';
        updateData.locationId = locationIdToUse;
        delete updateData.location_id; // Clean up snake_case field

        // C. Normalize other core fields
        updateData.id = contactId;
        updateData.firstName = updateData.firstName || updateData.first_name || '';
        delete updateData.first_name;
        updateData.lastName = updateData.lastName || updateData.last_name || '';
        delete updateData.last_name;

        // D. Normalize tags to ensure it's always an array
        let normalizedTags: string[] = [];
        if (Array.isArray(updateData.tags)) {
            normalizedTags = updateData.tags;
        } else if (typeof updateData.tags === 'string' && updateData.tags.length > 0) {
            normalizedTags = updateData.tags.split(',').map((t: string) => t.trim()).filter(Boolean);
        }
        updateData.tags = normalizedTags;

        // E. Add system metadata
        updateData.dateUpdated = payload.dateUpdated || payload.date_updated || updateData.dateUpdated || updateData.date_updated || now; 
        updateData.lastWebhookSyncAt = now;
        updateData._syncSource = 'ghl_workflow_webhook';
        
        // --- END OF FIXES ---

        const batch = db.batch();

        // 6. Save the cleaned and normalized data to Firestore

        // Helper function to update contact while preserving dateAdded
        const updateContactInCollection = async (collectionPath: string) => {
            const docRef = db.collection('branches').doc(branchId).collection(collectionPath).doc(contactId);
            const existingDoc = await docRef.get();
            
            const finalData = { ...updateData };
            
            if (!existingDoc.exists) {
                // If new contact, set dateAdded from incoming or now
                finalData.dateAdded = incomingDate || now;
            } else {
                // If existing, DO NOT include dateAdded in the update to preserve it
                // (Already deleted from updateData above)
            }
            
            batch.set(docRef, finalData, { merge: true });
        };

        // อัปเดตไปยัง ghl_contacts_v2 (ถ้าเปิดรับข้อมูล)
        if (isV2Connected) {
            await updateContactInCollection('ghl_contacts_v2');
        }

        // อัปเดตไปยัง ghl_contacts (ถ้าเปิดรับข้อมูล)
        if (isV1Connected) {
            await updateContactInCollection('ghl_contacts');
        }
        
        await batch.commit();

        // 7. Log the successful webhook event for debugging
        await db
             .collection('logs')
             .doc('ghl_webhooks')
             .collection(branchId)
             .add({
                 logType: 'v2_contact_sync',
                 receivedAt: now,
                 contactId: contactId,
                 status: 'success',
                 syncedTo: {
                    v1: isV1Connected,
                    v2: isV2Connected
                 },
                 finalData: updateData,
                 rawPayload: payload 
             });

        // 8. AUTOMATIC OPPORTUNITY CREATION (If missing)
        try {
            // Check if opportunity already exists for this contact in Firestore
            const oppsSnapshot = await db.collection('branches').doc(branchId).collection('ghl_opportunities')
                                        .where('contactId', '==', contactId).limit(1).get();
            
            if (oppsSnapshot.empty) {
                console.log(`No opportunity found for contact ${contactId}. Attempting auto-creation...`);
                
                const apiKey = branchData?.contactsV2ApiKey || branchData?.contactsApiKey;
                
                if (apiKey && locationIdToUse) {
                    // Fetch Pipelines from GHL V2 API
                    const pipeRes = await fetch(`https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${locationIdToUse}`, {
                        headers: {
                            'Authorization': `Bearer ${apiKey}`,
                            'Version': '2021-07-28',
                            'Accept': 'application/json'
                        }
                    });

                    if (pipeRes.ok) {
                        const pipeData = await pipeRes.json();
                        const pipelines = pipeData.pipelines || [];
                        
                        // Find Target Pipeline
                        const targetPipeline = pipelines.find((p: any) => {
                            const n = (p.name || '').toLowerCase().trim();
                            return n === 'new opportunitie' || n === 'new opportunities' || n === 'new opportunity';
                        }) || pipelines[0]; // Fallback to first pipeline

                        if (targetPipeline) {
                            // Find Target Stage
                            const targetStage = targetPipeline.stages?.find((s: any) => {
                                const sn = (s.name || '').toLowerCase().trim();
                                return sn === 'new lead';
                            }) || targetPipeline.stages?.[0]; // Fallback to first stage

                            if (targetStage) {
                                const oppPayload = {
                                    pipelineId: targetPipeline.id,
                                    locationId: locationIdToUse,
                                    name: `${updateData.firstName} ${updateData.lastName}`.trim() || 'New Opportunity',
                                    pipelineStageId: targetStage.id,
                                    status: 'open',
                                    contactId: contactId,
                                    monetaryValue: 0,
                                    source: 'SpaceGym OS Webhook (Auto)'
                                };

                                // Create Opportunity in GHL
                                const oppRes = await fetch('https://services.leadconnectorhq.com/opportunities/', {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${apiKey}`,
                                        'Version': '2021-07-28',
                                        'Content-Type': 'application/json',
                                        'Accept': 'application/json'
                                    },
                                    body: JSON.stringify(oppPayload)
                                });

                                if (oppRes.ok) {
                                    const oppData = await oppRes.json();
                                    const finalOpp = oppData.opportunity || oppData;
                                    
                                    // Save new Opportunity to Firestore
                                    await db.collection('branches').doc(branchId).collection('ghl_opportunities').doc(finalOpp.id).set({
                                        ...finalOpp,
                                        ...oppPayload,
                                        updatedAt: new Date().toISOString()
                                    }, { merge: true });
                                    
                                    console.log(`Successfully auto-created opportunity ${finalOpp.id} for contact ${contactId}`);
                                } else {
                                     console.error(`GHL Opp Create Failed: ${oppRes.status} ${oppRes.statusText}`);
                                }
                            }
                        }
                    } else {
                         console.error(`Failed to fetch pipelines: ${pipeRes.status} ${pipeRes.statusText}`);
                    }
                } else {
                    console.log("Missing API Key or Location ID for auto-opportunity creation.");
                }
            } else {
                 console.log(`Opportunity already exists for contact ${contactId}. Skipping auto-creation.`);
            }
        } catch (oppError) {
             console.error("Webhook Auto Opportunity Creation Failed:", oppError);
        }

        return NextResponse.json({ 
            success: true, 
            message: `Contact ${contactId} synced successfully` 
        }, { status: 200 });

    } catch (error: any) {
        console.error('Contacts V2 Webhook Error:', error.message, { stack: error.stack });
        const branchId = context?.params?.branchId || 'unknown';
        
        let errorPayload: any;
        try {
            // Re-reading the body might fail, but it's worth a try for logging
            const rawBody = await req.text();
            errorPayload = JSON.parse(rawBody);
        } catch {
            errorPayload = 'Could not parse request body for error logging.';
        }

        // Log the error
        await db
             .collection('logs')
             .doc('ghl_webhooks')
             .collection(branchId)
             .add({
                 logType: 'v2_contact_sync_error',
                 receivedAt: new Date().toISOString(),
                 status: 'error',
                 error: error.message,
                 payload: errorPayload
             });

        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
