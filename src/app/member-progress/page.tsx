'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { 
  Building,
  Loader2,
  Calendar,
  RefreshCw,
  User,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Settings,
  Copy,
  StickyNote,
  ClipboardList,
  MoreVertical,
  CheckCircle2,
  MinusCircle,
  XCircle,
  Megaphone,
  MessageSquare,
  CheckSquare,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Eye,
  CalendarPlus,
  Mail,
  Phone,
  Filter,
  UserCheck,
  UserX,
  Activity,
  Zap,
  Target
} from 'lucide-react';
import { format, addDays, startOfDay, endOfDay, isBefore, isAfter } from 'date-fns';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { collection, doc, query, orderBy, getDocs, writeBatch, setDoc, serverTimestamp } from 'firebase/firestore';
import type { Branch, GhlOpportunity, CustomerProgress, GHLUser, GHLContact } from '@/lib/types';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useDebounce } from 'use-debounce';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from '@/hooks/use-toast';
import { MemberProgressSettingsDialog } from '@/components/member-progress/settings-dialog';
import { cn, sleep } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

// --- Helpers ---
const convertToInputDate = (value: string | number | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const numberValue = typeof value === 'string' ? parseInt(value, 10) : Number(value);
    if (isNaN(numberValue) || numberValue === 0) return '';
    try {
        const date = new Date(String(numberValue).length === 10 ? numberValue * 1000 : numberValue);
        if (isNaN(date.getTime())) return '';
        return date.toISOString().split('T')[0];
    } catch (e) { return ''; }
};

// --- Sub-components ---

const SortableHeader = ({ label, sortKey, sortConfig, onSort, className = "" }: any) => {
    const isActive = sortConfig.key === sortKey;
    return (
      <th 
        scope="col" 
        className={cn("px-4 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:bg-slate-100/50 transition-colors", className)}
        onClick={() => onSort(sortKey)}
      >
        <div className="flex items-center gap-1.5 text-left">
          {label}
          <div className="flex flex-col text-slate-300">
             {isActive ? (
                sortConfig.direction === 'asc' ? <ArrowUp size={10} className="text-blue-500" /> : <ArrowDown size={10} className="text-blue-500" />
             ) : (
                <ArrowUpDown size={10} className="hover:text-slate-400 opacity-30" />
             )}
          </div>
        </div>
      </th>
    );
};

const EditableStat = ({ value, label, highlight }: any) => (
    <div className="flex flex-col items-center justify-center p-1">
      <span className="text-[9px] uppercase tracking-widest text-slate-400 font-black mb-0.5">{label}</span>
      <div className={cn(
            "w-12 px-1 py-0.5 text-center text-sm font-black rounded cursor-default",
            highlight ? 'text-blue-600' : 'text-slate-700'
        )}>
        {value ?? 0}
      </div>
    </div>
);

const MiniProgressSelector = ({ value }: any) => {
    const status = (value || 'unchanged').toLowerCase();
    return (
      <div className="flex bg-slate-100/80 p-0.5 rounded-lg border border-slate-200 w-full gap-0.5">
        <button 
          className={cn(
            "flex-1 flex justify-center items-center gap-0.5 py-1 px-1 rounded-md text-[9px] font-black tracking-tight transition-all overflow-hidden min-w-0 cursor-default",
            status === 'good' ? 'bg-emerald-50 text-emerald-700 shadow-sm border border-emerald-200' : 'text-slate-400 border border-transparent'
          )} 
          title="Good"
        >
          <CheckCircle2 size={10} className={cn("shrink-0", status === 'good' ? 'text-emerald-600' : 'opacity-40')} />
          <span className="truncate">Good</span>
        </button>
        <button 
          className={cn(
            "flex-1 flex justify-center items-center gap-0.5 py-1 px-1 rounded-md text-[9px] font-black tracking-tight transition-all overflow-hidden min-w-0 cursor-default",
            status === 'unchanged' ? 'bg-amber-50 text-amber-700 shadow-sm border border-amber-200' : 'text-slate-400 border border-transparent'
          )} 
          title="Unchanged"
        >
          <MinusCircle size={10} className={cn("shrink-0", status === 'unchanged' ? 'text-amber-600' : 'opacity-40')} />
          <span className="truncate">Unchanged</span>
        </button>
        <button 
          className={cn(
            "flex-1 flex justify-center items-center gap-0.5 py-1 px-1 rounded-md text-[9px] font-black tracking-tight transition-all overflow-hidden min-w-0 cursor-default",
            status === 'bad' ? 'bg-rose-50 text-rose-700 shadow-sm border border-rose-200' : 'text-slate-400 border border-transparent'
          )} 
          title="Bad"
        >
          <XCircle size={10} className={cn("shrink-0", status === 'bad' ? 'text-rose-600' : 'opacity-40')} />
          <span className="truncate">Bad</span>
        </button>
      </div>
    );
};

