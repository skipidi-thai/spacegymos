
'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, getDocs, orderBy, limit, doc, writeBatch } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Power, Zap, Clock, Loader2, XCircle, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Branch, GHLContact, GhlOpportunity, GHLUser } from '@/lib/types';

export default function ConnectUpdatePage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isConnected, setIsConnected] = useState(false);
  const [countdown, setCountdown] = useState(300); // 5 minutes in seconds
  const [logs, setLogs] = useState<string[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);

  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const branchesQuery = useMemoFirebase(() => user ? collection(firestore!, 'branches') : null, [user, firestore]);
  const { data: branches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs(prev => [`[${timestamp}] ${message}`, ...prev]);
  };

  // --- Functions Cloned from Company Dashboard ---
  
  const updateMissingContactsForBranch = async (branch: Branch): Promise<number> => {
      if (!branch.contactsV2ApiKey || !branch.contactsLocationId || !firestore || !user) return 0;
      const keys = { v2Key: branch.contactsV2ApiKey, locId: branch.contactsLocationId };
      const contactsCollectionRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');
      const existingDocsSnap = await getDocs(query(contactsCollectionRef, orderBy('dateAdded', 'desc'), limit(1)));
      const lastContactDate = existingDocsSnap.docs[0]?.data().dateAdded;
  
      let currentMeta: any = null; let hasNextPage = true; const newContactsToSync: GHLContact[] = []; let foundExistingContact = false;
      while (hasNextPage && !foundExistingContact) {
          const url = `/api/ghl/contacts?limit=100${currentMeta?.startAfterId ? `&startAfterId=${currentMeta.startAfterId}&startAfter=${currentMeta.startAfter}` : ''}`;
          const response = await fetch(url, { headers: { 'Accept': 'application/json', 'x-ghl-api-version': 'v2', 'x-ghl-api-key': keys.v2Key, 'x-ghl-location-id': keys.locId } });
          if (response.status === 204) { hasNextPage = false; continue; }
          const data = await response.json(); 
          if (!response.ok) throw new Error(data.message || `Contacts API error for ${branch.name}`);
          const fetchedContacts = data.contacts || [];
          if (fetchedContacts.length > 0) {
              for (const contact of fetchedContacts) {
                  if (lastContactDate && new Date(contact.dateAdded) <= new Date(lastContactDate)) { foundExistingContact = true; break; }
                  newContactsToSync.push(contact);
              }
              currentMeta = data.meta; hasNextPage = !!(currentMeta && currentMeta.startAfterId) && !foundExistingContact;
          } else { hasNextPage = false; }
      }
      if (newContactsToSync.length > 0) {
          const batch = writeBatch(firestore);
          newContactsToSync.forEach(contact => batch.set(doc(contactsCollectionRef, contact.id), JSON.parse(JSON.stringify(contact)), { merge: true }));
          await batch.commit();
      }
      return newContactsToSync.length;
  };

  const updateMissingOpportunitiesForBranch = async (branch: Branch): Promise<number> => {
      if (!branch.opportunitiesV2ApiKey || !branch.opportunitiesLocationId || !firestore || !user) return 0;
      const headers = { 'x-ghl-api-key': branch.opportunitiesV2ApiKey, 'x-ghl-api-version': 'v2', 'x-ghl-location-id': branch.opportunitiesLocationId, 'Accept': 'application/json' };
      const oppsCollectionRef = collection(firestore, 'branches', branch.id, 'ghl_opportunities');
      const existingDocsSnap = await getDocs(query(oppsCollectionRef, orderBy('updatedAt', 'desc'), limit(1)));
      const lastOppDate = existingDocsSnap.docs[0]?.data().updatedAt;
  
      let currentMeta: any = null; let hasNextPage = true; const newOppsToSync: GhlOpportunity[] = []; let foundExistingOpp = false;
      while (hasNextPage && !foundExistingOpp) {
          const url = `/api/ghl/opportunities?limit=100${currentMeta?.startAfterId ? `&startAfterId=${currentMeta.startAfterId}&startAfter=${currentMeta.startAfter}` : ''}`;
          const response = await fetch(url, { headers }); 
          const data = await response.json(); 
          if (!response.ok) throw new Error(data.message || `Opportunities API error for ${branch.name}`);
          const fetchedOpps: GhlOpportunity[] = data.opportunities || [];
          if (fetchedOpps.length > 0) {
              for (const opp of fetchedOpps) {
                  if (lastOppDate && new Date(opp.updatedAt) <= new Date(lastOppDate)) { foundExistingOpp = true; break; }
                  newOppsToSync.push(opp);
              }
              currentMeta = data.meta; hasNextPage = !!(currentMeta && currentMeta.startAfterId) && !foundExistingOpp;
          } else { hasNextPage = false; }
      }
      if (newOppsToSync.length > 0) {
          const batch = writeBatch(firestore);
          newOppsToSync.forEach(opp => batch.set(doc(oppsCollectionRef, opp.id), opp, { merge: true }));
          await batch.commit();
      }
      return newOppsToSync.length;
  };

  const updateMissingUsersForBranch = async (branch: Branch): Promise<number> => {
      if (!branch.usersV2ApiKey || !firestore || !user) return 0;
      const headers = { 'x-ghl-api-key': branch.usersV2ApiKey, 'Accept': 'application/json' };
      const url = `/api/ghl/users${branch.usersLocationId ? `?locationId=${branch.usersLocationId}` : ''}`;
      
      const response = await fetch(url, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || `Failed to fetch users for branch ${branch.name}`);
      const fetchedUsers: GHLUser[] = data.users || [];
      if (fetchedUsers.length === 0) return 0;

      const usersCollectionRef = collection(firestore, 'branches', branch.id, 'ghl_users');
      const existingDocsSnap = await getDocs(usersCollectionRef);
      const firestoreUserIds = new Set(existingDocsSnap.docs.map(d => d.id));
      const newUsers = fetchedUsers.filter(user => !firestoreUserIds.has(user.id));
      
      if (newUsers.length > 0) {
          const batch = writeBatch(firestore);
          newUsers.forEach(user => batch.set(doc(usersCollectionRef, user.id), JSON.parse(JSON.stringify(user)), { merge: true }));
          await batch.commit();
      }
      return newUsers.length;
  };

  // --- Main Update Loop ---

  const handleUpdate = useCallback(async () => {
    if (!branches || branches.length === 0) {
        addLog('❌ Cannot start update: No branches found.');
        return;
    }

    // ✅ Requirement: Clear log AT THE START of a new update cycle
    setLogs([]);
    
    setIsUpdating(true);
    addLog('🚀 Starting system-wide automatic update...');
    
    let totalNewContacts = 0;
    let totalNewOpps = 0;
    let totalNewUsers = 0;

    for (const branch of branches) {
        try {
            addLog(`🔄 Processing ${branch.name}...`);
            const [contactsCount, oppsCount, usersCount] = await Promise.all([
                updateMissingContactsForBranch(branch),
                updateMissingOpportunitiesForBranch(branch),
                updateMissingUsersForBranch(branch),
            ]);

            const parts = [];
            if (contactsCount > 0) parts.push(`Added ${contactsCount} contacts`);
            if (oppsCount > 0) parts.push(`Added ${oppsCount} opps`);
            if (usersCount > 0) parts.push(`Added ${usersCount} users`);

            if (parts.length > 0) {
                addLog(`✅ ${branch.name}: ${parts.join(', ')}.`);
            } else {
                addLog(`👍 ${branch.name}: Already up to date.`);
            }

            totalNewContacts += contactsCount;
            totalNewOpps += oppsCount;
            totalNewUsers += usersCount;

        } catch (error: any) {
            addLog(`🔥 Error updating ${branch.name}: ${error.message}`);
        }
    }

    const finalSummary = [];
    if (totalNewContacts > 0) finalSummary.push(`${totalNewContacts} contacts`);
    if (totalNewOpps > 0) finalSummary.push(`${totalNewOpps} opps`);
    if (totalNewUsers > 0) finalSummary.push(`${totalNewUsers} users`);

    addLog(`🏁 Cycle complete. Total added: ${finalSummary.length > 0 ? finalSummary.join(', ') : 'None'}.`);
    
    setIsUpdating(false);
    setCountdown(300);

    // No more automatic clearing here. Log remains until next handleUpdate is triggered.

  }, [branches, firestore, user]);


  useEffect(() => {
    if (isConnected) {
      handleUpdate();
      
      intervalRef.current = setInterval(() => {
        setCountdown(prev => {
          if (prev <= 1) {
            handleUpdate();
            return 300;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      setCountdown(300);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isConnected, handleUpdate]);
  
  const handleConnect = () => {
      // Clear logs when manually starting a new connection
      setLogs([]);
      addLog(`🔌 Connecting to all branches...`);
      setIsConnected(true);
  };
  
  const handleDisconnect = () => {
      addLog(`🔌 Disconnected. Auto-updates stopped.`);
      // We keep the logs here so the user can see the last status after disconnecting.
      setIsConnected(false);
  };

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6 font-sans">
      <div className="max-w-4xl mx-auto">
        <header className="flex items-center gap-4 mb-8">
            <div className="bg-gradient-to-tr from-emerald-500 to-green-500 p-3.5 rounded-2xl text-white shadow-lg shadow-emerald-100">
                <Zap size={28} />
            </div>
            <div>
                <h1 className="text-3xl font-bold text-slate-800 tracking-tight">Connect Update</h1>
                <p className="text-slate-500 mt-1">Live-sync new data for <span className="font-bold text-primary">All Branches</span> automatically.</p>
            </div>
        </header>

        <Card className="shadow-sm border-slate-200/80 rounded-2xl">
          <CardHeader>
            <div className="flex justify-between items-start">
              <div>
                <CardTitle className="flex items-center gap-2">
                    <Power size={18} /> Company-Wide Connection
                </CardTitle>
                <CardDescription>Start or stop the 5-minute automatic update cycle for all branches.</CardDescription>
              </div>
              <Badge variant={isConnected ? 'default' : 'outline'} className={cn(isConnected ? 'bg-green-100 text-green-800 border-green-200' : 'bg-slate-100 text-slate-600')}>
                {isConnected ? 'Connected' : 'Disconnected'}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="text-center">
            {isLoadingBranches ? (
                <div className="flex justify-center items-center gap-2 text-slate-500 p-8">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <p className="font-medium">Initializing branch connections...</p>
                </div>
            ) : (
                <>
                <div className="mb-6">
                    <p className="text-sm font-medium text-slate-500 mb-2">Next update in:</p>
                    <h2 className="text-6xl font-bold tracking-tighter text-slate-800">{formatTime(countdown)}</h2>
                </div>
                
                {!isConnected ? (
                    <Button onClick={handleConnect} disabled={isUpdating} size="lg" className="w-full md:w-1/2 h-12 text-lg font-bold bg-primary hover:bg-primary/90 rounded-xl">
                        <Zap className="mr-2 h-5 w-5" /> Connect
                    </Button>
                ) : (
                    <Button onClick={handleDisconnect} disabled={isUpdating} size="lg" className="w-full md:w-1/2 h-12 text-lg font-bold" variant="destructive">
                        {isUpdating ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Updating...</> : <><XCircle className="mr-2 h-5 w-5" /> Disconnect</>}
                    </Button>
                )}
                </>
            )}
          </CardContent>
        </Card>

        <div className="mt-8">
            <h3 className="text-lg font-bold text-slate-800 mb-4">Activity Log</h3>
            <Card className="shadow-sm border-slate-200/80 rounded-2xl overflow-hidden">
                <CardContent className="p-0">
                    <div className="h-80 bg-slate-900 text-white font-mono text-sm p-4 overflow-y-auto flex flex-col-reverse">
                        {logs.length > 0 ? logs.map((log, i) => (
                           <div key={i} className="flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 py-1">
                             <ChevronRight size={14} className="mt-1 text-emerald-400 flex-shrink-0" />
                             <p className="flex-grow break-words whitespace-pre-wrap">{log}</p>
                           </div>
                        )) : <p className="text-slate-400">Waiting for connection to start logging...</p>}
                    </div>
                </CardContent>
            </Card>
        </div>

      </div>
    </div>
  );
}
