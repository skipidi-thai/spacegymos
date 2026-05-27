'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Building, 
  Loader2, 
  RefreshCw, 
  User as UserIcon, 
  Search, 
  ChevronLeft as ChevronLeftIcon, 
  ChevronRight as ChevronRightIcon, 
  ChevronsLeft, 
  ChevronsRight, 
  Copy, 
  ClipboardList, 
  ArrowLeft, 
  Filter, 
  Check, 
  ChevronDown, 
  List, 
  Phone, 
  FileJson, 
  Zap,
  CheckCircle2,
  Clock,
  Download,
  Calendar as CalendarIcon,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Trash2,
  AlertTriangle
} from 'lucide-react';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { collection, query, orderBy, doc, getDocs, where, documentId, setDoc, writeBatch, deleteDoc } from 'firebase/firestore';
import type { Branch, GhlOpportunity, GHLUser, GHLContact } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useDebounce } from 'use-debounce';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { cn, sleep } from '@/lib/utils';
import { format, isSameDay, startOfDay, endOfDay, isBefore, isAfter } from 'date-fns';
import { TaskManagementDialog } from '@/components/shared/task-management-dialog';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

type SortDirection = 'asc' | 'desc' | null;

export default function GHLTasksAllPage() {
    const { user } = useUser();
    const searchParams = useSearchParams();
    const router = useRouter();
    const firestore = useFirestore();
    const { toast } = useToast();
    const branchId = searchParams.get('branchId');

    const [pipelines, setPipelines] = useState<any[]>([]);
    const [loadingPipelines, setLoadingPipelines] = useState(false);
    
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm] = useDebounce(searchTerm, 300);
    const [assignedToFilter, setAssignedToFilter] = useState('all');
    const [selectedPipelineId, setSelectedPipelineId] = useState('all');
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');
    const [timeframeFilter, setTimeframeFilter] = useState<'ALL' | 'TODAY' | 'OVERDUE' | 'UPCOMING'>('ALL');
    
    const [dueDateRange, setDueDateRange] = useState<DateRange | undefined>(undefined);
    
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 15 });
    const [syncing, setSyncing] = useState(false);
    const [isSyncingAllTasks, setIsSyncingAllTasks] = useState(false);
    const [syncProgress, setSyncProgress] = useState({ current: 0, total: 0 });
    
    const [sortDirection, setSortDirection] = useState<SortDirection>(null);

    const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);
    const [selectedContactForTask, setSelectedContactForTask] = useState<{id: string, name: string} | null>(null);
    const [selectedTaskForEdit, setSelectedTaskForEdit] = useState<any | null>(null);

    const [isJsonDialogOpen, setIsJsonDialogOpen] = useState(false);
    const [selectedTaskForJson, setSelectedTaskForJson] = useState<any | null>(null);

    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [taskToDelete, setTaskToDelete] = useState<any | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const [extraData, setExtraData] = useState<Record<string, { 
        tasks?: any[]; 
        isLoading?: boolean; 
        error?: string;
        source?: 'firestore' | 'ghl'
    }>>({});
    const pendingRequests = useRef<Set<string>>(new Set());

    const branchQuery = useMemoFirebase(() => (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId, user]);
    const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

    const opportunitiesQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_opportunities'), orderBy('updatedAt', 'asc'));
    }, [firestore, branchId, user]);
    const { data: allOpportunitiesFromFirestore, isLoading: isFirestoreLoading } = useCollection<GhlOpportunity>(opportunitiesQuery);

    const firestoreTasksQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return collection(firestore, 'branches', branchId, 'ghl_tasks');
    }, [firestore, branchId, user]);
    const { data: firestoreTasks, isLoading: isFirestoreTasksLoading } = useCollection(firestoreTasksQuery);

    const ghlUsersQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_users'));
    }, [firestore, branchId, user]);

    const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

    const isLoadingData = isBranchLoading || isFirestoreLoading || isFirestoreTasksLoading || isLoadingGhlUsers || loadingPipelines || syncing;

    const ghlUsersMap = useMemo(() => {
        const map = new Map<string, string>();
        ghlUsers?.forEach(user => map.set(user.id, user.name));
        return map;
    }, [ghlUsers]);

    const allGhlUsersFiltered = useMemo(() => {
        if (!ghlUsers) return [];
        const unique = new Map<string, GHLUser>();
        ghlUsers.forEach(u => { if (!unique.has(u.id)) unique.set(u.id, u); });
        return Array.from(unique.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }, [ghlUsers]);

    const fetchExtraDataFromGHL = useCallback(async (contactId: string, bId: string) => {
        if (!branch) return;
        setExtraData(prev => ({ ...prev, [contactId]: { ...prev[contactId], isLoading: true } }));
        const v2 = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey;
        const headers: HeadersInit = {
            'x-ghl-api-key': v2 || (branch.tasksApiKey as string),
            'x-ghl-api-version': v2 ? 'v2' : 'v1',
            'x-ghl-location-id': branch.contactsLocationId || branch.opportunitiesLocationId || '',
            'Accept': 'application/json'
        };
        try {
            const res = await fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers });
            if (res.ok) {
                const data = await res.json();
                const ghlTasks = data.tasks || [];
                
                setExtraData(prev => ({
                    ...prev,
                    [contactId]: {
                        tasks: ghlTasks,
                        isLoading: false,
                        source: 'ghl'
                    }
                }));

                if (firestore && branch.id) {
                    const tasksCol = collection(firestore, 'branches', branch.id, 'ghl_tasks');
                    const firestoreBatch = writeBatch(firestore);
                    ghlTasks.forEach((task: any) => {
                        const taskRef = doc(tasksCol, task.id);
                        firestoreBatch.set(taskRef, {
                            ...task,
                            contactId,
                            updatedAt: new Date().toISOString()
                        }, { merge: true });
                    });
                    await firestoreBatch.commit();
                }
            }
        } catch (e) { setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Failed' } })); }
        finally { pendingRequests.current.delete(contactId); }
    }, [branch, firestore]);

    const fetchPipelines = useCallback(async () => {
        if (!branch?.opportunitiesV2ApiKey || !branch?.opportunitiesLocationId) return;
        setLoadingPipelines(true);
        try {
            const url = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
            const response = await fetch(url, { method: 'GET', headers: {
                'Authorization': `Bearer ${branch.opportunitiesV2ApiKey.trim()}`,
                'Version': '2021-07-28',
                'Accept': 'application/json'
            }});
            if (response.ok) {
                const data = await response.json();
                setPipelines(data.pipelines || []);
            }
        } catch (err) { console.error(err); } finally { setLoadingPipelines(false); }
    }, [branch]);

    const fetchBranchData = useCallback(async () => {
        setExtraData({});
        pendingRequests.current.clear();
        setSyncing(true);
        await fetchPipelines();
        setSyncing(false);
    }, [fetchPipelines]);

    useEffect(() => { if (branch) fetchBranchData(); }, [branch, fetchBranchData]);

    useEffect(() => {
        if (!allOpportunitiesFromFirestore || !branchId || isFirestoreTasksLoading || !firestoreTasks) return;
        setExtraData(prev => {
            const next = { ...prev };
            let hasChanged = false;
            
            allOpportunitiesFromFirestore.forEach(opp => {
                const cId = opp.contact?.id;
                if (!cId) return;

                const cachedTasks = firestoreTasks.filter(t => t.contactId === cId);
                if (cachedTasks.length > 0) {
                    if (!next[cId] || next[cId].source === 'firestore') {
                        if (next[cId]?.tasks?.length !== cachedTasks.length || 
                            next[cId]?.tasks?.[0]?.updatedAt !== cachedTasks[0]?.updatedAt) {
                            next[cId] = { tasks: cachedTasks, isLoading: false, source: 'firestore' };
                            hasChanged = true;
                        }
                    }
                }
            });
            return hasChanged ? next : prev;
        });
    }, [allOpportunitiesFromFirestore, firestoreTasks, branchId, isFirestoreTasksLoading]);

    const handleSyncFromGHL = async () => {
        if (!branch || !firestore || !branchId || !allOpportunitiesFromFirestore) {
            toast({ variant: 'destructive', title: 'Data Not Ready', description: 'Please wait for branch settings and opportunities to load.' });
            return;
        }
        const v2Key = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey;
        const locId = branch.contactsLocationId || branch.opportunitiesLocationId || branch.calendarsLocationId || '';
        if (!v2Key || !locId) {
            toast({ variant: 'destructive', title: 'API Settings Missing', description: 'V2 API Key and Location ID must be configured.' });
            return;
        }
        const membersToSync = allOpportunitiesFromFirestore;
        if (membersToSync.length === 0) {
            toast({ title: 'No Members to Sync', description: `No opportunities found in this branch.` });
            return;
        }
        setIsSyncingAllTasks(true);
        setSyncProgress({ current: 0, total: membersToSync.length });
        toast({ title: `Syncing tasks for ${membersToSync.length} members across all pipelines...` });
        const BATCH_SIZE = 100; 
        const BATCH_DELAY = 11000;
        let processedCount = 0;
        try {
            const headers = {
                'x-ghl-api-key': v2Key,
                'x-ghl-api-version': 'v2',
                'x-ghl-location-id': locId,
                'Accept': 'application/json'
            };
            for (let i = 0; i < membersToSync.length; i += BATCH_SIZE) {
                const batch = membersToSync.slice(i, i + BATCH_SIZE);
                
                await Promise.all(batch.map(async (member) => {
                    const cId = member.contact?.id || (member as any).contactId;
                    if (!cId) return;
                    try {
                        const res = await fetch(`/api/ghl/tasks?contactId=${cId}`, { headers });
                        if (res.ok) {
                            const data = await res.json();
                            const ghlTasks = data.tasks || [];
                            
                            const tasksCol = collection(firestore, 'branches', branchId, 'ghl_tasks');
                            const firestoreBatch = writeBatch(firestore);
                            
                            // First, query for existing tasks for this contactId to delete them
                            const q = query(tasksCol, where("contactId", "==", cId));
                            const existingTasksSnapshot = await getDocs(q);
                            existingTasksSnapshot.forEach(doc => {
                                firestoreBatch.delete(doc.ref);
                            });
    
                            // Then, add the newly fetched tasks
                            ghlTasks.forEach((task: any) => {
                                const taskRef = doc(tasksCol, task.id);
                                firestoreBatch.set(taskRef, { ...task, contactId: cId, updatedAt: new Date().toISOString() });
                            });
                            
                            await firestoreBatch.commit();
                        }
                    } catch (e) { console.error(`Failed to sync tasks for ${cId}:`, e); }
                }));
                processedCount += batch.length;
                setSyncProgress({ current: processedCount, total: membersToSync.length });
                if (processedCount < membersToSync.length) {
                    toast({ description: `Processed ${processedCount} members. Waiting ${BATCH_DELAY / 1000}s for next batch...` });
                    await sleep(BATCH_DELAY);
                }
            }
            toast({ title: 'Task Sync Complete!', description: `Successfully updated tasks for ${processedCount} members.` });
        } catch (error: any) { toast({ variant: 'destructive', title: 'Sync Error', description: error.message }); }
        finally { setIsSyncingAllTasks(false); setSyncProgress({ current: 0, total: 0 }); }
    };

    const handleDeleteTask = async () => {
        if (!taskToDelete || !branch || !firestore || !branchId) return;
        setIsDeleting(true);
        const { contactId, id: taskId, title } = taskToDelete;
        const v2Key = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey;
        if (!v2Key) {
            toast({ variant: 'destructive', title: 'API Key Missing', description: 'V2 API key for tasks is not configured for this branch.' });
            setIsDeleting(false);
            return;
        }

        try {
            const url = `https://services.leadconnectorhq.com/contacts/${contactId}/tasks/${taskId}`;
            const response = await fetch(url, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${v2Key.trim()}`,
                    'Version': '2021-07-28',
                    'Accept': 'application/json'
                }
            });

            if (response.status === 200 || response.status === 204) {
                const taskRef = doc(firestore, 'branches', branchId, 'ghl_tasks', taskId);
                await deleteDoc(taskRef);
                toast({ title: 'Task Deleted', description: `Task "${title}" has been removed from GHL and Firestore.` });
                
                // Refresh local state to reflect deletion
                setExtraData(prev => {
                    const updatedTasks = prev[contactId]?.tasks?.filter(t => t.id !== taskId);
                    return { ...prev, [contactId]: { ...prev[contactId], tasks: updatedTasks } };
                });
            } else {
                const errorData = await response.json();
                throw new Error(errorData.message || `GHL API failed with status ${response.status}`);
            }
        } catch (error: any) {
            console.error('Failed to delete task:', error);
            toast({ variant: 'destructive', title: 'Deletion Failed', description: error.message });
        } finally {
            setIsDeleting(false);
            setTaskToDelete(null);
            setIsDeleteDialogOpen(false);
        }
    };

    const handleSort = () => {
        setSortDirection(prev => {
            if (prev === null) return 'desc';
            if (prev === 'desc') return 'asc';
            return null;
        });
    };

    const allTasksFlat = useMemo(() => {
        const list: any[] = [];
        if (!allOpportunitiesFromFirestore) return list;
        
        allOpportunitiesFromFirestore.forEach(opp => {
            const cId = opp.contact?.id || (opp as any).contactId;
            const data = extraData[cId!];
            if (data?.tasks) {
                data.tasks.forEach(task => { list.push({ ...task, parentOpp: opp, contactId: cId }); });
            }
        });
        
        let result = list.sort((a, b) => new Date(b.updatedAt || b.dateAdded || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.dateAdded || a.createdAt || 0).getTime());
        if (sortDirection) {
            result = result.sort((a, b) => {
                const dateA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
                const dateB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
                if (dateA === 0 && dateB !== 0) return 1; if (dateB === 0 && dateA !== 0) return -1;
                return sortDirection === 'asc' ? dateA - dateB : dateB - dateA;
            });
        }
        return result;
    }, [allOpportunitiesFromFirestore, extraData, sortDirection]);

    const filteredTasks = useMemo(() => {
        const today = new Date();
        const startOfToday = startOfDay(today);
        const endOfToday = endOfDay(today);
        
        return allTasksFlat.filter(task => {
            if (statusFilter !== 'ALL') {
                const isCompleted = !!task.completed;
                if (statusFilter === 'DONE' && !isCompleted) return false;
                if (statusFilter === 'PENDING' && isCompleted) return false;
            }
            if (dueDateRange?.from) {
                if (!task.dueDate) return false;
                const taskDate = new Date(task.dueDate);
                const fromDate = startOfDay(dueDateRange.from);
                const toDate = dueDateRange.to ? endOfDay(dueDateRange.to) : endOfDay(dueDateRange.from);
                if (taskDate < fromDate || taskDate > toDate) return false;
            } else if (timeframeFilter !== 'ALL') {
                if (!task.dueDate) return false;
                const taskDate = new Date(task.dueDate);
                if (timeframeFilter === 'TODAY' && !isSameDay(taskDate, today)) return false;
                if (timeframeFilter === 'OVERDUE' && taskDate >= today) return false;
                if (timeframeFilter === 'UPCOMING' && taskDate <= today) return false;
            }
            const searchLower = debouncedSearchTerm.toLowerCase();
            const customerName = (task.parentOpp?.contact?.name || task.parentOpp?.name || '').toLowerCase();
            const taskTitle = (task.title || '').toLowerCase();
            const staffName = task.assignedTo ? (ghlUsersMap.get(task.assignedTo) || '').toLowerCase() : '';
            if (searchLower && !customerName.includes(searchLower) && !taskTitle.includes(searchLower) && !staffName.includes(searchLower)) return false;
            if (assignedToFilter !== 'all' && task.assignedTo !== assignedToFilter) return false;
            if (selectedPipelineId !== 'all' && task.parentOpp?.pipelineId !== selectedPipelineId) return false;
            return true;
        });
    }, [allTasksFlat, debouncedSearchTerm, assignedToFilter, selectedPipelineId, statusFilter, timeframeFilter, dueDateRange, ghlUsersMap]);

    const paginatedTasks = useMemo(() => filteredTasks.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize), [filteredTasks, pagination]);
    const pageCount = Math.ceil(filteredTasks.length / pagination.pageSize) || 1;

    if (!branchId) return <div className="p-8 text-center text-slate-900 flex flex-col items-center justify-center min-h-[400px]"><Building className="w-16 h-16 text-slate-200 mb-4" /><h3 className="text-xl font-bold uppercase tracking-tight text-slate-900 text-center">Please select a branch</h3></div>;

    return (
        <div className="p-4 sm:p-8 space-y-6 bg-slate-50/30 min-h-screen text-slate-900 font-body text-left">
            <style>{`.custom-scrollbar::-webkit-scrollbar{width:8px;}.custom-scrollbar::-webkit-scrollbar-track{background:#f1f5f9;border-radius:10px;}.custom-scrollbar::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:10px;}.custom-scrollbar::-webkit-scrollbar-thumb:hover{background:#94a3b8;}`}</style>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left">
                <div className="text-left">
                    <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3 uppercase text-left"><ClipboardList className="h-8 w-8 text-primary" />ALL TASKS (BRANCH VIEW)</h1>
                    <p className="text-slate-400 font-bold mt-1 uppercase text-[10px] tracking-widest text-left">Branch: <span className="text-primary">{branch?.name || '...'}</span></p>
                </div>
                <div className="flex items-center gap-2">
                    <CustomDateRangePicker date={dueDateRange} onDateChange={setDueDateRange} align="end" />
                    <Button variant="outline" onClick={handleSyncFromGHL} disabled={isSyncingAllTasks || isLoadingData} className="rounded-xl h-11 border-blue-200 text-blue-600 font-bold bg-blue-50/50 hover:bg-blue-100/50">
                        {isSyncingAllTasks ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{syncProgress.current}/{syncProgress.total} Syncing...</> : <><Download className="mr-2 h-4 w-4" />Sync from GHL</>}
                    </Button>
                    <Button variant="outline" onClick={fetchBranchData} className="rounded-xl h-11 border-slate-200 text-slate-900" disabled={syncing}><RefreshCw className={cn("w-4 h-4", syncing && "animate-spin")} /></Button>
                </div>
            </div>
            <div className="flex items-center gap-6 px-4 border-b border-slate-100 bg-white mb-0 overflow-x-auto no-print-scrollbar rounded-t-[2rem] text-left text-slate-900">
                {[{ id: 'ALL', label: 'All Tasks' }, { id: 'TODAY', label: 'Due Today' }, { id: 'OVERDUE', label: 'Overdue' }, { id: 'UPCOMING', label: 'Upcoming' }].map((tab) => (
                    <button key={tab.id} onClick={() => { setTimeframeFilter(tab.id as any); setDueDateRange(undefined); setPagination(p => ({...p, pageIndex: 0})); }} className={cn("flex items-center gap-2 py-4 px-1 text-sm font-bold transition-all relative whitespace-nowrap", (timeframeFilter === tab.id && !dueDateRange?.from) ? "text-blue-600" : "text-slate-400 hover:text-slate-600")}>
                        <List size={16} />{tab.label}{(timeframeFilter === tab.id && !dueDateRange?.from) && <div className="absolute bottom-0 left-0 right-0 h-1 bg-blue-600 rounded-t-full" />}
                    </button>
                ))}
            </div>
            <Card className="border-none shadow-sm rounded-b-[2rem] rounded-t-none overflow-hidden bg-white text-slate-900 text-left">
                <CardHeader className="bg-white border-b border-slate-100 pb-4 text-left"><div className="flex flex-col lg:flex-row justify-between items-center gap-4 text-left text-slate-900"><div className="relative flex-1 w-full text-left text-slate-900"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" /><Input placeholder="Search by task title, customer, or staff..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-10 h-11 rounded-xl bg-slate-50/50 border-slate-100 text-slate-900" /></div><div className="flex flex-wrap gap-3 items-center text-slate-900"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" className="h-10 rounded-xl bg-white border-slate-200 text-slate-700 font-bold px-4 gap-2 shadow-sm hover:bg-slate-50"><Check className="w-4 h-4 text-blue-600" /><span>Status: {statusFilter === 'ALL' ? 'All' : statusFilter === 'PENDING' ? 'Pending' : 'Done'}</span><ChevronDown className="w-4 h-4 text-slate-400" /></Button></DropdownMenuTrigger><DropdownMenuContent className="w-40 rounded-xl border-slate-100 shadow-xl text-slate-900"><DropdownMenuItem className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setStatusFilter('ALL')}>All</DropdownMenuItem><DropdownMenuItem className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setStatusFilter('PENDING')}>Pending</DropdownMenuItem><DropdownMenuItem className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setStatusFilter('DONE')}>Done</DropdownMenuItem></DropdownMenuContent></DropdownMenu><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" className="h-10 rounded-xl bg-white border-slate-200 text-slate-700 font-bold px-4 gap-2 shadow-sm hover:bg-slate-50"><Filter className="w-4 h-4 text-slate-400" /><span>{selectedPipelineId === 'all' ? 'All Pipelines' : pipelines.find(p => p.id === selectedPipelineId)?.name || 'Pipeline'}</span><ChevronDown className="w-4 h-4 text-slate-400" /></Button></DropdownMenuTrigger><DropdownMenuContent className="w-56 rounded-xl border-slate-100 shadow-xl max-h-80 overflow-y-auto text-slate-900"><DropdownMenuItem className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setSelectedPipelineId('all')}>All Pipelines</DropdownMenuItem>{pipelines.map(p => (<DropdownMenuItem key={p.id} className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setSelectedPipelineId(p.id)}>{p.name}</DropdownMenuItem>))}</DropdownMenuContent></DropdownMenu><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" className="h-10 rounded-xl bg-white border-slate-200 text-slate-700 font-bold px-4 gap-2 shadow-sm hover:bg-slate-50"><UserIcon className="w-4 h-4 text-slate-400" /><span>{assignedToFilter === 'all' ? 'All Staff' : ghlUsersMap.get(assignedToFilter) || 'Staff'}</span><ChevronDown className="w-4 h-4 text-slate-400" /></Button></DropdownMenuTrigger><DropdownMenuContent className="w-56 rounded-xl border-slate-100 shadow-xl max-h-80 overflow-y-auto text-slate-900"><DropdownMenuItem className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setAssignedToFilter('all')}>All Staff</DropdownMenuItem>{allGhlUsersFiltered.map(u => (<DropdownMenuItem key={u.id} className="font-bold text-xs uppercase py-3 cursor-pointer" onClick={() => setAssignedToFilter(u.id)}>{u.name}</DropdownMenuItem>))}</DropdownMenuContent></DropdownMenu></div></div></CardHeader>
                <CardContent className="p-0 text-left text-slate-900">
                    <Table className="text-left text-slate-900">
                        <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[11px] font-black text-slate-400 uppercase tracking-widest border-b text-left text-slate-900"><TableHead className="py-6 pl-10 text-center uppercase whitespace-nowrap text-slate-900">Status</TableHead><TableHead className="py-6 text-left uppercase whitespace-nowrap text-slate-900">Task Title</TableHead><TableHead className="py-6 text-left uppercase whitespace-nowrap text-slate-900">Task Description</TableHead><TableHead className="py-6 text-left uppercase whitespace-nowrap text-slate-900">Customer Details</TableHead><TableHead className="py-6 text-left uppercase whitespace-nowrap text-slate-900">Assigned Staff</TableHead><TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900 cursor-pointer hover:bg-slate-100 transition-colors select-none" onClick={handleSort}><div className="flex items-center justify-center gap-2">Due Date{sortDirection === 'asc' ? <ArrowUp size={14} /> : sortDirection === 'desc' ? <ArrowDown size={14} /> : <ArrowUpDown size={14} className="text-slate-300" />}</div></TableHead><TableHead className="py-6 pr-10 text-right uppercase whitespace-nowrap text-slate-900">Actions</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {isLoadingData && paginatedTasks.length === 0 ? (<TableRow><TableCell colSpan={7} className="h-60 text-center text-slate-900"><Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" /></TableCell></TableRow>) : paginatedTasks.length === 0 ? (<TableRow><TableCell colSpan={7} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest text-slate-900">ไม่พบข้อมูลงาน</TableCell></TableRow>) : paginatedTasks.map((task, idx) => {
                                const member = task.parentOpp;
                                const cId = task.contactId;
                                return (
                                    <TableRow key={`${task.id}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 text-left text-slate-900">
                                        <TableCell className="py-6 pl-10 text-center text-slate-900"><div className={cn("px-3 py-1 rounded-full text-[10px] font-black text-white uppercase shadow-sm inline-block", task.completed ? "bg-emerald-500" : "bg-orange-400")}>{task.completed ? 'DONE' : 'PENDING'}</div></TableCell>
                                        <TableCell className="py-6 font-black text-slate-900 uppercase text-left">{task.title}</TableCell>
                                        <TableCell className="py-6 text-left text-slate-900"><div className="text-[12px] text-slate-600 line-clamp-2 leading-relaxed font-medium min-w-[200px] text-left prose prose-sm max-w-none text-slate-900" dangerouslySetInnerHTML={{ __html: task.body || '-' }} /></TableCell>
                                        <TableCell className="py-6 text-left text-slate-900"><div className="flex flex-col text-left text-slate-900"><Link href={`/member-progress/${member?.id || member?.docId}?branchId=${branchId}`} className="font-black text-blue-600 text-[13px] hover:underline uppercase tracking-tight text-left">{member?.contact?.name || member?.name || '...'}</Link><div className="flex items-center gap-1.5 text-[9px] font-mono text-slate-300 mt-1 uppercase text-left text-slate-900"><span>ID: {cId?.substring(0, 12)}...</span><button onClick={() => navigator.clipboard.writeText(cId)} className="hover:text-primary transition-colors"><Copy size={10} /></button></div></div></TableCell>
                                        <TableCell className="py-6 text-left text-slate-900"><div className="flex items-center gap-2 text-left text-slate-900"><div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 shrink-0 shadow-inner"><UserIcon size={14} /></div><span className="text-[11px] font-bold text-slate-700 uppercase tracking-tight text-left text-slate-900">{task.assignedTo ? ghlUsersMap.get(task.assignedTo) || task.assignedTo : 'UNASSIGNED'}</span></div></TableCell>
                                        <TableCell className="py-6 text-center text-slate-900"><div className="flex flex-col items-center"><span className="text-sm font-black text-slate-900 leading-none">{task.dueDate ? format(new Date(task.dueDate), 'dd MMM') : '-'}</span>{task.dueDate && (<div className="flex flex-col items-center mt-1"><span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">{format(new Date(task.dueDate), 'yyyy')}</span><span className="text-[11px] font-bold text-blue-600 mt-1 leading-none">{format(new Date(task.dueDate), 'HH:mm')}</span></div>)}</div></TableCell>
                                        <TableCell className="py-6 pr-10 text-right text-slate-900">
                                            <div className="flex justify-end gap-1.5 text-slate-900">
                                                <Button variant="ghost" size="icon" onClick={() => { setSelectedTaskForJson(task); setIsJsonDialogOpen(true); }} className="rounded-xl h-9 w-9 text-slate-400 hover:text-slate-900 transition-colors"><FileJson size={18} /></Button>
                                                <Button variant="ghost" className="h-9 px-4 rounded-xl font-black text-[10px] uppercase tracking-widest bg-orange-500 hover:bg-orange-600 text-white shadow-md border-none transition-all active:scale-95" onClick={() => { setSelectedContactForTask({ id: cId, name: member?.contact?.name || member?.name || '...' }); setSelectedTaskForEdit(task); setIsTaskDialogOpen(true); }}>Manage <ChevronRightIcon className="ml-2 h-3.5 w-3.5" strokeWidth={3} /></Button>
                                                <Button variant="ghost" size="icon" onClick={() => { setTaskToDelete(task); setIsDeleteDialogOpen(true); }} className="rounded-xl h-9 w-9 text-slate-400 hover:text-red-500 bg-slate-100 hover:bg-red-50 transition-colors"><Trash2 size={16} /></Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
            <div className="flex items-center justify-between p-6 mt-2 bg-white rounded-[2rem] border shadow-sm text-slate-900"><div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">{filteredTasks.length} total tasks</div><div className="flex items-center gap-8 text-slate-900"><div className="flex items-center gap-4 text-left"><p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Rows per page</p><Select value={`${pagination.pageSize}`} onValueChange={(value) => setPagination(prev => ({...prev, pageSize: Number(value), pageIndex: 0}))}><SelectTrigger className="h-9 w-[80px] rounded-xl border-slate-200 font-black text-[11px] text-slate-900"><SelectValue placeholder={pagination.pageSize} /></SelectTrigger><SelectContent side="top" className="text-slate-900 font-bold text-xs">{[15, 30, 45, 60].map((pageSize) => (<SelectItem key={pageSize} value={`${pageSize}`} className="text-slate-900">{pageSize}</SelectItem>))}</SelectContent></Select></div><div className="text-[10px] font-black text-slate-900 uppercase tracking-widest bg-slate-100 px-4 py-2.5 rounded-xl">Page {pagination.pageIndex + 1} / {pageCount}</div><div className="flex items-center gap-2 text-slate-900 text-left"><Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button><Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: Math.max(0, prev.pageIndex - 1)}))} disabled={pagination.pageIndex === 0}><ChevronLeftIcon className="h-5 w-5" /></Button><Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: Math.min(pageCount - 1, prev.pageIndex + 1)}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRightIcon className="h-5 w-5" /></Button><Button variant="outline" className="h-9 w-9 p-0 rounded-xl border-slate-200 text-slate-400 hover:text-primary transition-colors text-slate-900" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button></div></div></div>
            <TaskManagementDialog isOpen={isTaskDialogOpen} onOpenChange={(open) => { setIsTaskDialogOpen(open); if (!open) setSelectedTaskForEdit(null); }} contactId={selectedContactForTask?.id} contactName={selectedContactForTask?.name || ''} branch={branch} ghlUsers={ghlUsers || []} ghlUsersMap={ghlUsersMap} initialTaskToEdit={selectedTaskForEdit} onSuccess={() => { if(selectedContactForTask?.id) fetchExtraDataFromGHL(selectedContactForTask.id, branchId!); }} />
            <Dialog open={isJsonDialogOpen} onOpenChange={setIsJsonDialogOpen}><DialogContent className="max-w-4xl rounded-[2.5rem] p-0 border-none shadow-2xl overflow-hidden bg-[#0F172A] text-emerald-400 text-left"><DialogHeader className="p-10 pb-6 bg-slate-900/50 border-b border-white/5 text-left text-white"><DialogTitle className="text-2xl font-black uppercase tracking-tight text-white flex items-center gap-3"><FileJson size={24} /> RAW TASK JSON</DialogTitle><DialogDescription className="text-slate-400 font-bold uppercase text-[10px] tracking-widest text-left mt-1">Full API Payload for Technical Audit</DialogDescription></DialogHeader><div className="p-10 bg-black/20 text-left"><ScrollArea className="h-[55vh] rounded-3xl text-left"><pre className="font-mono text-[11px] leading-relaxed p-6 bg-black/40 rounded-3xl border border-white/5 text-left shadow-inner text-emerald-400">{JSON.stringify(selectedTaskForJson, null, 2)}</pre></ScrollArea></div><DialogFooter className="p-6 bg-slate-900/50 border-t border-white/5 flex justify-end text-white"><Button variant="ghost" onClick={() => setIsJsonDialogOpen(false)} className="rounded-xl font-bold text-white hover:bg-white/10 uppercase text-[10px] tracking-widest h-11 px-8 transition-colors">Close Data Viewer</Button></DialogFooter></DialogContent></Dialog>
            <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Are you absolutely sure?</DialogTitle>
                        <DialogDescription>
                            This action cannot be undone. This will permanently delete the task
                            <span className="font-bold"> "{taskToDelete?.title}" </span> 
                            from GHL and our Firestore database.
                        </DialogDescription>
                    </DialogHeader>
                    <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>Warning</AlertTitle>
                        <AlertDescription>
                           This is a destructive action. Please confirm you want to proceed.
                        </AlertDescription>
                    </Alert>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)} disabled={isDeleting}>Cancel</Button>
                        <Button variant="destructive" onClick={handleDeleteTask} disabled={isDeleting}>
                            {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Delete Task
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
