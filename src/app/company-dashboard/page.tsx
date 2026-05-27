'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, getDocs, orderBy, doc, writeBatch, where, documentId, setDoc, limit, deleteDoc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Button } from '@/components/ui/button';
import { Loader2, Calendar as CalendarIcon, Crown, DollarSign, Users, Target, UserCheck, Dumbbell, RefreshCw, History, ArrowLeft, Briefcase, UserX, ChevronLeft, ChevronsLeft, ChevronsRight, ChevronRight, BarChart3, CalendarX } from 'lucide-react';
import { format, startOfDay, endOfDay, subDays, startOfWeek, endOfWeek, subWeeks, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { cn } from '@/lib/utils';
import type { Branch, GHLInvoice, GHLContact, GhlOpportunity, GHLCalendar, GHLAppointment, GHLUser, UserProfile, Role, DailySummary, CompanySummaryStats } from '@/lib/types';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";


const formatCurrency = (amount: number) => {
    const parsedAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
    return `฿${parsedAmount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

export default function CompanyDashboardPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user } = useUser();
    const searchParams = useSearchParams();
    const router = useRouter();
    const [stats, setStats] = useState<any[]>([]);
    const [summaryStats, setSummaryStats] = useState<CompanySummaryStats | null>(null);
    const [isUpdating, setIsUpdating] = useState(false);
    const [isBackfilling, setIsBackfilling] = useState(false);
    
    const [date, setDate] = useState<DateRange | undefined>({ from: new Date(), to: new Date() });

    const [isRevenueDialogOpen, setIsRevenueDialogOpen] = useState(false);
    const [revenueForDialog, setRevenueForDialog] = useState<any[]>([]);
    const [isLoadingRevenueForDialog, setIsLoadingRevenueForDialog] = useState(false);
    const [revenueDialogTitle, setRevenueDialogTitle] = useState('');

    const [isLeadsDialogOpen, setIsLeadsDialogOpen] = useState(false);
    const [leadsForDialog, setLeadsForDialog] = useState<any[]>([]);
    const [isLoadingLeadsForDialog, setIsLoadingLeadsForDialog] = useState(false);
    const [leadsDialogTitle, setLeadsDialogTitle] = useState('');
    const [leadsBranchFilter, setLeadsBranchFilter] = useState('all');
    const [leadsPipelineFilter, setLeadsPipelineFilter] = useState('all');
    const [leadsStageFilter, setLeadsStageFilter] = useState('all');
    const [leadsStatusFilter, setLeadsStatusFilter] = useState('all');
    const [leadsAssignedToFilter, setLeadsAssignedToFilter] = useState('all');
    const [allGhlUsers, setAllGhlUsers] = useState<GHLUser[]>([]);
    const [leadsPagination, setLeadsPagination] = useState({ pageIndex: 0, pageSize: 10 });
    const [allPipelines, setAllPipelines] = useState<any[]>([]);
    const [showStageSummary, setShowStageSummary] = useState(false);

    const [isAppointmentsDialogOpen, setIsAppointmentsDialogOpen] = useState(false);
    const [appointmentsForDialog, setAppointmentsForDialog] = useState<any[]>([]);
    const [isLoadingAppointmentsForDialog, setIsLoadingAppointmentsForDialog] = useState(false);
    const [appointmentsDialogTitle, setAppointmentsDialogTitle] = useState('');

    const [isShowDialogOpen, setIsShowDialogOpen] = useState(false);
    const [showForDialog, setShowForDialog] = useState<any[]>([]);
    const [isLoadingShowForDialog, setIsLoadingShowForDialog] = useState(false);
    const [showDialogTitle, setShowDialogTitle] = useState('');

    const [isNoShowDialogOpen, setIsNoShowDialogOpen] = useState(false);
    const [noShowForDialog, setNoShowForDialog] = useState<any[]>([]);
    const [isLoadingNoShowForDialog, setIsLoadingNoShowForDialog] = useState(false);
    const [noShowDialogTitle, setNoShowDialogTitle] = useState('');
    
    const [isCancelledDialogOpen, setIsCancelledDialogOpen] = useState(false);
    const [cancelledForDialog, setCancelledForDialog] = useState<any[]>([]);
    const [isLoadingCancelledForDialog, setIsLoadingCancelledForDialog] = useState(false);
    const [cancelledDialogTitle, setCancelledDialogTitle] = useState('');

    const [isWonDialogOpen, setIsWonDialogOpen] = useState(false);
    const [wonForDialog, setWonForDialog] = useState<any[]>([]);
    const [isLoadingWonForDialog, setIsLoadingWonForDialog] = useState(false);
    const [wonDialogTitle, setWonDialogTitle] = useState('');
    
    const [isTrainingDialogOpen, setIsTrainingDialogOpen] = useState(false);
    const [trainingForDialog, setTrainingForDialog] = useState<any[]>([]);
    const [isLoadingTrainingForDialog, setIsLoadingTrainingForDialog] = useState(false);
    const [trainingDialogTitle, setTrainingDialogTitle] = useState('');

    useEffect(() => {
        const fromParam = searchParams.get('from');
        const toParam = searchParams.get('to');
        if (fromParam && toParam) {
            const fromDate = new Date(fromParam.replace(/-/g, '/'));
            const toDate = new Date(toParam.replace(/-/g, '/'));
            setDate({ from: fromDate, to: toDate });
        }
    }, [searchParams]);

    const [futureData, setFutureData] = useState<DailySummary[] | null>(null);
    const [isFetchingFuture, setIsFetchingFuture] = useState(false);

    const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
    const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
    const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
    const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);
    
    const isSuperadmin = useMemo(() => {
        if (user?.email === 'admin@skipidi.com') return true;
        if (!userProfile || !roles) return false;
        const userRole = roles.find(r => r.id === userProfile.roleId);
        return userRole?.name?.toLowerCase() === 'superadmin';
    }, [user, userProfile, roles]);

    const userPermissions = useMemo(() => {
        if (!userProfile || !roles) return {};
        const userRole = roles.find(r => r.id === userProfile.roleId);
        if (!userRole || !userRole.permissions) return {};
        try {
            return JSON.parse(userRole.permissions);
        } catch (e) {
            console.error("Error parsing permissions", e);
            return {};
        }
    }, [userProfile, roles]);

    const canBackfill = useMemo(() => isSuperadmin || !!userPermissions.manage_backfill, [isSuperadmin, userPermissions]);
    const canUpdateAll = useMemo(() => isSuperadmin || !!userPermissions.manage_global_update, [isSuperadmin, userPermissions]);


    const branchesQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
    }, [firestore, user]);

    const { data: branches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

    const summariesQuery = useMemoFirebase(() => {
        if (!firestore || !user || !date?.from) return null;
        
        const from = startOfDay(date.from);
        const to = date.to ? endOfDay(date.to) : endOfDay(date.from);

        const startDateString = format(from, 'yyyy-MM-dd');
        const endDateString = format(to, 'yyyy-MM-dd');

        return query(
            collection(firestore, 'dailySummaries'),
            where('date', '>=', startDateString),
            where('date', '<=', endDateString)
        );
    }, [firestore, user, date]);

    const { data: dailyDocs, isLoading: isLoadingSummaries, error: summariesError } = useCollection<DailySummary>(summariesQuery);
    
    useEffect(() => {
        if (summariesError) {
            console.error("Error fetching summaries:", summariesError);
            toast({ variant: 'destructive', title: 'Error loading data', description: summariesError.message });
        }
    }, [summariesError, toast]);

    const handleRevenueCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;

        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setRevenueDialogTitle(branchId ? `Paid Invoices for ${targetBranches[0].name} ${dateRangeStr}` : `All Paid Invoices ${dateRangeStr}`);

        setIsRevenueDialogOpen(true);
        setIsLoadingRevenueForDialog(true);
        setRevenueForDialog([]);

        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

        let allPaidInvoices: any[] = [];
        try {
            for (const branch of targetBranches) {
                const invoicesRef = collection(firestore, 'branches', branch.id, 'ghl_invoices');
                const invoicesSnap = await getDocs(invoicesRef);
                const paidInvoices = invoicesSnap.docs
                    .map(d => d.data() as GHLInvoice)
                    .filter(inv => {
                        const isPaid = inv.status === 'paid' || inv.status === 'partially_paid';
                        if (!isPaid || !inv.createdAt) return false;
                        const invoiceDate = new Date(inv.createdAt);
                        return invoiceDate >= fromDate && invoiceDate <= toDate;
                    })
                    .map(inv => ({ ...inv, branchName: branch.name }));
                allPaidInvoices.push(...paidInvoices);
            }
            setRevenueForDialog(allPaidInvoices.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching paid invoices', description: error.message });
        } finally {
            setIsLoadingRevenueForDialog(false);
        }
    };
    
    const handleLeadsCardClick = async (branchId?: string) => {
    if (!firestore || !user || !branches || !date?.from) return;

    const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
    if (targetBranches.length === 0 && branchId) return;

    const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
    setLeadsDialogTitle(branchId ? `Leads for ${targetBranches[0].name} ${dateRangeStr}` : `All Leads ${dateRangeStr}`);

    setIsLeadsDialogOpen(true);
    setIsLoadingLeadsForDialog(true);
    setLeadsForDialog([]);
    setAllPipelines([]);
    setAllGhlUsers([]);
    setLeadsBranchFilter(branchId || 'all');
    setLeadsPipelineFilter('all');
    setLeadsStageFilter('all');
    setLeadsStatusFilter('all');
    setLeadsAssignedToFilter('all');
    setLeadsPagination({ pageIndex: 0, pageSize: 10 });

    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

    let allLeadsWithStatus: any[] = [];
    const fetchedPipelines: any[] = [];
    const uniquePipelineIds = new Set<string>();
    
    let allUsers: GHLUser[] = [];
    const allUsersMap = new Map<string, GHLUser>();

    try {
        // Fetch all users from all branches
        for (const branch of branches) {
            const usersSnap = await getDocs(collection(firestore, 'branches', branch.id, 'ghl_users'));
            usersSnap.docs.forEach(doc => {
                const user = doc.data() as GHLUser;
                if (!allUsersMap.has(user.id)) {
                    allUsers.push(user);
                    allUsersMap.set(user.id, user);
                }
            });
        }
        setAllGhlUsers(allUsers.sort((a,b) => a.name.localeCompare(b.name)));

        for (const branch of branches) { // Fetch pipelines from ALL branches to build a complete map
            const v2Key = branch.opportunitiesV2ApiKey;
            const locId = branch.opportunitiesLocationId;

            if (v2Key && locId) {
                try {
                    const url = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${locId.trim()}`;
                    const response = await fetch(url, {
                        method: 'GET',
                        headers: {
                            'Authorization': `Bearer ${v2Key.trim()}`,
                            'Version': '2021-07-28',
                            'Accept': 'application/json'
                        }
                    });
                    if (response.ok) {
                        const data = await response.json();
                        (data.pipelines || []).forEach((p: any) => {
                            if (!uniquePipelineIds.has(p.id)) {
                                fetchedPipelines.push(p);
                                uniquePipelineIds.add(p.id);
                            }
                        });
                    }
                } catch (e) {
                    console.error(`Error fetching pipelines for ${branch.name}`, e);
                }
            }
        }
        setAllPipelines(fetchedPipelines);
        const pipelinesMap = new Map(fetchedPipelines.map(p => [p.id, p]));

        for (const branch of targetBranches) {
            const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');
            const opportunitiesRef = collection(firestore, 'branches', branch.id, 'ghl_opportunities');

            const [contactsSnap, opportunitiesSnap] = await Promise.all([
                getDocs(contactsRef),
                getDocs(opportunitiesRef)
            ]);

            const contacts = contactsSnap.docs.map(doc => doc.data() as GHLContact).filter(item => {
                if (!item.dateAdded) return false;
                const itemDate = new Date(item.dateAdded);
                return itemDate >= fromDate && itemDate <= toDate;
            });

            const opportunitiesMap = new Map<string, GhlOpportunity>();
            opportunitiesSnap.docs.forEach(doc => {
                const opp = doc.data() as GhlOpportunity;
                if (opp.contact?.id) {
                    opportunitiesMap.set(opp.contact.id, opp);
                }
            });

            const leadsForBranch = contacts.map(contact => {
                const opportunity = opportunitiesMap.get(contact.id);
                const pipeline = opportunity ? pipelinesMap.get(opportunity.pipelineId) : undefined;
                const stage = pipeline && opportunity ? pipeline.stages.find((s:any) => s.id === opportunity.pipelineStageId) : undefined;
                const assignedToName = opportunity?.assignedTo ? allUsersMap.get(opportunity.assignedTo)?.name : undefined;

                return {
                    ...contact,
                    branchName: branch.name,
                    branchId: branch.id,
                    status: opportunity?.status || 'no opportunity',
                    pipelineName: pipeline?.name,
                    pipelineId: opportunity?.pipelineId,
                    stageName: stage?.name,
                    stageId: opportunity?.pipelineStageId,
                    assignedTo: opportunity?.assignedTo,
                    assignedToName: assignedToName || 'Unassigned',
                };
            });
            allLeadsWithStatus.push(...leadsForBranch);
        }
        setLeadsForDialog(allLeadsWithStatus.sort((a, b) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()));
    } catch (error: any) {
        toast({
            variant: 'destructive',
            title: 'Error fetching leads',
            description: error.message,
        });
    } finally {
        setIsLoadingLeadsForDialog(false);
    }
};
    
    const uniquePipelineNamesForFilter = useMemo(() => {
        const names = new Set<string>();
        allPipelines.forEach(p => {
            if (p.name) names.add(p.name);
        });
        return Array.from(names).sort();
    }, [allPipelines]);

    const uniqueStagesForFilter = useMemo(() => {
        const stageNames = new Set<string>();
        const relevantPipelines = leadsPipelineFilter === 'all'
            ? allPipelines
            : allPipelines.filter(p => p.name === parseInt(leadsPipelineFilter as any) as any || p.name === leadsPipelineFilter);
        
        relevantPipelines.forEach(p => {
            p.stages?.forEach((s: any) => {
                if (s.name) stageNames.add(s.name);
            });
        });
        return Array.from(stageNames).sort();
    }, [leadsPipelineFilter, allPipelines]);
    
    const filteredLeads = useMemo(() => {
        return leadsForDialog.filter(lead => {
            const matchesBranch = leadsBranchFilter === 'all' || lead.branchId === leadsBranchFilter;
            const matchesStatus = leadsStatusFilter === 'all' || lead.status === leadsStatusFilter;
            const matchesAssignedTo = leadsAssignedToFilter === 'all' || (leadsAssignedToFilter === 'unassigned' && !lead.assignedTo) || lead.assignedTo === leadsAssignedToFilter;
    
            let matchesPipeline = true;
            if (leadsPipelineFilter !== 'all') {
                const pipelineIdsForName = allPipelines
                    .filter(p => p.name === leadsPipelineFilter)
                    .map(p => p.id);
                matchesPipeline = lead.pipelineId && pipelineIdsForName.includes(lead.pipelineId);
            }
    
            let matchesStage = true;
            if (leadsStageFilter !== 'all') {
                 matchesStage = lead.stageName === leadsStageFilter;
            }

            return matchesBranch && matchesPipeline && matchesStage && matchesStatus && matchesAssignedTo;
        });
    }, [leadsForDialog, leadsBranchFilter, leadsPipelineFilter, leadsStageFilter, leadsStatusFilter, leadsAssignedToFilter, allPipelines]);

    const paginatedLeads = useMemo(() => {
        return filteredLeads.slice(
            leadsPagination.pageIndex * leadsPagination.pageSize,
            (leadsPagination.pageIndex + 1) * leadsPagination.pageSize
        );
    }, [filteredLeads, leadsPagination]);
    
    const leadsPageCount = Math.ceil(filteredLeads.length / leadsPagination.pageSize) || 1;
    
    const stageSummaryData = useMemo(() => {
        if (!showStageSummary) return { summary: [], total: 0 };

        const counts: Record<string, number> = {};
        filteredLeads.forEach(lead => {
            const stageName = lead.stageName || 'Uncategorized';
            counts[stageName] = (counts[stageName] || 0) + 1;
        });

        const total = filteredLeads.length;

        const summary = Object.entries(counts)
            .map(([name, count]) => ({
                name,
                count,
                percentage: total > 0 ? (count / total) * 100 : 0
            }))
            .sort((a, b) => b.count - a.count);
        
        return { summary, total };
    }, [filteredLeads, showStageSummary]);

    const handleAppointmentsCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;

        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setAppointmentsDialogTitle(branchId ? `T-T Appointments for ${targetBranches[0].name} ${dateRangeStr}` : `All T-T Appointments ${dateRangeStr}`);

        setIsAppointmentsDialogOpen(true);
        setIsLoadingAppointmentsForDialog(true);
        setAppointmentsForDialog([]);

        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

        let allAppointments: any[] = [];
        try {
            for (const branch of targetBranches) {
                const calendarsRef = collection(firestore, 'branches', branch.id, 'ghl_calendars');
                const appointmentsRef = collection(firestore, 'branches', branch.id, 'ghl_appointments');
                const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');

                const calendarsSnap = await getDocs(calendarsRef);
                const appointmentsSnap = await getDocs(appointmentsRef);
                const contactsSnap = await getDocs(contactsRef);

                const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                const ttCalendar = calendars.find(cal => cal.name === "T-T");
                if (!ttCalendar) continue;

                const contactsMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));

                const branchAppointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
                    .filter(app => app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
                    .map(app => {
                        const contact = contactsMap.get(app.contactId || '');
                        return { ...app, branchName: branch.name, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
                    });
                allAppointments.push(...branchAppointments);
            }
            setAppointmentsForDialog(allAppointments.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching appointments', description: error.message });
        } finally {
            setIsLoadingAppointmentsForDialog(false);
        }
    };

    // ─── แก้ไขตรงนี้: เพิ่ม 'showed' เข้าไปในเงื่อนไขการกรอง ───
    const handleShowCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;

        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setShowDialogTitle(branchId ? `Confirmed/Showed Appointments for ${targetBranches[0].name} ${dateRangeStr}` : `All Confirmed/Showed Appointments ${dateRangeStr}`);

        setIsShowDialogOpen(true);
        setIsLoadingShowForDialog(true);
        setShowForDialog([]);

        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

        let allConfirmedAppointments: any[] = [];
        try {
            for (const branch of targetBranches) {
                const calendarsRef = collection(firestore, 'branches', branch.id, 'ghl_calendars');
                const appointmentsRef = collection(firestore, 'branches', branch.id, 'ghl_appointments');
                const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');

                const calendarsSnap = await getDocs(calendarsRef);
                const appointmentsSnap = await getDocs(appointmentsRef);
                const contactsSnap = await getDocs(contactsRef);

                const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                const ttCalendar = calendars.find(cal => cal.name === "T-T");
                if (!ttCalendar) continue;

                const contactsMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));
                
                const branchAppointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
                    .filter(app => {
                        if (app.calendarId !== ttCalendar.id) return false;
                        if (!app.startTime) return false;
                        const appDate = new Date(app.startTime);
                        if (appDate < fromDate || appDate > toDate) return false;
                        // ─── เพิ่ม 'showed' เข้ามาด้วย ───
                        const status = (app.appointmentStatus || app.status)?.toLowerCase();
                        return status === 'confirmed' || status === 'showed';
                    })
                    .map(app => {
                        const contact = contactsMap.get(app.contactId || '');
                        return {
                            ...app,
                            branchName: branch.name,
                            contactName: contact
                                ? `${contact.firstName} ${contact.lastName}`
                                : app.contact?.name || 'Unknown',
                        };
                    });

                allConfirmedAppointments.push(...branchAppointments);
            }
            setShowForDialog(allConfirmedAppointments.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching confirmed/showed appointments', description: error.message });
        } finally {
            setIsLoadingShowForDialog(false);
        }
    };

    const handleNoShowCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;

        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setNoShowDialogTitle(branchId ? `No Show Appointments for ${targetBranches[0].name} ${dateRangeStr}` : `All No Show Appointments ${dateRangeStr}`);

        setIsNoShowDialogOpen(true);
        setIsLoadingNoShowForDialog(true);
        setNoShowForDialog([]);

        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

        let allNoShowAppointments: any[] = [];
        try {
            for (const branch of targetBranches) {
                const calendarsRef = collection(firestore, 'branches', branch.id, 'ghl_calendars');
                const appointmentsRef = collection(firestore, 'branches', branch.id, 'ghl_appointments');
                const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');

                const calendarsSnap = await getDocs(calendarsRef);
                const appointmentsSnap = await getDocs(appointmentsRef);
                const contactsSnap = await getDocs(contactsRef);

                const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                const ttCalendar = calendars.find(cal => cal.name === "T-T");
                if (!ttCalendar) continue;

                const contactsMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));
                
                const branchAppointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
                    .filter(app => app.calendarId === ttCalendar.id && (app.appointmentStatus || app.status)?.toLowerCase() === 'noshow' && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
                    .map(app => {
                        const contact = contactsMap.get(app.contactId || '');
                        return { ...app, branchName: branch.name, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
                    });

                allNoShowAppointments.push(...branchAppointments);
            }
            setNoShowForDialog(allNoShowAppointments.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching no-show appointments', description: error.message });
        } finally {
            setIsLoadingNoShowForDialog(false);
        }
    };
    
    const handleCancelledCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;
    
        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setCancelledDialogTitle(branchId ? `Cancelled Appointments for ${targetBranches[0].name} ${dateRangeStr}` : `All Cancelled Appointments ${dateRangeStr}`);
    
        setIsCancelledDialogOpen(true);
        setIsLoadingCancelledForDialog(true);
        setCancelledForDialog([]);
    
        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
        let allCancelledAppointments: any[] = [];
        try {
            for (const branch of targetBranches) {
                const calendarsRef = collection(firestore, 'branches', branch.id, 'ghl_calendars');
                const appointmentsRef = collection(firestore, 'branches', branch.id, 'ghl_appointments');
                const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');
    
                const calendarsSnap = await getDocs(calendarsRef);
                const appointmentsSnap = await getDocs(appointmentsRef);
                const contactsSnap = await getDocs(contactsRef);
    
                const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                const ttCalendar = calendars.find(cal => cal.name === "T-T");
                if (!ttCalendar) continue;
    
                const contactsMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));
                
                const branchAppointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
                    .filter(app => app.calendarId === ttCalendar.id && (app.appointmentStatus || app.status)?.toLowerCase() === 'cancelled' && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
                    .map(app => {
                        const contact = contactsMap.get(app.contactId || '');
                        return { ...app, branchName: branch.name, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
                    });
    
                allCancelledAppointments.push(...branchAppointments);
            }
            setCancelledForDialog(allCancelledAppointments.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching cancelled appointments', description: error.message });
        } finally {
            setIsLoadingCancelledForDialog(false);
        }
    };

    const handleWonCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;

        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setWonDialogTitle(branchId ? `Won Opportunities for ${targetBranches[0].name} ${dateRangeStr}` : `All Won Opportunities ${dateRangeStr}`);

        setIsWonDialogOpen(true);
        setIsLoadingWonForDialog(true);
        setWonForDialog([]);
    
        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
        let allWonOpps: any[] = [];
        try {
            for (const branch of targetBranches) {
                const oppsRef = collection(firestore, 'branches', branch.id, 'ghl_opportunities');
                const oppsSnap = await getDocs(oppsRef);
                const wonOpps = oppsSnap.docs.map(d => d.data() as GhlOpportunity)
                    .filter(opp => {
                        if (opp.status !== 'won') return false;
                        const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
                        if (!dateToUse) return false;
                        const wonDate = new Date(dateToUse);
                        return wonDate >= fromDate && wonDate <= toDate;
                    })
                    .map(opp => ({ ...opp, branchName: branch.name }));
                allWonOpps.push(...wonOpps);
            }
            setWonForDialog(allWonOpps.sort((a,b) => new Date(b.lastStatusChangeAt || b.createdAt).getTime() - new Date(a.lastStatusChangeAt || a.createdAt).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching won opportunities', description: error.message });
        } finally {
            setIsLoadingWonForDialog(false);
        }
    };
    
    const handleTrainingCardClick = async (branchId?: string) => {
        if (!firestore || !user || !branches || !date?.from) return;
        const targetBranches = branchId ? branches.filter(b => b.id === branchId) : branches;
        if (targetBranches.length === 0 && branchId) return;
    
        const dateRangeStr = `(${format(date.from, 'dd MMM')} - ${date.to ? format(date.to, 'dd MMM') : format(date.from, 'dd MMM')})`;
        setTrainingDialogTitle(branchId ? `Training Sessions for ${targetBranches[0].name} ${dateRangeStr}` : `All Training Sessions ${dateRangeStr}`);
    
        setIsTrainingDialogOpen(true);
        setIsLoadingTrainingForDialog(true);
        setTrainingForDialog([]);
    
        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
        let allTrainingAppointments: any[] = [];
        try {
            for (const branch of targetBranches) {
                const calendarsRef = await getDocs(collection(firestore, 'branches', branch.id, 'ghl_calendars'));
                const appointmentsSnap = await getDocs(collection(firestore, 'branches', branch.id, 'ghl_appointments'));
                const contactsSnap = await getDocs(collection(firestore, 'branches', branch.id, 'ghl_contacts'));
    
                const calendars = calendarsRef.docs.map(d => d.data() as GHLCalendar);
                const trainingCalendar = calendars.find(cal => cal.name === "Regular Training");
                if (!trainingCalendar) continue;
    
                const contactsMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));
                
                const branchAppointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
                    .filter(app => app.calendarId === trainingCalendar.id && (app.appointmentStatus || app.status)?.toLowerCase() === 'confirmed' && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
                     .map(app => {
                        const contact = contactsMap.get(app.contactId || '');
                        return { ...app, branchName: branch.name, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
                    });
    
                allTrainingAppointments.push(...branchAppointments);
            }
            setTrainingForDialog(allTrainingAppointments.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error fetching training appointments', description: error.message });
        } finally {
            setIsLoadingTrainingForDialog(false);
        }
    };

    const getOpportunityStatusBadge = (status: string) => {
        const s = status?.toLowerCase();
        switch (s) {
            case 'won':
                return <Badge variant="secondary" className="bg-green-100 text-green-700 border-green-200">{s}</Badge>;
            case 'open':
                return <Badge variant="secondary" className="bg-blue-100 text-blue-700 border-blue-200">{s}</Badge>;
            case 'lost':
            case 'abandoned':
                return <Badge variant="destructive" className="bg-red-100 text-red-700 border-red-200">{s}</Badge>;
            default:
                return <Badge variant="outline">{s || 'no opportunity'}</Badge>;
        }
    };

    const fetchLiveSummaryForDate = useCallback(async (targetDate: Date): Promise<DailySummary | null> => {
        if (!branches || !user || !firestore) return null;

        const fromDate = startOfDay(targetDate);
        const toDate = endOfDay(targetDate);

        const branchStatsPromises = branches.map(async (branch) => {
            const invoicesRef = collection(firestore, 'branches', branch.id, 'ghl_invoices');
            const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');
            const opportunitiesRef = collection(firestore, 'branches', branch.id, 'ghl_opportunities');
            const calendarsRef = collection(firestore, 'branches', branch.id, 'ghl_calendars');
            const appointmentsRef = collection(firestore, 'branches', branch.id, 'ghl_appointments');

            const [
                invoicesSnap, contactsSnap, opportunitiesSnap, calendarsSnap, appointmentsSnap
            ] = await Promise.all([
                getDocs(invoicesRef), getDocs(contactsRef), getDocs(opportunitiesRef), getDocs(calendarsRef), getDocs(appointmentsRef)
            ]);

            const invoices = invoicesSnap.docs.map(doc => doc.data() as GHLInvoice).filter(item => {
                if (!item.createdAt) return false; const itemDate = new Date(item.createdAt); return itemDate >= fromDate && itemDate <= toDate;
            });
            const contacts = contactsSnap.docs.map(doc => doc.data() as GHLContact).filter(item => {
                if (!item.dateAdded) return false; const itemDate = new Date(item.dateAdded); return itemDate >= fromDate && itemDate <= toDate;
            });
            const appointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment).filter(item => {
                if (!item.startTime) return false; const itemDate = new Date(item.startTime); return itemDate >= fromDate && itemDate <= toDate;
            });
            const opportunitiesRaw = opportunitiesSnap.docs.map(doc => doc.data() as GhlOpportunity);
            
            // Deduplicate opportunities by Contact ID - Latest entry only
            const contactToLatestOppMap = new Map<string, GhlOpportunity>();
            opportunitiesRaw.forEach(opp => {
                const cId = opp.contact?.id || (opp as any).contactId;
                if (!cId) return;
                const current = contactToLatestOppMap.get(cId);
                if (!current || new Date(opp.updatedAt || opp.createdAt) > new Date(current.updatedAt || current.createdAt)) {
                    contactToLatestOppMap.set(cId, opp);
                }
            });

            const paidInvoices = invoices.filter(inv => inv.status === 'paid' || inv.status === 'partially_paid');
            const totalRevenue = paidInvoices.reduce((sum, inv) => sum + (inv.total || 0), 0);
            
            const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
            const ttCalendar = calendars.find(cal => cal.name === "T-T");
            const trainingCalendar = calendars.find(cal => cal.name === "Regular Training");
            const ttAppointments = ttCalendar ? appointments.filter(app => app.calendarId === ttCalendar.id) : [];
            // ─── เพิ่ม 'showed' ในการนับ confirmedAppointments ───
            const confirmedAppointments = ttAppointments.filter(app => {
                const status = (app.appointmentStatus || app.status)?.toLowerCase();
                return status === 'confirmed' || status === 'showed';
            });
            const noShowAppointments = ttAppointments.filter(app => (app.appointmentStatus || app.status)?.toLowerCase() === 'noshow');
            const cancelledAppointments = ttAppointments.filter(app => (app.appointmentStatus || app.status)?.toLowerCase() === 'cancelled');

            const trainingAppointments = trainingCalendar ? appointments.filter(app => app.calendarId === trainingCalendar.id && (app.appointmentStatus || app.status)?.toLowerCase() === 'confirmed') : [];
            const allTrainingAppointmentsForBranch = trainingCalendar ? appointments.filter(app => app.calendarId === trainingCalendar.id) : [];

            const wonOpportunities = Array.from(contactToLatestOppMap.values()).filter(opp => {
                if (opp.status !== 'won') return false;
                const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
                if (!dateToUse) return false;
                const wonDate = new Date(dateToUse);
                if (isNaN(wonDate.getTime())) return false;
                return wonDate >= fromDate && wonDate <= toDate;
            }).length;

            return {
                id: branch.id, name: branch.name, totalRevenue, paidInvoicesCount: paidInvoices.length, leads: contacts.length,
                appointments: ttAppointments.length, show: confirmedAppointments.length, noShow: noShowAppointments.length, cancelled: cancelledAppointments.length, won: wonOpportunities,
                training: trainingAppointments.length,
                totalTrainingAppointments: allTrainingAppointmentsForBranch.length,
            };
        });

        const dailyBranchStatsRaw = await Promise.all(branchStatsPromises);

        const dailyCompanySummary: CompanySummaryStats = dailyBranchStatsRaw.reduce((acc, stat) => {
            acc.totalRevenue += stat.totalRevenue; acc.totalPaidInvoices += stat.paidInvoicesCount; acc.totalLeads += stat.leads;
            acc.totalAppointments += stat.appointments; acc.totalShow += stat.show; acc.totalNoShow += stat.noShow; acc.totalCancelled += stat.cancelled; acc.totalWon += stat.won; acc.totalTraining += stat.training;
            acc.totalTrainingAppointments += stat.totalTrainingAppointments;
            return acc;
        }, { totalRevenue: 0, totalPaidInvoices: 0, totalLeads: 0, totalAppointments: 0, totalShow: 0, totalNoShow: 0, totalCancelled: 0, totalWon: 0, totalTraining: 0, totalTrainingAppointments: 0 });

        const summaryDocId = format(targetDate, 'yyyy-MM-dd');
        const dailySummaryDoc: DailySummary = {
            id: summaryDocId,
            date: summaryDocId,
            summary: dailyCompanySummary,
            branchStats: dailyBranchStatsRaw
        };

        return dailySummaryDoc;
    }, [branches, user, firestore]);

    useEffect(() => {
        if (!date?.from || !user) return;
        const today = startOfDay(new Date());
        const startDate = startOfDay(date.from);
        
        // Define the end of the backfilled data range (today + 7 days)
        const backfillEndDate = new Date(today);
        backfillEndDate.setDate(today.getDate() + 7);

        // Determine if any part of the selected range is for future live data (beyond the backfilled range)
        const selectedEndDate = date.to ? endOfDay(date.to) : endOfDay(startDate);
        const rangeStartsAfterBackfill = startDate > backfillEndDate;

        if (rangeStartsAfterBackfill && branches && firestore && !isLoadingBranches) {
            const fetchFuture = async () => {
                setIsFetchingFuture(true);
                setFutureData(null); // Clear previous future data
                const liveDataPromises: Promise<DailySummary | null>[] = [];
    
                // Limit future fetching to 30 days from now to prevent excessive calls
                const thirtyDaysFromNow = new Date(today);
                thirtyDaysFromNow.setDate(today.getDate() + 30);
    
                const finalEndDate = selectedEndDate < thirtyDaysFromNow ? selectedEndDate : thirtyDaysFromNow;
    
                for (let d = new Date(startDate); d <= finalEndDate; d.setDate(d.getDate() + 1)) {
                    liveDataPromises.push(fetchLiveSummaryForDate(new Date(d)));
                }
    
                try {
                    const results = await Promise.all(liveDataPromises);
                    const validResults = results.filter(r => r !== null) as DailySummary[];
                    setFutureData(validResults);
                } catch (err) {
                    console.error("Failed to fetch live data for future:", err);
                    toast({ variant: 'destructive', title: 'Error fetching future data', description: (err as Error).message });
                    setFutureData(null);
                } finally {
                    setIsFetchingFuture(false);
                }
            };
            fetchFuture();
        } else {
            // For past, present, and near-future, we rely on the Firestore data from useCollection
            // which includes our backfilled data.
            setFutureData(null);
        }
    }, [date, user, branches, firestore, toast, fetchLiveSummaryForDate, isLoadingBranches]);

    useEffect(() => {
        let docsToProcess = dailyDocs ? [...dailyDocs] : [];
    
        if (futureData) {
            const futureDataIds = new Set(futureData.map(d => d.id));
            docsToProcess = docsToProcess.filter(doc => !futureDataIds.has(doc.id));
            docsToProcess.push(...futureData);
        }
    
        if (docsToProcess.length === 0) {
            setStats([]);
            setSummaryStats(null);
            return;
        }

        const branchTotals: { [key: string]: any } = {};
        const companyTotals: CompanySummaryStats = {
            totalRevenue: 0, totalPaidInvoices: 0, totalLeads: 0, totalAppointments: 0, totalShow: 0, totalNoShow: 0, totalCancelled: 0, totalWon: 0, totalTraining: 0, totalTrainingAppointments: 0,
        };

        docsToProcess.forEach(day => {
            if (day.summary) {
                companyTotals.totalRevenue += day.summary.totalRevenue || 0;
                companyTotals.totalPaidInvoices += day.summary.totalPaidInvoices || 0;
                companyTotals.totalLeads += day.summary.totalLeads || 0;
                companyTotals.totalAppointments += day.summary.totalAppointments || 0;
                companyTotals.totalShow += day.summary.totalShow || 0;
                companyTotals.totalNoShow += day.summary.totalNoShow || 0;
                companyTotals.totalCancelled += day.summary.totalCancelled || 0;
                companyTotals.totalWon += day.summary.totalWon || 0;
                companyTotals.totalTraining += day.summary.totalTraining || 0;
                companyTotals.totalTrainingAppointments += day.summary.totalTrainingAppointments || 0;
            }

            if (day.branchStats) {
                day.branchStats.forEach(branchStat => {
                    if (!branchTotals[branchStat.id]) {
                        branchTotals[branchStat.id] = {
                            id: branchStat.id,
                            name: branchStat.name,
                            totalRevenue: 0,
                            paidInvoicesCount: 0,
                            leads: 0,
                            appointments: 0,
                            show: 0,
                            noShow: 0,
                            cancelled: 0,
                            won: 0,
                            training: 0,
                            totalTrainingAppointments: 0,
                            rank: 0,
                            conversionRate: 0,
                        };
                    }
                    branchTotals[branchStat.id].totalRevenue += branchStat.totalRevenue || 0;
                    branchTotals[branchStat.id].paidInvoicesCount += branchStat.paidInvoicesCount || 0;
                    branchTotals[branchStat.id].leads += branchStat.leads || 0;
                    branchTotals[branchStat.id].appointments += branchStat.appointments || 0;
                    branchTotals[branchStat.id].show += branchStat.show || 0;
                    branchTotals[branchStat.id].noShow += branchStat.noShow || 0;
                    branchTotals[branchStat.id].cancelled += branchStat.cancelled || 0;
                    branchTotals[branchStat.id].won += branchStat.won || 0;
                    branchTotals[branchStat.id].training += branchStat.training || 0;
                    branchTotals[branchStat.id].totalTrainingAppointments += branchStat.totalTrainingAppointments || 0;
                });
            }
        });
        
        Object.values(branchTotals).forEach(branch => {
            branch.conversionRate = branch.leads > 0 ? (branch.won / branch.leads) * 100 : 0;
        });

        const finalStats = Object.values(branchTotals)
            .sort((a, b) => b.totalRevenue - a.totalRevenue)
            .map((stat, index) => ({ ...stat, rank: index + 1 }));

        setStats(finalStats);
        setSummaryStats(companyTotals);

    }, [dailyDocs, futureData]);

    const calculateAndSaveSummaryForDate = async (targetDate: Date) => {
        if (!branches || !user || !firestore) throw new Error("Branches or Firestore not available");

        const branchStatsPromises = branches.map(async (branch) => {
            const fromDate = startOfDay(targetDate);
            const toDate = endOfDay(targetDate);

            const invoicesRef = collection(firestore, 'branches', branch.id, 'ghl_invoices');
            const contactsRef = collection(firestore, 'branches', branch.id, 'ghl_contacts');
            const opportunitiesRef = collection(firestore, 'branches', branch.id, 'ghl_opportunities');
            const calendarsRef = collection(firestore, 'branches', branch.id, 'ghl_calendars');
            const appointmentsRef = collection(firestore, 'branches', branch.id, 'ghl_appointments');

            const [
                invoicesSnap, contactsSnap, opportunitiesSnap, calendarsSnap, appointmentsSnap
            ] = await Promise.all([
                getDocs(invoicesRef),
                getDocs(contactsRef),
                getDocs(opportunitiesRef), 
                getDocs(calendarsRef),
                getDocs(appointmentsRef),
            ]);
            
            const invoices = invoicesSnap.docs.map(doc => doc.data() as GHLInvoice).filter(item => {
                if (!item.createdAt) return false;
                const itemDate = new Date(item.createdAt);
                return itemDate >= fromDate && itemDate <= toDate;
            });
            const contacts = contactsSnap.docs.map(doc => doc.data() as GHLContact).filter(item => {
                if (!item.dateAdded) return false;
                const itemDate = new Date(item.dateAdded);
                return itemDate >= fromDate && itemDate <= toDate;
            });
            const appointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment).filter(item => {
                if (!item.startTime) return false;
                const itemDate = new Date(item.startTime);
                return itemDate >= fromDate && itemDate <= toDate;
            });
            const opportunitiesRaw = opportunitiesSnap.docs.map(doc => doc.data() as GhlOpportunity);
            
            // Deduplicate opportunities by Contact ID - Latest entry only
            const contactToLatestOppMap = new Map<string, GhlOpportunity>();
            opportunitiesRaw.forEach(opp => {
                const cId = opp.contact?.id || (opp as any).contactId;
                if (!cId) return;
                const current = contactToLatestOppMap.get(cId);
                if (!current || new Date(opp.updatedAt || opp.createdAt) > new Date(current.updatedAt || current.createdAt)) {
                    contactToLatestOppMap.set(cId, opp);
                }
            });

            const paidInvoices = invoices.filter(inv => inv.status === 'paid' || inv.status === 'partially_paid');
            const totalRevenue = paidInvoices.reduce((sum, inv) => sum + (inv.total || 0), 0);
            
            const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
            const ttCalendar = calendars.find(cal => cal.name === "T-T");
            const trainingCalendar = calendars.find(cal => cal.name === "Regular Training");
            const ttAppointments = ttCalendar ? appointments.filter(app => app.calendarId === ttCalendar.id) : [];
            // ─── เพิ่ม 'showed' ในการนับ confirmedAppointments ───
            const confirmedAppointments = ttAppointments.filter(app => {
                const status = (app.appointmentStatus || app.status)?.toLowerCase();
                return status === 'confirmed' || status === 'showed';
            });
            const noShowAppointments = ttAppointments.filter(app => (app.appointmentStatus || app.status)?.toLowerCase() === 'noshow');
            const cancelledAppointments = ttAppointments.filter(app => (app.appointmentStatus || app.status)?.toLowerCase() === 'cancelled');

            const trainingAppointments = trainingCalendar ? appointments.filter(app => app.calendarId === trainingCalendar.id && (app.appointmentStatus || app.status)?.toLowerCase() === 'confirmed') : [];
            const allTrainingAppointmentsForBranch = trainingCalendar ? appointments.filter(app => app.calendarId === trainingCalendar.id) : [];

            const wonOpportunities = Array.from(contactToLatestOppMap.values()).filter(opp => {
                if (opp.status !== 'won') return false;
                const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
                if (!dateToUse) return false;
                const wonDate = new Date(dateToUse);
                if (isNaN(wonDate.getTime())) return false;
                return wonDate >= fromDate && wonDate <= toDate;
            }).length;

            return {
                id: branch.id, name: branch.name, totalRevenue, paidInvoicesCount: paidInvoices.length, leads: contacts.length,
                appointments: ttAppointments.length, show: confirmedAppointments.length, noShow: noShowAppointments.length, cancelled: cancelledAppointments.length, won: wonOpportunities,
                conversionRate: contacts.length > 0 ? (wonOpportunities / contacts.length) * 100 : 0,
                training: trainingAppointments.length,
                totalTrainingAppointments: allTrainingAppointmentsForBranch.length,
            };
        });

        const dailyBranchStats = await Promise.all(branchStatsPromises);

        const dailyCompanySummary: CompanySummaryStats = dailyBranchStats.reduce((acc, stat) => {
            acc.totalRevenue += stat.totalRevenue; acc.totalPaidInvoices += stat.paidInvoicesCount; acc.totalLeads += stat.leads;
            acc.totalAppointments += stat.appointments; acc.totalShow += stat.show; acc.totalNoShow += stat.noShow; acc.totalCancelled += stat.cancelled; acc.totalWon += stat.won; acc.totalTraining += stat.training;
            acc.totalTrainingAppointments += stat.totalTrainingAppointments;
            return acc;
        }, { totalRevenue: 0, totalPaidInvoices: 0, totalLeads: 0, totalAppointments: 0, totalShow: 0, totalNoShow: 0, totalCancelled: 0, totalWon: 0, totalTraining: 0, totalTrainingAppointments: 0 });

        const summaryDocId = format(targetDate, 'yyyy-MM-dd');
        const dailySummaryDoc: DailySummary = {
            id: summaryDocId,
            date: summaryDocId,
            summary: dailyCompanySummary,
            branchStats: dailyBranchStats.map(({ conversionRate, rank, ...rest }: any) => rest)
        };

        const docRef = doc(firestore, 'dailySummaries', summaryDocId);
        await setDoc(docRef, dailySummaryDoc);
    };

    const handleBackfill = async () => {
        if (!canBackfill) {
            toast({ variant: 'destructive', title: 'Permission Denied' });
            return;
        }
        if (!firestore || !user || !branches) {
            toast({ variant: 'destructive', title: 'Cannot backfill', description: 'Firestore, user or branches not available.' });
            return;
        }
    
        setIsBackfilling(true);
    
        try {
            // Fetch all existing dailySummaries to find gaps
            const existingSummariesSnap = await getDocs(collection(firestore, 'dailySummaries'));
            const existingSummaryIds = new Set(existingSummariesSnap.docs.map(d => d.id));

            const today = startOfDay(new Date());
            const startDate = new Date(2024, 0, 1); // January 1, 2024
            const backfillEndDate = new Date(today);
            backfillEndDate.setDate(today.getDate() + 7); // Go up to 7 days ahead as requested

            const forcedRefreshStart = subDays(today, 7);
            const forcedRefreshEnd = new Date(today);
            forcedRefreshEnd.setDate(today.getDate() + 7);

            const processingQueue: Date[] = [];
            
            for (let d = new Date(startDate); d <= backfillEndDate; d.setDate(d.getDate() + 1)) {
                const currentDate = new Date(d);
                const dateId = format(currentDate, 'yyyy-MM-dd');
                
                const isMissing = !existingSummaryIds.has(dateId);
                const isInRange = currentDate >= forcedRefreshStart && currentDate <= forcedRefreshEnd;
                
                if (isMissing || isInRange) {
                    processingQueue.push(currentDate);
                }
            }

            if (processingQueue.length === 0) {
                toast({ title: 'Data is complete', description: 'No missing days found to backfill.' });
                setIsBackfilling(false);
                return;
            }

            toast({ title: `Backfilling ${processingQueue.length} days...`, description: 'Calculating summaries for missing or recent days.' });

            let processedCount = 0;
            for (const targetDate of processingQueue) {
                processedCount++;
                const dateString = format(targetDate, 'yyyy-MM-dd');
                if (processedCount % 10 === 0 || processedCount === processingQueue.length) {
                    toast({ description: `[${processedCount}/${processingQueue.length}] Processing data for ${dateString}...`, duration: 2000 });
                }
                await calculateAndSaveSummaryForDate(targetDate);
            }

            toast({ title: 'Backfill Complete!', description: `${processedCount} days have been processed.` });
            
            setTimeout(() => {
                window.location.reload();
            }, 2000);
    
        } catch (err: any) {
            console.error('Backfill failed:', err);
            toast({ variant: 'destructive', title: 'Backfill Failed', description: err.message });
        } finally {
            setIsBackfilling(false);
        }
    };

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
            if (!response.ok) {
                 const errorMsg = data.message || `Contacts API error for ${branch.name}`;
                 console.error(errorMsg);
                 throw new Error(errorMsg);
            }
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
            if (!response.ok) {
                 const errorMsg = data.message || `Opportunities API error for ${branch.name}`;
                 console.error(errorMsg);
                 throw new Error(errorMsg);
            }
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

    const updateMissingInvoicesForBranch = async (branch: Branch): Promise<number> => {
        if (!branch.invoicesApiKey || !branch.invoicesLocationId || !firestore || !user) return 0;
        const headers = { 'x-ghl-api-key': branch.invoicesApiKey, 'x-ghl-location-id': branch.invoicesLocationId, 'Accept': 'application/json' };
        
        let allFetchedInvoices: GHLInvoice[] = [];
        let offset = 0;
        const limit = 100;

        // Step 1: Fetch ALL invoices from GHL for the branch
        while (true) {
            const url = `/api/ghl/invoices?limit=${limit}&offset=${offset}`;
            const response = await fetch(url, { headers });
            const data = await response.json();

            if (!response.ok) {
                const errorMsg = data.message || `Invoices API error for ${branch.name}`;
                console.error(errorMsg);
                throw new Error(errorMsg);
            }

            const fetchedChunk: GHLInvoice[] = data.invoices || [];
            if (fetchedChunk.length > 0) {
                allFetchedInvoices.push(...fetchedChunk);
                offset += limit;
            } else {
                break; // No more invoices to fetch
            }
        }

        if (allFetchedInvoices.length === 0) {
            return 0; // No invoices found or to update
        }

        // Step 2: Sync all fetched invoices to Firestore, overwriting existing ones.
        const invoicesCollectionRef = collection(firestore, 'branches', branch.id, 'ghl_invoices');
        const BATCH_SIZE = 400;
        
        for (let i = 0; i < allFetchedInvoices.length; i += BATCH_SIZE) {
            const batch = writeBatch(firestore);
            const chunk = allFetchedInvoices.slice(i, i + BATCH_SIZE);
            
            chunk.forEach(invoice => {
                if (invoice && invoice.invoiceNumber) {
                    const docRef = doc(invoicesCollectionRef, invoice.invoiceNumber);
                    // Ensure total is a number
                    const cleanInvoice = { ...invoice, total: parseFloat(invoice.total as any) || 0 };
                    batch.set(docRef, JSON.parse(JSON.stringify(cleanInvoice)), { merge: true });
                }
            });

            await batch.commit();
        }

        return allFetchedInvoices.length; // Return total number of invoices processed
    };

    const updateMissingUsersForBranch = async (branch: Branch): Promise<number> => {
        if (!branch.usersV2ApiKey || !firestore || !user) return 0;
        const headers = { 'x-ghl-api-key': branch.usersV2ApiKey, 'Accept': 'application/json' };
        const url = `/api/ghl/users${branch.usersLocationId ? `?locationId=${branch.usersLocationId}` : ''}`;
        
        const response = await fetch(url, { headers });
        if (!response.ok) {
            const errorData = await response.json();
            const errorMsg = errorData.message || `Failed to fetch users for branch ${branch.name}: ${response.statusText}`;
            console.error(errorMsg);
            throw new Error(errorMsg);
        }
        const data = await response.json();
        const fetchedUsers: GHLUser[] = data.users || [];
        if (fetchedUsers.length === 0) return 0;

        const usersCollectionRef = collection(firestore, 'branches', branch.id, 'ghl_users');
        const existingDocsSnap = await getDocs(usersCollectionRef);
        const firestoreUserIds = new Set(existingDocsSnap.docs.map(d => d.id));
        
        const newUsers = fetchedUsers.filter(user => !firestoreUserIds.has(user.id));
        
        if (newUsers.length > 0) {
            const batch = writeBatch(firestore);
            newUsers.forEach(user => {
                const docRef = doc(usersCollectionRef, user.id);
                batch.set(docRef, JSON.parse(JSON.stringify(user)), { merge: true });
            });
            await batch.commit();
        }
        return newUsers.length;
    };

    const handleGlobalUpdateMissing = async () => {
        if (!canUpdateAll) {
            toast({ variant: 'destructive', title: 'Permission Denied' });
            return;
        }
        setIsUpdating(true);
        toast({ title: "Starting system-wide update...", description: "This may take a few minutes." });
        if (!branches || branches.length === 0 || !firestore || !user) {
            toast({ variant: 'destructive', title: 'No branches found.' });
            setIsUpdating(false);
            return;
        }
    
        let totalNewContacts = 0;
        let totalNewOpps = 0;
        let totalNewUsers = 0;
    
        for (const branch of branches) {
            try {
                const [contactsCount, oppsCount, usersCount] = await Promise.all([
                    updateMissingContactsForBranch(branch),
                    updateMissingOpportunitiesForBranch(branch),
                    updateMissingUsersForBranch(branch),
                ]);

                const parts = [];
                if (Number(contactsCount) > 0) parts.push(`Added ${Number(contactsCount)} contacts`);
                if (Number(oppsCount) > 0) parts.push(`Added ${Number(oppsCount)} opps`);
                if (Number(usersCount) > 0) parts.push(`Added ${Number(usersCount)} users`);

                if (parts.length > 0) {
                    toast({
                        title: `Update complete for ${branch.name}!`,
                        description: parts.join(', ') + '.'
                    });
                } else {
                     toast({
                        title: `Branch is up to date: ${branch.name}`,
                    });
                }

                totalNewContacts += Number(contactsCount);
                totalNewOpps += Number(oppsCount);
                totalNewUsers += Number(usersCount);
    
            } catch (error: any) {
                toast({ variant: "destructive", title: `Error updating branch: ${branch.name}`, description: error.message });
            }
        }
        
        const finalParts = [];
        if (totalNewContacts > 0) finalParts.push(`Added ${totalNewContacts} contacts`);
        if (totalNewOpps > 0) finalParts.push(`Added ${totalNewOpps} opps`);
        if (totalNewUsers > 0) finalParts.push(`Added ${totalNewUsers} users`);

        toast({ 
            title: "System-wide update complete!", 
            description: `Total: ${finalParts.join(', ')}.`
        });
        
        toast({ description: "Now calculating today's summary..." });
    
        try {
            await calculateAndSaveSummaryForDate(new Date());
            toast({ title: "Today's summary updated successfully." });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Failed to update today\'s summary', description: error.message });
        }
        setIsUpdating(false);
    };

    const isActionDisabled = isUpdating || isLoadingSummaries || isLoadingBranches || isProfileLoading || isRolesLoading || isBackfilling || isFetchingFuture;
    const fromParam = searchParams.get('from');

    return (
        <div className="p-4 sm:p-8">
             <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <div className="flex items-center gap-4">
                    {fromParam && (
                        <Button variant="outline" asChild>
                           <Link href={`/dashboard?branchId=${searchParams.get('branchId')}&from=${fromParam}&to=${searchParams.get('to')}`}>
                                <ArrowLeft className="mr-2 h-4 w-4" />
                                Back to Branch Dashboard
                            </Link>
                        </Button>
                    )}
                    <h2 className="text-3xl font-bold tracking-tight">ตารางสรุปข้อมูลรายเดือน (เรียงตามรายได้)</h2>
                </div>
                <div className="flex items-center space-x-2">
                    <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
                    <>
                        {canBackfill && (
                            <Button onClick={handleBackfill} disabled={isActionDisabled}>
                                {isBackfilling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <History className="mr-2 h-4 w-4" />}
                                Backfill Data
                            </Button>
                        )}
                        {canUpdateAll && (
                            <Button onClick={handleGlobalUpdateMissing} disabled={isActionDisabled}>
                                {isUpdating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                Update All Branches
                            </Button>
                        )}
                    </>
                </div>
            </div>

            {summaryStats && !isLoadingSummaries && !isFetchingFuture && (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-6">
                    <Dialog open={isRevenueDialogOpen} onOpenChange={setIsRevenueDialogOpen}>
                        <DialogTrigger asChild>
                            <Card onClick={() => handleRevenueCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow">
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                    <div><CardTitle className="text-sm font-medium">ยอดรายได้รวม (Total Revenue)</CardTitle><CardDescription>จาก {summaryStats.totalPaidInvoices} invoices ที่ชำระแล้ว</CardDescription></div>
                                    <div className="bg-green-100 p-3 rounded-full"><DollarSign className="h-6 w-6 text-green-600" /></div>
                                </CardHeader>
                                <CardContent>
                                    <p className="text-3xl font-bold text-green-600">{formatCurrency(summaryStats.totalRevenue)}</p>
                                    <p className="text-xs text-muted-foreground">รายได้ที่คำนวณจากใบแจ้งหนี้ที่ชำระเงินแล้วในช่วงเวลาที่เลือก</p>
                                </CardContent>
                            </Card>
                        </DialogTrigger>
                        <DialogContent className="max-w-4xl">
                            <DialogHeader>
                                <DialogTitle>{revenueDialogTitle}</DialogTitle>
                                <DialogDescription>A list of all paid invoices within the selected date range.</DialogDescription>
                            </DialogHeader>
                            {isLoadingRevenueForDialog ? (<div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div>) : (<div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Customer</TableHead><TableHead>Branch</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader><TableBody>{revenueForDialog.length === 0 ? (<TableRow><TableCell colSpan={5} className="text-center h-24">No paid invoices found.</TableCell></TableRow>) : (revenueForDialog.map((inv, index) => (<TableRow key={`${inv.id}-${index}`}><TableCell>{inv.invoiceNumber}</TableCell><TableCell>{inv.contactDetails?.name || 'N/A'}</TableCell><TableCell>{inv.branchName}</TableCell><TableCell>{format(new Date(inv.createdAt), 'dd MMM yyyy')}</TableCell><TableCell className="text-right">{formatCurrency(inv.total)}</TableCell></TableRow>)))}</TableBody></Table></div>)}
                        </DialogContent>
                    </Dialog>
                    <Dialog open={isLeadsDialogOpen} onOpenChange={(isOpen) => { setIsLeadsDialogOpen(isOpen); if (!isOpen) { setShowStageSummary(false); } }}>
                        <DialogTrigger asChild>
                            <Card onClick={() => handleLeadsCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow">
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                    <div><CardTitle className="text-sm font-medium">ยอด Leads รวม (Total Leads)</CardTitle><CardDescription>Leads ใหม่ในช่วงเวลาที่เลือก</CardDescription></div>
                                    <div className="bg-blue-100 p-3 rounded-full"><Users className="h-6 w-6 text-blue-600" /></div>
                                </CardHeader>
                                <CardContent>
                                    <p className="text-3xl font-bold text-blue-600">{summaryStats.totalLeads.toLocaleString()}</p>
                                    <p className="text-xs text-muted-foreground">จำนวนผู้ติดต่อทั้งหมดที่เพิ่มเข้ามาใหม่</p>
                                </CardContent>
                            </Card>
                        </DialogTrigger>
                    <DialogContent className="max-w-7xl">
                        <DialogHeader>
                            <div className="flex justify-between items-center">
                                <div>
                                    <DialogTitle>{leadsDialogTitle}</DialogTitle>
                                    <DialogDescription>A list of all contacts created within the selected date range. Use filters to narrow down your search.</DialogDescription>
                                </div>
                                <Button variant="outline" size="sm" onClick={() => setShowStageSummary(!showStageSummary)}>
                                    <BarChart3 className="mr-2 h-4 w-4" />
                                    {showStageSummary ? 'Hide Summary' : 'Show Stage Summary'}
                                </Button>
                            </div>
                        </DialogHeader>
                        {isLoadingLeadsForDialog ? (
                            <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div>
                        ) : (
                            <>
                                {showStageSummary ? (
                                     <div className="mt-4 border rounded-md max-h-[60vh] overflow-y-auto">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Opportunity Stage</TableHead>
                                                    <TableHead className="text-right">Count</TableHead>
                                                    <TableHead className="text-right">Percentage</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {stageSummaryData.summary.map(stage => (
                                                    <TableRow key={stage.name}>
                                                        <TableCell className="font-medium">{stage.name}</TableCell>
                                                        <TableCell className="text-right font-medium">{stage.count}</TableCell>
                                                        <TableCell className="text-right font-medium">{stage.percentage.toFixed(1)}%</TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                            <TableFooter>
                                                <TableRow>
                                                    <TableCell className="font-bold">Total</TableCell>
                                                    <TableCell className="text-right font-bold">{stageSummaryData.total}</TableCell>
                                                    <TableCell className="text-right font-bold">100.0%</TableCell>
                                                </TableRow>
                                            </TableFooter>
                                        </Table>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex flex-col sm:flex-row gap-2 mt-4">
                                            <span className="sr-only">Filter Leads</span>
                                            <Select value={leadsBranchFilter} onValueChange={setLeadsBranchFilter}>
                                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Filter by branch..." /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Branches</SelectItem>
                                                    {branches?.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                            <Select value={leadsStatusFilter} onValueChange={setLeadsStatusFilter}>
                                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Filter by status..." /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Statuses</SelectItem>
                                                    <SelectItem value="open">Open</SelectItem>
                                                    <SelectItem value="won">Won</SelectItem>
                                                    <SelectItem value="lost">Lost</SelectItem>
                                                    <SelectItem value="abandoned">Abandoned</SelectItem>
                                                    <SelectItem value="no opportunity">No Opportunity</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <Select value={leadsPipelineFilter} onValueChange={setLeadsPipelineFilter}>
                                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Filter by pipeline..." /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Pipelines</SelectItem>
                                                    {uniquePipelineNamesForFilter.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                            <Select value={leadsStageFilter} onValueChange={setLeadsStageFilter}>
                                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Filter by stage..." /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Stages</SelectItem>
                                                    {uniqueStagesForFilter.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                            <Select value={leadsAssignedToFilter} onValueChange={setLeadsAssignedToFilter}>
                                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Filter by user..." /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Users</SelectItem>
                                                    <SelectItem value="unassigned">Unassigned</SelectItem>
                                                    {allGhlUsers.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="max-h-[60vh] overflow-y-auto border rounded-md mt-4">
                                            <Table>
                                                <TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Branch</TableHead><TableHead>Date Added</TableHead><TableHead>Assigned To</TableHead><TableHead>Opportunity Status</TableHead><TableHead>Pipeline</TableHead><TableHead>Opportunity Stage</TableHead></TableRow></TableHeader>
                                                <TableBody>
                                                    {paginatedLeads.length === 0 ? (
                                                        <TableRow><TableCell colSpan={7} className="text-center h-24">No leads match the current filters.</TableCell></TableRow>
                                                    ) : (
                                                        paginatedLeads.map((lead) => (
                                                            <TableRow key={`${lead.id}-${lead.branchId}`}>
                                                                <TableCell>{lead.firstName} {lead.lastName}</TableCell>
                                                                <TableCell>{lead.branchName}</TableCell>
                                                                <TableCell>{format(new Date(lead.dateAdded), 'dd MMM yyyy')}</TableCell>
                                                                <TableCell>{lead.assignedToName}</TableCell>
                                                                <TableCell>{getOpportunityStatusBadge(lead.status)}</TableCell>
                                                                <TableCell><Badge variant="outline">{lead.pipelineName || 'N/A'}</Badge></TableCell>
                                                                <TableCell><Badge variant="outline">{lead.stageName || 'N/A'}</Badge></TableCell>
                                                            </TableRow>
                                                        ))
                                                    )}
                                                </TableBody>
                                            </Table>
                                        </div>
                                        <div className="flex items-center justify-between p-2">
                                            <div className="text-sm text-muted-foreground">{filteredLeads.length} total leads found.</div>
                                            <div className="flex items-center gap-4">
                                                <div className="flex items-center gap-2">
                                                    <p className="text-sm font-medium">Rows per page</p>
                                                    <Select value={`${leadsPagination.pageSize}`} onValueChange={(value) => setLeadsPagination(prev => ({...prev, pageSize: Number(value), pageIndex: 0}))}>
                                                        <SelectTrigger className="h-8 w-[70px]"><SelectValue placeholder={leadsPagination.pageSize} /></SelectTrigger>
                                                        <SelectContent side="top">
                                                            {[10, 20, 50, 100].map((pageSize) => (<SelectItem key={pageSize} value={`${pageSize}`}>{pageSize}</SelectItem>))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="text-sm font-medium">Page {leadsPagination.pageIndex + 1} of {leadsPageCount}</div>
                                                <div className="flex items-center gap-1">
                                                    <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setLeadsPagination(prev => ({...prev, pageIndex: 0}))} disabled={leadsPagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                                                    <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setLeadsPagination(prev => ({...prev, pageIndex: prev.pageIndex - 1}))} disabled={leadsPagination.pageIndex === 0}><ChevronLeft className="h-4 w-4" /></Button>
                                                    <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setLeadsPagination(prev => ({...prev, pageIndex: prev.pageIndex + 1}))} disabled={leadsPagination.pageIndex >= leadsPageCount - 1}><ChevronRight className="h-4 w-4" /></Button>
                                                    <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setLeadsPagination(prev => ({...prev, pageIndex: leadsPageCount - 1}))} disabled={leadsPagination.pageIndex >= leadsPageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </>
                        )}
                    </DialogContent>
                    </Dialog>
                    <Dialog open={isAppointmentsDialogOpen} onOpenChange={setIsAppointmentsDialogOpen}><DialogTrigger asChild><Card onClick={() => handleAppointmentsCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">จำนวนนัดหมาย (T-T)</CardTitle><CardDescription>นัดหมายจากปฏิทิน "T-T"</CardDescription></div><div className="bg-purple-100 p-3 rounded-full"><CalendarIcon className="h-6 w-6 text-purple-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-purple-600">{summaryStats.totalAppointments.toLocaleString()}</p><p className="text-xs text-muted-foreground">จำนวนนัดหมายในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>{appointmentsDialogTitle}</DialogTitle></DialogHeader>{isLoadingAppointmentsForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Branch</TableHead><TableHead>Date & Time</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{appointmentsForDialog.length === 0 ? <TableRow><TableCell colSpan={4}>No T-T appointments found.</TableCell></TableRow> : appointmentsForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{app.branchName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell><TableCell>{getOpportunityStatusBadge(app.appointmentStatus || app.status || '')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>

                    {/* ─── Card คนมาตามนัด: แก้ description และ dialog ให้ระบุว่ารวม Showed ด้วย ─── */}
                    <Dialog open={isShowDialogOpen} onOpenChange={setIsShowDialogOpen}><DialogTrigger asChild><Card onClick={() => handleShowCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">คนมาตามนัด (Confirmed/Showed)</CardTitle><CardDescription>จากปฏิทิน "T-T" (Confirmed + Showed)</CardDescription></div><div className="bg-sky-100 p-3 rounded-full"><UserCheck className="h-6 w-6 text-sky-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-sky-600">{summaryStats.totalShow.toLocaleString()}</p><p className="text-xs text-muted-foreground">นัดหมายที่ confirmed หรือ showed ในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>{showDialogTitle}</DialogTitle><DialogDescription>Appointments with status "Confirmed" or "Showed" from the T-T calendar.</DialogDescription></DialogHeader>{isLoadingShowForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Branch</TableHead><TableHead>Date & Time</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{showForDialog.length === 0 ? <TableRow><TableCell colSpan={4}>No confirmed/showed appointments found.</TableCell></TableRow> : showForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{app.branchName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell><TableCell>{getOpportunityStatusBadge(app.appointmentStatus || app.status || '')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>

                    <Dialog open={isNoShowDialogOpen} onOpenChange={setIsNoShowDialogOpen}><DialogTrigger asChild><Card onClick={() => handleNoShowCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">ไม่มาตามนัด (No Show)</CardTitle><CardDescription>จากปฏิทิน "T-T"</CardDescription></div><div className="bg-rose-100 p-3 rounded-full"><UserX className="h-6 w-6 text-rose-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-rose-600">{summaryStats.totalNoShow.toLocaleString()}</p><p className="text-xs text-muted-foreground">นัดหมายที่ไม่มาในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>{noShowDialogTitle}</DialogTitle></DialogHeader>{isLoadingNoShowForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Branch</TableHead><TableHead>Date & Time</TableHead></TableRow></TableHeader><TableBody>{noShowForDialog.length === 0 ? <TableRow><TableCell colSpan={3}>No "No Show" appointments found.</TableCell></TableRow> : noShowForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{app.branchName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
                    <Dialog open={isCancelledDialogOpen} onOpenChange={setIsCancelledDialogOpen}><DialogTrigger asChild><Card onClick={() => handleCancelledCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">ยกเลิกนัด (Cancelled)</CardTitle><CardDescription>จากปฏิทิน "T-T"</CardDescription></div><div className="bg-amber-100 p-3 rounded-full"><CalendarX className="h-6 w-6 text-amber-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-amber-600">{summaryStats.totalCancelled.toLocaleString()}</p><p className="text-xs text-muted-foreground">นัดหมายที่ยกเลิกในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>{cancelledDialogTitle}</DialogTitle></DialogHeader>{isLoadingCancelledForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Branch</TableHead><TableHead>Date & Time</TableHead></TableRow></TableHeader><TableBody>{cancelledForDialog.length === 0 ? <TableRow><TableCell colSpan={3}>No "Cancelled" appointments found.</TableCell></TableRow> : cancelledForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{app.branchName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
                    <Dialog open={isWonDialogOpen} onOpenChange={setIsWonDialogOpen}><DialogTrigger asChild><Card onClick={() => handleWonCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">ปิดการขายรวม (Total Won)</CardTitle><CardDescription>Deals ที่ปิดการขายได้สำเร็จ</CardDescription></div><div className="bg-orange-100 p-3 rounded-full"><Target className="h-6 w-6 text-orange-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-orange-600">{summaryStats.totalWon.toLocaleString()}</p><p className="text-xs text-muted-foreground">จำนวนโอกาสการขายที่ปิดได้ในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>{wonDialogTitle}</DialogTitle></DialogHeader>{isLoadingWonForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Opportunity</TableHead><TableHead>Branch</TableHead><TableHead>Value</TableHead><TableHead>Date Won</TableHead></TableRow></TableHeader><TableBody>{wonForDialog.length === 0 ? <TableRow><TableCell colSpan={4}>No won opportunities found.</TableCell></TableRow> : wonForDialog.map((opp, index) => (<TableRow key={`${opp.id}-${index}`}><TableCell>{opp.name}</TableCell><TableCell>{opp.branchName}</TableCell><TableCell>{formatCurrency(opp.monetaryValue)}</TableCell><TableCell>{format(new Date(opp.lastStatusChangeAt || opp.createdAt), 'dd MMM yyyy')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
                    <Dialog open={isTrainingDialogOpen} onOpenChange={setIsTrainingDialogOpen}><DialogTrigger asChild><Card onClick={() => handleTrainingCardClick()} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">Training</CardTitle><CardDescription>Confirmed / ALL TRAINING</CardDescription></div><div className="bg-yellow-100 p-3 rounded-full"><Dumbbell className="h-6 w-6 text-yellow-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-yellow-600">{summaryStats.totalTraining.toLocaleString()}</p><p className="text-xs text-muted-foreground">From "Regular Training" calendar</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>{trainingDialogTitle}</DialogTitle></DialogHeader>{isLoadingTrainingForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Branch</TableHead><TableHead>Date & Time</TableHead></TableRow></TableHeader><TableBody>{trainingForDialog.length === 0 ? <TableRow><TableCell colSpan={3}>No confirmed training sessions found.</TableCell></TableRow> : trainingForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{app.branchName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
                </div>
            )}
            
            <Card>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-16 text-center">อันดับ</TableHead>
                                    <TableHead>สาขา</TableHead>
                                    <TableHead className="text-center">ยอดรายได้รวม</TableHead>
                                    <TableHead className="text-center">LEADS</TableHead>
                                    <TableHead className="text-center">APPT</TableHead>
                                    <TableHead className="text-center">SHOW</TableHead>
                                    <TableHead className="text-center">NOSHOW</TableHead>
                                    <TableHead className="text-center">CANCELLED</TableHead>
                                    <TableHead className="text-center">WON</TableHead>
                                    <TableHead className="text-center">TRAINING</TableHead>
                                    <TableHead className="text-center">% WON/LEAD</TableHead>
                                    <TableHead className="text-center">% SHOW/APPT</TableHead>
                                    <TableHead className="text-center">% NOSHOW/APPT</TableHead>
                                    <TableHead className="text-center">% CANCELLED/APPT</TableHead>
                                    <TableHead className="text-center">% WON/SHOW</TableHead>
                                    <TableHead className="text-center">% TRAINING CONFIRMED/ALL TRAINING</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoadingSummaries || isFetchingFuture ? (
                                    <TableRow>
                                        <TableCell colSpan={16} className="h-48 text-center">
                                            <Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" />
                                            <p className="mt-2">{isFetchingFuture ? "Fetching live future data..." : "Aggregating data..."}</p>
                                        </TableCell>
                                    </TableRow>
                                ) : stats.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={16} className="h-48 text-center text-muted-foreground">
                                            No data to display. Try backfilling historical data or updating today's summary.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    stats.map(stat => {
                                        const fromDateString = date?.from ? format(date.from, 'yyyy-MM-dd') : '';
                                        const toDateString = date?.to ? format(date.to, 'yyyy-MM-dd') : '';
                                        return (
                                        <TableRow key={stat.id} className="[&:nth-child(even)]:bg-muted/30">
                                            <TableCell className="text-center font-medium">
                                                {stat.rank === 1 ? <Crown className="mx-auto h-5 w-5 text-amber-500" /> : <span className="text-slate-300">#{stat.rank}</span>}
                                            </TableCell>
                                            <TableCell className="font-medium">
                                                <Link href={`/dashboard?branchId=${stat.id}${fromDateString ? `&from=${fromDateString}` : ''}${toDateString ? `&to=${toDateString}` : ''}`} className="hover:underline text-primary">
                                                    {stat.name}
                                                </Link>
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Button variant="link" onClick={() => handleRevenueCardClick(stat.id)} className="font-semibold text-blue-600 p-0 h-auto" disabled={stat.totalRevenue === 0}>
                                                    {formatCurrency(stat.totalRevenue)}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Button variant="link" onClick={() => handleLeadsCardClick(stat.id)} className="font-semibold p-0 h-auto" disabled={stat.leads === 0}>
                                                    {stat.leads}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center bg-blue-50/50">
                                                 <Button variant="link" onClick={() => handleAppointmentsCardClick(stat.id)} className="font-semibold p-0 h-auto" disabled={stat.appointments === 0}>
                                                    {stat.appointments}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center bg-pink-50/50">
                                                <Button variant="link" onClick={() => handleShowCardClick(stat.id)} className="font-semibold p-0 h-auto" disabled={stat.show === 0}>
                                                    {stat.show}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center bg-rose-50/50">
                                                <Button variant="link" onClick={() => handleNoShowCardClick(stat.id)} className="font-semibold p-0 h-auto" disabled={stat.noShow === 0}>
                                                    {stat.noShow}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center bg-amber-50/50">
                                                <Button variant="link" onClick={() => handleCancelledCardClick(stat.id)} className="font-semibold p-0 h-auto" disabled={stat.cancelled === 0}>
                                                    {stat.cancelled}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center text-green-600 font-semibold">
                                                <Button variant="link" onClick={() => handleWonCardClick(stat.id)} className="font-semibold text-green-600 p-0 h-auto" disabled={stat.won === 0}>
                                                    {stat.won}
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center">
                                                 <Button variant="link" asChild className="font-semibold p-0 h-auto" disabled={stat.training === 0}>
                                                    <Link href={`/training-appointments?branchId=${stat.id}&from=${fromDateString}&to=${toDateString}&ref=company-dashboard&ref_from=${fromParam}&ref_to=${searchParams.get('to')}`}>
                                                        {stat.training}
                                                    </Link>
                                                </Button>
                                            </TableCell>
                                            <TableCell className={cn("text-center font-semibold", stat.leads === 0 ? '' : stat.conversionRate > 15 ? 'text-green-600' : 'text-red-600')}>{stat.won}/{stat.leads} {stat.conversionRate.toFixed(1)}%</TableCell>
                                            <TableCell className={cn("text-center font-semibold", stat.appointments === 0 ? '' : ((stat.show / stat.appointments) * 100) >= 50 ? 'text-green-600' : 'text-red-600')}>
                                                {stat.appointments > 0 ? `${stat.show}/${stat.appointments} ${((stat.show / stat.appointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                            </TableCell>
                                            <TableCell className={cn("text-center font-semibold text-red-600")}>
                                                {stat.appointments > 0 ? `${stat.noShow}/${stat.appointments} ${((stat.noShow / stat.appointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                            </TableCell>
                                            <TableCell className={cn("text-center font-semibold text-amber-600")}>
                                                {stat.appointments > 0 ? `${stat.cancelled}/${stat.appointments} ${((stat.cancelled / stat.appointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                            </TableCell>
                                            <TableCell className={cn("text-center font-semibold", stat.show === 0 ? '' : ((stat.won / stat.show) * 100) >= 50 ? 'text-green-600' : 'text-red-600')}>
                                                {stat.show > 0 ? `${stat.won}/${stat.show} ${((stat.won / stat.show) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                            </TableCell>
                                            <TableCell className={cn("text-center font-semibold", stat.totalTrainingAppointments === 0 ? '' : ((stat.training / stat.totalTrainingAppointments) * 100) >= 80 ? 'text-green-600' : 'text-red-600')}>
                                                {stat.totalTrainingAppointments > 0 ? `${stat.training}/${stat.totalTrainingAppointments} ${((stat.training / stat.totalTrainingAppointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                            </TableCell>
                                        </TableRow>
                                    )})
                                )}
                            </TableBody>
                            {summaryStats && stats.length > 0 && (
                                <TableFooter>
                                    <TableRow className="bg-muted/80 font-bold">
                                        <TableCell colSpan={2} className="text-right">Total</TableCell>
                                        <TableCell className="text-center">{formatCurrency(summaryStats.totalRevenue)}</TableCell>
                                        <TableCell className="text-center">{summaryStats.totalLeads}</TableCell>
                                        <TableCell className="text-center">{summaryStats.totalAppointments}</TableCell>
                                        <TableCell className="text-center">{summaryStats.totalShow}</TableCell>
                                        <TableCell className="text-center">{summaryStats.totalNoShow}</TableCell>
                                        <TableCell className="text-center">{summaryStats.totalCancelled}</TableCell>
                                        <TableCell className="text-center text-green-600">{summaryStats.totalWon}</TableCell>
                                        <TableCell className="text-center">{summaryStats.totalTraining}</TableCell>
                                        <TableCell className="text-center">
                                            {summaryStats.totalLeads > 0 ? `${summaryStats.totalWon}/${summaryStats.totalLeads} ${((summaryStats.totalWon / summaryStats.totalLeads) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {summaryStats.totalAppointments > 0 ? `${summaryStats.totalShow}/${summaryStats.totalAppointments} ${((summaryStats.totalShow / summaryStats.totalAppointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {summaryStats.totalAppointments > 0 ? `${summaryStats.totalNoShow}/${summaryStats.totalAppointments} ${((summaryStats.totalNoShow / summaryStats.totalAppointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {summaryStats.totalAppointments > 0 ? `${summaryStats.totalCancelled}/${summaryStats.totalAppointments} ${((summaryStats.totalCancelled / summaryStats.totalAppointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {summaryStats.totalShow > 0 ? `${summaryStats.totalWon}/${summaryStats.totalShow} ${((summaryStats.totalWon / summaryStats.totalShow) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {summaryStats.totalTrainingAppointments > 0 ? `${summaryStats.totalTraining}/${summaryStats.totalTrainingAppointments} ${((summaryStats.totalTraining / summaryStats.totalTrainingAppointments) * 100).toFixed(1)}%` : '0/0 0.0%'}
                                        </TableCell>
                                    </TableRow>
                                </TableFooter>
                            )}
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
