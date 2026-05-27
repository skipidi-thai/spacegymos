'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { 
  Building,
  Loader2,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  ChevronsRight,
  Copy,
  Calendar,
  StickyNote,
  ClipboardList,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  MoreVertical,
  CheckCircle2,
  MinusCircle,
  XCircle,
  User,
  Megaphone,
  MessageSquare,
  CheckSquare,
  Eye,
  CalendarPlus,
  Briefcase,
  Mail,
  Phone
} from 'lucide-react';
import { format } from 'date-fns';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, doc, setDoc, getDocs, writeBatch } from 'firebase/firestore';
import type { Branch, GhlOpportunity, CustomerProgress, GHLUser, GHLContact } from '@/lib/types';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDebounce } from 'use-debounce';
import { Button } from '@/components/ui/button';
import { 
    Select, 
    SelectContent, 
    SelectItem, 
    SelectTrigger, 
    SelectValue 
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
import { cn, sleep } from '@/lib/utils';
import { format as dateFnsFormat } from 'date-fns';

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
        <div className="flex items-center gap-1.5">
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

const EditableStat = ({ value, label, highlight, onChange }: any) => (
    <div className="flex flex-col items-center justify-center p-1">
      <span className="text-[9px] uppercase tracking-widest text-slate-400 font-black mb-0.5">{label}</span>
      <input 
        type="number" 
        value={value ?? 0} 
        onChange={(e) => onChange(e.target.value)}
        className={cn(
            "w-12 px-1 py-0.5 text-center text-sm font-black bg-transparent border border-transparent hover:bg-slate-200 focus:bg-white focus:border-blue-500 rounded transition-all outline-none",
            highlight ? 'text-blue-600' : 'text-slate-700'
        )}
      />
    </div>
);

const MiniProgressSelector = ({ value, onChange }: any) => {
    const status = (value || 'unchanged').toLowerCase();
    return (
      <div className="flex bg-slate-100/80 p-0.5 rounded-lg border border-slate-200 w-full gap-0.5">
        <button 
          onClick={() => onChange('good')}
          className={cn(
            "flex-1 flex justify-center items-center gap-0.5 py-1 px-1 rounded-md text-[9px] font-black tracking-tight transition-all overflow-hidden min-w-0",
            status === 'good' ? 'bg-emerald-50 text-emerald-700 shadow-sm border border-emerald-200' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 border border-transparent'
          )} 
          title="Good"
        >
          <CheckCircle2 size={10} className={cn("shrink-0", status === 'good' ? 'text-emerald-600' : 'opacity-40')} />
          <span className="truncate">Good</span>
        </button>
        <button 
          onClick={() => onChange('unchanged')}
          className={cn(
            "flex-1 flex justify-center items-center gap-0.5 py-1 px-1 rounded-md text-[9px] font-black tracking-tight transition-all overflow-hidden min-w-0",
            status === 'unchanged' ? 'bg-amber-50 text-amber-700 shadow-sm border border-amber-200' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 border border-transparent'
          )} 
          title="Unchanged"
        >
          <MinusCircle size={10} className={cn("shrink-0", status === 'unchanged' ? 'text-amber-600' : 'opacity-40')} />
          <span className="truncate">Unchanged</span>
        </button>
        <button 
          onClick={() => onChange('bad')}
          className={cn(
            "flex-1 flex justify-center items-center gap-0.5 py-1 px-1 rounded-md text-[9px] font-black tracking-tight transition-all overflow-hidden min-w-0",
            status === 'bad' ? 'bg-rose-50 text-rose-700 shadow-sm border border-rose-200' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 border border-transparent'
          )} 
          title="Bad"
        >
          <XCircle size={10} className={cn("shrink-0", status === 'bad' ? 'text-rose-600' : 'opacity-40')} />
          <span className="truncate">Bad</span>
        </button>
      </div>
    );
};

type MemberWithBranch = GhlOpportunity & { branchName: string; branchId: string };

export default function MemberProgressAllPage() {
    const { user } = useUser();
    const firestore = useFirestore();
    const { toast } = useToast();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    // Data fetching states
    const [allMembers, setAllMembers] = useState<MemberWithBranch[]>([]);
    const [allGhlUsers, setAllGhlUsers] = useState<GHLUser[]>([]);
    const [localProgress, setLocalProgress] = useState<Record<string, CustomerProgress>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [extraData, setExtraData] = useState<Record<string, { note?: { body: string; date?: string }; task?: { title: string; date?: string }; isLoading?: boolean; error?: string }>>({});
    const pendingRequests = useRef<Set<string>>(new Set());

    // Filters & Sorting
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm] = useDebounce(searchTerm, 300);
    const [assignedToFilter, setAssignedToFilter] = useState('all');
    const [branchFilter, setBranchFilter] = useState('all');
    const [sortConfig, setSortConfig] = useState({ key: null as string | null, direction: 'asc' as 'asc' | 'desc' });

    // Pagination
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 15 });
    const [debouncedProgress] = useDebounce(localProgress, 1000);

    // All branches query
    const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
    const { data: branches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);
    
    // All customer progress query
    const customerProgressQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'customer_progress') : null, [firestore, user]);
    const { data: customerProgressData } = useCollection<CustomerProgress>(customerProgressQuery);

    // Effect to fetch all data from all branches
    useEffect(() => {
        if (!firestore || !branches || !user) return;
        
        const fetchAllData = async () => {
            setIsLoading(true);
            const members: MemberWithBranch[] = [];
            const users: GHLUser[] = [];
            const userIds = new Set<string>();

            for (const branch of branches) {
                const branchPath = `branches/${branch.id}`;
                const [oppsSnap, usersSnap, pipelinesSnap] = await Promise.all([
                    getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
                    getDocs(collection(firestore, branchPath, 'ghl_users')),
                    branch.opportunitiesV2ApiKey && branch.opportunitiesLocationId 
                    ? fetch(`https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId?.trim()}`, {
                        method: 'GET',
                        headers: { 'Authorization': `Bearer ${branch.opportunitiesV2ApiKey?.trim()}`, 'Version': '2021-07-28', 'Accept': 'application/json' }
                    }).then(res => res.json()).catch(() => ({pipelines: []}))
                    : Promise.resolve({pipelines: []})
                ]);
                
                const currentMembersPipeline = pipelinesSnap.pipelines?.find((p: any) => p.name === "Current Members");
                if (currentMembersPipeline) {
                    oppsSnap.docs.forEach(doc => {
                        const opp = doc.data() as GhlOpportunity;
                        if (opp.pipelineId === currentMembersPipeline.id) {
                            members.push({ ...opp, branchName: branch.name, branchId: branch.id });
                        }
                    });
                }
                
                usersSnap.docs.forEach(doc => {
                    const u = doc.data() as GHLUser;
                    if (!userIds.has(u.id)) { users.push(u); userIds.add(u.id); }
                });
            }

            setAllMembers(members);
            setAllGhlUsers(users.sort((a, b) => a.name.localeCompare(b.name)));
            setIsLoading(false);
        };

        fetchAllData();
    }, [firestore, branches, user]);

    useEffect(() => {
        if (customerProgressData) {
            const progressMap: Record<string, CustomerProgress> = {};
            customerProgressData.forEach(item => { progressMap[item.id] = item; });
            setLocalProgress(progressMap);
        }
    }, [customerProgressData]);

    useEffect(() => {
        if (Object.keys(debouncedProgress).length === 0 || !firestore || !user) return;
        const saveChanges = async () => {
            const batch = writeBatch(firestore);
            for (const contactId in debouncedProgress) {
                const progress = debouncedProgress[contactId];
                if (progress && contactId) {
                    batch.set(doc(firestore, 'customer_progress', contactId), progress, { merge: true });
                }
            }
            try { await batch.commit(); } catch (e) { console.error(e); }
        };
        saveChanges();
    }, [debouncedProgress, firestore, user]);
    
    const handleProgressChange = (contactId: string, field: keyof Omit<CustomerProgress, 'id'>, value: any) => {
        setLocalProgress(prev => ({
            ...prev,
            [contactId]: {
                ...(prev[contactId] || { id: contactId, wonBy: 'facebook', wonBy2: 'none', progress: 'unchanged' }),
                [field]: value,
            },
        }));
    };

    const fetchExtraData = useCallback(async (contactId: string, bId: string) => {
        if (!branches || pendingRequests.current.has(contactId)) return;
        const b = branches.find(item => item.id === bId);
        if (!b) return;
        pendingRequests.current.add(contactId);
        setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));
        const locId = b.contactsLocationId || b.opportunitiesLocationId || '';
        const v2 = b.tasksV2ApiKey || b.contactsV2ApiKey || b.opportunitiesV2ApiKey;
        const v1 = b.tasksApiKey || b.contactsApiKey || b.opportunitiesApiKey;
        const headers: HeadersInit = { 'x-ghl-api-key': (v2 || v1) as string, 'x-ghl-api-version': v2 ? 'v2' : 'v1', 'x-ghl-location-id': locId, 'Accept': 'application/json' };
        try {
            const [noteRes, taskRes] = await Promise.all([
                fetch(`/api/ghl/notes?contactId=${contactId}`, { headers }),
                fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers })
            ]);
            const noteData = noteRes.ok ? await noteRes.json() : null;
            const taskData = taskRes.ok ? await taskRes.json() : null;
            setExtraData(prev => ({ ...prev, [contactId]: { note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded } : undefined, task: taskData?.tasks?.[0] ? { title: taskData.tasks[0].title, date: taskData.tasks[0].dueDate } : undefined, isLoading: false } }));
        } catch { setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false } })); }
    }, [branches]);

    const handleSort = (key: string) => {
        setSortConfig(prev => ({ key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc' }));
    };

    const ghlUsersMap = useMemo(() => new Map(allGhlUsers.map(user => [user.id, user])), [allGhlUsers]);

    const processedData = useMemo(() => {
        const list = allMembers.map(opp => {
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

        let filtered = list.filter(item => {
            const searchLower = debouncedSearchTerm.toLowerCase();
            const matchesSearch = !searchLower || 
                item.customerName.toLowerCase().includes(searchLower) || 
                item.staffName.toLowerCase().includes(searchLower) || 
                (item.branchName || '').toLowerCase().includes(searchLower) ||
                item.customerEmail.toLowerCase().includes(searchLower) ||
                item.customerPhone.includes(searchLower) ||
                item.contactId.toLowerCase().includes(searchLower);
            const matchesBranch = branchFilter === 'all' || item.branchId === branchFilter;
            const matchesAssigned = assignedToFilter === 'all' || item.assignedTo === assignedToFilter;
            return matchesSearch && matchesAssigned && matchesBranch;
        });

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
    }, [allMembers, localProgress, ghlUsersMap, debouncedSearchTerm, branchFilter, assignedToFilter, sortConfig]);

    const paginatedMembers = useMemo(() => processedData.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize), [processedData, pagination]);
    const pageCount = Math.ceil(processedData.length / pagination.pageSize) || 1;

    useEffect(() => {
        if (paginatedMembers.length > 0 && branches && user) {
            paginatedMembers.forEach(m => { if (m.contactId && !extraData[m.contactId]) fetchExtraData(m.contactId, m.branchId); });
        }
    }, [paginatedMembers, branches, fetchExtraData, extraData, user]);

    const currentPath = `${pathname}?${searchParams.toString()}`;

    return (
        <div className="p-4 sm:p-8 space-y-6 bg-slate-50/30 min-h-screen text-slate-900 font-body text-left">
            <style>{`
                .custom-scrollbar::-webkit-scrollbar { width: 6px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
            `}</style>

            {/* Header Section */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left">
                <div className="text-left text-slate-900">
                    <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">Member Progress All</h1>
                    <p className="text-slate-400 font-bold text-xs uppercase tracking-widest mt-1 text-left">Company Overview Across All Branches</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-slate-900">
                    <div className="relative w-full sm:w-64">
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
                      <DropdownMenuContent align="end" className="w-48 bg-white border border-slate-200 shadow-lg rounded-xl py-1 overflow-hidden z-40 text-slate-900">
                        <DropdownMenuLabel className="px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider bg-slate-50/50">Sort By</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {[
                          { key: 'customerName', label: 'Member Name' },
                          { key: 'purchased', label: 'Purchased Sessions' },
                          { key: 'attended', label: 'Attended Sessions' },
                          { key: 'remaining', label: 'Remaining Sessions' },
                          { key: 'progress', label: 'Progress Status' }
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

                    <Select value={branchFilter} onValueChange={setBranchFilter}>
                        <SelectTrigger className="w-[180px] h-10 rounded-xl border-slate-200 bg-white font-bold text-xs uppercase text-slate-900"><SelectValue placeholder="All Branches" /></SelectTrigger>
                        <SelectContent className="text-slate-900">{branches?.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}<SelectItem value="all">ALL BRANCHES</SelectItem></SelectContent>
                    </Select>
                </div>
            </div>

            <Card className="border-none shadow-sm rounded-[2rem] overflow-hidden bg-white text-left text-slate-900">
                <div className="overflow-x-auto text-left text-slate-900">
                    <table className="w-full table-fixed divide-y divide-slate-200 text-left text-slate-900">
                        <thead className="bg-slate-50/50">
                            <tr>
                                <SortableHeader label="Member Profile" sortKey="customerName" sortConfig={sortConfig} onSort={handleSort} className="w-[28%] pl-8" />
                                <th className="w-[18%] px-4 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Course & Dates</th>
                                <SortableHeader label="Sessions" sortKey="purchased" sortConfig={sortConfig} onSort={handleSort} className="w-[18%] text-center" />
                                <th className="w-[26%] px-4 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Latest Updates</th>
                                <th className="w-[10%] px-4 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right pr-8">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white text-left text-slate-900">
                            {isLoading && paginatedMembers.length === 0 ? (
                                <tr><td colSpan={5} className="py-24 text-center"><Loader2 className="animate-spin h-10 w-10 mx-auto text-primary text-slate-900" /></td></tr>
                            ) : paginatedMembers.length === 0 ? (
                                <tr><td colSpan={5} className="py-24 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-center text-slate-900">No members found</td></tr>
                            ) : paginatedMembers.map((m) => {
                                const prog = m.progress;
                                const extra = extraData[m.contactId] || {};
                                const pct = prog.purchased > 0 ? (prog.attended / prog.purchased) * 100 : 0;
                                return (
                                    <tr key={m.id} className="hover:bg-slate-50/40 transition-colors group text-left text-slate-900">
                                        <td className="py-6 pl-8 align-top text-left text-slate-900">
                                            <div className="flex flex-col text-left text-slate-900">
                                                <span className="text-sm font-black text-slate-900 uppercase tracking-tight leading-tight text-left">{m.customerName}</span>
                                                <div className="flex items-center gap-1.5 mt-1 text-slate-300 group/id w-fit text-left text-slate-900">
                                                    <span className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">{m.contactId}</span>
                                                    <button onClick={() => { navigator.clipboard.writeText(m.contactId); toast({ title: "Copied ID" }); }} className="opacity-0 group-hover/id:opacity-100 hover:text-blue-500 transition-all"><Copy size={12}/></button>
                                                </div>

                                                <div className="mt-3 space-y-1 text-left">
                                                    {m.customerEmail && (
                                                        <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
                                                            <Mail size={12} className="text-slate-300" />
                                                            <span className="truncate max-w-[200px]">{m.customerEmail}</span>
                                                        </div>
                                                    )}
                                                    {m.customerPhone && (
                                                        <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold">
                                                            <Phone size={12} className="text-slate-300" />
                                                            <span>{m.customerPhone}</span>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="mt-4 space-y-2 text-left text-slate-900">
                                                    <div className="flex items-center gap-2 text-[10px] font-black text-blue-600 uppercase tracking-tight text-left"><Building size={12} className="text-blue-300" />{m.branchName}</div>
                                                    <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 text-left"><User size={13} className="text-slate-300" /><span>{m.staffName || 'Unassigned'}</span></div>
                                                    <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 text-left"><Megaphone size={13} className="text-slate-300" /><span className="text-primary font-black uppercase text-[10px] tracking-tight">{prog.wonBy || 'FB'}</span></div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-6 px-4 align-top text-left text-slate-900">
                                            <div className="flex flex-col gap-4 text-left text-slate-900">
                                                <Input 
                                                    value={prog.course || ''} 
                                                    onChange={(e) => handleProgressChange(m.contactId, 'course', e.target.value)}
                                                    className="h-8 text-xs font-black uppercase border-transparent bg-transparent hover:bg-slate-50 focus:bg-white focus:border-blue-500 rounded-lg p-1.5 transition-all text-slate-900"
                                                />
                                                <div className="space-y-1.5 px-1 text-left text-slate-900">
                                                    <div className="flex items-center justify-between gap-2 p-1.5 bg-slate-50 rounded-lg border border-slate-100/50 text-left text-slate-900">
                                                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-left">Start</span>
                                                        <input type="date" value={convertToInputDate(prog.membershipStartDate)} onChange={(e) => handleProgressChange(m.contactId, 'membershipStartDate', e.target.value)} className="bg-transparent border-none outline-none text-[11px] font-bold text-slate-600 text-right w-24 text-slate-900" />
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2 p-1.5 bg-slate-50 rounded-lg border border-slate-100/50 text-left text-slate-900">
                                                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-left">End</span>
                                                        <input type="date" value={convertToInputDate(prog.membershipEndDate)} onChange={(e) => handleProgressChange(m.contactId, 'membershipEndDate', e.target.value)} className="bg-transparent border-none outline-none text-[11px] font-bold text-slate-600 text-right w-24 text-slate-900" />
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-6 px-4 align-top text-left text-slate-900">
                                            <div className="bg-slate-50/50 rounded-2xl p-3 border border-slate-100 flex flex-col gap-4 text-center text-slate-900">
                                                <div className="flex items-center justify-center divide-x divide-slate-200 text-slate-900">
                                                    <EditableStat label="Pur" value={prog.purchased} onChange={(v: any) => handleProgressChange(m.contactId, 'purchased', parseInt(v) || 0)} />
                                                    <EditableStat label="Att" value={prog.attended} onChange={(v: any) => handleProgressChange(m.contactId, 'attended', parseInt(v) || 0)} />
                                                    <EditableStat label="Rem" value={prog.remaining} highlight onChange={(v: any) => handleProgressChange(m.contactId, 'remaining', parseInt(v) || 0)} />
                                                </div>
                                                <div className="px-2 text-slate-900">
                                                    <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden shadow-inner text-slate-900"><div className={cn("h-full transition-all duration-1000", pct >= 100 ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]' : 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.4)]')} style={{ width: `${Math.min(100, pct)}%` }} /></div>
                                                </div>
                                                <MiniProgressSelector value={prog.progress} onChange={(val: any) => handleProgressChange(m.contactId, 'progress', val)} />
                                            </div>
                                        </td>
                                        <td className="py-6 px-4 align-top text-left text-slate-900">
                                            <div className="space-y-4 text-left text-slate-900">
                                                <div className='text-left text-slate-900'>
                                                    <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-300 uppercase tracking-[0.2em] mb-2 text-left text-slate-900"><MessageSquare size={11} className="text-amber-400" /> Note</div>
                                                    {extra.isLoading ? <Loader2 size={12} className="animate-spin text-slate-200" /> : extra.note ? (
                                                        <div className="bg-amber-50/30 border border-amber-100/50 rounded-xl p-3 space-y-1.5 shadow-sm text-left text-slate-900">
                                                            <div className="text-[11px] font-bold text-slate-700 leading-snug line-clamp-2 text-left text-slate-900" dangerouslySetInnerHTML={{ __html: extra.note.body }} />
                                                            <p className="text-[8px] font-black text-amber-600 uppercase tracking-widest text-left text-slate-900">{extra.note.date ? dateFnsFormat(new Date(extra.note.date), 'dd MMM yyyy, HH:mm') : '-'}</p>
                                                        </div>
                                                    ) : <span className="text-[11px] font-bold text-slate-300 italic uppercase tracking-tighter text-left text-slate-900">No Note</span>}
                                                </div>
                                                <div className='text-left text-slate-900'>
                                                    <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-300 uppercase tracking-[0.2em] mb-2 text-left text-slate-900"><CheckSquare size={11} className="text-blue-400" /> Task</div>
                                                    {extra.isLoading ? <Loader2 size={12} className="animate-spin text-slate-200" /> : extra.task ? (
                                                        <div className="flex items-center justify-between gap-3 bg-blue-50/30 border border-blue-100/50 rounded-xl p-3 shadow-sm text-left text-slate-900">
                                                            <span className="text-[11px] font-bold text-slate-700 truncate uppercase tracking-tight text-left text-slate-900">{extra.task.title}</span>
                                                            <span className="text-[8px] font-black text-blue-600 uppercase tracking-widest whitespace-nowrap text-right">{extra.task.date ? dateFnsFormat(new Date(extra.task.date), 'dd MMM yyyy, HH:mm') : '-'}</span>
                                                        </div>
                                                    ) : <span className="text-[11px] font-bold text-slate-300 italic uppercase tracking-tighter text-left text-slate-900">No Task</span>}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-6 pr-8 align-middle text-right text-slate-900">
                                            <div className="flex flex-col items-end gap-2 text-right text-slate-900">
                                                <Button asChild size="sm" variant="outline" className="h-8 rounded-xl font-bold uppercase text-[10px] tracking-tight bg-white border-slate-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 shadow-sm w-24 justify-center text-slate-900"><Link href={`/member-progress/${m.id}?branchId=${m.branchId}`}><Eye size={12} className="mr-1.5 text-slate-900" /> Details</Link></Button>
                                                <Button asChild size="sm" variant="outline" className="h-8 rounded-xl font-bold uppercase text-[10px] tracking-tight bg-blue-600 text-white hover:bg-blue-700 border-none shadow-md shadow-blue-100 w-24 justify-center text-slate-900"><Link href={`/ghl-appointments?branchId=${m.branchId}&contactId=${m.contactId}&ref=${encodeURIComponent(currentPath)}`}><CalendarPlus size={12} className="mr-1.5 text-white" /> Appt.</Link></Button>
                                                <button className="flex items-center justify-center gap-1 text-[9px] font-black text-slate-300 uppercase tracking-widest mt-2 hover:text-slate-600 transition-colors w-24 text-slate-900">More <MoreVertical size={12}/></button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <div className="bg-slate-50/50 px-8 py-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-left text-slate-900">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.15em] text-slate-900 text-left">Showing <span className="text-slate-900 font-black">{processedData.length}</span> Members Across Company</p>
                    {processedData.length > pagination.pageSize && (
                        <div className="flex items-center gap-4 text-slate-900 text-left">
                             <div className="flex items-center gap-2 text-slate-900 text-left">
                                <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest text-left">Rows per page</p>
                                <Select value={`${pagination.pageSize}`} onValueChange={(val) => setPagination(prev => ({...prev, pageSize: Number(val), pageIndex: 0}))}>
                                    <SelectTrigger className="h-8 w-[70px] rounded-lg border-slate-200 font-bold text-xs text-slate-900"><SelectValue /></SelectTrigger>
                                    <SelectContent side="top" className="text-slate-900 text-left">
                                        {[15, 30, 45, 60].map(s => <SelectItem key={s} value={String(s)}>{s}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex items-center gap-1.5 text-slate-900 text-left text-slate-900">
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4 text-slate-900" /></Button>
                                <div className="bg-white px-3 py-1 rounded-lg border border-slate-200 text-[10px] font-black text-slate-700 uppercase tracking-widest text-center">Page {pagination.pageIndex + 1} / {pageCount}</div>
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex + 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRightIcon className="h-4 w-4" /></Button>
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-200 text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                            </div>
                        </div>
                    )}
                </div>
            </Card>
        </div>
    );
}