export default function MemberProgressPage() {
    const { user } = useUser();
    const searchParams = useSearchParams();
    const firestore = useFirestore();
    const branchId = searchParams.get('branchId');
    const { toast } = useToast();
    const pathname = usePathname();

    const [pipelines, setPipelines] = useState<any[]>([]);
    const [loadingPipelines, setLoadingPipelines] = useState(false);
    const [localProgress, setLocalProgress] = useState<Record<string, CustomerProgress>>({});
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm] = useDebounce(searchTerm, 300);
    const [assignedToFilter, setAssignedToFilter] = useState('all');
    const [groupFilter, setGroupFilter] = useState<'ALL' | 'ACTIVE' | 'RETENTION' | 'LOSS'>('ALL');
    const [progressFilter, setProgressFilter] = useState<'ALL' | 'good' | 'unchanged' | 'bad'>('ALL');
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 15 });
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [sortConfig, setSortConfig] = useState({ key: null as string | null, direction: 'asc' as 'asc' | 'desc' });
    const [extraData, setExtraData] = useState<Record<string, { note?: { body: string; date?: string }; task?: { title: string; date?: string; body?: string }; isLoading?: boolean; error?: string }>>({});
    const pendingRequests = useRef<Set<string>>(new Set());

    // --- Firebase Queries ---
    const branchQuery = useMemoFirebase(() => (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId, user]);
    const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

    const opportunitiesQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_opportunities'), orderBy('updatedAt', 'desc'));
    }, [firestore, branchId, user]);
    const { data: allOpportunitiesFromFirestore, isLoading: isFirestoreLoading } = useCollection<GhlOpportunity>(opportunitiesQuery);

    const customerProgressQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'customer_progress') : null, [firestore, user]);
    const { data: customerProgressData } = useCollection<CustomerProgress>(customerProgressQuery);

    const ghlUsersQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
    }, [firestore, branchId, user]);
    const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

    const isLoadingData = isFirestoreLoading || loadingPipelines || isLoadingGhlUsers;

    // --- Effect: Handle Trainer Filter from URL ---
    useEffect(() => {
      const tid = searchParams.get('trainerId');
      if (tid) {
        setAssignedToFilter(tid);
      }
    }, [searchParams]);

    // --- Effect: Initialize Local Progress ---
    useEffect(() => {
        if (customerProgressData) {
            const progressMap: Record<string, CustomerProgress> = {};
            customerProgressData.forEach(item => {
                progressMap[item.id] = item;
            });
            setLocalProgress(progressMap);
        }
    }, [customerProgressData]);

    const handleSort = (key: string) => {
        setSortConfig(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const fetchExtraData = useCallback(async (contactId: string) => {
        if (!branch || !branchId || pendingRequests.current.has(contactId)) return;
        pendingRequests.current.add(contactId);
        setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));
        const locId = branch.contactsLocationId || branch.opportunitiesLocationId || '';
        const v2 = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey;
        const v1 = branch.tasksApiKey || branch.contactsApiKey || branch.opportunitiesApiKey;
        const headers: HeadersInit = { 'x-ghl-api-key': (v2 || v1) as string, 'x-ghl-api-version': v2 ? 'v2' : 'v1', 'x-ghl-location-id': locId, 'Accept': 'application/json' };
        try {
            const [noteRes, taskRes] = await Promise.all([
                fetch(`/api/ghl/notes?contactId=${contactId}`, { headers }),
                fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers }),
            ]);
            const noteData = noteRes.ok ? await noteRes.json() : null;
            const taskData = taskRes.ok ? await taskRes.json() : null;
            setExtraData(prev => ({ ...prev, [contactId]: { note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded } : undefined, task: taskData?.tasks?.[0] ? { title: taskData.tasks[0].title, date: taskData.tasks[0].dueDate, body: taskData.tasks[0].body } : undefined, isLoading: false } }));
        } catch { setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false } })); }
        finally { pendingRequests.current.delete(contactId); }
    }, [branch, branchId]);

    const fetchPipelines = useCallback(async () => {
        if (!branch?.opportunitiesV2ApiKey || !branch?.opportunitiesLocationId) return;
        setLoadingPipelines(true);
        try {
            const url = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
            const response = await fetch(url, { method: 'GET', headers: { 'Authorization': `Bearer ${branch.opportunitiesV2ApiKey.trim()}`, 'Version': '2021-07-28', 'Accept': 'application/json' }});
            if (response.ok) {
                const data = await response.json();
                setPipelines(data.pipelines || []);
            }
        } catch (err) { console.warn("Failed to fetch pipelines:", err); } finally { setLoadingPipelines(false); }
    }, [branch]);

    useEffect(() => { if (branch) fetchPipelines(); }, [branch, fetchPipelines]);
    
    // --- Data Processing Memo ---
    const ghlUsersMap = useMemo(() => {
        const map = new Map<string, GHLUser>();
        ghlUsers?.forEach(user => map.set(user.id, user));
        return map;
    }, [ghlUsers]);

    const processedData = useMemo(() => {
        if (isFirestoreLoading || loadingPipelines || !allOpportunitiesFromFirestore || pipelines.length === 0) return [];
        
        const currentMembersPipeline = pipelines.find(p => p.name === "Current Members");
        if (!currentMembersPipeline) return [];

        const today = startOfDay(new Date());
        const oneMonthFromNow = endOfDay(addDays(today, 30));

        const list = allOpportunitiesFromFirestore
            .filter(opp => opp.pipelineId === currentMembersPipeline.id)
            .map(opp => {
                const contactId = opp.contact?.id || (opp as any).contactId;
                const progress = localProgress[contactId] || { id: contactId, purchased: 0, attended: 0, remaining: 0, progress: 'unchanged' };
                const staffName = opp.assignedTo ? (ghlUsersMap.get(opp.assignedTo)?.name || '') : '';
                return {
                    ...opp,
                    contactId,
                    progress,
                    staffName,
                    customerName: (opp.contact?.name || opp.name || '').trim(),
                    customerEmail: (opp.contact?.email || '').trim(),
                    customerPhone: (opp.contact?.phone || '').trim()
                };
            });

        // Filter
        let filtered = list.filter(item => {
            const searchLower = debouncedSearchTerm.toLowerCase();
            const matchesSearch = !searchLower || 
                item.customerName.toLowerCase().includes(searchLower) || 
                item.staffName.toLowerCase().includes(searchLower) || 
                item.contactId.toLowerCase().includes(searchLower) ||
                item.customerEmail.toLowerCase().includes(searchLower) ||
                item.customerPhone.includes(searchLower);
            
            if (!matchesSearch) return false;

            const matchesAssigned = assignedToFilter === 'all' || item.assignedTo === assignedToFilter;
            if (!matchesAssigned) return false;

            // Group Filters
            if (groupFilter !== 'ALL') {
                const remaining = item.progress.remaining || 0;
                const endDateStr = item.progress.membershipEndDate;
                const endDate = endDateStr ? startOfDay(new Date(endDateStr)) : null;
                
                const isExpired = endDate ? isBefore(endDate, today) : false;
                const isWithinOneMonth = endDate ? (endDate >= today && isBefore(endDate, oneMonthFromNow)) : false;

                if (groupFilter === 'ACTIVE') {
                    // Not expired AND Remaining > 0 AND NOT in retention period
                    if (isExpired || remaining === 0 || isWithinOneMonth) return false;
                }
                
                if (groupFilter === 'RETENTION') {
                    // Not expired AND Remaining > 0 AND Within one month
                    if (isExpired || remaining === 0 || !isWithinOneMonth) return false;
                }

                if (groupFilter === 'LOSS') {
                    // Expired OR Remaining == 0
                    if (!isExpired && remaining > 0) return false;
                }
            }

            if (progressFilter !== 'ALL' && item.progress.progress !== progressFilter) {
                return false;
            }

            return true;
        });

        // Sort
        if (sortConfig.key) {
            filtered.sort((a: any, b: any) => {
                let valA: any, valB: any;
                if (['purchased', 'attended', 'remaining', 'progress'].includes(sortConfig.key!)) {
                    valA = a.progress[sortConfig.key!] || 0;
                    valB = b.progress[sortConfig.key!] || 0;
                } else {
                    valA = a[sortConfig.key!] || '';
                    valB = b[sortConfig.key!] || '';
                }
                if (typeof valA === 'string') valA = valA.toLowerCase();
                if (typeof valB === 'string') valB = valB.toLowerCase();
                if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
                if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        }

        return filtered;
    }, [isFirestoreLoading, loadingPipelines, allOpportunitiesFromFirestore, pipelines, localProgress, ghlUsersMap, debouncedSearchTerm, assignedToFilter, sortConfig, groupFilter, progressFilter]);

    const paginatedMembers = useMemo(() => processedData.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize), [processedData, pagination]);
    const pageCount = Math.ceil(processedData.length / pagination.pageSize) || 1;

    useEffect(() => {
        if (paginatedMembers.length > 0) {
            paginatedMembers.forEach(m => { if (m.contactId && !extraData[m.contactId]) fetchExtraData(m.contactId); });
        }
    }, [paginatedMembers, fetchExtraData]);

    const handleSyncFromGHL = async () => {
        if (!branch || !firestore || processedData.length === 0) {
          toast({ title: 'Cannot Sync', description: 'Branch data or members not loaded yet.', variant: 'destructive' });
          return;
        }
        setIsSyncing(true);
        toast({ title: `Syncing progress for ${processedData.length} members...` });
        const BATCH_SIZE = 100; const DELAY = 11000;
        for (let i = 0; i < processedData.length; i += BATCH_SIZE) {
            const chunk = processedData.slice(i, i + BATCH_SIZE);
            const batch = writeBatch(firestore);
            await Promise.all(chunk.map(async (m) => {
                try {
                    const res = await fetch(`/api/ghl/contacts?contactId=${m.contactId}`, { headers: { 'x-ghl-api-key': branch.contactsV2ApiKey!, 'x-ghl-api-version': 'v2', 'x-ghl-location-id': branch.contactsLocationId! } });
                    if (res.ok) {
                        const data = await res.json();
                        const c = data.contact;
                        const findV = (fid?: string) => fid ? (c.customFields as any[])?.find(f => f.id === fid)?.value : undefined;
                        const update: any = {};
                        const pur = findV(branch.memberProgressPurchasedFieldId); if (pur !== undefined) update.purchased = Number(pur);
                        const att = findV(branch.memberProgressAttendedFieldId); if (att !== undefined) update.attended = Number(att);
                        const rem = findV(branch.memberProgressRemainingFieldId); if (rem !== undefined) update.remaining = Number(rem);
                        const crs = findV(branch.memberProgressCourseFieldId); if (crs !== undefined) update.course = String(crs);
                        const start = findV(branch.memberProgressStartFieldId); if (start !== undefined) update.membershipStartDate = String(start);
                        const end = findV(branch.memberProgressEndFieldId); if (end !== undefined) update.membershipEndDate = String(end);
                        if (Object.keys(update).length > 0) batch.set(doc(firestore, 'customer_progress', m.contactId), update, { merge: true });
                    }
                } catch (e) { console.error(e); }
            }));
            await batch.commit();
            if (i + BATCH_SIZE < processedData.length) await sleep(DELAY);
        }
        toast({ title: 'Sync Complete!' });
        setIsSyncing(false);
    };

    const allGhlUsersFiltered = useMemo(() => {
        if (!ghlUsers) return [];
        const unique = new Map<string, GHLUser>();
        ghlUsers.forEach(u => { if (!unique.has(u.id)) unique.set(u.id, u); });
        return Array.from(unique.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }, [ghlUsers]);

    const currentPath = `${pathname}?${searchParams.toString()}`;

    if (!branchId) return <div className="p-20 text-center text-slate-900"><Building className="w-16 h-16 mx-auto opacity-10 mb-4" /><h3 className="text-xl font-bold">Please select a branch</h3></div>;

    return (
        <TooltipProvider delayDuration={300}>
            <div className="p-4 sm:p-8 space-y-6 bg-slate-50/30 min-h-screen text-slate-900 font-body text-left">
                <style>{`
                    .custom-scrollbar::-webkit-scrollbar { width: 6px; }
                    .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                    .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
                `}</style>

                {/* Header Section */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left text-slate-900">
                    <div className="text-left">
                        <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">Member Progress</h1>
                        <p className="text-slate-400 font-bold text-xs uppercase tracking-widest mt-1 text-left">Branch: <span className="text-blue-600">{branch?.name || '...'}</span></p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap text-slate-900 text-left">
                        {/* Group Filter Buttons */}
                        <div className="flex p-1 bg-slate-100 rounded-xl mr-2 shadow-inner text-left">
                            <button 
                                onClick={() => setGroupFilter('ALL')} 
                                className={cn(
                                    "px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest", 
                                    groupFilter === 'ALL' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                                )}
                            >
                                All
                            </button>
                            <button 
                                onClick={() => setGroupFilter('ACTIVE')} 
                                className={cn(
                                    "px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1.5", 
                                    groupFilter === 'ACTIVE' ? "bg-white text-emerald-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                                )}
                            >
                                <UserCheck size={12} />
                                Active
                            </button>
                            <button 
                                onClick={() => setGroupFilter('RETENTION')} 
                                className={cn(
                                    "px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1.5", 
                                    groupFilter === 'RETENTION' ? "bg-white text-amber-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                                )}
                            >
                                <Target size={12} />
                                Retention
                            </button>
                            <button 
                                onClick={() => setGroupFilter('LOSS')} 
                                className={cn(
                                    "px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1.5", 
                                    groupFilter === 'LOSS' ? "bg-white text-rose-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                                )}
                            >
                                <UserX size={12} />
                                Loss
                            </button>
                        </div>

                        <Select value={progressFilter} onValueChange={(val: any) => setProgressFilter(val)}>
                            <SelectTrigger className="w-[150px] h-10 rounded-xl border-slate-200 bg-white font-bold text-xs uppercase text-slate-900 text-left">
                                <div className="flex items-center gap-2 text-left">
                                    <Activity className="h-3.5 w-3.5 text-slate-400" />
                                    <SelectValue placeholder="Progress" />
                                </div>
                            </SelectTrigger>
                            <SelectContent className="text-slate-900 text-left">
                                <SelectItem value="ALL">ALL PROGRESS</SelectItem>
                                <SelectItem value="good">GOOD</SelectItem>
                                <SelectItem value="unchanged">UNCHANGED</SelectItem>
                                <SelectItem value="bad">BAD</SelectItem>
                            </SelectContent>
                        </Select>

                        <div className="relative w-full sm:w-64 text-left">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input placeholder="Search name, phone, email, or ID..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-10 h-10 rounded-xl bg-white border-slate-200 text-slate-900" />
                        </div>

                        <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button 
                            variant="outline"
                            className="flex items-center justify-between gap-2 px-3 py-2 h-10 bg-white border border-slate-200 rounded-xl shadow-sm text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none transition-all"
                            >
                            <ArrowUpDown className="h-4 w-4 text-slate-500" />
                            <span className="hidden sm:inline">Sort</span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48 bg-white border border-slate-200 shadow-lg rounded-xl py-1 overflow-hidden z-40 text-left">
                            <DropdownMenuLabel className="px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider bg-slate-50/50 text-left text-slate-900">Sort By</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {[
                            { key: 'customerName', label: 'Member Name' },
                            { key: 'purchased', label: 'Purchased Sessions' },
                            { key: 'attended', label: 'Attended Sessions' },
                            { key: 'remaining', label: 'Remaining Sessions' }
                            ].map((option) => {
                            const isActive = sortConfig.key === option.key;
                            return (
                                <DropdownMenuItem
                                key={option.key}
                                onClick={() => handleSort(option.key)}
                                className={cn(
                                    "w-full flex items-center justify-between px-3 py-2 text-sm cursor-pointer transition-colors text-slate-900",
                                    isActive ? 'text-blue-600 bg-blue-50/50 font-medium' : 'text-slate-700 hover:bg-slate-50'
                                )}
                                >
                                <span>{option.label}</span>
                                {isActive && (
                                    sortConfig.direction === 'asc' ? <ArrowUp size={14} className="text-blue-500" /> : <ArrowDown size={14} className="text-blue-500" />
                                )}
                                </DropdownMenuItem>
                            );
                            })}
                        </DropdownMenuContent>
                        </DropdownMenu>

                        <Select value={assignedToFilter} onValueChange={setAssignedToFilter}>
                            <SelectTrigger className="w-[180px] h-10 rounded-xl border-slate-200 bg-white font-bold text-xs uppercase text-slate-900 text-left"><SelectValue placeholder="All Staff" /></SelectTrigger>
                            <SelectContent className="text-slate-900 text-left">
                                <SelectItem value="all">ALL STAFF</SelectItem>
                                {allGhlUsersFiltered.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <Button variant="outline" className="h-10 rounded-xl font-bold gap-2 text-blue-600 border-blue-100" onClick={handleSyncFromGHL} disabled={isSyncing || isLoadingData}>
                            {isSyncing ? <Loader2 className="animate-spin h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
                            Sync GHL
                        </Button>
                        <Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl text-slate-400 hover:text-slate-900" onClick={() => setIsSettingsOpen(true)}>
                            <Settings size={20} />
                        </Button>
                    </div>
                </div>

                {/* Table Card */}
                <div className="bg-white rounded-[2rem] shadow-sm border border-slate-200 overflow-hidden text-left text-slate-900">
                    <div className="overflow-x-auto text-left text-slate-900">
                        <table className="w-full table-fixed divide-y divide-slate-200 text-left text-slate-900">
                            <thead className="bg-slate-50/50 text-left">
                                <tr>
                                    <SortableHeader label="Member Profile" sortKey="customerName" sortConfig={sortConfig} onSort={handleSort} className="w-[28%] pl-8" />
                                    <th className="w-[18%] px-4 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Course & Dates</th>
                                    <SortableHeader label="Sessions" sortKey="purchased" sortConfig={sortConfig} onSort={handleSort} className="w-[18%] text-center" />
                                    <th className="w-[26%] px-4 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Latest Updates</th>
                                    <th className="w-[10%] px-4 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right pr-8">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white text-left text-slate-900">
                                {isLoadingData && paginatedMembers.length === 0 ? (
                                    <tr><td colSpan={5} className="py-24 text-center"><Loader2 className="animate-spin h-10 w-10 mx-auto text-primary text-slate-900" /></td></tr>
                                ) : paginatedMembers.length === 0 ? (
                                    <tr><td colSpan={5} className="py-24 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-slate-900 text-center">No members found</td></tr>
                                ) : paginatedMembers.map((m) => {
                                    const prog = m.progress;
                                    const extra = extraData[m.contactId] || {};
                                    const pct = prog.purchased > 0 ? (prog.attended / prog.purchased) * 100 : 0;
                                    return (
                                        <tr key={m.id} className="hover:bg-slate-50/40 transition-colors group text-left text-slate-900">
                                            <td className="py-6 pl-8 align-top text-left">
                                                <div className="flex flex-col text-left text-slate-900">
                                                    <span className="text-sm font-black text-slate-900 uppercase tracking-tight leading-tight text-left">{m.customerName}</span>
                                                    <div className="flex items-center gap-1.5 mt-1 text-slate-300 group/id w-fit text-left text-slate-900">
                                                        <span className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">{m.contactId}</span>
                                                        <button onClick={() => { navigator.clipboard.writeText(m.contactId); toast({ title: "Copied ID" }); }} className="opacity-0 group-hover/id:opacity-100 hover:text-blue-500 transition-all text-slate-900"><Copy size={12}/></button>
                                                    </div>
                                                    
                                                    <div className="mt-3 space-y-1 text-left">
                                                        {m.customerEmail && (
                                                            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium text-left text-slate-900">
                                                                <Mail size={12} className="text-slate-300" />
                                                                <span className="truncate max-w-[200px] text-slate-900">{m.customerEmail}</span>
                                                            </div>
                                                        )}
                                                        {m.customerPhone && (
                                                            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold text-left text-slate-900">
                                                                <Phone size={12} className="text-slate-300" />
                                                                <span className="text-slate-900">{m.customerPhone}</span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="mt-4 space-y-2 text-left">
                                                        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 text-left text-slate-900"><User size={13} className="text-slate-300" /><span className={cn("truncate", !m.staffName && "italic opacity-50")}>{m.staffName || 'Unassigned'}</span></div>
                                                        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 text-left text-slate-900">
                                                            <Megaphone size={13} className="text-slate-300" />
                                                            <div className="flex items-center gap-1.5 text-left">
                                                                <span className="text-primary font-black uppercase text-[10px] tracking-tight text-slate-900">{prog.wonBy || 'FB'}</span>
                                                                <span className="text-[10px] text-slate-300 text-slate-900">({prog.wonByDate ? format(new Date(prog.wonByDate), 'dd/MM/yy') : '-'})</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-6 px-4 align-top text-left text-slate-900">
                                                <div className="flex flex-col gap-4 text-left text-slate-900">
                                                    <div className="h-8 text-xs font-black uppercase border-transparent bg-transparent rounded-lg p-1.5 transition-all text-slate-900">
                                                        {prog.course || 'N/A'}
                                                    </div>
                                                    <div className="space-y-1.5 px-1 text-left">
                                                        <div className="flex items-center justify-between gap-2 p-1.5 bg-slate-50 rounded-lg border border-slate-100/50 text-left text-slate-900">
                                                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-left">Start</span>
                                                            <span className="text-[11px] font-bold text-slate-600 text-right">{prog.membershipStartDate ? format(new Date(prog.membershipStartDate), 'dd MMM yyyy') : '-'}</span>
                                                        </div>
                                                        <div className="flex items-center justify-between gap-2 p-1.5 bg-slate-50 rounded-lg border border-slate-100/50 text-left text-slate-900">
                                                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-left">End</span>
                                                            <span className="text-[11px] font-bold text-slate-600 text-right">{prog.membershipEndDate ? format(new Date(prog.membershipEndDate), 'dd MMM yyyy') : '-'}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-6 px-4 align-top text-left text-slate-900">
                                                <div className="bg-slate-50/50 rounded-2xl p-3 border border-slate-100 flex flex-col gap-4 text-center text-slate-900">
                                                    <div className="flex items-center justify-center divide-x divide-slate-200 text-slate-900 text-left">
                                                        <EditableStat label="Pur" value={prog.purchased} />
                                                        <EditableStat label="Att" value={prog.attended} />
                                                        <EditableStat label="Rem" value={prog.remaining} highlight />
                                                    </div>
                                                    <div className="px-2 text-left">
                                                        <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden shadow-inner text-left text-slate-900"><div className={cn("h-full transition-all duration-1000", pct >= 100 ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]' : 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.4)]')} style={{ width: `${Math.min(100, pct)}%` }} /></div>
                                                    </div>
                                                    <MiniProgressSelector value={prog.progress} />
                                                </div>
                                            </td>
                                            <td className="py-6 px-4 align-top text-left text-slate-900 text-left">
                                                <div className="space-y-4 text-left text-slate-900 text-left">
                                                    <div className='text-left text-slate-900 text-left'>
                                                        <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-300 uppercase tracking-[0.2em] mb-2 text-left text-slate-900"><MessageSquare size={11} className="text-amber-400" /> Note</div>
                                                        {extra.isLoading ? <Loader2 size={12} className="animate-spin text-slate-200" /> : extra.note ? (
                                                            <Tooltip>
                                                              <TooltipTrigger asChild>
                                                                <div className="bg-amber-50/30 border border-amber-100/50 rounded-xl p-3 space-y-1.5 shadow-sm text-left text-slate-900 cursor-help text-left">
                                                                    <div className="text-[11px] font-bold text-slate-700 leading-snug line-clamp-2 text-left text-slate-900" dangerouslySetInnerHTML={{ __html: extra.note.body }} />
                                                                    <p className="text-[8px] font-black text-amber-600 uppercase tracking-widest text-left text-slate-900">{extra.note.date ? format(new Date(extra.note.date), 'dd MMM yyyy, HH:mm') : '-'}</p>
                                                                </div>
                                                              </TooltipTrigger>
                                                              <TooltipContent side="left" className="w-[320px] p-4 bg-white border border-slate-200 shadow-xl rounded-2xl z-50 text-left text-slate-900">
                                                                <div className="text-xs text-slate-700 leading-relaxed font-medium prose prose-sm max-w-none text-left text-slate-900" dangerouslySetInnerHTML={{ __html: extra.note.body }} />
                                                              </TooltipContent>
                                                            </Tooltip>
                                                        ) : <span className="text-[11px] font-bold text-slate-300 italic uppercase tracking-tighter text-left text-slate-900">No Note</span>}
                                                    </div>
                                                    <div className='text-left text-slate-900 text-left'>
                                                        <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-300 uppercase tracking-[0.2em] mb-2 text-left text-slate-900 text-left"><CheckSquare size={11} className="text-blue-400" /> Task</div>
                                                        {extra.isLoading ? <Loader2 size={12} className="animate-spin text-slate-200" /> : extra.task ? (
                                                            <Tooltip>
                                                              <TooltipTrigger asChild>
                                                                <div className="flex items-center justify-between gap-3 bg-blue-50/30 border border-blue-100/50 rounded-xl p-3 shadow-sm text-left text-slate-900 cursor-help text-left">
                                                                    <span className="text-[11px] font-bold text-slate-700 truncate uppercase tracking-tight text-left text-slate-900">{extra.task.title}</span>
                                                                    <span className="text-[8px] font-black text-blue-600 uppercase tracking-widest whitespace-nowrap text-right text-slate-900">{extra.task.date ? format(new Date(extra.task.date), 'dd MMM yyyy, HH:mm') : '-'}</span>
                                                                </div>
                                                              </TooltipTrigger>
                                                              <TooltipContent side="left" className="w-[320px] p-4 bg-white border border-slate-200 shadow-xl rounded-2xl z-50 text-left">
                                                                <div className="space-y-2 text-left text-slate-900">
                                                                  <p className="font-bold text-sm text-blue-600 uppercase text-left">{extra.task.title}</p>
                                                                  {extra.task.body && <div className="text-xs text-slate-600 leading-relaxed text-left text-slate-900" dangerouslySetInnerHTML={{ __html: extra.task.body }} />}
                                                                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest pt-2 border-t text-left">Due: {extra.task.date ? format(new Date(extra.task.date), 'dd MMM yyyy, HH:mm') : '-'}</p>
                                                                </div>
                                                              </TooltipContent>
                                                            </Tooltip>
                                                        ) : <span className="text-[11px] font-bold text-slate-300 italic uppercase tracking-tighter text-left text-slate-900 text-left">No Task</span>}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-6 pr-8 align-middle text-right text-slate-900">
                                                <div className="flex flex-col items-end gap-2 text-right text-slate-900">
                                                    <Button asChild size="sm" variant="outline" className="h-8 rounded-xl font-bold uppercase text-[10px] tracking-tight bg-white border-slate-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 shadow-sm w-24 justify-center text-slate-900"><Link href={`/member-progress/${m.id}?branchId=${branchId}`}><Eye size={12} className="mr-1.5 text-slate-900" /> Details</Link></Button>
                                                    <Button asChild size="sm" variant="outline" className="h-8 rounded-xl font-bold uppercase text-[10px] tracking-tight bg-blue-600 text-white hover:bg-blue-700 border-none shadow-md shadow-blue-100 w-24 justify-center text-white"><Link href={`/ghl-appointments?branchId=${branchId}&contactId=${m.contactId}&ref=${encodeURIComponent(currentPath)}`}><CalendarPlus size={12} className="mr-1.5" /> Appt.</Link></Button>
                                                    <button className="flex items-center justify-center gap-1 text-[9px] font-black text-slate-300 uppercase tracking-widest mt-2 hover:text-slate-600 transition-colors w-24 text-slate-900 text-center">More <MoreVertical size={12}/></button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer Section */}
                    <div className="bg-slate-50/50 px-8 py-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-left text-slate-900">
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.15em] text-slate-900 text-left">Showing <span className="text-slate-900 font-black">{processedData.length}</span> Members in {branch?.name}</p>
                        {processedData.length > pagination.pageSize && (
                            <div className="flex items-center gap-4 text-slate-900 text-left">
                                 <div className="flex items-center gap-2 text-slate-900 text-left">
                                    <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest text-slate-900">Rows per page</p>
                                    <Select value={`${pagination.pageSize}`} onValueChange={(val) => setPagination(prev => ({...prev, pageSize: Number(val), pageIndex: 0}))}>
                                        <SelectTrigger className="h-8 w-[70px] rounded-lg border-slate-200 font-bold text-xs text-slate-900"><SelectValue /></SelectTrigger>
                                        <SelectContent side="top" className="text-slate-900 text-left">
                                            {[15, 30, 45, 60].map(s => <SelectItem key={s} value={String(s)}>{s}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-900 text-left">
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft size={16} /></Button>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeft size={16} /></Button>
                                    <div className="bg-white px-3 py-1 rounded-lg border border-slate-200 text-[10px] font-black text-slate-700 uppercase tracking-widest text-center text-slate-900">Page {pagination.pageIndex + 1} / {pageCount}</div>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex + 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight size={16} /></Button>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight size={16} /></Button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <MemberProgressSettingsDialog branch={branch} isOpen={isSettingsOpen} onOpenChange={setIsSettingsOpen} />
            </div>
        </TooltipProvider>
    );
}
