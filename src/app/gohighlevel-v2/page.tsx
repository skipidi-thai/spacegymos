'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
    Users, Search, RefreshCw, AlertCircle, Phone, Mail, Tag, Settings, Database, Loader2, Info, ArrowDownCircle, Download, Save, ClipboardList, StickyNote, FileJson, Building, Activity, Plug, Unplug, Power, PowerOff,
    ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Calendar as CalendarIcon, X, Copy, Check, Plus, Edit, Trash2, ArrowUpDown, ArrowUp, ArrowDown
} from 'lucide-react';
import Link from 'next/link';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, setDoc, getDoc, updateDoc, writeBatch, collection, query, orderBy, deleteDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import type { Branch, Role, UserProfile, GHLContact, GHLUser, GhlOpportunity } from '@/lib/types';
import { format, startOfWeek, endOfWeek, subWeeks, startOfMonth, endOfMonth, subMonths } from "date-fns"
import type { DateRange } from "react-day-picker"
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { CreateContactDialog } from '@/components/contacts/create-contact-dialog';
import { EditContactDialog } from '@/components/contacts/edit-contact-dialog';
import { TaskManagementDialog } from '@/components/shared/task-management-dialog';
import { NoteManagementDialog } from '@/components/shared/note-management-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface GHLMeta {
    startAfterId?: string;
    startAfter?: string;
}

