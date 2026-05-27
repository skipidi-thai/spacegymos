'use client';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { 
  Search, RefreshCw, AlertCircle, Settings, Database, Loader2, 
  Target, DollarSign, Briefcase, User as UserIcon, Calendar as CalendarIcon, 
  ChevronRight as ChevronRightIcon, 
  Filter, FileJson, Save, Trash2, CheckCircle, XCircle, 
  PieChart, ArrowUpRight, Layout, ArrowDownCircle, Building, X,
  ChevronLeft as ChevronLeftIcon, 
  ChevronsLeft, ChevronsRight, Sparkles, Check, Plus, Edit2, Phone, List,
  Clock
} from 'lucide-react';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy, writeBatch, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GhlOpportunity, GHLUser, GHLCalendar, GHLAppointment, Role, UserProfile, GHLContact } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { 
    Dialog, 
    DialogContent, 
    DialogHeader, 
    DialogTitle, 
    DialogDescription,
    DialogFooter
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { startOfDay, endOfDay, format } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { CreateContactDialog } from '@/components/contacts/create-contact-dialog';
import { CreateOpportunityDialog } from '@/components/opportunities/create-opportunity-dialog';
import { EditContactDialog } from '@/components/contacts/edit-contact-dialog';
import { EditOpportunityDialog } from '@/components/opportunities/edit-opportunity-dialog';
import { OpportunityDetailDialog } from '@/components/opportunities/opportunity-detail-dialog';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';

export default function GhlOpportunitiesPage() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const branchId = searchParams.get('branchId');

  // --- Logic: Refresh page once on entry to this route ---
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storageKey = 'ghl_opps_last_path';
      const lastPath = sessionStorage.getItem(storageKey);
      const currentPath = window.location.pathname + window.location.search;

      if (lastPath !== currentPath) {
        // If we just arrived or changed branch, reload once
        sessionStorage.setItem(storageKey, currentPath);
        window.location.reload();
      }
    }
  }, [searchParams]);

  // --- State: Configuration ---
  const [accessToken, setAccessToken] = useState('');
  const [locationId, setLocationId] = useState('');
  const [showConfig, setShowConfig] = useState(true);
  const [saving, setSaving] = useState(false);

  // --- State: Data ---
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState('');
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [opportunityToEdit, setOpportunityToEdit] = useState<any | null>(null);

  // --- State: UI/Filter ---
  const [loading, setLoading] = useState(false);
  const [loadingPipelines, setLoadingPipelines] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); 
  const [stageFilter, setStageFilter] = useState('all');
  const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isFetchingAndSyncing, setIsFetchingAndSyncing] = useState(false);
  const [isUpdatingAll, setIsUpdatingAll] = useState(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const [date, setDate] = useState<DateRange | undefined>(undefined);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 15,
  });

  // --- Refs ---
  const hasAutoSelected = useRef(false);

  // --- Firebase Hooks for Permissions ---
  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);

  const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore!, 'roles') : null, [firestore, user]);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const branchQuery = useMemoFirebase(() => (firestore && branchId && user) ? doc(firestore!, 'branches', branchId) : null, [firestore, branchId, user]);
  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const opportunitiesQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore!, 'branches', branchId, 'ghl_opportunities'), orderBy('updatedAt', 'desc'));
  }, [firestore, branchId, user]);

  const { data: allOpportunitiesFromFirestore, isLoading: isFirestoreLoading } = useCollection<GhlOpportunity>(opportunitiesQuery);

  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore!, 'branches', branchId, 'ghl_users'));
  }, [firestore, branchId, user]);

  const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const ghlCalendarsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore!, 'branches', branchId, 'ghl_calendars'), orderBy('name', 'asc'));
  }, [firestore, branchId, user]);
  const { data: ghlCalendars, isLoading: isGhlCalendarsLoading } = useCollection<GHLCalendar>(ghlCalendarsQuery);

  const ghlAppointmentsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore!, 'branches', branchId, 'ghl_appointments'));
  }, [firestore, branchId, user]);
  const { data: ghlAppointments, isLoading: isGhlAppointmentsLoading } = useCollection<GHLAppointment>(ghlAppointmentsQuery);

  const ghlContactsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return collection(firestore!, 'branches', branchId, 'ghl_contacts');
  }, [firestore, branchId, user]);

  const { data: ghlContacts, isLoading: isLoadingGhlContacts } = useCollection<GHLContact>(ghlContactsQuery);

  const canManage = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
        const permissions = JSON.parse(userRole.permissions);
        return !!permissions.manage_ghl_opportunities_data;
    } catch (e) {
        return false;
    }
  }, [user, userProfile, roles]);

  const ghlUsersMap = useMemo(() => {
    const newMap = new Map<string, string>();
    ghlUsers?.forEach(user => {
      newMap.set(user.id, user.name);
    });
    return newMap;
  }, [ghlUsers]);

  // --- Lifecycle: Load Credentials from Firestore ---
  useEffect(() => {
    setPipelines([]);
    setOpportunities([]);
    if (branch) {
      setAccessToken(branch.opportunitiesV2ApiKey || '');
      setLocationId(branch.opportunitiesLocationId || '');
      setShowConfig(!branch.opportunitiesV2ApiKey || !branch.opportunitiesLocationId);
    } else if (!isBranchLoading) {
      setAccessToken('');
      setLocationId('');
      setShowConfig(true);
    }
  }, [branch, isBranchLoading]);

  // --- Auto-select "New opportunitie" Pipeline ---
  useEffect(() => {
    if (pipelines.length > 0 && !selectedPipelineId && !hasAutoSelected.current) {
      const target = pipelines.find(p => {
        const name = (p.name || '').trim().toLowerCase();
        return name === 'new opportunitie' || 
               name === 'new opportunity' ||
               name === 'new opportunities';
      });
      if (target) {
        setSelectedPipelineId(target.id);
        hasAutoSelected.current = true;
      }
    }
  }, [pipelines, selectedPipelineId]);

  const selectedPipeline = useMemo(() => pipelines.find(p => p.id === selectedPipelineId), [selectedPipelineId, pipelines]);

  const displayedOpps = useMemo(() => 
      opportunities.length > 0 ? opportunities : (allOpportunitiesFromFirestore || [])
  , [opportunities, allOpportunitiesFromFirestore]);

    const ghlContactsMap = useMemo(() => {
        const map = new Map<string, GHLContact>();
        (ghlContacts || []).forEach(contact => {
            if (contact.id) map.set(contact.id, contact);
        });
        return map;
    }, [ghlContacts]);

    const enrichedOpps = useMemo(() => {
        return displayedOpps.map(opp => {
            const contactId = opp.contact?.id;
            if (contactId && ghlContactsMap.has(contactId)) {
                const liveContact = ghlContactsMap.get(contactId)!;
                const updatedContact = {
                    ...opp.contact,
                    id: contactId,
                    name: [liveContact.firstName, liveContact.lastName].filter(Boolean).join(' ') || liveContact.name || opp.contact?.name,
                    phone: liveContact.phone || opp.contact?.phone,
                };
                return { ...opp, contact: updatedContact };
            }
            return opp;
        });
    }, [displayedOpps, ghlContactsMap]);


  const selectedOpp = useMemo(() => 
      enrichedOpps.find(o => o.id === selectedOppId) || null
  , [enrichedOpps, selectedOppId]);

  const contactToOppMap = useMemo(() => {
    const map = new Map<string, string>();
    enrichedOpps.forEach(opp => {
      const cId = opp.contact?.id || (opp as any).contactId;
      if (cId) map.set(cId, opp.id);
    });
    return map;
  }, [enrichedOpps]);

  const filteredOpps = useMemo(() => {
    let result = enrichedOpps;

    // Date filter
    if (date?.from) {
        const from = startOfDay(date.from);
        const to = date.to ? endOfDay(date.to) : endOfDay(from);
        result = result.filter(opp => {
            if (!opp.createdAt) return false;
            const oppDate = new Date(opp.createdAt);
            return oppDate >= from && oppDate <= to;
        });
    }

    if (statusFilter !== 'all') {
        result = result.filter(opp => opp.status === statusFilter);
    }
    
    if (selectedPipelineId && selectedPipelineId !== 'all') {
        result = result.filter(opp => opp.pipelineId === selectedPipelineId);
    }
    
    if (stageFilter !== 'all') {
      result = result.filter(opp => opp.pipelineStageId === stageFilter);
    }

    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      result = result.filter(opp => 
        (opp.name || '').toLowerCase().includes(lower) ||
        (opp.contact?.name || '').toLowerCase().includes(lower) ||
        (opp.contact?.email || '').toLowerCase().includes(lower) ||
        (opp.contact?.phone || '').includes(lower) ||
        (opp.monetaryValue && opp.monetaryValue.toString().includes(lower))
      );
    }

    return [...result].sort((a, b) => {
        const dateA = new Date(a.lastStatusChangeAt || a.updatedAt || a.createdAt).getTime();
        const dateB = new Date(b.lastStatusChangeAt || b.updatedAt || b.createdAt).getTime();
        return dateB - dateA;
    });
  }, [enrichedOpps, searchTerm, statusFilter, selectedPipelineId, stageFilter, date]);
  
  const pageCount = Math.ceil(filteredOpps.length / pagination.pageSize) || 1;

  useEffect(() => {
    setPagination(prev => ({ ...prev, pageIndex: 0 }));
  }, [searchTerm, statusFilter, selectedPipelineId, stageFilter, date, enrichedOpps]);

  const paginatedOpps = useMemo(() => filteredOpps.slice(
      pagination.pageIndex * pagination.pageSize,
      (pagination.pageIndex + 1) * pagination.pageSize
  ), [filteredOpps, pagination]);

  const handleSaveKeys = async () => {
    if (!branchId || !firestore) return;
    if (!accessToken.trim() || !locationId.trim()) {
        toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key and Location ID are required.' });
        return;
    }
    setSaving(true);
    try {
        const branchDocRef = doc(firestore!, 'branches', branchId);
        await updateDoc(branchDocRef, {
            opportunitiesV2ApiKey: accessToken.trim(),
            opportunitiesLocationId: locationId.trim(),
        });
        toast({ title: "API Settings Saved!", description: `Settings for "${branch?.name}" have been saved.` });
        setShowConfig(false);
    } catch (e: any) {
        toast({ variant: "destructive", title: "Error saving keys", description: e.message });
    } finally {
        setSaving(false);
    }
  };

  const getHeaders = useCallback(() => {
    return {
      'Authorization': `Bearer ${accessToken.trim()}`,
      'Version': '2021-07-28',
      'Accept': 'application/json'
    };
  }, [accessToken]);

  const fetchPipelines = useCallback(async () => {
    try {
      if (!accessToken || !locationId) throw new Error("Please provide Access Token and Location ID");
      setLoadingPipelines(true);
      setError(null);
      const url = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${locationId.trim()}`;
      const response = await fetch(url, { method: 'GET', headers: getHeaders() });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `Error fetching pipelines: ${response.status}`);
      }
      const data = await response.json();
      setPipelines(data.pipelines || []);
      return data.pipelines || [];
    } catch (err: any) {
      setError(err.message);
      return [];
    } finally {
      setLoadingPipelines(false);
    }
  }, [accessToken, locationId, getHeaders]);

  useEffect(() => {
    if (accessToken && locationId && !showConfig) fetchPipelines();
    if (showConfig) { setPipelines([]); setSelectedPipelineId(''); }
  }, [accessToken, locationId, showConfig, fetchPipelines]);

  const fetchPage = useCallback(async (url: string) => {
    const response = await fetch(url, { method: 'GET', headers: getHeaders() });
    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `Error fetching data: ${response.status}`);
    }
    return await response.json();
  }, [getHeaders]);

  const fetchAllOpportunities = useCallback(async () => {
    try {
      if (!accessToken || !locationId) throw new Error("Please provide Access Token and Location ID");
      setLoading(true);
      setOpportunities([]);
      setError(null);

      let currentPipelines = pipelines;
      if (currentPipelines.length === 0) currentPipelines = await fetchPipelines();

      let baseUrl = `https://services.leadconnectorhq.com/opportunities/search?location_id=${locationId.trim()}&limit=100`;
      if (selectedPipelineId && selectedPipelineId !== 'all') baseUrl += `&pipeline_id=${selectedPipelineId}`;

      let allOpps: any[] = [];
      let nextUrl: string | null = baseUrl;

      while(nextUrl) {
          const data = await fetchPage(nextUrl);
          const newOpps = data.opportunities || [];
          allOpps = [...allOpps, ...newOpps];
          setOpportunities(allOpps);
          nextUrl = data.meta?.nextPageUrl;
      }
      setShowConfig(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, locationId, pipelines, selectedPipelineId, fetchPipelines, fetchPage]);
  
    const handleSyncToFirestore = async () => {
        if (!firestore || !branchId || opportunities.length === 0) return;
        setSyncing(true);
        const oppsCollectionRef = collection(firestore!, 'branches', branchId, 'ghl_opportunities');
        try {
            const BATCH_SIZE = 400;
            const totalOpps = opportunities.length;
            for (let i = 0; i < totalOpps; i += BATCH_SIZE) {
                const batch = writeBatch(firestore!);
                const chunk = opportunities.slice(i, i + BATCH_SIZE);
                chunk.forEach(opp => { if (opp?.id) batch.set(doc(oppsCollectionRef, opp.id), opp, { merge: true }); });
                await batch.commit();
            }
            toast({ title: 'Sync Successful', description: `${totalOpps} opportunities synced.` });
            setOpportunities([]);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Sync Failed', description: error.message });
        } finally {
            setSyncing(false);
        }
    };

    const handleSmartUpdate = useCallback(async () => {
        if (!accessToken || !locationId || !firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Missing Configuration', description: 'API Key and Location ID are required.' });
            return;
        }

        setIsUpdatingAll(true);
        setError(null);

        try {
            // Step 1: Smart Update GHL Contacts
            toast({ title: 'Step 1/2: Checking for new contacts...' });
            const firestoreContactIds = new Set((ghlContacts || []).map(c => c.id));
            let newContactsToSync: GHLContact[] = [];
            let foundExistingContact = false;
            let contactsNextUrl: string | null = `https://services.leadconnectorhq.com/contacts/?locationId=${locationId.trim()}&limit=100`;

            while (contactsNextUrl && !foundExistingContact) {
                const contactsData = await fetchPage(contactsNextUrl);
                const fetchedContacts: GHLContact[] = contactsData.contacts || [];
                if (fetchedContacts.length === 0) break;

                for (const contact of fetchedContacts) {
                    if (firestoreContactIds.has(contact.id)) {
                        foundExistingContact = true;
                        break;
                    }
                    newContactsToSync.push(contact);
                }
                
                if (!foundExistingContact) {
                    contactsNextUrl = contactsData.meta?.nextPageUrl;
                }
            }

            if (newContactsToSync.length > 0) {
                toast({ description: `Found ${newContactsToSync.length} new contacts. Syncing...` });
                const contactsCollectionRef = collection(firestore!, 'branches', branchId, 'ghl_contacts');
                const BATCH_SIZE = 400;
                for (let i = 0; i < newContactsToSync.length; i += BATCH_SIZE) {
                    const batch = writeBatch(firestore!);
                    const chunk = newContactsToSync.slice(i, i + BATCH_SIZE);
                    chunk.forEach(contact => { if (contact?.id) batch.set(doc(contactsCollectionRef, contact.id), contact, { merge: true }); });
                    await batch.commit();
                }
                toast({ title: '✅ Contacts Sync Successful', description: `${newContactsToSync.length} new contacts added.` });
            } else {
                toast({ title: 'Contacts are up-to-date.' });
            }

            // Step 2: Smart Update Missing Opportunities
            toast({ title: 'Step 2/2: Checking for new opportunities...' });
            const firestoreOppIds = new Set((allOpportunitiesFromFirestore || []).map(o => o.id));
            let newOppsToSync: GhlOpportunity[] = [];
            let foundExistingOpp = false;
            let oppsNextUrl: string | null = `https://services.leadconnectorhq.com/opportunities/search?location_id=${locationId.trim()}&limit=100`;

            while (oppsNextUrl && !foundExistingOpp) {
                const oppsData = await fetchPage(oppsNextUrl);
                const fetchedOpps: GhlOpportunity[] = oppsData.opportunities || [];
                if (fetchedOpps.length === 0) break;

                for (const opp of fetchedOpps) {
                    if (firestoreOppIds.has(opp.id)) {
                        foundExistingOpp = true;
                        break;
                    }
                    newOppsToSync.push(opp);
                }
                if (!foundExistingOpp) {
                    oppsNextUrl = oppsData.meta?.nextPageUrl;
                }
            }
            
            if (newOppsToSync.length > 0) {
                toast({ description: `Found ${newOppsToSync.length} new opportunities. Syncing...` });
                const oppsCollectionRef = collection(firestore!, 'branches', branchId, 'ghl_opportunities');
                const BATCH_SIZE = 400;
                for (let i = 0; i < newOppsToSync.length; i += BATCH_SIZE) {
                    const batch = writeBatch(firestore!);
                    const chunk = newOppsToSync.slice(i, i + BATCH_SIZE);
                    chunk.forEach(opp => batch.set(doc(oppsCollectionRef, opp.id), opp, { merge: true }));
                    await batch.commit();
                }
                toast({ title: '✅ Opportunities Sync Successful', description: `${newOppsToSync.length} new opportunities added.` });
            } else {
                toast({ title: 'Opportunities are up-to-date.' });
            }

            toast({ variant: 'default', title: '🚀 Smart Update Complete!', description: 'All data has been synchronized.', className: 'bg-green-100 text-green-800' });

        } catch (err: any) {
            setError(err.message);
            toast({ variant: 'destructive', title: 'Update Process Failed', description: err.message });
        } finally {
            setIsUpdatingAll(false);
        }
    }, [accessToken, locationId, firestore, branchId, toast, fetchPage, ghlContacts, allOpportunitiesFromFirestore]);


    const handleFetchAndSync = useCallback(async () => {
        try {
            if (!accessToken || !locationId || !firestore || !branchId) return;
            setIsFetchingAndSyncing(true);
            let currentPipelines = pipelines;
            if (currentPipelines.length === 0) currentPipelines = await fetchPipelines();
            let baseUrl = `https://services.leadconnectorhq.com/opportunities/search?location_id=${locationId.trim()}&limit=100`;
            if (selectedPipelineId && selectedPipelineId !== 'all') baseUrl += `&pipeline_id=${selectedPipelineId}`;
            let allOpps: any[] = [];
            let nextUrl: string | null = baseUrl;
            while(nextUrl) {
                const data = await fetchPage(nextUrl);
                const newOpps = data.opportunities || [];
                allOpps = [...allOpps, ...newOpps];
                nextUrl = data.meta?.nextPageUrl;
            }
            if (allOpps.length === 0) { setIsFetchingAndSyncing(false); return; }
            const oppsCollectionRef = collection(firestore!, 'branches', branchId, 'ghl_opportunities');
            const BATCH_SIZE = 400;
            for (let i = 0; i < allOpps.length; i += BATCH_SIZE) {
                const batch = writeBatch(firestore!);
                const chunk = allOpps.slice(i, i + BATCH_SIZE);
                chunk.forEach(opp => { if (opp?.id) batch.set(doc(oppsCollectionRef, opp.id), opp, { merge: true }); });
                await batch.commit();
            }
            toast({ title: 'Full Sync Successful!', description: `${allOpps.length} opportunities synced.` });
        } catch (err: any) {
            setError(err.message);
            toast({ variant: 'destructive', title: 'Full Sync Failed', description: err.message });
        } finally { setIsFetchingAndSyncing(false); }
    }, [accessToken, locationId, firestore, branchId, toast, fetchPage, pipelines, selectedPipelineId, fetchPipelines]);

  const formatCurrency = (val: number) => new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 }).format(val || 0);
  
  const formatDateTime = (isoString: string) => {
    if (!isoString) return '-';
    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return '-';
        return date.toLocaleString('th-TH', { 
            day: 'numeric', 
            month: 'short', 
            year: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (e) {
        return '-';
    }
  };

  const formatDate = (isoString: string) => isoString ? new Date(isoString).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-';

  const opportunitiesByStage = useMemo(() => {
    const map = new Map<string, GhlOpportunity[]>();
    filteredOpps.forEach(opp => {
      const stageId = opp.pipelineStageId || 'unassigned';
      if (!map.has(stageId)) map.set(stageId, []);
      map.get(stageId)!.push(opp);
    });
    return map;
  }, [filteredOpps]);

  const renderOpportunityCard = (opp: GhlOpportunity) => {
    const status = (opp.status || 'open').toLowerCase();
    const stripeColor = status === 'won' ? 'bg-emerald-500' : status === 'lost' ? 'bg-rose-500' : 'bg-primary';
    const contactName = opp.contact?.name || opp.name || 'Unknown Contact';
    const contactPhone = opp.contact?.phone || '-';

    return (
      <div key={opp.id} onClick={() => setSelectedOppId(opp.id)} className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-all cursor-pointer group relative overflow-hidden text-left">
        <div className={cn("absolute top-0 left-0 w-1 h-full", stripeColor)}></div>
        <div className="flex justify-between items-start mb-2 pl-2">
          <h4 className="font-bold text-[13px] line-clamp-2 text-slate-800 group-hover:text-primary transition-colors uppercase leading-tight">{opp.name}</h4>
          <div className="flex items-center gap-1">{canManage && <Button variant="ghost" size="icon" className="h-5 w-5 rounded hover:bg-slate-100 text-slate-400 hover:text-blue-600 transition-colors" onClick={(e) => { e.stopPropagation(); setOpportunityToEdit(opp); setIsEditDialogOpen(true); }}><Edit2 size={12} /></Button>}</div>
        </div>
        <div className="pl-2 space-y-2 text-left">
          <div className="text-emerald-600 font-black text-sm flex items-center gap-1 text-left"><DollarSign size={12} strokeWidth={3} />{formatCurrency(opp.monetaryValue)}</div>
          <div className="flex items-center gap-2 text-slate-500 bg-slate-50/50 p-1.5 rounded-lg border border-slate-100/50 text-left"><UserIcon size={12} className="text-slate-400" /><span className="text-[11px] font-bold truncate max-w-[120px]">{contactName}</span></div>
          {contactPhone !== '-' && (
            <div className="flex items-center gap-2 text-slate-500 bg-slate-50/50 p-1.5 rounded-lg border border-slate-100/50 text-left">
                <Phone size={12} className="text-slate-400" />
                <span className="text-[11px] font-bold">{contactPhone}</span>
            </div>
          )}
          <div className="flex flex-col gap-1 text-[9px] font-bold text-slate-400 pt-2 border-t border-slate-50 text-left">
              <span className="flex items-center gap-1 text-left"><CalendarIcon size={10} />Added: {formatDateTime(opp.createdAt)}</span>
              <div className="flex justify-between items-center mt-1">
                <span className="flex items-center gap-1 text-left"><Clock size={10} />Updated: {formatDateTime(opp.updatedAt)}</span>
                <Badge variant="outline" className={cn("text-[8px] font-black uppercase tracking-tighter h-4 px-1.5 border", status === 'won' ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : status === 'lost' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-blue-50 text-blue-700 border-blue-200')}>{(opp.status || 'open').toUpperCase()}</Badge>
              </div>
          </div>
        </div>
      </div>
    );
  };

  const totalValue = filteredOpps.reduce((acc, curr) => acc + (curr.monetaryValue || 0), 0);
  const isLoadingData = isProfileLoading || isRolesLoading || isFirestoreLoading || isLoadingGhlUsers || isGhlCalendarsLoading || isGhlAppointmentsLoading || isLoadingGhlContacts;

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 flex flex-col relative text-left">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-[1800px] mx-auto px-4 py-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="bg-gradient-to-tr from-blue-600 to-cyan-500 p-2.5 rounded-xl text-white shadow-lg shadow-blue-100 text-center"><Target size={24} /></div>
              <div className="text-left">
                <h1 className="text-xl font-bold text-slate-800 tracking-tight text-left uppercase">Opportunities Viewer</h1>
                <div className="flex items-center gap-1.5 text-left"><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse text-left"></span><p className="text-xs text-slate-500 font-medium text-left">API V2 (Strict Mode)</p></div>
              </div>
            </div>
            <div className="flex w-full md:w-auto items-center gap-2">
                <div className="relative flex-grow md:flex-grow-0 text-left">
                    <input type="text" placeholder="ค้นหาโอกาสการขาย..." className="pl-9 pr-4 py-2 bg-slate-100 border-none rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:bg-white w-full md:w-64 transition-all" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} disabled={!branchId} />
                    <Search className="absolute left-2.5 top-2.5 text-slate-400 w-4 h-4" />
                </div>
                <Button 
                    onClick={handleSmartUpdate} 
                    disabled={isUpdatingAll || isFetchingAndSyncing || loading || syncing || !accessToken} 
                    variant="outline"
                    className="bg-white hover:bg-slate-50 border-slate-200 text-slate-700 font-bold h-9">
                    {isUpdatingAll ? <Loader2 className="animate-spin mr-2" size={16} /> : <ArrowDownCircle className="mr-2" size={16} />} 
                    Update Missing
                </Button>
                {canManage && (
                  <div className="flex items-center gap-2">
                    <Button onClick={handleFetchAndSync} disabled={isFetchingAndSyncing || loading || syncing || !accessToken} className="bg-primary hover:bg-primary/90 text-white font-bold h-9">{isFetchingAndSyncing ? <Loader2 className="animate-spin mr-2" size={16} /> : <RefreshCw className="mr-2" size={16} />} Fetch To Sync</Button>
                    <Button onClick={() => setIsCreateDialogOpen(true)} disabled={!branchId || !accessToken} className="bg-blue-600 hover:bg-blue-700 text-white font-bold h-9"><Plus className="mr-2 h-4 w-4" /> Add Opportunity</Button>
                  </div>
                )}
                <Button variant="outline" size="icon" onClick={() => setIsJsonViewerOpen(true)} title="View Raw JSON" disabled={!branchId || enrichedOpps.length === 0} className="h-9 w-9 rounded-lg border-slate-200"><FileJson size={20} /></Button>
                {canManage && <Button variant="outline" size="icon" onClick={() => setShowConfig(!showConfig)} className={cn('h-9 w-9 rounded-lg border-slate-200', showConfig && 'bg-blue-50 text-blue-600 border-blue-200')} disabled={!branchId}><Settings size={20} /></Button>}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-grow max-w-[1800px] mx-auto px-4 py-6 w-full text-left">
        {branchId ? (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3 text-left">
                <div className="flex items-center gap-3 text-left">
                    <Building className="h-5 w-5 text-blue-600" />
                    {isBranchLoading ? <p className="text-xl text-blue-800 text-left">Loading branch info...</p> : branch ? <p className="text-xl text-blue-800 text-left">Viewing opportunities for branch: <span className="font-semibold">{branch.name}</span></p> : <p className="text-xl text-red-800 text-left">Branch with ID "{branchId}" not found.</p>}
                </div>
            </div>
        ): (
             <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200 text-left"><div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"><Building className="w-8 h-8 text-slate-400" /></div><h3 className="text-slate-800 font-semibold text-lg text-center">Please select a branch</h3><p className="text-slate-500 text-sm mt-1 text-center">Select a branch to view opportunities.</p></div>
        )}
        
        {showConfig && branchId && canManage && (
          <div className="mb-8 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm animate-in slide-in-from-top-4 text-left">
            <h2 className="font-bold text-slate-800 flex items-center gap-2 mb-6 text-left uppercase tracking-tight"><Settings size={18} /> API Configuration (V2)</h2>
            <div className="grid md:grid-cols-2 gap-4 mb-4 text-left">
              <div className="text-left"><label className="block text-[10px] font-black uppercase text-slate-400 mb-1 ml-1 tracking-widest text-left">Access Token</label><input type="password" name="api-token" className="w-full p-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:border-blue-500 outline-none bg-slate-50" placeholder="pit-xxxxxxxx..." value={accessToken} onChange={(e) => setAccessToken(e.target.value)} /></div>
              <div className="text-left"><label className="block text-[10px] font-black uppercase text-slate-400 mb-1 ml-1 tracking-widest text-left">Location ID</label><input type="text" name="location-id" className="w-full p-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:border-blue-500 outline-none bg-slate-50" placeholder="Location ID..." value={locationId} onChange={(e) => setLocationId(e.target.value)} /></div>
            </div>
            <div className="flex gap-3 pt-4 border-t border-slate-100 flex-wrap text-left">
                <Button onClick={fetchAllOpportunities} disabled={loading || syncing} variant="secondary" className="font-bold">{loading ? <Loader2 className="animate-spin mr-2" size={16} /> : <RefreshCw className="mr-2" size={16} />} Fetch All Data</Button>
                <Button onClick={handleSyncToFirestore} disabled={syncing || opportunities.length === 0} variant="secondary" className="font-bold">{syncing ? <Loader2 className="animate-spin mr-2" size={16} /> : <Save className="mr-2" /> } Sync to Firestore</Button>
                <div className="flex-grow"></div>
                <Button onClick={handleSaveKeys} disabled={saving} className="bg-primary hover:bg-primary/90 text-white font-bold">{saving ? <Loader2 className="animate-spin mr-2" size={16} /> : <Save className="mr-2" size={16} />} Save for Branch</Button>
            </div>
            {error && <div className="mt-4 p-3 bg-red-50 text-red-600 text-sm rounded-xl flex items-center gap-2 text-left"><AlertCircle size={16} /> {error}</div>}
          </div>
        )}

        {!showConfig && (
          <div className="text-left">
            <div className="flex flex-col sm:flex-row flex-wrap gap-4 mb-6 items-end text-left">
                <div className="flex items-center overflow-x-auto gap-2 pb-2 text-left no-print-scrollbar">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap ml-1 text-left">Status:</label>
                    {['all', 'open', 'won', 'lost', 'abandoned'].map(status => (
                        <button key={status} onClick={() => setStatusFilter(status)} className={cn("px-4 py-1.5 text-[10px] font-black uppercase rounded-full border transition-all whitespace-nowrap tracking-tight", statusFilter === status ? 'bg-primary text-white border-primary shadow-lg shadow-primary/20' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300')}>{status}</button>
                    ))}
                </div>
                <div className="flex-grow" />
                <div className="w-full sm:w-auto text-left">
                    <label className="block text-[10px] font-black text-slate-400 mb-1 ml-1 uppercase tracking-widest text-left">Pipeline</label>
                    <Select value={selectedPipelineId || 'all'} onValueChange={(value) => { setSelectedPipelineId(value === 'all' ? '' : value); setStageFilter('all'); }}>
                        <SelectTrigger className="w-full sm:w-56 bg-white rounded-xl border-slate-200 font-bold h-10 text-left"><SelectValue placeholder="Select a pipeline..." /></SelectTrigger>
                        <SelectContent className="text-left"><SelectItem value="all">All Pipelines</SelectItem>{pipelines.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
                {selectedPipelineId && selectedPipelineId !== 'all' && (
                  <div className="w-full sm:w-auto text-left">
                      <label className="block text-[10px] font-black text-slate-400 mb-1 ml-1 uppercase tracking-widest text-left">Stage</label>
                      <Select value={stageFilter} onValueChange={setStageFilter}>
                          <SelectTrigger className="w-full sm:w-56 bg-white rounded-xl border-slate-200 font-bold h-10 text-left"><SelectValue placeholder="Select a stage..." /></SelectTrigger>
                          <SelectContent className="text-left"><SelectItem value="all">All Stages</SelectItem>{selectedPipeline?.stages?.map((s: any) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}</SelectContent>
                      </Select>
                  </div>
                )}
                <div className="flex items-end gap-2 text-left">
                    <div className="text-left"><label className="block text-[10px] font-black text-slate-400 mb-1 ml-1 uppercase tracking-widest text-left">Date Range</label><CustomDateRangePicker date={date} onDateChange={setDate} disabled={!branchId} align="end" /></div>
                </div>
            </div>
          
            {filteredOpps.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6 animate-in fade-in text-left">
                <div className="bg-slate-900 text-white p-6 rounded-[2.5rem] shadow-xl col-span-2 flex items-center justify-between border border-slate-800 text-left">
                  <div className="text-left"><p className="text-primary text-[10px] font-black uppercase tracking-[0.2em] text-left">Total Value ({statusFilter.toUpperCase()})</p><p className="text-4xl font-black mt-1 text-left tracking-tighter">{formatCurrency(totalValue)}</p></div>
                  <div className="bg-white/10 p-5 rounded-[1.5rem] text-primary text-center"><PieChart size={36} strokeWidth={2.5} /></div>
                </div>
                <div className="bg-white p-6 rounded-[2.5rem] border border-slate-200 shadow-sm flex flex-col justify-center text-left">
                  <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] text-left">Record Count</p>
                  <div className="flex items-baseline gap-2 mt-1 text-left"><p className="text-4xl font-black text-slate-800 text-left tracking-tighter">{filteredOpps.length}</p><p className="text-xs font-black text-slate-300 uppercase tracking-widest text-left">Opportunities</p></div>
                </div>
              </div>
            )}

            <div className="text-left">
              {isLoadingData && filteredOpps.length === 0 ? (
                <div className="py-32 text-center flex flex-col items-center justify-center bg-white rounded-[3rem] border-2 border-dashed border-slate-100 text-center"><Loader2 className="mb-6 animate-spin text-primary" size={48} /><p className="font-black uppercase text-xs tracking-[0.2em] text-slate-300 text-center">Synchronizing Data...</p></div>
              ) : filteredOpps.length === 0 ? (
                <div className="py-24 text-center flex flex-col items-center justify-center bg-white rounded-[2.5rem] border-2 border-dashed border-slate-100 text-center"><div className="bg-slate-50 p-6 rounded-full text-slate-200 mb-4 text-center"><Briefcase size={64} strokeWidth={1.5} /></div><h3 className="text-xl font-bold text-slate-800 uppercase tracking-tight text-center">ไม่พบรายการโอกาสการขาย</h3><p className="text-slate-400 text-sm font-medium mt-1 uppercase tracking-widest opacity-60 text-center">ลองปรับเปลี่ยนตัวกรอง หรือค้นหาใหม่อีกครั้ง</p></div>
              ) : (
                (!selectedPipelineId || selectedPipelineId === 'all') ? (
                  <Card className="rounded-[2.5rem] border-none shadow-sm overflow-hidden bg-white text-left text-slate-900">
                    <Table className="text-left">
                      <TableHeader className="bg-slate-50/50 text-left">
                        <TableRow className="border-b text-left text-slate-900">
                          <TableHead className="py-6 pl-10 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left">Opportunity Name</TableHead>
                          <TableHead className="py-6 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left">Customer</TableHead>
                          <TableHead className="py-6 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left">Phone</TableHead>
                          <TableHead className="py-6 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left">Status</TableHead>
                          <TableHead className="py-6 text-[11px] font-black text-slate-400 uppercase tracking-widest text-right">Value</TableHead>
                          <TableHead className="py-6 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left">Added Date</TableHead>
                          <TableHead className="py-6 pr-10 text-right text-[11px] font-black text-slate-400 uppercase tracking-widest text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="text-left">
                        {paginatedOpps.map((opp, idx) => (
                          <TableRow key={opp.id} className="hover:bg-slate-50/30 border-b border-slate-50 last:border-none transition-colors cursor-pointer group text-left" onClick={() => setSelectedOppId(opp.id)}>
                            <TableCell className="py-5 pl-10 text-left">
                              <span className="font-bold text-slate-800 uppercase text-sm group-hover:text-primary transition-colors text-left">{opp.name}</span>
                            </TableCell>
                            <TableCell className="py-5 text-left">
                              <div className="flex items-center gap-2 text-left">
                                <UserIcon size={14} className="text-slate-400" />
                                <span className="font-medium text-slate-700 text-left">{opp.contact?.name || 'Unknown'}</span>
                              </div>
                            </TableCell>
                            <TableCell className="py-5 text-left">
                               <div className="flex items-center gap-2 text-left">
                                <Phone size={14} className="text-slate-400" />
                                <span className="font-medium text-slate-700 text-left">{opp.contact?.phone || '-'}</span>
                              </div>
                            </TableCell>
                            <TableCell className="py-5 text-left">
                              <Badge variant="outline" className={cn("text-[9px] font-black uppercase tracking-widest h-6 px-3 rounded-lg border text-center", (opp.status || '').toLowerCase() === 'won' ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : (opp.status || '').toLowerCase() === 'lost' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-blue-50 text-blue-700 border-blue-200')}>
                                {(opp.status || 'open').toUpperCase()}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-5 text-right text-right">
                              <span className="text-lg font-black text-emerald-600 tracking-tighter text-right">{formatCurrency(opp.monetaryValue)}</span>
                            </TableCell>
                            <TableCell className="py-5 text-slate-400 text-xs font-bold text-left">
                              {formatDateTime(opp.createdAt)}
                            </TableCell>
                            <TableCell className="py-5 pr-10 text-right text-right">
                              <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                {canManage && <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:bg-blue-50 text-blue-600 text-center" onClick={(e) => { e.stopPropagation(); setOpportunityToEdit(opp); setIsEditDialogOpen(true); }}><Edit2 size={16} /></Button>}
                                <ChevronRightIcon size={20} className="text-slate-300" />
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Card>
                ) : (
                  <ScrollArea className="w-full pb-6 no-print-scrollbar">
                    <div className="flex gap-4 min-h-[60vh] pb-4 text-left">
                      {selectedPipeline?.stages?.map((stage: any) => {
                        const stageOpps = opportunitiesByStage.get(stage.id) || [];
                        const stageTotal = stageOpps.reduce((sum, o) => sum + (o.monetaryValue || 0), 0);
                        return (
                          <div key={stage.id} className="flex-shrink-0 w-80 bg-slate-100/40 rounded-3xl flex flex-col border border-slate-200/50 text-left">
                            <div className="p-4 border-b bg-slate-50/80 rounded-t-3xl sticky top-0 z-10 text-left shadow-sm">
                              <div className="flex justify-between items-start mb-1 text-left">
                                <h3 className="font-black text-[11px] text-slate-700 uppercase tracking-widest line-clamp-1 flex-1 pr-2 text-left" title={stage.name}>{stage.name}</h3>
                                <Badge variant="secondary" className="h-5 px-2 text-[10px] font-black bg-white border-slate-100 text-slate-400 text-center">{stageOpps.length}</Badge>
                              </div>
                              <p className="text-emerald-600 font-black text-xs text-left">{formatCurrency(stageTotal)}</p>
                            </div>
                            <div className="flex-1 p-3 space-y-3 overflow-y-auto max-h-[70vh] chat-scrollbar text-left">{stageOpps.map(opp => renderOpportunityCard(opp))}{stageOpps.length === 0 && <div className="h-24 flex items-center justify-center border-2 border-dashed border-slate-200/50 rounded-2xl opacity-30 text-center"><span className="text-[10px] font-black uppercase tracking-widest text-center">No entries</span></div>}</div>
                          </div>
                        );
                      })}
                    </div>
                    <ScrollBar orientation="horizontal" className="bg-slate-200/50" />
                  </ScrollArea>
                )
              )}
            </div>
            {filteredOpps.length > pagination.pageSize && (
              <div className="flex items-center justify-between p-6 mt-10 bg-white rounded-[2rem] border shadow-sm text-left text-slate-900">
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-left">{filteredOpps.length} records found</div>
                  <div className="flex items-center gap-8 text-left text-slate-900">
                      <div className="flex items-center gap-4 text-left text-slate-900"><p className="text-[10px] font-black uppercase text-slate-400 tracking-widest text-left">Rows per page</p><Select value={`${pagination.pageSize}`} onValueChange={(value) => setPagination(prev => ({...prev, pageSize: Number(value), pageIndex: 0}))}><SelectTrigger className="h-9 w-[80px] rounded-xl border-slate-200 font-black text-[11px]"><SelectValue placeholder={pagination.pageSize} /></SelectTrigger><SelectContent side="top" className="text-slate-900"><SelectItem value="15">15</SelectItem><SelectItem value="30">30</SelectItem><SelectItem value="45">45</SelectItem><SelectItem value="60">60</SelectItem></SelectContent></Select></div>
                      <div className="text-[10px] font-black uppercase tracking-widest bg-slate-100 px-4 py-2.5 rounded-xl text-center">Page {pagination.pageIndex + 1} / {pageCount}</div>
                      <div className="flex items-center gap-2 text-left text-slate-900">
                          <Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                          <Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: Math.max(0, prev.pageIndex - 1)}))} disabled={pagination.pageIndex === 0}><ChevronLeftIcon className="h-5 w-5" /></Button>
                          <Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: Math.min(pageCount - 1, prev.pageIndex + 1)}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRightIcon className="h-5 w-5" /></Button>
                          <Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                      </div>
                  </div>
              </div>
            )}
          </div>
        )}
      </main>

      <Dialog open={isJsonViewerOpen} onOpenChange={setIsJsonViewerOpen}>
        <DialogContent className="max-w-4xl rounded-[2.5rem] p-0 border-none shadow-2xl overflow-hidden bg-white text-left">
          <DialogHeader className="p-10 pb-6 bg-slate-50 border-b text-left">
              <DialogTitle className="text-2xl font-black uppercase tracking-tight text-left">Raw Technical Data</DialogTitle>
              <DialogDescription className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1 text-left">JSON payload synchronized from GoHighLevel</DialogDescription>
          </DialogHeader>
          <div className="p-10 text-left">
            <div className="bg-slate-900 text-emerald-400 rounded-3xl p-8 max-h-[60vh] overflow-auto shadow-inner border border-white/5 ring-1 ring-white/10 text-left"><pre className="text-[11px] font-mono whitespace-pre-wrap leading-relaxed">{JSON.stringify(enrichedOpps, null, 2)}</pre></div>
          </div>
          <DialogFooter className="p-6 bg-slate-50 border-t flex justify-end text-left"><Button variant="ghost" onClick={() => setIsJsonViewerOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-11 px-8 text-slate-900">Close Viewer</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detailed Opportunity Dialog */}
      <OpportunityDetailDialog
        isOpen={!!selectedOppId}
        onOpenChange={(open) => !open && setSelectedOppId(null)}
        opportunity={selectedOpp}
        branch={branch}
        ghlUsersMap={ghlUsersMap}
        ghlUsers={ghlUsers || []}
        ghlCalendars={ghlCalendars || []}
        ghlContacts={ghlContacts || []}
        contactToOppMap={contactToOppMap}
        onEditClick={(opp) => {
            setOpportunityToEdit(opp);
            setIsEditDialogOpen(true);
        }}
      />

      <CreateOpportunityDialog isOpen={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen} branch={branch} accessToken={accessToken} locationId={locationId} pipelines={pipelines} contacts={ghlContacts} ghlUsers={ghlUsers} />
      <EditOpportunityDialog isOpen={isEditDialogOpen} onOpenChange={setIsEditDialogOpen} opportunity={opportunityToEdit} branch={branch} accessToken={accessToken} locationId={locationId} pipelines={pipelines} ghlUsers={ghlUsers} />
    </div>
  );
}