const GoHighLevelPageV2 = () => {
  const searchParams = useSearchParams();
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const branchId = searchParams.get('branchId');

  const [apiType, setApiType] = useState<'v1' | 'v2'>('v1');
  const [contactsV1ApiKey, setContactsV1ApiKey] = useState('');
  const [contactsV2ApiKey, setContactsV2ApiKey] = useState('');
  const [contactsLocationId, setContactsLocationId] = useState('');

  const [fetchedGhlContacts, setFetchedGhlContacts] = useState<GHLContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showConfig, setShowConfig] = useState(!branchId);
  const [progress, setProgress] = useState(0);
  const [isTogglingConnection, setIsTogglingConnection] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  
  useEffect(() => {
    if (typeof window !== 'undefined' && branchId) {
        setWebhookUrl(`${window.location.origin}/api/ghl/contacts-v2-webhook/${branchId}`);
    }
  }, [branchId]);
  
    const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [nextPageMeta, setNextPageMeta] = useState<GHLMeta | null>(null);
  const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);
  const [selectedContactForJson, setSelectedContactForJson] = useState<GHLContact | null>(null);
  const [date, setDate] = useState<DateRange | undefined>();

  const [sortConfig, setSortConfig] = useState<{ key: 'name' | 'dateAdded'; direction: 'asc' | 'desc' }>({
    key: 'dateAdded',
    direction: 'desc'
  });

  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [contactToEdit, setContactToEdit] = useState<GHLContact | null>(null);

  const [isTasksPopupOpen, setIsTasksPopupOpen] = useState(false);
  const [isNotesPopupOpen, setIsNotesPopupOpen] = useState(false);
  const [selectedContactForPopup, setSelectedContactForPopup] = useState<{id: string, name: string, phone?: string, email?: string} | null>(null);

  const branchQuery = useMemoFirebase(() => (
    (firestore && branchId) ? doc(firestore, 'branches', branchId) : null
  ), [firestore, branchId]);

  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const isWebhookConnected = branch?.ghlContactsV2WebhookConnected === true;

  const contactsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_contacts_v2'), orderBy('dateAdded', 'desc'));
  }, [firestore, branchId]);

  const { data: allContactsFromFirestore, isLoading: isFirestoreLoading } = useCollection<GHLContact>(contactsQuery);

  const opportunitiesQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return collection(firestore, 'branches', branchId, 'ghl_opportunities');
  }, [firestore, branchId]);
  const { data: opportunities } = useCollection<GhlOpportunity>(opportunitiesQuery);

  const contactToOppMap = useMemo(() => {
    const map = new Map<string, string>();
    opportunities?.forEach(opp => {
      const cId = opp.contact?.id || (opp as any).contactId;
      if (cId) map.set(cId, opp.id);
    });
    return map;
  }, [opportunities]);

  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
  }, [firestore, branchId, user]);
  const { data: ghlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const canManage = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
        const permissions = JSON.parse(userRole.permissions);
        return !!permissions.manage_ghl_contacts_data;
    } catch (e) {
        console.error("Error parsing permissions", e);
        return false;
    }
  }, [user, userProfile, roles]);

  const usersLookupMap = useMemo(() => {
    const map = new Map<string, string>();
    ghlUsers?.forEach(u => map.set(u.id, u.name));
    return map;
  }, [ghlUsers]);

  useEffect(() => {
    setFetchedGhlContacts([]);
    setShowConfig(!branchId);
    setError(null);
    setSearchTerm('');
    setPagination({ pageIndex: 0, pageSize: 10 });
    setDate(undefined);
    
    if (isUserLoading || !branchId) return;

    if (!isBranchLoading && branch) {
        setContactsV1ApiKey(branch.contactsApiKey || '');
        setContactsV2ApiKey(branch.contactsV2ApiKey || '');
        setContactsLocationId(branch.contactsLocationId || '');
        if (branch.contactsV2ApiKey && branch.contactsLocationId) {
            setApiType('v2');
        } else {
            setApiType('v1');
        }
    }
  }, [isUserLoading, branchId, branch, isBranchLoading]);


  const fetchPage = useCallback(async (
    currentApiType: 'v1' | 'v2',
    keys: { v1Key?: string, v2Key?: string, locId?: string },
    meta?: GHLMeta | null
  ) => {
    const limit = 100;
    let url = `/api/ghl/contacts?limit=${limit}`;
    if (meta?.startAfterId) {
        url += `&startAfterId=${meta.startAfterId}&startAfter=${meta.startAfter}`;
    }
    
    const headers: HeadersInit = {
        'Accept': 'application/json',
        'x-ghl-api-version': currentApiType,
    };

    if (currentApiType === 'v2') {
        if (!keys.v2Key || !keys.locId) throw new Error('API v2 Key and Location ID are required.');
        headers['x-ghl-api-key'] = keys.v2Key;
        headers['x-ghl-location-id'] = keys.locId;
    } else {
        if (!keys.v1Key) throw new Error('API v1 Key is required.');
        headers['x-ghl-api-key'] = keys.v1Key;
    }

    const response = await fetch(url, { method: 'GET', headers: headers });
    
    if (response.status === 204) {
      return { contacts: [], meta: {} };
    }

    try {
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.message || `Error ${response.status}`);
        }
        return data;
    } catch (e: any) {
        console.error("Failed to parse JSON response:", e);
        const errorText = await response.text().catch(() => "Could not read error response body.");
        throw new Error(errorText || `An unknown error occurred (Status: ${response.status})`);
    }
  }, []);

  
  const handleToggleWebhookConnection = async () => {
      if (!firestore || !branchId) return;
      
      setIsTogglingConnection(true);
      const newState = !isWebhookConnected;
      
      try {
          await updateDoc(doc(firestore, 'branches', branchId), {
              ghlContactsV2WebhookConnected: newState
          });
          
          toast({ 
              title: newState ? "Webhook Connected" : "Webhook Disconnected", 
              description: newState 
                  ? "Contacts will be updated automatically via webhook."
                  : "Webhook updates are now paused.",
              variant: newState ? "default" : "destructive"
          });
      } catch (error: any) {
          toast({ variant: "destructive", title: "Action Failed", description: error.message });
      } finally {
          setIsTogglingConnection(false);
      }
  };


  const handleSaveKeys = async () => {
    if (isUserLoading || !firestore || !user || !branchId) {
      toast({ variant: 'destructive', title: 'Cannot save', description: 'User or branch not ready.' });
      return;
    }

    setSaving(true);
    setError(null);

    let dataToSave: Partial<Branch> = {};

    if (apiType === 'v1') {
        if (!contactsV1ApiKey.trim()) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Location API Key (v1) is required.'});
            setSaving(false);
            return;
        }
        dataToSave = { 
            contactsApiKey: contactsV1ApiKey.trim(),
            contactsV2ApiKey: '',
            contactsLocationId: '',
        };
    } else { // apiType is 'v2'
        if (!contactsV2ApiKey.trim() || !contactsLocationId.trim()) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Agency API Key (v2) and Location ID are required.'});
            setSaving(false);
            return;
        }
        dataToSave = { 
            contactsApiKey: '',
            contactsV2ApiKey: contactsV2ApiKey.trim(),
            contactsLocationId: contactsLocationId.trim(),
        };
    }
    
    try {
        const branchDocRef = doc(firestore, 'branches', branchId);
        await updateDoc(branchDocRef, dataToSave);
        toast({
            title: `API Settings Saved for ${branch?.name}`,
            description: `Successfully saved ${apiType === 'v1' ? 'v1' : 'v2'} credentials.`,
        });
        setShowConfig(false);
    } catch (e: any) {
        console.error("Save Key Error:", e);
        setError('ไม่สามารถบันทึก API Key ได้: ' + e.message);
        toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: 'ไม่สามารถบันทึก API Key ได้' });
    } finally {
        setSaving(false);
    }
  }

  const getKeys = () => {
    return { 
        v1Key: contactsV1ApiKey.trim(), 
        v2Key: contactsV2ApiKey.trim(), 
        locId: contactsLocationId.trim() 
    };
  }

  const performFetch = async (fetcher: (keys: ReturnType<typeof getKeys>, meta: GHLMeta | null) => Promise<any>, isLoadMore = false) => {
    try {
        const keys = getKeys();
        if (apiType === 'v1' && !keys.v1Key) throw new Error('API Key (v1) is required.');
        if (apiType === 'v2' && (!keys.v2Key || !keys.locId)) throw new Error('API Key (v2) and Location ID are required.');

        setLoading(true);
        setError(null);
        if (!isLoadMore) {
            setFetchedGhlContacts([]);
        }
        const data = await fetcher(keys, isLoadMore ? nextPageMeta : null);

        if (data.contacts && Array.isArray(data.contacts)) {
            setFetchedGhlContacts(prev => {
                const existingIds = new Set(prev.map(c => c.id));
                const newUniqueContacts = data.contacts.filter((c: GHLContact) => !existingIds.has(c.id));
                return isLoadMore ? [...prev, ...newUniqueContacts] : newUniqueContacts;
            });

            if (data.meta && data.meta.startAfterId) {
                setNextPageMeta(data.meta);
            } else {
                setNextPageMeta(null);
            }
            if (!isLoadMore && data.contacts.length > 0) setShowConfig(false);
        } else {
            if (!isLoadMore) setFetchedGhlContacts([]);
            setNextPageMeta(null);
        }

    } catch (err: any) {
        console.error("Fetch Error:", err);
        setError(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ ลองตรวจสอบ Console Log');
    } finally {
        setLoading(false);
    }
  };

  const fetchContacts = (isLoadMore = false) => {
      performFetch((keys, meta) => fetchPage(apiType, keys, meta), isLoadMore);
  };
  
  const fetchAllContacts = useCallback(async () => {
    try {
        const keys = getKeys();
        if (apiType === 'v1' && !keys.v1Key) throw new Error('API Key (v1) is required.');
        if (apiType === 'v2' && (!keys.v2Key || !keys.locId)) throw new Error('API Key (v2) and Location ID are required.');

        setLoading(true);
        setError(null);
        setFetchedGhlContacts([]);
        setProgress(0);

        let currentMeta: GHLMeta | null = null;
        let hasNextPage = true;
        const allFetched: GHLContact[] = [];
        const fetchedIds = new Set<string>();

        while (hasNextPage) {
            const data = await fetchPage(apiType, keys, currentMeta);
            
            if (data.contacts && Array.isArray(data.contacts) && data.contacts.length > 0) {
            const newContacts = data.contacts.filter((c: GHLContact) => !fetchedIds.has(c.id));
            newContacts.forEach(c => fetchedIds.add(c.id));
            allFetched.push(...newContacts);

            setFetchedGhlContacts([...allFetched]);
            setProgress(p => Math.min(99, p + 5)); 

            if (data.meta && data.meta.startAfterId) {
                currentMeta = data.meta;
            } else {
                hasNextPage = false;
            }
            } else {
            hasNextPage = false;
            }
        }
        setProgress(100);
        setShowConfig(false);
        setNextPageMeta(null); 
    } catch (err: any) {
      console.error("Fetch All Error:", err);
      setError(err.message || 'เกิดข้อผิดพลาดระหว่างการดึงข้อมูลทั้งหมด');
      setProgress(0);
    } finally {
      setLoading(false);
    }
  }, [apiType, contactsV1ApiKey, contactsV2ApiKey, contactsLocationId, fetchPage]);

    const handleSyncToFirestore = async () => {
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected', description: 'Please select a branch to sync contacts.' });
            return;
        }
        if (fetchedGhlContacts.length === 0) {
            toast({ variant: 'destructive', title: 'No Contacts to Sync', description: 'Please fetch contacts from GHL first.' });
            return;
        }
        setSyncing(true);
        const contactsCollectionRef = collection(firestore, 'branches', branchId, 'ghl_contacts_v2');
        try {
            const BATCH_SIZE = 400;
            const totalContacts = fetchedGhlContacts.length;
            let contactsProcessed = 0;

            for (let i = 0; i < totalContacts; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = fetchedGhlContacts.slice(i, i + BATCH_SIZE);
                
                chunk.forEach(contact => {
                    const docRef = doc(contactsCollectionRef, contact.id);
                    const cleanContact = JSON.parse(JSON.stringify(contact));
                    batch.set(docRef, cleanContact, { merge: true });
                });

                await batch.commit();
                contactsProcessed += chunk.length;
                toast({
                    title: 'Syncing in progress...',
                    description: `${contactsProcessed} of ${totalContacts} contacts synced for ${branch?.name}.`,
                });
            }

            toast({ title: 'Sync Successful', description: `${totalContacts} contacts synced to the subcollection for ${branch?.name}.` });
            setFetchedGhlContacts([]);
        } catch (error: any) {
            toast({ 
                variant: 'destructive', 
                title: 'Sync Failed', 
                description: error.message,
                duration: 9000,
            });
        } finally {
            setSyncing(false);
        }
    };
    
    const handleUpdateMissingContacts = useCallback(async () => {
        try {
            const keys = getKeys();
            if (apiType === 'v1' && !keys.v1Key) throw new Error('API Key (v1) is required.');
            if (apiType === 'v2' && (!keys.v2Key || !keys.locId)) throw new Error('API Key (v2) and Location ID are required.');
            if (!firestore || !branchId) {
                toast({ variant: 'destructive', title: 'Branch Not Selected', description: 'Please select a branch before updating.' });
                return;
            }
            if (isFirestoreLoading) {
                toast({ variant: 'destructive', title: 'Still Loading', description: 'Please wait for initial data to load.' });
                return;
            }

            setLoading(true);
            setError(null);
            setProgress(0);
            toast({ title: `Checking for new contacts for ${branch?.name}...` });

            const firestoreContactIds = new Set((allContactsFromFirestore || []).map(c => c.id));
            let currentMeta: GHLMeta | null = null;
            let hasNextPage = true;
            const newContactsToSync: GHLContact[] = [];
            let foundExistingContact = false;

            while (hasNextPage && !foundExistingContact) {
                const data = await fetchPage(apiType, keys, currentMeta);
                
                if (data.contacts && Array.isArray(data.contacts) && data.contacts.length > 0) {
                    for (const contact of data.contacts) {
                        if (firestoreContactIds.has(contact.id)) {
                            foundExistingContact = true;
                            break; 
                        } else {
                            newContactsToSync.push(contact);
                        }
                    }

                    if (data.meta && data.meta.startAfterId && !foundExistingContact) {
                        currentMeta = data.meta;
                    } else {
                        hasNextPage = false;
                    }
                } else {
                    hasNextPage = false;
                }
            }

            if (newContactsToSync.length > 0) {
                toast({
                    title: `Found ${newContactsToSync.length} new contacts.`,
                    description: 'Syncing new contacts to Firestore...',
                });
                setSyncing(true);
                
                const contactsCollectionRef = collection(firestore, 'branches', branchId, 'ghl_contacts_v2');
                const BATCH_SIZE = 400;
                const totalContacts = newContactsToSync.length;
                let contactsProcessed = 0;
        
                for (let i = 0; i < totalContacts; i += BATCH_SIZE) {
                    const batch = writeBatch(firestore);
                    const chunk = newContactsToSync.slice(i, i + BATCH_SIZE);
                    
                    chunk.forEach(contact => {
                        const docRef = doc(contactsCollectionRef, contact.id);
                        const cleanContact = JSON.parse(JSON.stringify(contact));
                        batch.set(docRef, cleanContact, { merge: true });
                    });
        
                    await batch.commit();
                    contactsProcessed += chunk.length;
                    toast({
                        title: 'Syncing in progress...',
                        description: `${contactsProcessed} of ${totalContacts} new contacts synced.`,
                    });
                }

                toast({
                    title: 'Update Complete!',
                    description: `${totalContacts} new contacts have been added to Firestore for ${branch?.name}.`,
                });

            } else {
                toast({
                    title: 'Data is Up-to-Date',
                    description: `No new contacts found for ${branch?.name}.`,
                });
            }

        } catch (err: any) {
            setError(err.message || 'An error occurred while checking for updates.');
            toast({
                variant: 'destructive',
                title: 'Update Failed',
                description: err.message,
            });
        } finally {
            setLoading(false);
            setSyncing(false);
            setProgress(0);
        }
    }, [apiType, contactsV1ApiKey, contactsV2ApiKey, contactsLocationId, fetchPage, allContactsFromFirestore, firestore, branchId, branch, isFirestoreLoading]);

  const handleDeleteFirestoreOnly = async (contactId: string) => {
    if (!firestore || !branchId) return;
    if (!window.confirm("คุณแน่ใจหรือไม่ว่าต้องการลบ Contact นี้ออกจาก Firestore เท่านั้น? (ข้อมูลใน GHL จะไม่หาย)")) return;
    
    setDeletingId(contactId);
    try {
        const docRef = doc(firestore, 'branches', branchId, 'ghl_contacts_v2', contactId);
        await deleteDoc(docRef);
        toast({
            title: 'Deleted from Storage',
            description: 'The contact has been removed from Firestore only.',
        });
    } catch (error: any) {
        toast({
            variant: 'destructive',
            title: 'Delete Failed',
            description: error.message,
        });
    } finally {
        setDeletingId(null);
    }
  };

  const handleDeleteFull = async (contactId: string) => {
    if (!firestore || !branchId || !branch) return;
    
    const apiKey = getActiveApiKey();
    if (!apiKey) {
        toast({ variant: 'destructive', title: 'API Key Missing', description: 'Please configure API credentials to delete from GHL.' });
        return;
    }

    if (!window.confirm("⚠️ คำเตือน: คุณแน่ใจหรือไม่ว่าต้องการลบ Contact นี้? การดำเนินการนี้จะลบข้อมูลทั้งใน GoHighLevel และระบบของเราอย่างถาวร!")) return;

    setDeletingId(contactId);
    try {
        // Step 1: Delete from GoHighLevel
        toast({ title: 'Step 1/2: Deleting from GoHighLevel...' });
        const response = await fetch(`/api/ghl/contacts?contactId=${contactId}`, {
            method: 'DELETE',
            headers: {
                'Accept': 'application/json',
                'x-ghl-api-key': apiKey,
                'x-ghl-api-version': apiType
            }
        });

        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.message || `GHL API Error: ${response.status}`);
        }

        // Step 2: Delete from Firestore
        toast({ title: 'Step 2/2: Removing from internal storage...' });
        const docRef = doc(firestore, 'branches', branchId, 'ghl_contacts_v2', contactId);
        await deleteDoc(docRef);

        toast({
            title: 'Contact Deleted Permanently',
            description: 'The contact has been removed from both GHL and Firestore.',
            className: 'bg-green-100 text-green-800'
        });
    } catch (error: any) {
        console.error("Delete Full Error:", error);
        toast({
            variant: 'destructive',
            title: 'Full Delete Failed',
            description: error.message,
        });
    } finally {
        setDeletingId(null);
    }
  };

  const handleSort = (key: 'name' | 'dateAdded') => {
    setSortConfig(prev => ({
        key,
        direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const displayedContacts = useMemo(() =>
    (allContactsFromFirestore && allContactsFromFirestore.length > 0) ? allContactsFromFirestore : fetchedGhlContacts
  , [fetchedGhlContacts, allContactsFromFirestore]);


  const filteredContacts = useMemo(() => {
    let result = displayedContacts.filter(contact => {
        // Search term filter
        const searchLower = searchTerm.toLowerCase();
        const firstName = (contact.firstName || '').toLowerCase();
        const lastName = (contact.lastName || '').toLowerCase();
        const email = (contact.email || '').toLowerCase();
        const phone = (contact.phone || '').toLowerCase();
        const contactId = (contact.id || '').toLowerCase();
        
        const matchesSearch = !searchTerm || 
            firstName.includes(searchLower) || 
            lastName.includes(searchLower) || 
            email.includes(searchLower) || 
            phone.includes(searchLower) || 
            contactId.includes(searchLower);

        // Date filter
        let matchesDate = true;
        if (date?.from) {
            if (!contact.dateAdded) {
                matchesDate = false;
            } else {
                const contactDate = new Date(contact.dateAdded);
                const fromDate = date.from;
                const toDate = date.to ? new Date(date.to) : new Date(date.from);
                if (date.to) {
                    toDate.setHours(23, 59, 59, 999);
                }
                matchesDate = contactDate >= fromDate && contactDate <= toDate;
            }
        }
        
        return matchesSearch && matchesDate;
    });

    // Apply Sorting
    result.sort((a, b) => {
        let comparison = 0;
        if (sortConfig.key === 'name') {
            const nameA = `${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
            const nameB = `${b.firstName || ''} ${b.lastName || ''}`.toLowerCase();
            comparison = nameA.localeCompare(nameB);
        } else if (sortConfig.key === 'dateAdded') {
            const dateA = new Date(a.dateAdded || 0).getTime();
            const dateB = new Date(b.dateAdded || 0).getTime();
            comparison = dateA - dateB;
        }
        return sortConfig.direction === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [displayedContacts, searchTerm, date, sortConfig]);

  useEffect(() => {
    setPagination(prev => ({...prev, pageIndex: 0}));
  }, [searchTerm, displayedContacts, branchId, date, sortConfig]);

  const pageCount = Math.ceil(filteredContacts.length / pagination.pageSize) || 1;

  const paginatedContacts = useMemo(() => {
    return filteredContacts.slice(
      pagination.pageIndex * pagination.pageSize,
      (pagination.pageIndex + 1) * pagination.pageSize
    );
  }, [filteredContacts, pagination]);
  
  const handleCopy = async (text: string) => {
    try {
        if (navigator?.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            toast({ title: 'Copied to clipboard!', description: `Value: ${text}` });
        } else {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.top = "0";
            textArea.style.left = "0";
            textArea.style.position = "fixed";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            try {
              const successful = document.execCommand('copy');
              if (successful) {
                  toast({ title: 'Copied to clipboard!', description: `Value: ${text}` });
              } else {
                  toast({ variant: 'destructive', title: 'Copy Failed', description: 'Could not copy to clipboard.' });
              }
            } catch (err) {
              console.error('Fallback: Oops, unable to copy', err);
              toast({ variant: 'destructive', title: 'Copy Failed', description: 'Your browser blocked copying to clipboard.' });
            }
            document.body.removeChild(textArea);
        }
    } catch (err) {
      console.error('Failed to copy: ', err);
      toast({ variant: 'destructive', title: 'Copy Failed', description: 'Your browser blocked copying to clipboard.' });
    }
  };

  const getActiveApiKey = () => {
    return apiType === 'v2' ? branch?.contactsV2ApiKey || '' : branch?.contactsApiKey || '';
  };
  
  const getActiveLocationId = () => {
    return branch?.contactsLocationId || '';
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-800 text-left">
      
      <header className="bg-white shadow-sm sticky top-0 z-10 border-b">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col md:flex-row justify-between items-center gap-4 text-left">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 p-2 rounded-lg text-white">
              <Users size={24} />
            </div>
            <h1 className="text-xl font-bold text-gray-900 text-left uppercase tracking-tight">GHL Contact Viewer v.2</h1>
          </div>

          <div className="flex w-full md:w-auto items-center gap-2">
            <CustomDateRangePicker date={date} onDateChange={setDate} disabled={!branchId} align="end" />
            <div className="relative flex-grow md:flex-grow-0 text-left">
              <input
                type="text"
                placeholder="Search name, phone, email, or ID..."
                className="w-full md:w-64 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                disabled={!branchId}
              />
              <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
            </div>
            
            {canManage && (
                <Button 
                    onClick={() => setIsCreateDialogOpen(true)}
                    disabled={!branchId || !getActiveApiKey()}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg h-10 px-4"
                >
                    <Plus className="mr-2 h-4 w-4" /> Add Contact
                </Button>
            )}

            {displayedContacts.length > 0 && (
                <Button
                variant="outline"
                size="icon"
                onClick={() => { setSelectedContactForJson(null); setIsJsonViewerOpen(true); }}
                className="p-2 rounded-lg border bg-white border-gray-300 text-gray-600 hover:bg-gray-50 transition-colors h-10 w-10"
                title="View Raw JSON for All"
                >
                    <FileJson size={20} />
                </Button>
            )}

            {canManage && (
              <Button 
                variant="outline"
                size="icon"
                onClick={() => setShowConfig(!showConfig)}
                className={`p-2 rounded-lg border transition-colors h-10 w-10 ${showConfig ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`}
                title="ตั้งค่า API"
                disabled={!branchId}
              >
                <Settings size={20} />
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 text-left">
        {branchId && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3 text-left">
                <div className="flex items-center gap-3 text-left">
                    <Building className="h-5 w-5 text-blue-600" />
                    {isBranchLoading ? <p className="text-xl text-blue-800 text-left">Loading branch info...</p> : branch ? <p className="text-xl text-blue-800 text-left">Viewing contacts for branch: <span className="font-semibold">{branch.name}</span></p> : <p className="text-xl text-red-800 text-left">Branch with ID "{branchId}" not found.</p>}
                </div>
                {branch && !isBranchLoading && (
                     <div className="text-sm font-semibold text-blue-800">
                        Total Contacts: {(isFirestoreLoading && fetchedGhlContacts.length === 0) ? <Loader2 className="h-4 w-4 animate-spin inline-block" /> : displayedContacts.length}
                    </div>
                )}
            </div>
        )}
        
        {branchId && canManage && (
            <div className="mb-4 flex items-center justify-start">
                <Button onClick={handleUpdateMissingContacts} disabled={loading || saving || isUserLoading || isFirestoreLoading} className="bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg h-10 px-4">
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Update Missing
                    </Button>
            </div>
        )}

        {!branchId ? (
             <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200 text-left">
                <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-left text-slate-900"><Building className="w-8 h-8 text-slate-400" /></div>
                <h3 className="text-slate-800 font-semibold text-lg text-center">Please Select a Branch</h3>
                <p className="text-slate-500 text-sm mt-1 text-center">Select a branch from the sidebar menu to view and manage contacts.</p>
            </div>
        ) : (
        <>
            {showConfig && canManage && (
            <div className="bg-white rounded-xl shadow-md p-6 mb-6 border border-blue-100 animate-in slide-in-from-top-4 fade-in duration-300 text-left">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-left">
                    <Database size={20} className="text-blue-600" />
                    การเชื่อมต่อ GoHighLevel API (Contacts)
                </h2>
                
                <div className="space-y-6 text-left">

                {/* Webhook Connection UI */}
                <div className="bg-gray-50 p-4 rounded-xl mb-6 border border-gray-200">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-4">
                        <div>
                            <div className="flex items-center gap-3 mb-1">
                                <div className={cn(
                                    "p-2 rounded-xl shrink-0 transition-colors",
                                    isWebhookConnected ? "bg-emerald-100 text-emerald-600" : "bg-slate-200 text-slate-500"
                                )}>
                                    {isWebhookConnected ? <Activity size={20} /> : <Unplug size={20} />}
                                </div>
                                <h4 className="text-md font-bold uppercase tracking-tight text-slate-900">Live Sync Webhook</h4>
                            </div>
                            <p className="text-xs font-medium text-slate-500 mt-1">
                                {isWebhookConnected 
                                    ? "Connected. Listening for Contact updates from GHL." 
                                    : "Disconnected. Automatic updates are paused."}
                            </p>
                        </div>
                        <Button 
                            onClick={handleToggleWebhookConnection}
                            disabled={isTogglingConnection}
                            variant={isWebhookConnected ? "destructive" : "default"}
                            className={cn(
                                "shrink-0 gap-2 font-bold h-9",
                                !isWebhookConnected && "bg-emerald-500 hover:bg-emerald-600 text-white"
                            )}
                        >
                            {isTogglingConnection ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : isWebhookConnected ? (
                                <PowerOff className="h-4 w-4" />
                            ) : (
                                <Power className="h-4 w-4" />
                            )}
                            {isWebhookConnected ? 'Disconnect' : 'Connect'}
                        </Button>
                    </div>
                    
                    
                    <div className="space-y-4">
                        <Label className="text-xs font-bold uppercase tracking-widest text-slate-400">Endpoint URL (For GHL Workflow)</Label>
                        <div className="flex items-center gap-2">
                            <code className={cn(
                                "text-xs font-mono flex-1 truncate px-3 py-2 rounded-lg border transition-colors",
                                isWebhookConnected ? "bg-white border-emerald-200 text-slate-700" : "bg-slate-100 border-slate-200 text-slate-400"
                            )}>
                                {webhookUrl || 'Loading URL...'}
                            </code>
                            <Button 
                                variant="outline" 
                                size="icon" 
                                onClick={() => handleCopy(webhookUrl)} 
                                className="shrink-0 rounded-lg h-9 w-9 bg-white"
                            >
                                <Copy size={14} />
                            </Button>
                        </div>
                        
                        <div className="mt-4 bg-slate-900 text-emerald-400 p-4 rounded-xl text-xs font-mono text-left">
                            <p className="mb-2 text-white font-sans font-bold text-left">GHL Workflow Setup Guide:</p>
                            <ol className="list-decimal pl-4 space-y-2 opacity-90 text-left">
                                <li className='text-left'>In GHL, go to Workflows and create a new one.</li>
                                <li className='text-left'>Add a "Webhook" action.</li>
                                <li className='text-left'>Method: <span className="text-amber-400">POST</span></li>
                                <li className='text-left'>URL: Paste the endpoint URL above.</li>
                                <li className='text-left'>(Optional) Security: Add Header <br/><span className="text-amber-400">Authorization: Bearer [Your_Secret_Token]</span></li>
                            </ol>
                        </div>

                        <div className="mt-4 bg-slate-900 text-blue-400 p-4 rounded-xl text-xs font-mono text-left">
                            <p className="mb-2 text-white font-sans font-bold text-left">Example Payload Structure (JSON):</p>
                            <pre className="overflow-auto max-h-80 opacity-90 text-[10px] leading-tight text-emerald-400 text-left">
{`{
  "id": "{{contact.id}}",
  "firstName": "{{contact.first_name}}",
  "lastName": "{{contact.last_name}}",
  "email": "{{contact.email}}",
  "phone": "{{contact.phone}}",
  "dateAdded": "{{date.current_iso}}",
  "tags": [{{contact.tags}}],
  "phone_raw": "{{contact.phone_raw}}",
  "companyName": "{{contact.company_name}}",
  "fullAddress": "{{contact.full_address}}",
  "address1": "{{contact.address1}}",
  "city": "{{contact.city}}",
  "state": "{{contact.state}}",
  "country": "{{contact.country}}",
  "postalCode": "{{contact.postal_code}}",
  "timezone": "{{contact.timezone}}",
  "dateOfBirth": "{{contact.date_of_birth}}",
  "source": "{{contact.source}}",
  "website": "{{contact.website}}",
  "facebookLeadId": "{{contact.facebook_lead_id}}",
  "fitnessGoal": "{{contact.fitness_goal}}",
  "week1": "{{contact.week_1}}",
  "week2": "{{contact.week_2}}",
  "week3": "{{contact.week_3}}",
  "week4": "{{contact.week_4}}",
  "week5": "{{contact.week_5}}",
  "week6": "{{contact.week_6}}",
  "week7": "{{contact.week_7}}",
  "week8": "{{contact.week_8}}",
  "custom_4000": "{{contact.4000}}",
  "experience": "{{contact.experience}}",
  "memberGoal": "{{contact.member_goal}}",
  "sessionsPurchasedTotal": "{{contact.sessions_purchased_total}}",
  "sessionsAttended": "{{contact.sessions_attended}}",
  "sessionsRemaining": "{{contact.sessions_remaining}}",
  "certificate": "{{contact.certificate}}",
  "membershipStartDate": "{{contact.membership_start_date}}",
  "membershipEndDate": "{{contact.membership_end_date}}",
  "progess": "{{contact.progess}}",
  "memberProgess": "{{contact.member_progess}}",
  "memberCourse": "{{contact.member_course}}"
}`}
                            </pre>
                        </div>
                    </div>

                </div>

                    <div>
                        <Label className="text-sm font-medium text-gray-700 text-left">API Version</Label>
                        <RadioGroup value={apiType} onValueChange={(v) => setApiType(v as 'v1' | 'v2')} className="flex items-center gap-6 mt-2 text-left">
                            <div className="flex items-center space-x-2 text-left">
                                <RadioGroupItem value="v1" id="v1" />
                                <Label htmlFor="v1" className="font-normal">v1 (Location API Key)</Label>
                            </div>
                            <div className="flex items-center space-x-2 text-left">
                                <RadioGroupItem value="v2" id="v2" />
                                <Label htmlFor="v2" className="font-normal">v2 (Agency/Private API Key)</Label>
                            </div>
                        </RadioGroup>
                    </div>

                    {apiType === 'v1' && (
                        <div className="animate-in fade-in-50 text-left">
                            <Label className="block text-sm font-medium text-gray-700 mb-1 text-left">
                                Location API Key for {branch?.name || 'this branch'}
                            </Label>
                            <input type="password" value={contactsV1ApiKey} onChange={(e) => setContactsV1ApiKey(e.target.value)}
                            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-900" disabled={isBranchLoading} />
                        </div>
                    )}
                     {apiType === 'v2' && (
                        <div className="space-y-4 animate-in fade-in-50 text-left">
                             <div className='text-left'>
                                <Label className="block text-sm font-medium text-gray-700 mb-1 text-left">
                                    Agency/Private API Key for {branch?.name || 'this branch'}
                                </Label>
                                <input type="password" value={contactsV2ApiKey} onChange={(e) => setContactsV2ApiKey(e.target.value)}
                                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-900" disabled={isBranchLoading} />
                            </div>
                             <div className='text-left'>
                                <Label className="block text-sm font-medium text-gray-700 mb-1 text-left">
                                    Location ID for {branch?.name || 'this branch'}
                                </Label>
                                <input type="text" value={contactsLocationId} onChange={(e) => setContactsLocationId(e.target.value)}
                                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-900" disabled={isBranchLoading} />
                            </div>
                        </div>
                    )}

                <div className="flex gap-3 flex-wrap pt-2 text-left">
                    <Button onClick={handleSaveKeys} disabled={saving || isBranchLoading}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Save for Branch
                    </Button>
                    <Button onClick={() => fetchContacts(false)} disabled={loading || saving || isUserLoading} variant="secondary">
                        {loading && fetchedGhlContacts.length === 0 ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                        Fetch (100)
                    </Button>
                    <Button onClick={fetchAllContacts} disabled={loading || saving || isUserLoading} variant="secondary">
                        {loading && progress > 0 ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                        Fetch All
                    </Button>
                    
                    <Button onClick={handleSyncToFirestore} disabled={syncing || fetchedGhlContacts.length === 0} variant="secondary">
                        {syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Sync to Firestore
                    </Button>
                </div>

                {loading && progress > 0 && progress < 100 && (
                    <div className="w-full bg-gray-200 rounded-full h-2.5 mt-4">
                        <div className="bg-blue-600 h-2.5 rounded-full" style={{ width: `${progress}%` }}></div>
                    </div>
                )}

                {error && (
                    <div className="mt-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3 text-left">
                        <AlertCircle className="mt-0.5 flex-shrink-0" size={20} />
                        <div>
                            <p className="font-semibold text-left">เกิดข้อผิดพลาด</p>
                            <p className="text-sm text-left">{error}</p>
                        </div>
                    </div>
                )}
                
                <div className="bg-blue-50 p-3 rounded-lg flex gap-2 text-xs text-blue-700 mt-2 text-left">
                    <Info size={16} className="flex-shrink-0 mt-0.5" />
                    <p className="text-left">
                        <b>v1 Key:</b> คือ Location API Key | <b>v2 Key:</b> คือ Agency หรือ Private API Key ที่ใช้คู่กับ Location ID
                    </p>
                </div>
                </div>
            </div>
            )}
            
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden text-left">
            {(loading || isFirestoreLoading) && paginatedContacts.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-gray-400 text-left text-slate-900 text-center">
                <Loader2 className="animate-spin mb-3 text-primary text-slate-900 text-center" size={48} />
                <p className="text-center text-slate-900">กำลังโหลดข้อมูลผู้ติดต่อ...</p>
                </div>
            ) : paginatedContacts.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-gray-400 text-center text-slate-900">
                <Users size={48} className="mb-3 opacity-50" />
                <p className="text-lg font-medium text-center">ยังไม่มีข้อมูลผู้ติดต่อ</p>
                <p className="text-sm text-center">
                    {allContactsFromFirestore === null ? 'กรุณาตั้งค่า API Key แล้วกดดึงข้อมูลเพื่อเริ่มต้น' : 'ไม่พบข้อมูลที่ตรงกับคำค้นหา'}
                </p>
                </div>
            ) : (
                <div className="overflow-x-auto text-left text-slate-900">
                <table className="w-full text-left border-collapse text-slate-900">
                    <thead className='text-left text-slate-900'>
                    <tr className="bg-gray-50 border-b border-gray-200 text-left text-slate-900">
                        <th className="p-4 font-semibold text-gray-600 text-sm w-16 text-center text-slate-900">#</th>
                        <th className="p-4 text-left w-1/4 text-slate-900 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('name')}>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-gray-600 text-sm">ชื่อ - นามสกุล</span>
                            <div className="flex flex-col text-slate-300">
                                {sortConfig.key === 'name' ? (
                                    sortConfig.direction === 'asc' ? <ArrowUp size={12} className="text-blue-500" /> : <ArrowDown size={12} className="text-blue-500" />
                                ) : (
                                    <ArrowUpDown size={12} className="opacity-30" />
                                )}
                            </div>
                          </div>
                        </th>
                        <th className="p-4 font-semibold text-gray-600 text-sm w-1/4 text-slate-900">ช่องทางติดต่อ</th>
                        <th className="p-4 font-semibold text-gray-600 text-sm w-1/4 hidden md:table-cell text-slate-900">Tags</th>
                        <th className="p-4 text-left hidden lg:table-cell text-slate-900 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => handleSort('dateAdded')}>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-gray-600 text-sm">วันที่เพิ่ม</span>
                            <div className="flex flex-col text-slate-300">
                                {sortConfig.key === 'dateAdded' ? (
                                    sortConfig.direction === 'asc' ? <ArrowUp size={12} className="text-blue-500" /> : <ArrowDown size={12} className="text-blue-500" />
                                ) : (
                                    <ArrowUpDown size={12} className="opacity-30" />
                                )}
                            </div>
                          </div>
                        </th>
                        <th className="p-4 font-semibold text-gray-600 text-sm text-center text-slate-900">Actions</th>
                    </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-left text-slate-900">
                    {paginatedContacts.map((contact, index) => {
                        const memberOppId = contactToOppMap.get(contact.id);
                        const fullName = `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'Unknown Contact';
                        
                        return (
                            <tr key={`${contact.id}-${index}`} className="hover:bg-blue-50 transition-colors group text-left text-slate-900">
                            <td className="p-4 text-center text-gray-500 font-medium text-sm text-slate-900">{pagination.pageIndex * pagination.pageSize + index + 1}</td>
                            <td className="p-4 text-left text-slate-900">
                                <div className="flex items-center gap-3 text-left text-slate-900">
                                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm flex-shrink-0 text-slate-900 text-center">
                                        {contact.firstName ? contact.firstName.charAt(0).toUpperCase() : '?'}
                                    </div>
                                    <div className="text-left text-slate-900">
                                        {memberOppId ? (
                                            <Link 
                                                href={`/member-progress/${memberOppId}?branchId=${branchId}`}
                                                className="font-bold text-blue-600 hover:underline text-left text-slate-900"
                                            >
                                                {fullName}
                                            </Link>
                                        ) : (
                                            <p className="font-medium text-gray-900 text-left text-slate-900">{fullName}</p>
                                        )}
                                        <div className="flex items-center gap-1 text-xs text-gray-500 mt-1 font-mono text-left text-slate-900">
                                            <span>ID: {contact.id}</span>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-5 w-5 text-slate-900"
                                                onClick={(e) => { e.stopPropagation(); handleCopy(contact.id); }}
                                            >
                                                <Copy size={12} />
                                            </Button>
                                        </div>
                                        <p className="text-xs text-gray-500 lg:hidden mt-1 text-left text-slate-900">{new Date(contact.dateAdded).toLocaleDateString('th-TH')}</p>
                                    </div>
                                </div>
                            </td>
                            <td className="p-4 text-left text-slate-900">
                                <div className="flex flex-col gap-1.5 text-left text-slate-900">
                                {contact.email && (
                                    <a
                                        href={`mailto:${contact.email}?subject=${encodeURIComponent('SpaceGym - ติดต่อจากทีมงาน')}&body=${encodeURIComponent(`สวัสดีคุณ ${contact.firstName || ''} ${contact.lastName || ''},\n\n`)}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800 hover:underline text-left transition-colors group"
                                        title={`ส่งอีเมลถึง ${contact.email}`}
                                    >
                                        <Mail size={14} className="text-blue-500 group-hover:text-blue-700" />
                                        <span className="truncate max-w-[150px] md:max-w-xs">{contact.email}</span>
                                    </a>
                                )}
                                {contact.phone && (
                                    <a
                                        href={`tel:${contact.phone}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex items-center gap-2 text-sm text-emerald-600 hover:text-emerald-800 hover:underline text-left transition-colors group"
                                        title={`โทรหา ${contact.phone}`}
                                    >
                                        <Phone size={14} className="text-emerald-500 group-hover:text-emerald-700" />
                                        <span>{contact.phone}</span>
                                    </a>
                                )}
                                {(!contact.email && !contact.phone) && <span className="text-sm text-gray-400 italic text-left text-slate-900">ไม่มีข้อมูลติดต่อ</span>}
                                </div>
                            </td>
                            <td className="p-4 hidden md:table-cell text-left text-slate-900">
                                <div className="flex flex-wrap gap-1.5 text-left text-slate-900">
                                {Array.isArray(contact.tags) && contact.tags.length > 0 ? contact.tags.map((tag, idx) => (
                                    <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100 text-slate-900"><Tag size={10} />{tag}</span>
                                )) : <span className="text-gray-400 text-sm text-left text-slate-900">-</span>}
                                </div>
                            </td>
                            <td className="p-4 hidden lg:table-cell text-sm text-gray-600 text-left text-slate-900">
                                {contact.dateAdded ? new Date(contact.dateAdded).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'}) : '-'}
                            </td>
                            <td className="p-4 text-center text-slate-900">
                                <div className="flex items-center justify-center gap-1 text-slate-900">
                                    {canManage && (
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="p-2 rounded-md hover:bg-blue-50 text-blue-600"
                                            title="Edit Contact"
                                            onClick={() => {
                                                setContactToEdit(contact);
                                                setIsEditDialogOpen(true);
                                            }}
                                        >
                                            <Edit size={18} />
                                        </Button>
                                    )}
                                    <Button 
                                        variant="ghost" 
                                        size="icon" 
                                        className="p-2 rounded-md hover:bg-blue-100 text-gray-400 hover:text-blue-600 transition-colors" 
                                        title="View Tasks"
                                        onClick={() => {
                                            setSelectedContactForPopup({ id: contact.id, name: `${contact.firstName || ''} ${contact.lastName || ''}`.trim(), phone: contact.phone, email: contact.email });
                                            setIsTasksPopupOpen(true);
                                        }}
                                    >
                                        <ClipboardList size={18} />
                                    </Button>
                                    <Button 
                                        variant="ghost" 
                                        size="icon" 
                                        className="p-2 rounded-md hover:bg-amber-100 text-gray-400 hover:text-amber-600 transition-colors" 
                                        title="View Notes"
                                        onClick={() => {
                                            setSelectedContactForPopup({ id: contact.id, name: `${contact.firstName || ''} ${contact.lastName || ''}`.trim(), phone: contact.phone, email: contact.email });
                                            setIsNotesPopupOpen(true);
                                        }}
                                    >
                                        <StickyNote size={18} />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="p-2 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                                        title="View JSON"
                                        onClick={() => {
                                            setSelectedContactForJson(contact);
                                            setIsJsonViewerOpen(true);
                                        }}
                                    >
                                        <FileJson size={18} />
                                    </Button>
                                    {canManage && (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="p-2 rounded-md hover:bg-red-50 text-red-500"
                                                    disabled={deletingId === contact.id}
                                                >
                                                    {deletingId === contact.id ? <Loader2 className="h-4 w-4 animate-spin text-center" /> : <Trash2 size={18} className="text-center" />}
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>ลบข้อมูล</DropdownMenuLabel>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem 
                                                    className="text-amber-600 cursor-pointer"
                                                    onClick={() => handleDeleteFirestoreOnly(contact.id)}
                                                >
                                                    <Database className="mr-2 h-4 w-4" />
                                                    ลบเฉพาะ Firestore
                                                </DropdownMenuItem>
                                                <DropdownMenuItem 
                                                    className="text-red-600 font-bold cursor-pointer"
                                                    onClick={() => handleDeleteFull(contact.id)}
                                                >
                                                    <Trash2 className="mr-2 h-4 w-4" />
                                                    ลบถาวร (GHL + Firestore)
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    )}
                                </div>
                            </td>
                            </tr>
                        );
                    })}
                    {filteredContacts.length === 0 && displayedContacts.length > 0 && (
                        <tr><td colSpan={6} className="p-8 text-center text-gray-500 text-slate-900">ไม่พบรายชื่อที่ตรงกับคำค้นหา "{searchTerm}"</td></tr>
                    )}
                    </tbody>
                </table>
                </div>
            )}
            {nextPageMeta !== null && !loading && !searchTerm && (
                <div className="p-4 bg-gray-50 border-t border-gray-200 text-center text-slate-900">
                <Button onClick={() => fetchContacts(true)} className="flex items-center gap-2 mx-auto bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 font-medium py-2 px-6 rounded-lg shadow-sm transition-all text-center text-slate-900"><ArrowDownCircle size={18} />โหลดข้อมูลเพิ่ม (100 รายการถัดไป)</Button>
                </div>
            )}
            </div>
            
            {paginatedContacts.length > 0 && (
            <div className="flex items-center justify-between p-4 mt-4 text-left text-slate-900">
                <div className="text-sm text-muted-foreground text-slate-900">
                    {filteredContacts.length} total contacts
                </div>
                <div className="flex items-center gap-4 text-left text-slate-900">
                    <div className="flex items-center gap-2 text-left text-slate-900">
                        <p className="text-sm font-medium text-slate-900">Rows per page</p>
                        <Select
                            value={`${pagination.pageSize}`}
                            onValueChange={(value) => {
                                setPagination({
                                    pageSize: Number(value),
                                    pageIndex: 0,
                                });
                            }}
                        >
                            <SelectTrigger className="h-8 w-[70px] text-slate-900">
                                <SelectValue placeholder={pagination.pageSize} />
                            </SelectTrigger>
                            <SelectContent className='text-slate-900'>
                                {[10, 20, 30, 40, 50].map((pageSize) => (
                                <SelectItem key={pageSize} value={`${pageSize}`} className='text-slate-900'>
                                    {pageSize}
                                </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="text-sm font-medium text-slate-900">
                        Page {pagination.pageIndex + 1} of {pageCount}
                    </div>

                    <div className="flex items-center gap-1 text-slate-900 text-left">
                        <Button
                            variant="outline"
                            className="h-8 w-8 p-0 text-slate-900"
                            onClick={() => setPagination(prev => ({ ...prev, pageIndex: 0 }))}
                            disabled={pagination.pageIndex === 0}
                            >
                            <ChevronsLeft className="h-4 w-4 text-slate-900 text-center" />
                        </Button>
                        <Button
                            variant="outline"
                            className="h-8 w-8 p-0 text-slate-900"
                            onClick={() => setPagination(prev => ({ ...prev, pageIndex: prev.pageIndex - 1 }))}
                            disabled={pagination.pageIndex === 0}
                            >
                            <ChevronLeft className="h-4 w-4 text-slate-900 text-center" />
                        </Button>
                        <Button
                            variant="outline"
                            className="h-8 w-8 p-0 text-slate-900"
                            onClick={() => setPagination(prev => ({ ...prev, pageIndex: prev.pageIndex + 1 }))}
                            disabled={pagination.pageIndex >= pageCount - 1}
                            >
                            <ChevronRight className="h-4 w-4 text-slate-900 text-center" />
                        </Button>
                        <Button
                            variant="outline"
                            className="h-8 w-8 p-0 text-slate-900"
                            onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))}
                            disabled={pagination.pageIndex >= pageCount - 1}
                            >
                            <ChevronsRight className="h-4 w-4 text-slate-900 text-center" />
                        </Button>
                    </div>
                </div>
            </div>
            )}
        </>
        )}
      </main>

        {/* JSON Viewer Dialog */}
        <Dialog open={isJsonViewerOpen} onOpenChange={setIsJsonViewerOpen}>
            <DialogContent className="max-w-3xl text-left text-slate-900">
            <DialogHeader className='text-left text-slate-900'>
                <DialogTitle className="text-left text-slate-900">Raw JSON Data</DialogTitle>
                <DialogDescription className="text-left text-slate-900">
                  {selectedContactForJson
                    ? `Raw JSON data for contact: "${selectedContactForJson.firstName || ''} ${selectedContactForJson.lastName || ''}".`
                    : "Raw JSON data for all currently displayed contacts."
                  }
                </DialogDescription>
            </DialogHeader>
            {(selectedContactForJson || displayedContacts.length > 0) ? (
                <div className="mt-4 bg-gray-900 text-white rounded-lg p-4 max-h-[70vh] overflow-auto text-left text-slate-900">
                <pre className="text-sm font-mono whitespace-pre-wrap text-left text-white text-center">
                    {JSON.stringify(selectedContactForJson || displayedContacts, null, 2)}
                </pre>
                </div>
            ) : (
                <p className="py-8 text-center text-slate-500 text-center text-slate-900">No contact data to display.</p>
            )}
            </DialogContent>
        </Dialog>

        {/* Create Dialog */}
        <CreateContactDialog 
            isOpen={isCreateDialogOpen}
            onOpenChange={setIsCreateDialogOpen}
            branch={branch}
            apiKey={getActiveApiKey()}
            apiType={apiType}
            locationId={getActiveLocationId()}
            ghlUsers={ghlUsers || []}
        />

        {/* Edit Dialog */}
        <EditContactDialog 
            isOpen={isEditDialogOpen}
            onOpenChange={setIsEditDialogOpen}
            contact={contactToEdit}
            branch={branch}
            apiKey={getActiveApiKey()}
            apiType={apiType}
            locationId={getActiveLocationId()}
            ghlUsers={ghlUsers || []}
        />

        {/* Task Management Popup */}
        <TaskManagementDialog
            isOpen={isTasksPopupOpen}
            onOpenChange={setIsTasksPopupOpen}
            contactId={selectedContactForPopup?.id}
            contactName={selectedContactForPopup?.name || ''}
            branch={branch}
            ghlUsers={ghlUsers || []}
            ghlUsersMap={usersLookupMap}
        />

        {/* Note Management Popup */}
        <NoteManagementDialog
            isOpen={isNotesPopupOpen}
            onOpenChange={setIsNotesPopupOpen}
            contactId={selectedContactForPopup?.id}
            contactName={selectedContactForPopup?.name || ''}
            contactPhone={selectedContactForPopup?.phone}
            contactEmail={selectedContactForPopup?.email}
            branch={branch}
            ghlUsers={ghlUsers || []}
            ghlUsersMap={usersLookupMap}
        />

    </div>
  );
};

export default GoHighLevelPageV2;
