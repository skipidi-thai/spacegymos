'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, getDocs, collectionGroup, where, doc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { 
    Users, 
    Loader2, 
    Crown, 
    PhoneCall, 
    PhoneOff, 
    CalendarCheck, 
    UserCheck, 
    UserX, 
    CalendarX, 
    Zap, 
    Layers, 
    BarChart3, 
    ArrowLeft, 
    ChevronsLeft, 
    ChevronLeft as ChevronLeftIcon, 
    ChevronRight as ChevronRightIcon, 
    ChevronsRight, 
    Phone, 
    ClipboardList,
    Building2,
    Headset,
    Target,
    Calendar as CalendarIcon,
    X,
    FileJson,
    Search
} from "lucide-react";
import { startOfDay, endOfDay, format, eachDayOfInterval, differenceInMinutes } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact, GHLInvoice, GHLUser, Role, UserProfile, CustomerProgress } from '@/lib/types';
import { cn, sleep } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from '@/components/ui/input';

const notReachableKeywords = ['no pickup', 'not picking up phone', 'deadends', 'pending', 'wrong number', 'invalid number', 'no pick up'];
const DETAIL_PAGE_SIZE = 50;

interface LeadDetail {
    id: string;
    name: string;
    phone: string;
    email: string;
    branchId: string;
    branchName: string;
    dateAdded: string;
    slaStatus: 'In Time' | 'Overdue';
    apptStatus: string;
    pipelineStageName: string;
    staffId: string;
    staffName: string;
}

interface ApptDetail {
    id: string;
    contactId: string;
    name: string;
    phone: string;
    branchId: string;
    branchName: string;
    startTime: string;
    status: string;
    staffId: string;
    staffName: string;
}

export default function TelesalesDashboardAllPage() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const backUrl = searchParams.get('back');
    const firestore = useFirestore();
    const { user } = useUser();
    const pathname = usePathname();

    // 1. State
    const [date, setDate] = useState<DateRange | undefined>(() => {
        const fromParam = searchParams.get('from');
        const toParam = searchParams.get('to');
        if (fromParam && toParam) {
            try {
                const fromDate = new Date(fromParam.replace(/-/g, '/'));
                const toDate = new Date(toParam.replace(/-/g, '/'));
                if (!isNaN(fromDate.getTime()) && !isNaN(toDate.getTime())) {
                    return { from: fromDate, to: toDate };
                }
            } catch (e) {}
        }
        const today = new Date();
        return { from: startOfDay(today), to: endOfDay(today) };
    });

    const [isAggregating, setIsAggregating] = useState(false);
    const [viewMode, setViewMode] = useState<'branch' | 'all'>('branch');
    const [searchTerm, setSearchTerm] = useState('');

    const [allLeadsDetails, setAllLeadsDetails] = useState<LeadDetail[]>([]);
    const [reachableLeadsDetails, setReachableLeadsDetails] = useState<LeadDetail[]>([]);
    const [notReachableLeadsDetails, setNotReachableLeadsDetails] = useState<LeadDetail[]>([]);
    const [slaMetLeadsDetails, setSlaMetLeadsDetails] = useState<LeadDetail[]>([]);
    const [bookedApptsDetails, setBookedApptsDetails] = useState<ApptDetail[]>([]);
    const [showApptsDetails, setShowApptsDetails] = useState<ApptDetail[]>([]);
    const [noShowApptsDetails, setNoShowApptsDetails] = useState<ApptDetail[]>([]);
    const [cancelledApptsDetails, setCancelledApptsDetails] = useState<ApptDetail[]>([]);
    const [wonDetails, setWonDetails] = useState<ApptDetail[]>([]);
    
    const [companyTotals, setCompanyTotals] = useState({ 
        leads: 0, leadsIntake: 0, reachable: 0, notReachable: 0, appointments: 0, show: 0, noShow: 0, cancelled: 0, slaMetCount: 0, totalWon: 0 
    });

    const [isLeadsDialogOpen, setIsLeadsDialogOpen] = useState(false);
    const [isReachableDialogOpen, setIsReachableDialogOpen] = useState(false);
    const [isNotReachableDialogOpen, setIsNotReachableDialogOpen] = useState(false);
    const [isBookedDialogOpen, setIsBookedDialogOpen] = useState(false);
    const [isShowDialogOpen, setIsShowDialogOpen] = useState(false);
    const [isNoShowDialogOpen, setIsNoShowDialogOpen] = useState(false);
    const [isCancelledDialogOpen, setIsCancelledDialogOpen] = useState(false);
    const [isSlaMetDialogOpen, setIsSlaMetDialogOpen] = useState(false);
    const [isWonDialogOpen, setIsWonDialogOpen] = useState(false);

    const [leadsDrillDownLevel, setLeadsDrillDownLevel] = useState(0); 
    const [leadsDrillDownGroup, setLeadsDrillDownGroup] = useState<'managed' | 'unmanaged' | 'reachable' | 'not-reachable' | null>(null);
    const [showReachableSummary, setShowReachableSummary] = useState(true);
    const [showNotReachableSummary, setShowNotReachableSummary] = useState(true);
    const [showBookedSummary, setShowBookedSummary] = useState(true);
    const [showShowedSummary, setShowShowedSummary] = useState(true);
    const [showNoShowSummary, setShowNoShowSummary] = useState(true);
    const [showCancelledSummary, setShowCancelledSummary] = useState(true);
    const [showWonSummary, setShowWonSummary] = useState(true);
    const [showSlaSummary, setShowSlaSummary] = useState(true);

    const [diagBranchFilter, setDiagBranchFilter] = useState('all');
    const [diagStaffFilter, setDiagStaffFilter] = useState('all');
    const [diagStageFilter, setDiagStageFilter] = useState('all');
    const [diagSearch, setDiagSearch] = useState('');
    const [diagDateFilter, setDiagDateFilter] = useState<string | null>(null);
    
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 15 });
    const [apptPagination, setApptPagination] = useState({ pageIndex: 0, pageSize: 10 });
    
    const [extraData, setExtraData] = useState<Record<string, { 
        note?: { body: string; date?: string; userId?: string }; 
        task?: { title: string; date?: string; userId?: string }; 
        isLoading?: boolean; 
        error?: string 
    }>>({});
    
    const pendingRequests = useRef<Set<string>>(new Set());

    // 2. Memos
    const branchesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore]);
    const { data: branches } = useCollection<Branch>(branchesQuery);

    const ghlUsersQuery = useMemoFirebase(() => firestore ? collectionGroup(firestore, 'ghl_users') : null, [firestore]);
    const { data: allGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

    const allGhlUsersFiltered = useMemo(() => {
        if (!allGhlUsers) return [];
        const unique = new Map<string, GHLUser>();
        allGhlUsers.forEach(u => { if (!unique.has(u.id)) unique.set(u.id, u); });
        return Array.from(unique.values()).sort((a,b) => a.name.localeCompare(b.name));
    }, [allGhlUsers]);

    const usersLookupMap = useMemo(() => {
        const map = new Map<string, string>();
        allGhlUsersFiltered.forEach(u => map.set(u.id, u.name));
        return map;
    }, [allGhlUsersFiltered]);

    const telesalesStaffIds = useMemo(() => {
        const set = new Set<string>();
        allGhlUsersFiltered.forEach(u => {
            const job = (u.jobPosition || '').toLowerCase();
            if (job === 'telesales' || job === 'marketing') set.add(u.id);
        });
        return set;
    }, [allGhlUsersFiltered]);

    const unmanagedLeadsList = useMemo(() => (allLeadsDetails || []).filter(l => l.pipelineStageName === '-' || l.pipelineStageName === ''), [allLeadsDetails]);
    const managedLeadsList = useMemo(() => (allLeadsDetails || []).filter(l => l.pipelineStageName !== '-' && l.pipelineStageName !== ''), [allLeadsDetails]);

    const leadsGroupsSummaryData = useMemo(() => {
        const total = (allLeadsDetails || []).length;
        const managedCount = managedLeadsList.length;
        const unmanagedCount = unmanagedLeadsList.length;
        return [
            { id: 'managed', name: 'LEADS INTAKE (MANAGED)', count: managedCount, percentage: total > 0 ? (managedCount / total) * 100 : 0 },
            { id: 'unmanaged', name: 'NEW LEADS (UNMANAGED)', count: unmanagedCount, percentage: total > 0 ? (unmanagedCount / total) * 100 : 0 }
        ];
    }, [allLeadsDetails, managedLeadsList, unmanagedLeadsList]);

    const managedGroupsSummaryData = useMemo(() => {
        const total = managedLeadsList.length;
        const reachCount = reachableLeadsDetails.length;
        const notReachCount = notReachableLeadsDetails.length;
        return [
            { id: 'reachable', name: 'REACHABLE', count: reachCount, percentage: total > 0 ? (reachCount / total) * 100 : 0 },
            { id: 'not-reachable', name: 'NOT REACHABLE', count: notReachCount, percentage: total > 0 ? (notReachCount / total) * 100 : 0 }
        ];
    }, [managedLeadsList, reachableLeadsDetails, notReachableLeadsDetails]);

    const reachableSummaryData = useMemo(() => {
        const counts: Record<string, number> = {};
        reachableLeadsDetails.forEach(l => { const s = l.pipelineStageName || 'Uncategorized'; counts[s] = (counts[s] || 0) + 1; });
        const total = reachableLeadsDetails.length;
        return Object.entries(counts).map(([name, count]) => ({ name, count, percentage: total > 0 ? (count / total) * 100 : 0 })).sort((a,b) => b.count - a.count);
    }, [reachableLeadsDetails]);

    const notReachableSummaryData = useMemo(() => {
        const counts: Record<string, number> = {};
        notReachableLeadsDetails.forEach(l => { const s = l.pipelineStageName || 'Uncategorized'; counts[s] = (counts[s] || 0) + 1; });
        const total = notReachableLeadsDetails.length;
        return Object.entries(counts).map(([name, count]) => ({ name, count, percentage: total > 0 ? (count / total) * 100 : 0 })).sort((a,b) => b.count - a.count);
    }, [notReachableLeadsDetails]);

    const slaMetSummaryData = useMemo(() => {
        const counts: Record<string, number> = {};
        slaMetLeadsDetails.forEach(l => { const s = l.pipelineStageName || 'Uncategorized'; counts[s] = (counts[s] || 0) + 1; });
        const total = slaMetLeadsDetails.length;
        return Object.entries(counts).map(([name, count]) => ({ name, count, percentage: total > 0 ? (count / total) * 100 : 0 })).sort((a,b) => b.count - a.count);
    }, [slaMetLeadsDetails]);

    const branchPerformanceStats = useMemo(() => {
        if (!branches) return [];
        return branches.map(b => {
            const leadsTotal = allLeadsDetails.filter(l => l.branchId === b.id).length;
            const appts = bookedApptsDetails.filter(a => a.branchId === b.id).length;
            const showed = showApptsDetails.filter(a => a.branchId === b.id).length;
            const noShowCount = noShowApptsDetails.filter(a => a.branchId === b.id).length;
            const cancelledCount = cancelledApptsDetails.filter(a => a.branchId === b.id).length;
            const wonCount = wonDetails.filter(a => a.branchId === b.id).length;
            const slaMetCount = slaMetLeadsDetails.filter(l => l.branchId === b.id).length;
            return { id: b.id, name: b.name, appointments: appts, show: showed, noShow: noShowCount, cancelled: cancelledCount, won: wonCount, slaMet: slaMetCount, leadsTotal, order: b.order || 0 };
        }).sort((a,b) => b.appointments - a.appointments);
    }, [branches, allLeadsDetails, bookedApptsDetails, showApptsDetails, noShowApptsDetails, cancelledApptsDetails, wonDetails, slaMetLeadsDetails]);

    const staffPerformanceStats = useMemo(() => {
        const map = new Map<string, any>();
        const otherEntry = { id: 'other', name: 'Other (Non-Telesales)', appointments: 0, show: 0, noShow: 0, cancelled: 0, won: 0, slaMet: 0, leadsTotal: 0, staffId: 'other' };

        allGhlUsersFiltered.forEach(u => {
            if (u.jobPosition?.toLowerCase() === 'telesales') {
                map.set(u.id, { id: u.id, name: u.name, appointments: 0, show: 0, noShow: 0, cancelled: 0, won: 0, slaMet: 0, leadsTotal: 0, staffId: u.id });
            }
        });

        const incrementStat = (sId: string, type: 'appointments' | 'show' | 'noShow' | 'cancelled' | 'won' | 'slaMet' | 'leadsTotal') => {
            if (map.has(sId)) map.get(sId)[type]++;
            else otherEntry[type]++;
        };

        bookedApptsDetails.forEach(a => incrementStat(a.staffId, 'appointments'));
        showApptsDetails.forEach(a => incrementStat(a.staffId, 'show'));
        noShowApptsDetails.forEach(a => incrementStat(a.staffId, 'noShow'));
        cancelledApptsDetails.forEach(a => incrementStat(a.staffId, 'cancelled'));
        wonDetails.forEach(a => incrementStat(a.staffId, 'won'));
        slaMetLeadsDetails.forEach(l => incrementStat(l.staffId, 'slaMet'));
        allLeadsDetails.forEach(l => incrementStat(l.staffId, 'leadsTotal'));

        const list = Array.from(map.values()).filter(s => s.appointments > 0 || s.won > 0 || s.slaMet > 0 || s.leadsTotal > 0);
        if (otherEntry.appointments > 0 || otherEntry.won > 0 || otherEntry.slaMet > 0 || otherEntry.leadsTotal > 0) list.push(otherEntry);
        return list.sort((a,b) => b.appointments - a.appointments);
    }, [allGhlUsersFiltered, bookedApptsDetails, showApptsDetails, noShowApptsDetails, cancelledApptsDetails, wonDetails, slaMetLeadsDetails, allLeadsDetails]);

    const activeList = useMemo(() => {
        const base = viewMode === 'branch' ? branchPerformanceStats : staffPerformanceStats;
        return base.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()));
    }, [viewMode, branchPerformanceStats, staffPerformanceStats, searchTerm]);

    const pageCount = Math.ceil(activeList.length / pagination.pageSize) || 1;

    const paginatedStats = useMemo(() => {
        return activeList.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize);
    }, [activeList, pagination]);

    const footerTotals = useMemo(() => {
        return activeList.reduce((acc, curr) => {
            acc.appointments += curr.appointments;
            acc.show += curr.show;
            acc.noShow += curr.noShow;
            acc.cancelled += curr.cancelled;
            acc.won += curr.won;
            acc.slaMet += curr.slaMet;
            acc.leadsTotal += curr.leadsTotal;
            return acc;
        }, { appointments: 0, show: 0, noShow: 0, cancelled: 0, won: 0, slaMet: 0, leadsTotal: 0 });
    }, [activeList]);

    // 3. Logic Callbacks
    const formatDateInPopup = useCallback((val: string | null) => {
        if (!val) return 'ALL SELECTED PERIOD';
        try {
            const d = new Date(val.replace(/-/g, '/'));
            return isNaN(d.getTime()) ? 'ALL SELECTED PERIOD' : `วันที่ ${format(d, 'dd MMM yyyy')}`;
        } catch (e) { return 'ALL SELECTED PERIOD'; }
    }, []);

    const fetchExtraData = useCallback(async (contactId: string, bId: string) => {
        if (!branches || !contactId || pendingRequests.current.has(contactId)) return;
        const bObj = branches.find(b => b.id === bId);
        if (!bObj) return;
        
        pendingRequests.current.add(contactId);
        setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));
        
        const locId = bObj.contactsLocationId || bObj.opportunitiesLocationId || '';
        const getModuleConfig = (module: 'notes' | 'tasks') => {
            const v2 = bObj[`${module}V2ApiKey` as keyof Branch] || bObj.contactsV2ApiKey || bObj.opportunitiesV2ApiKey;
            const v1 = bObj[`${module}ApiKey` as keyof Branch] || bObj.contactsApiKey || bObj.opportunitiesApiKey;
            return v2 ? { key: v2 as string, version: 'v2' } : v1 ? { key: v1 as string, version: 'v1' } : null;
        };

        try {
            const noteCfg = getModuleConfig('notes');
            const taskCfg = getModuleConfig('tasks');
            const [noteRes, taskRes] = await Promise.all([
                noteCfg ? fetch(`/api/ghl/notes?contactId=${contactId}`, { headers: { 'Accept': 'application/json', 'x-ghl-api-key': noteCfg.key, 'x-ghl-api-version': noteCfg.version, 'x-ghl-location-id': locId } }) : Promise.resolve(null),
                taskCfg ? fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers: { 'Accept': 'application/json', 'x-ghl-api-key': taskCfg.key, 'x-ghl-api-version': taskCfg.version, 'x-ghl-location-id': locId } }) : Promise.resolve(null)
            ]);
            const noteData = noteRes?.ok ? await noteRes.json() : null;
            const taskData = taskRes?.ok ? await taskRes.json() : null;
            
            setExtraData(prev => ({ ...prev, [contactId]: {
                note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded, userId: noteData.notes[0].userId } : undefined,
                task: taskData?.tasks?.[0] ? { title: taskData.tasks[0].title, date: taskData.tasks[0].dueDate, userId: taskData.tasks[0].assignedTo || taskData.tasks[0].assignedUserId } : undefined,
                isLoading: false
            }}));
        } catch (e) { 
            setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Failed' } }));
        } finally {
            pendingRequests.current.delete(contactId);
        }
    }, [branches]);

    const aggregateData = useCallback(async () => {
        if (!branches || branches.length === 0 || !date?.from || !firestore || allGhlUsersFiltered.length === 0) return;

        setIsAggregating(true);
        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

        const leadList: LeadDetail[] = [];
        const reachList: LeadDetail[] = [];
        const notReachList: LeadDetail[] = [];
        const slaMetList: LeadDetail[] = [];
        const bookedList: ApptDetail[] = [];
        const showList: ApptDetail[] = [];
        const noShowList: ApptDetail[] = [];
        const cancelledList: ApptDetail[] = [];
        const wonList: ApptDetail[] = [];

        try {
            for (const branch of branches) {
                const branchPath = `branches/${branch.id}`;
                const [contactsSnap, oppsSnap, apptsSnap, calendarsSnap] = await Promise.all([
                    getDocs(collection(firestore, branchPath, 'ghl_contacts')),
                    getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
                    getDocs(collection(firestore, branchPath, 'ghl_appointments')),
                    getDocs(collection(firestore, branchPath, 'ghl_calendars')),
                ]);

                const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
                const contactMap = new Map(contactsSnap.docs.map(d => [d.id, d.data() as GHLContact]));

                let stageIdToName = new Map<string, string>();
                if (branch.opportunitiesV2ApiKey && branch.opportunitiesLocationId) {
                    try {
                        const pipeUrl = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
                        const pipeRes = await fetch(pipeUrl, {
                            headers: { 'Authorization': `Bearer ${branch.opportunitiesV2ApiKey.trim()}`, 'Version': '2021-07-28', 'Accept': 'application/json' }
                        });
                        if (pipeRes.ok) {
                            const pipeData = await pipeRes.json();
                            pipeData.pipelines?.forEach((p: any) => p.stages?.forEach((s: any) => stageIdToName.set(s.id, s.name.trim())));
                        }
                    } catch (e) {}
                }

                const contactToAgentMap = new Map<string, string>();
                apptsSnap.docs.map(d => d.data() as GHLAppointment).filter(app => ttCalendar && app.calendarId === ttCalendar.id)
                    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
                    .forEach(app => {
                        const cId = app.contactId || app.contact?.id;
                        const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || '';
                        if (cId && bookerId && telesalesStaffIds.has(bookerId) && !contactToAgentMap.has(cId)) {
                            contactToAgentMap.set(cId, bookerId);
                        }
                    });

                contactsSnap.docs.forEach(docSnap => {
                    const c = docSnap.data() as GHLContact;
                    if (!c.dateAdded) return;
                    const cDate = new Date(c.dateAdded);
                    if (cDate < fromDate || cDate > toDate) return;

                    const opp = oppsSnap.docs.map(d => d.data() as GhlOpportunity).find(o => (o.contact?.id || (o as any).contactId) === docSnap.id);
                    const bookerIdFromAppt = contactToAgentMap.get(docSnap.id);
                    const targetStaffId = (bookerIdFromAppt && telesalesStaffIds.has(bookerIdFromAppt)) 
                        ? bookerIdFromAppt 
                        : (opp?.assignedTo && telesalesStaffIds.has(opp.assignedTo)) ? opp.assignedTo : '';

                    const rawStageName = opp ? (stageIdToName.get(opp.pipelineStageId) || (opp as any).pipelineStageName || 'Managed') : '';

                    let slaMetThisContact = false;
                    if (opp && c.dateAdded) {
                        const mins = differenceInMinutes(new Date(opp.createdAt), new Date(c.dateAdded));
                        if (mins >= 0 && mins <= 30) slaMetThisContact = true;
                    }

                    const detail: LeadDetail = { 
                        id: docSnap.id, 
                        name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown', 
                        phone: c.phone || '-', 
                        email: c.email || '-', 
                        branchId: branch.id, 
                        branchName: branch.name, 
                        dateAdded: c.dateAdded, 
                        slaStatus: slaMetThisContact ? 'In Time' : 'Overdue', 
                        apptStatus: '-', 
                        pipelineStageName: rawStageName || '-', 
                        staffId: targetStaffId, 
                        staffName: usersLookupMap.get(targetStaffId) || 'Unassigned' 
                    };
                    
                    leadList.push(detail);
                    if (!!opp) {
                        const isNotReach = notReachableKeywords.some(k => rawStageName.toLowerCase().includes(k));
                        if (isNotReach) notReachList.push(detail);
                        else reachList.push(detail);
                    }
                    if (slaMetThisContact) slaMetList.push(detail);
                });

                apptsSnap.docs.map(d => d.data() as GHLAppointment).forEach(app => {
                    if (!app.startTime) return;
                    const appDate = new Date(app.startTime);
                    if (appDate < fromDate || appDate > toDate) return;

                    const rawS = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                    const cId = app.contactId || app.contact?.id || '';
                    const contactData = cId ? contactMap.get(cId) : null;
                    const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || '';
                    const targetStaffId = (bookerId && telesalesStaffIds.has(bookerId)) ? bookerId : '';

                    if (ttCalendar && app.calendarId === ttCalendar.id) {
                        const detail: ApptDetail = { 
                            id: app.id, 
                            contactId: cId, 
                            name: contactData ? `${contactData.firstName || ''} ${contactData.lastName || ''}`.trim() : (app.contact?.name || 'Unknown'), 
                            phone: contactData?.phone || app.contact?.phone || '-', 
                            branchId: branch.id, 
                            branchName: branch.name, 
                            staffId: targetStaffId, 
                            staffName: usersLookupMap.get(targetStaffId) || 'Unassigned', 
                            startTime: app.startTime, 
                            status: app.appointmentStatus || app.status || 'Scheduled' 
                        };
                        
                        if (['confirmed', 'showed', 'noshow', 'cancelled'].includes(rawS)) {
                            bookedList.push(detail);
                            if (rawS === 'confirmed' || rawS === 'showed') showList.push(detail);
                            else if (rawS === 'noshow') noShowList.push(detail);
                            else if (rawS === 'cancelled') cancelledList.push(detail);
                        }
                    }
                });

                const contactToLatestOppMap = new Map<string, GhlOpportunity>();
                oppsSnap.docs.forEach(d => {
                    const opp = d.data() as GhlOpportunity;
                    const cId = opp.contact?.id || (opp as any).contactId;
                    if (!cId || opp.status !== 'won') return;
                    const current = contactToLatestOppMap.get(cId);
                    if (!current || new Date(opp.updatedAt || opp.createdAt) > new Date(current.updatedAt || current.createdAt)) {
                        contactToLatestOppMap.set(cId, opp);
                    }
                });

                contactToLatestOppMap.forEach(opp => {
                    const dateToUse = new Date(opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt);
                    if (dateToUse >= fromDate && dateToUse <= toDate) {
                        const cId = opp.contact?.id || (opp as any).contactId;
                        const contactData = cId ? contactMap.get(cId) : null;
                        const bookerIdFromAppt = cId ? contactToAgentMap.get(cId) : null;
                        const targetStaffId = (bookerIdFromAppt && telesalesStaffIds.has(bookerIdFromAppt)) 
                            ? bookerIdFromAppt 
                            : (opp.assignedTo && telesalesStaffIds.has(opp.assignedTo)) ? opp.assignedTo : '';
                        
                        wonList.push({ 
                            id: opp.id, 
                            contactId: cId || '', 
                            name: contactData ? `${contactData.firstName || ''} ${contactData.lastName || ''}`.trim() : (opp.contact?.name || 'Unknown'), 
                            phone: contactData?.phone || '-', 
                            branchId: branch.id, 
                            branchName: branch.name, 
                            staffId: targetStaffId, 
                            staffName: usersLookupMap.get(targetStaffId) || 'Unassigned', 
                            startTime: dateToUse.toISOString(), 
                            status: 'WON' 
                        });
                    }
                });
            }

            setAllLeadsDetails(leadList);
            setReachableLeadsDetails(reachList);
            setNotReachableLeadsDetails(notReachList);
            setSlaMetLeadsDetails(slaMetList);
            setBookedApptsDetails(bookedList);
            setShowApptsDetails(showList);
            setNoShowApptsDetails(noShowList);
            setCancelledApptsDetails(cancelledList);
            setWonDetails(wonList);
            
            setCompanyTotals({ 
                leads: leadList.length, 
                leadsIntake: reachList.length + notReachList.length, 
                reachable: reachList.length, 
                notReachable: notReachList.length, 
                appointments: bookedList.length, 
                show: showList.length, 
                noShow: noShowList.length, 
                cancelled: cancelledList.length, 
                slaMetCount: slaMetList.length, 
                totalWon: wonList.length 
            });

        } catch (error) { console.error(error); } finally { setIsAggregating(false); }
    }, [branches, date, firestore, allGhlUsersFiltered, telesalesStaffIds, usersLookupMap, notReachableKeywords]);

    const getFilteredLeadList = useCallback((list: LeadDetail[]) => {
        return (list || []).filter(l => {
            const matchesSearch = !diagSearch || l.name.toLowerCase().includes(diagSearch.toLowerCase()) || l.phone.includes(diagSearch);
            const matchesBranch = diagBranchFilter === 'all' || l.branchId === diagBranchFilter;
            const matchesStage = diagStageFilter === 'all' || l.pipelineStageName === diagStageFilter;
            const matchesDate = !diagDateFilter || format(new Date(l.dateAdded), 'yyyy-MM-dd') === diagDateFilter;
            // 'other' = non-telesales staff → staffId is empty string or not in telesalesStaffIds
            const matchesStaff = diagStaffFilter === 'all'
                ? true
                : diagStaffFilter === 'other'
                    ? !l.staffId || l.staffId === ''
                    : l.staffId === diagStaffFilter;
            return matchesSearch && matchesBranch && matchesStage && matchesDate && matchesStaff;
        });
    }, [diagSearch, diagBranchFilter, diagStageFilter, diagDateFilter, diagStaffFilter]);

    const getFilteredApptList = useCallback((list: ApptDetail[]) => {
        return (list || []).filter(a => {
            const matchesSearch = !diagSearch || a.name.toLowerCase().includes(diagSearch.toLowerCase()) || a.phone.includes(diagSearch);
            const matchesBranch = diagBranchFilter === 'all' || a.branchId === diagBranchFilter;
            const matchesDate = !diagDateFilter || format(new Date(a.startTime), 'yyyy-MM-dd') === diagDateFilter;
            // 'other' = non-telesales staff → staffId is empty string
            const matchesStaff = diagStaffFilter === 'all'
                ? true
                : diagStaffFilter === 'other'
                    ? !a.staffId || a.staffId === ''
                    : a.staffId === diagStaffFilter;
            return matchesSearch && matchesBranch && matchesDate && matchesStaff;
        });
    }, [diagSearch, diagBranchFilter, diagDateFilter, diagStaffFilter]);

    const renderStageSummaryTable = (summaryData: { name: string, count: number, percentage: number }[], onStageClick: (stageName: string) => void) => {
        const total = summaryData.reduce((acc, curr) => acc + curr.count, 0);
        return (
            <div className="border rounded-2xl overflow-hidden shadow-sm text-slate-900 font-body text-left max-h-[60vh] overflow-y-auto">
                <Table>
                    <TableHeader>
                        <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-slate-900 text-left">
                            <TableHead className="py-6 pl-10 whitespace-nowrap uppercase text-slate-900">PIPELINE STAGE</TableHead>
                            <TableHead className="py-6 text-right w-[150px] whitespace-nowrap uppercase text-slate-900">COUNT</TableHead>
                            <TableHead className="py-6 pr-10 text-right w-[150px] text-blue-600 whitespace-nowrap uppercase text-slate-900">PERCENTAGE</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {summaryData.length === 0 ? (
                            <TableRow><TableCell colSpan={3} className="h-40 text-center text-slate-300 font-bold uppercase tracking-widest text-slate-900">No data found</TableCell></TableRow>
                        ) : (
                            summaryData.map((item, idx) => (
                                <TableRow key={idx} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-slate-900">
                                    <TableCell className="py-6 pl-10 text-left text-slate-900">
                                        <button onClick={() => onStageClick(item.name)} className="font-bold text-blue-600 hover:underline uppercase text-sm text-left">{item.name}</button>
                                    </TableCell>
                                    <TableCell className="py-6 text-right font-bold text-slate-900 text-base">{item.count.toLocaleString()}</TableCell>
                                    <TableCell className="py-6 pr-10 text-right font-bold text-blue-600 text-base">{item.percentage.toFixed(1)}%</TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                    <TableFooter className="bg-slate-50/80 font-black border-t-2 sticky bottom-0 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] text-left text-slate-900">
                        <TableRow className="hover:bg-transparent">
                            <TableCell className="py-6 pl-10 uppercase text-[10px] text-slate-500 font-bold">TOTAL</TableCell>
                            <TableCell className="py-6 text-right text-slate-900 text-xl font-black">{total.toLocaleString()}</TableCell>
                            <TableCell className="py-6 pr-10 text-right text-blue-600 text-xl font-black">100.0%</TableCell>
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        );
    };

    const renderLeadTableFinal = (list: LeadDetail[]) => {
        const filtered = getFilteredLeadList(list);
        const paged = filtered.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize);
        const count = Math.ceil(filtered.length / pagination.pageSize) || 1;
        return (
            <div className="flex flex-col h-full font-body text-left text-slate-900">
                <div className="flex-1 overflow-auto border rounded-xl shadow-sm text-left text-slate-900">
                    <Table>
                        <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-left uppercase text-slate-900"><TableHead className="py-4 pl-6 text-slate-900 whitespace-nowrap uppercase">Contact & Phone</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">Branch</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">Date Added</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">SLA (30M)</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">Assigned By</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">Latest Task</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">Latest Note</TableHead><TableHead className="py-4 text-slate-900 whitespace-nowrap uppercase">Status</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {paged.length === 0 ? (<TableRow><TableCell colSpan={8} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest text-center text-slate-900">ไม่พบข้อมูล</TableCell></TableRow>) : paged.map((lead) => {
                                const tData = extraData[lead.id];
                                return (
                                <TableRow key={lead.id} className="hover:bg-slate-50/30 transition-colors text-[13px] border-b border-slate-50 last:border-none text-slate-900 text-left">
                                    <TableCell className="py-4 pl-6 text-left text-slate-900"><div className="flex flex-col text-left text-slate-900"><span className="font-bold text-slate-800">{lead.name}</span><div className="flex items-center gap-1.5 text-slate-400 mt-0.5 font-medium"><Phone size={12} /><span>{lead.phone}</span></div></div></TableCell>
                                    <TableCell className="py-4 font-medium text-slate-600 uppercase text-xs text-slate-900">{lead.branchName}</TableCell>
                                    <TableCell className="py-4 text-slate-500 text-slate-900">{format(new Date(lead.dateAdded), 'dd MMM yyyy, HH:mm')}</TableCell>
                                    <TableCell className="py-4 text-slate-900"><Badge variant={lead.slaStatus === 'In Time' ? 'secondary' : 'destructive'} className={cn(lead.slaStatus === 'In Time' && "bg-green-100 text-green-700 border-green-200")}>{lead.slaStatus}</Badge></TableCell>
                                    <TableCell className="py-4 font-medium text-slate-700 uppercase text-slate-900">{lead.staffName}</TableCell>
                                    <TableCell className="py-4 text-left text-slate-900">
                                        <div className="flex flex-col gap-1 min-w-[120px] text-left text-slate-900">
                                            {tData?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-slate-300" /> : tData?.task ? (
                                                <div className="text-[11px] leading-tight text-slate-600 text-left">
                                                    <span className="font-bold line-clamp-2 text-slate-900">{tData.task.title}</span>
                                                    <span className="block text-purple-600 font-bold mt-1 text-[10px] uppercase text-left">By: {lead.staffName}</span>
                                                </div>
                                            ) : <span className="text-[11px] text-slate-300 italic">No Task</span>}
                                        </div>
                                    </TableCell>
                                    <TableCell className="py-4 text-left text-slate-900">
                                        <div className="flex flex-col gap-1 min-w-[150px] text-left text-slate-900">
                                            {tData?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-slate-300" /> : tData?.note ? (
                                                <div className="text-[11px] leading-tight text-slate-600 text-left">
                                                    <div className="line-clamp-2" dangerouslySetInnerHTML={{ __html: tData.note.body }} />
                                                    {tData.note.userId && <span className="block text-blue-600 font-bold mt-1 text-[10px] uppercase text-left">By: {usersLookupMap.get(tData.note.userId) || 'Staff'}</span>}
                                                </div>
                                            ) : <span className="text-[11px] text-slate-300 italic">No Note</span>}
                                        </div>
                                    </TableCell>
                                    <TableCell className="py-4 text-left text-slate-900"><Badge variant="outline" className="capitalize">{lead.pipelineStageName}</Badge></TableCell>
                                </TableRow>
                            )})}
                        </TableBody>
                    </Table>
                </div>
                <div className="flex items-center justify-between py-4 text-slate-900"><div className="text-sm text-slate-500 font-medium">{(filtered || []).length} total found</div><div className="flex items-center gap-2"><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: p.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4" /></Button><span className="text-xs font-medium px-4">Page {pagination.pageIndex + 1} / {count}</span><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: p.pageIndex + 1}))} disabled={pagination.pageIndex >= count - 1}><ChevronRightIcon className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: count - 1}))} disabled={pagination.pageIndex >= count - 1}><ChevronsRight className="h-4 w-4" /></Button></div></div>
            </div>
        );
    };

    const renderApptTableFinal = (list: ApptDetail[], staffHeader: string = 'ASSIGNED BY') => {
        const filtered = getFilteredApptList(list);
        const paged = filtered.slice(apptPagination.pageIndex * apptPagination.pageSize, (apptPagination.pageIndex + 1) * apptPagination.pageSize);
        const count = Math.ceil(filtered.length / apptPagination.pageSize) || 1;
        return (
            <div className="flex flex-col h-full text-slate-900 font-body text-left">
                <div className="flex-1 overflow-auto border rounded-xl shadow-sm text-left text-slate-900">
                    <Table>
                        <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-left uppercase text-slate-900"><TableHead className="py-4 pl-6 text-slate-900 whitespace-nowrap uppercase">Contact & Phone</TableHead><TableHead className="py-4 whitespace-nowrap uppercase text-slate-900">Branch</TableHead><TableHead className="py-4 whitespace-nowrap uppercase text-slate-900">{staffHeader}</TableHead><TableHead className="py-4 text-left whitespace-nowrap uppercase text-slate-900">Latest Task</TableHead><TableHead className="py-4 text-left whitespace-nowrap uppercase text-slate-900">Latest Note</TableHead><TableHead className="py-4 whitespace-nowrap uppercase text-slate-900">Date & Time</TableHead><TableHead className="py-4 whitespace-nowrap uppercase text-slate-900">Status</TableHead></TableRow></TableHeader><TableBody>
                            {paged.length === 0 ? (<TableRow><TableCell colSpan={7} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest text-center">ไม่พบข้อมูล</TableCell></TableRow>) : paged.map((app) => {
                                const tData = extraData[app.contactId];
                                return (
                                <TableRow key={app.id} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-left text-slate-900 font-body"><TableCell className="py-4 pl-6 font-bold text-slate-800 text-left text-slate-900 text-left"><div className="flex flex-col text-left text-slate-900"><span>{app.name}</span><div className="flex items-center gap-1.5 text-slate-400 font-normal mt-0.5"><Phone size={12} /><span>{app.phone}</span></div></div></TableCell><TableCell className="py-4 font-medium text-slate-600 uppercase text-xs text-slate-900">{app.branchName}</TableCell><TableCell className="py-4 font-bold text-slate-700 uppercase text-xs text-slate-900">{app.staffName}</TableCell><TableCell className="py-4 text-left text-slate-900">
                                    <div className="flex flex-col gap-1 min-w-[120px] text-left text-slate-900">
                                        {tData?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-slate-300" /> : tData?.task ? (
                                            <div className="text-[11px] leading-tight text-slate-600 text-left">
                                                <span className="font-bold line-clamp-2 text-slate-900">{tData.task.title}</span>
                                                <span className="block text-purple-600 font-bold mt-1 text-[10px] uppercase text-left">By: {app.staffName}</span>
                                            </div>
                                        ) : <span className="text-[11px] text-slate-300 italic">No Task</span>}
                                    </div>
                                </TableCell><TableCell className="py-4 text-left text-slate-900">
                                    <div className="flex flex-col gap-1 min-w-[150px] text-left text-slate-900">
                                        {tData?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-slate-300" /> : tData?.note ? (
                                            <div className="text-[11px] leading-tight text-slate-600 text-left">
                                                <div className="line-clamp-2" dangerouslySetInnerHTML={{ __html: tData.note.body }} />
                                                {tData.note.userId && <span className="block text-blue-600 font-bold mt-1 text-[10px] uppercase text-left">By: {usersLookupMap.get(tData.note.userId) || 'Staff'}</span>}
                                            </div>
                                        ) : <span className="text-[11px] text-slate-300 italic">No Note</span>}
                                    </div>
                                </TableCell><TableCell className="py-4 text-slate-500 text-slate-900 text-left">{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell><TableCell className="py-4 text-left text-slate-900 text-left"><Badge variant="outline" className="capitalize">{app.status}</Badge></TableCell></TableRow>
                            )})}
                        </TableBody>
                    </Table>
                </div>
                <div className="flex items-center justify-between py-4 text-slate-900"><div className="text-sm text-slate-500 font-medium text-left text-slate-900">{(filtered || []).length} total found</div><div className="flex items-center gap-2 text-left text-slate-900"><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: 0}))} disabled={apptPagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4 text-slate-900" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: p.pageIndex - 1}))} disabled={apptPagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4 text-slate-900" /></Button><span className="text-xs font-medium px-4 text-slate-900">Page {apptPagination.pageIndex + 1} / {count}</span><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: p.pageIndex + 1}))} disabled={apptPagination.pageIndex >= count - 1}><ChevronRightIcon className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: count - 1}))} disabled={apptPagination.pageIndex >= count - 1}><ChevronsRight className="h-4 w-4" /></Button></div></div>
            </div>
        );
    }

    const renderBranchSummaryTable = (kpiType: string) => {
        const list = (branches || []).map(b => {
            let count = 0;
            if (kpiType === 'leads') count = (allLeadsDetails || []).filter(l => l.branchId === b.id).length;
            else if (kpiType === 'leadsIntake') count = (managedLeadsList || []).filter(l => l.branchId === b.id).length;
            else if (kpiType === 'reachable') count = (reachableLeadsDetails || []).filter(l => l.branchId === b.id).length;
            else if (kpiType === 'notReachable') count = (notReachableLeadsDetails || []).filter(l => l.branchId === b.id).length;
            else if (kpiType === 'appointments') count = (bookedApptsDetails || []).filter(a => a.branchId === b.id).length;
            else if (kpiType === 'show') count = (showApptsDetails || []).filter(a => a.branchId === b.id).length;
            else if (kpiType === 'noShow') count = (noShowApptsDetails || []).filter(a => a.branchId === b.id).length;
            else if (kpiType === 'cancelled') count = (cancelledApptsDetails || []).filter(a => a.branchId === b.id).length;
            else if (kpiType === 'won') count = (wonDetails || []).filter(a => a.branchId === b.id).length;
            else if (kpiType === 'slaMet') count = (slaMetLeadsDetails || []).filter(l => l.branchId === b.id).length;
            return { id: b.id, name: b.name, count };
        }).sort((a,b) => b.count - a.count);

        return (
            <div className="border rounded-2xl overflow-hidden shadow-sm max-h-[75vh] overflow-y-auto">
                <Table>
                    <TableHeader><TableRow className="bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-left text-slate-900 text-left"><TableHead className="py-4 pl-10 whitespace-nowrap uppercase text-slate-900">BRANCH NAME</TableHead><TableHead className="text-right py-4 pr-10 whitespace-nowrap uppercase text-slate-900">VALUE</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {list.map(item => (
                            <TableRow key={item.id} className="hover:bg-slate-50/30 cursor-pointer" onClick={() => {
                                setDiagBranchFilter(item.id);
                                if (kpiType === 'leads' || kpiType === 'leadsIntake') setLeadsDrillDownLevel(3);
                                else if (kpiType === 'reachable') setShowReachableSummary(false);
                                else if (kpiType === 'notReachable') setShowNotReachableSummary(false);
                                else if (kpiType === 'appointments') setShowBookedSummary(false);
                                else if (kpiType === 'show') setShowShowedSummary(false);
                                else if (kpiType === 'noShow') setShowNoShowSummary(false);
                                else if (kpiType === 'cancelled') setShowCancelledSummary(false);
                                else if (kpiType === 'won') setShowWonSummary(false);
                                else if (kpiType === 'slaMet') setShowSlaSummary(false);
                            }}>
                                <TableCell className="py-5 pl-10 font-bold text-blue-600 text-left">
                                    <div className="flex items-center gap-3">
                                        <Building2 size={16} className="text-slate-400" />
                                        <span className="hover:underline uppercase text-sm font-black tracking-tight">{item.name}</span>
                                    </div>
                                </TableCell>
                                <TableCell className="text-right py-5 pr-10 font-black text-slate-900 text-base">{item.count.toLocaleString()}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                    <TableFooter className="bg-slate-50/80 font-black border-t-2 sticky bottom-0 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] text-slate-900 text-left">
                        <TableRow className="hover:bg-transparent">
                            <TableCell className="py-6 pl-10 uppercase text-[10px] text-slate-500 font-bold">TOTAL</TableCell>
                            <TableCell className="py-6 pr-10 text-right text-slate-900 text-xl font-black">{list.reduce((s,c) => s+c.count, 0).toLocaleString()}</TableCell>
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        );
    };

    // 4. Navigation Helpers
    const openLeadsDiag = (dStr: string | null = null) => {
        setDiagSearch(''); setDiagDateFilter(dStr); setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setLeadsDrillDownLevel(0); setLeadsDrillDownGroup(null); setPagination({ pageIndex: 0, pageSize: 15 }); setIsLeadsDialogOpen(true);
    };
    const openReachableDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setDiagDateFilter(dStr); setShowReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); setIsReachableDialogOpen(true); };
    const openNotReachableDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setDiagDateFilter(dStr); setShowNotReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); setIsNotReachableDialogOpen(true); };

    const openBookedDiag = (dStr: string | null = null, bId: string = 'all', sId: string = 'all') => {
        setDiagSearch(''); setDiagBranchFilter(bId); setDiagStaffFilter(sId); setDiagDateFilter(dStr);
        setApptPagination({ pageIndex: 0, pageSize: 10 });
        setShowBookedSummary(bId === 'all' && sId === 'all');
        setIsBookedDialogOpen(true);
    };
    const openShowDiag = (dStr: string | null = null, bId: string = 'all', sId: string = 'all') => {
        setDiagSearch(''); setDiagBranchFilter(bId); setDiagStaffFilter(sId); setDiagDateFilter(dStr);
        setApptPagination({ pageIndex: 0, pageSize: 10 });
        setShowShowedSummary(bId === 'all' && sId === 'all');
        setIsShowDialogOpen(true);
    };
    const openNoShowDiag = (dStr: string | null = null, bId: string = 'all', sId: string = 'all') => {
        setDiagSearch(''); setDiagBranchFilter(bId); setDiagStaffFilter(sId); setDiagDateFilter(dStr);
        setApptPagination({ pageIndex: 0, pageSize: 10 });
        setShowNoShowSummary(bId === 'all' && sId === 'all');
        setIsNoShowDialogOpen(true);
    };
    const openCancelledDiag = (dStr: string | null = null, bId: string = 'all', sId: string = 'all') => {
        setDiagSearch(''); setDiagBranchFilter(bId); setDiagStaffFilter(sId); setDiagDateFilter(dStr);
        setApptPagination({ pageIndex: 0, pageSize: 10 });
        setShowCancelledSummary(bId === 'all' && sId === 'all');
        setIsCancelledDialogOpen(true);
    };
    const openSlaMetDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagDateFilter(dStr); setPagination({ pageIndex: 0, pageSize: 15 }); setShowSlaSummary(true); setIsSlaMetDialogOpen(true); };
    const openWonDiag = (dStr: string | null = null, bId: string = 'all', sId: string = 'all') => {
        setDiagSearch(''); setDiagBranchFilter(bId); setDiagStaffFilter(sId); setDiagDateFilter(dStr);
        setApptPagination({ pageIndex: 0, pageSize: 10 });
        setShowWonSummary(bId === 'all' && sId === 'all');
        setIsWonDialogOpen(true);
    };

    // ─── FIXED: Back button handler for Leads Dialog ───────────────────────────
    const handleLeadsDialogBack = useCallback(() => {
        if (leadsDrillDownLevel === 1) {
            // level 1 (managed/unmanaged summary) → back to level 0 (total leads groups)
            setLeadsDrillDownLevel(0);
            setLeadsDrillDownGroup(null);
        } else if (leadsDrillDownLevel === 2) {
            // level 2 (stage summary for reachable/not-reachable) → back to level 1 (managed groups)
            setLeadsDrillDownLevel(1);
        } else if (leadsDrillDownLevel === 3) {
            if (leadsDrillDownGroup === null) {
                // Opened directly via "Show Details" button from level 0 (no group context)
                // → back to level 0
                setLeadsDrillDownLevel(0);
            } else if (leadsDrillDownGroup === 'unmanaged') {
                // unmanaged jumped directly 0 → 3 (no level 1 or 2)
                // → back to level 0
                setLeadsDrillDownLevel(0);
                setLeadsDrillDownGroup(null);
            } else if (leadsDrillDownGroup === 'managed') {
                // managed went directly 1 → 3 via "Show Details" button (skipped level 2)
                // → back to level 1
                setLeadsDrillDownLevel(1);
            } else if (leadsDrillDownGroup === 'reachable' || leadsDrillDownGroup === 'not-reachable') {
                // reachable/not-reachable went through level 2 (stage summary) → level 3
                // → back to level 2 (stage summary) and clear stage filter
                setLeadsDrillDownLevel(2);
                setDiagStageFilter('all');
            }
        }
    }, [leadsDrillDownLevel, leadsDrillDownGroup]);
    // ──────────────────────────────────────────────────────────────────────────

    // 5. KPI Cards Memo — with description
    const kpiCards = useMemo(() => [
        {
            title: "รวม Leads (Total Leads)",
            description: "จำนวน Leads ทั้งหมดที่เข้ามาในช่วงเวลาที่เลือก",
            value: companyTotals.leads.toLocaleString(),
            icon: Users, color: "text-blue-600", bg: "bg-blue-50",
            onClick: () => openLeadsDiag()
        },
        {
            title: "Leads Intake (Managed)",
            description: "Leads ที่ถูกรับเข้า Pipeline แล้ว (มี Opportunity)",
            value: companyTotals.leadsIntake.toLocaleString(),
            icon: Layers, color: "text-indigo-600", bg: "bg-indigo-50",
            onClick: () => { setLeadsDrillDownGroup('managed'); setLeadsDrillDownLevel(1); setIsLeadsDialogOpen(true); }
        },
        {
            title: "ติดต่อได้ (Reachable)",
            description: "Leads ที่ติดต่อได้ ไม่อยู่ใน Stage ติดต่อไม่ได้",
            value: companyTotals.reachable.toLocaleString(),
            icon: PhoneCall, color: "text-emerald-600", bg: "bg-emerald-50",
            onClick: () => openReachableDiag()
        },
        {
            title: "ติดต่อไม่ได้ (Not Reachable)",
            description: "Leads ที่ไม่รับสาย / เบอร์ผิด / ไม่ตอบสนอง",
            value: companyTotals.notReachable.toLocaleString(),
            icon: PhoneOff, color: "text-rose-600", bg: "bg-rose-50",
            onClick: () => openNotReachableDiag()
        },
        {
            title: "นัดหมาย (Appointments)",
            description: "นัดหมายทั้งหมดในปฏิทิน T-T ที่จองสำเร็จ",
            value: companyTotals.appointments.toLocaleString(),
            icon: CalendarIcon, color: "text-purple-600", bg: "bg-purple-50",
            onClick: () => openBookedDiag()
        },
        {
            title: "มาตามนัด (Showed)",
            description: "ลูกค้าที่มาปรากฏตัวจริงตามวันนัดหมาย",
            value: companyTotals.show.toLocaleString(),
            icon: UserCheck, color: "text-sky-600", bg: "bg-sky-50",
            onClick: () => openShowDiag()
        },
        {
            title: "ไม่มาตามนัด (No Show)",
            description: "ลูกค้าที่ไม่มาตามนัดโดยไม่แจ้งล่วงหน้า",
            value: companyTotals.noShow.toLocaleString(),
            icon: UserX, color: "text-rose-600", bg: "bg-rose-50",
            onClick: () => openNoShowDiag()
        },
        {
            title: "ยกเลิกนัด (Cancelled)",
            description: "นัดหมายที่ถูกยกเลิกโดย Staff หรือลูกค้า",
            value: companyTotals.cancelled.toLocaleString(),
            icon: CalendarX, color: "text-orange-600", bg: "bg-orange-50",
            onClick: () => openCancelledDiag()
        },
        {
            title: "SLA ใน 30 นาที (SLA in 30 Min)",
            description: "% Leads ที่สร้าง Opportunity ภายใน 30 นาทีหลังเข้าระบบ",
            value: companyTotals.leads > 0 ? `${((companyTotals.slaMetCount / companyTotals.leads) * 100).toFixed(1)}%` : "0.0%",
            icon: Zap, color: "text-amber-600", bg: "bg-amber-50",
            onClick: () => openSlaMetDiag()
        },
        {
            title: "ปิดการขาย (Won)",
            description: "Opportunities ที่ถูกเปลี่ยนสถานะเป็น Won",
            value: companyTotals.totalWon.toLocaleString(),
            icon: Target, color: "text-green-600", bg: "bg-green-50",
            onClick: () => openWonDiag()
        },
    ], [companyTotals, openLeadsDiag, openReachableDiag, openNotReachableDiag, openBookedDiag, openShowDiag, openNoShowDiag, openCancelledDiag, openSlaMetDiag, openWonDiag]);

    // 6. Effects
    useEffect(() => { if (branches && branches.length > 0 && date?.from) aggregateData(); }, [branches, date, aggregateData]);

    useEffect(() => {
        let activeListForExtra: (LeadDetail | ApptDetail)[] = [];
        let currentPagination = pagination;

        if (isLeadsDialogOpen) {
            activeListForExtra = getFilteredLeadList(leadsDrillDownGroup === 'managed' ? managedLeadsList : (leadsDrillDownGroup === 'unmanaged' ? unmanagedLeadsList : allLeadsDetails));
            currentPagination = pagination;
        } else if (isReachableDialogOpen) {
            activeListForExtra = getFilteredLeadList(reachableLeadsDetails);
            currentPagination = pagination;
        } else if (isNotReachableDialogOpen) {
            activeListForExtra = getFilteredLeadList(notReachableLeadsDetails);
            currentPagination = pagination;
        } else if (isSlaMetDialogOpen) {
            activeListForExtra = getFilteredLeadList(slaMetLeadsDetails);
            currentPagination = pagination;
        } else if (isBookedDialogOpen) {
            activeListForExtra = getFilteredApptList(bookedApptsDetails);
            currentPagination = apptPagination;
        } else if (isShowDialogOpen) {
            activeListForExtra = getFilteredApptList(showApptsDetails);
            currentPagination = apptPagination;
        } else if (isNoShowDialogOpen) {
            activeListForExtra = getFilteredApptList(noShowApptsDetails);
            currentPagination = apptPagination;
        } else if (isCancelledDialogOpen) {
            activeListForExtra = getFilteredApptList(cancelledApptsDetails);
            currentPagination = apptPagination;
        } else if (isWonDialogOpen) {
            activeListForExtra = getFilteredApptList(wonDetails);
            currentPagination = apptPagination;
        }

        if (activeListForExtra.length > 0) {
            const start = currentPagination.pageIndex * currentPagination.pageSize;
            const end = start + currentPagination.pageSize;
            const visibleItems = activeListForExtra.slice(start, end); 
            
            const fetchSequentially = async () => {
                for (const item of visibleItems) {
                    const cId = (item as any).contactId || (item as any).id;
                    if (cId && !extraData[cId]) {
                        await fetchExtraData(cId, item.branchId);
                        await sleep(50);
                    }
                }
            };
            fetchSequentially();
        }
    }, [
        isLeadsDialogOpen, isReachableDialogOpen, isNotReachableDialogOpen, isSlaMetDialogOpen, 
        isBookedDialogOpen, isShowDialogOpen, isNoShowDialogOpen, isCancelledDialogOpen, isWonDialogOpen, 
        allLeadsDetails, managedLeadsList, unmanagedLeadsList, reachableLeadsDetails, notReachableLeadsDetails, slaMetLeadsDetails, 
        bookedApptsDetails, showApptsDetails, noShowApptsDetails, cancelledApptsDetails, wonDetails, 
        fetchExtraData, extraData, pagination.pageIndex, pagination.pageSize, 
        apptPagination.pageIndex, apptPagination.pageSize, 
        getFilteredLeadList, getFilteredApptList, leadsDrillDownGroup
    ]);

    // Helper: render a single KPI card (shared across all sections)
    const renderKpiCard = (card: typeof kpiCards[0], borderColor: string) => {
        const Icon = card.icon;
        return (
            <Card
                className={cn(
                    "border-none shadow-sm transition-all bg-white cursor-pointer hover:shadow-md active:scale-[0.98] border-t-4 text-left",
                    borderColor
                )}
                onClick={card.onClick}
            >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 text-slate-900">
                    <CardTitle className="text-[12px] font-black text-slate-900 uppercase tracking-tight text-left leading-tight pr-2">
                        {card.title}
                    </CardTitle>
                    <div className={cn("p-1.5 rounded-lg shrink-0", card.bg)}>
                        <Icon className={cn("h-3.5 w-3.5", card.color)} />
                    </div>
                </CardHeader>
                <CardContent>
                    <div className={cn("text-2xl font-black text-slate-900", card.color)}>
                        {isAggregating ? <Loader2 className="h-5 w-5 animate-spin" /> : card.value}
                    </div>
                    <p className="text-[11px] text-black font-bold mt-1.5 leading-snug">
                        {card.description}
                    </p>
                </CardContent>
            </Card>
        );
    };

    // 8. Main JSX Render
    return (
        <div className="p-4 sm:p-8 space-y-10 bg-[#F8FAFC] min-h-screen text-slate-900 font-body text-left">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left text-slate-900">
                <div className="flex items-center gap-4">
        {backUrl && (
            <button
                onClick={() => router.push(backUrl)}
                className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900 transition-colors"
            >
                <ArrowLeft className="h-4 w-4" />
                Back
            </button>
        )}
        <div>
            <h2 className="text-3xl font-bold tracking-tight flex items-center gap-2 uppercase text-slate-900"><Headset className="h-8 w-8 text-primary" />Telesales Dashboard All</h2>
            <p className="text-muted-foreground mt-1 text-sm font-medium">สรุปประสิทธิภาพการทำงานทีม Telesales ของทุกสาขา (ปฏิทิน T-T เท่านั้น)</p>
        </div>
    </div>
                <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            </div>

            {/* Leads Section */}
            <div className="space-y-4 p-6 bg-white/50 rounded-[2.5rem] border border-blue-100 shadow-sm text-left">
                <div className="flex items-center gap-3 px-1">
                    <div className="bg-blue-600 w-1.5 h-6 rounded-full" />
                    <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight text-left text-slate-900">Leads & Communication</h3>
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {kpiCards.slice(0, 4).map((card, i) => (
                        <React.Fragment key={i}>
                            {renderKpiCard(card, "border-t-blue-500")}
                        </React.Fragment>
                    ))}
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {renderKpiCard(kpiCards[8], "border-t-blue-500")}
                </div>
            </div>

            {/* Appointments Section */}
            <div className="space-y-4 p-6 bg-white/50 rounded-[2.5rem] border border-purple-100 shadow-sm text-left">
                <div className="flex items-center gap-3 px-1">
                    <div className="bg-purple-600 w-1.5 h-6 rounded-full" />
                    <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight text-left text-slate-900 text-left">Appointments & Sales</h3>
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {kpiCards.slice(4, 8).map((card, i) => (
                        <React.Fragment key={i}>
                            {renderKpiCard(card, "border-t-purple-500")}
                        </React.Fragment>
                    ))}
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {renderKpiCard(kpiCards[9], "border-t-purple-500")}
                </div>
            </div>

            {/* Ranking Table */}
            <div className="space-y-6 pt-8 text-center text-slate-900">
                <div className="flex flex-col sm:flex-row justify-between items-center gap-4 px-1 text-slate-900">
                    <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit text-slate-900">
                        <button onClick={() => { setViewMode('branch'); setPagination(p => ({...p, pageIndex: 0})); }} className={cn("px-8 py-2 text-sm font-bold rounded-lg transition-all", viewMode === 'branch' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>Branch Summary</button>
                        <button onClick={() => { setViewMode('all'); setPagination(p => ({...p, pageIndex: 0})); }} className={cn("px-8 py-2 text-sm font-bold rounded-lg transition-all", viewMode === 'all' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>Staff Summary</button>
                    </div>
                </div>

                <div className="bg-white rounded-[2rem] border border-slate-200 shadow-sm overflow-hidden text-slate-900 text-center">
                    <div className="overflow-x-auto text-slate-900">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50/30 hover:bg-slate-50/30 border-b text-center text-slate-900 uppercase">
                                    <TableHead className="py-6 pl-8 text-[13px] font-black text-slate-400 uppercase tracking-widest text-center text-slate-900">RANK</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">NAME</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-slate-400 uppercase tracking-widest text-right text-slate-900">APPT</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-slate-400 uppercase tracking-widest text-right text-slate-900">SHOW</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-slate-400 uppercase tracking-widest text-right text-slate-900">NOSHOW</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-slate-400 uppercase tracking-widest text-right text-slate-900">CANCELLED</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-slate-400 uppercase tracking-widest text-right text-slate-900">WON</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-blue-600 uppercase tracking-widest text-right text-slate-900">%SHOW/APPT</TableHead>
                                    <TableHead className="py-6 text-[13px] font-black text-blue-600 uppercase tracking-widest text-right text-slate-900">%WON/SHOW</TableHead>
                                    <TableHead className="py-6 pr-8 text-[13px] font-black text-amber-600 uppercase tracking-widest text-right text-slate-900">%SLA 30 MIN</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isAggregating ? (<TableRow><TableCell colSpan={10} className="h-40 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" /></TableCell></TableRow>) : (
                                    paginatedStats.map((stat, index) => {
                                        const rank = pagination.pageIndex * pagination.pageSize + index + 1;
                                        const showRate = stat.appointments > 0 ? (stat.show / stat.appointments * 100) : 0;
                                        const wonRate = stat.show > 0 ? (stat.won / stat.show * 100) : 0;
                                        const slaRate = stat.leadsTotal > 0 ? (stat.slaMet / stat.leadsTotal * 100) : 0;
                                        return (
                                            <TableRow key={stat.id} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-center text-slate-900">
                                                <TableCell className="py-6 text-center text-slate-900 font-bold">
                                                    {rank === 1 && pagination.pageIndex === 0 && stat.id !== 'other' ? <Crown className="h-5 w-5 mx-auto text-amber-500" /> : <span className="font-bold text-slate-400">#{rank}</span>}
                                                </TableCell>
                                                <TableCell className="py-6 text-left">
                                                    {viewMode === 'branch' ? (
                                                        <span className="font-bold text-slate-700 uppercase text-[11px] text-left text-slate-900">{stat.name}</span>
                                                    ) : (
                                                        stat.id === 'other' ? <span className="text-slate-400 font-black italic uppercase text-[11px] text-left text-slate-900">OTHER</span> :
                                                        <Link href={`/telesales-staff-daily-stats?staffId=${stat.id}&from=${format(date?.from || new Date(), 'yyyy-MM-dd')}&to=${format(date?.to || date?.from || new Date(), 'yyyy-MM-dd')}`} className="text-blue-600 hover:underline font-bold text-[11px] uppercase text-left text-slate-900">{stat.name}</Link>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900">
                                                    <button onClick={() => viewMode === 'branch' ? openBookedDiag(null, stat.id) : openBookedDiag(null, 'all', stat.id)} className="hover:underline text-blue-600 font-bold">{stat.appointments.toLocaleString()}</button>
                                                </TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-sky-600 text-right text-slate-900">
                                                    <button onClick={() => viewMode === 'branch' ? openShowDiag(null, stat.id) : openShowDiag(null, 'all', stat.id)} className="hover:underline text-sky-600 font-bold">{stat.show.toLocaleString()}</button>
                                                </TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-right text-slate-900">
                                                    <button onClick={() => viewMode === 'branch' ? openNoShowDiag(null, stat.id) : openNoShowDiag(null, 'all', stat.id)} className="hover:underline text-rose-600 font-bold">{stat.noShow.toLocaleString()}</button>
                                                </TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-right text-slate-900">
                                                    <button onClick={() => viewMode === 'branch' ? openCancelledDiag(null, stat.id) : openCancelledDiag(null, 'all', stat.id)} className="hover:underline text-orange-600 font-bold">{stat.cancelled.toLocaleString()}</button>
                                                </TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-green-600 text-right text-slate-900">
                                                    <button onClick={() => viewMode === 'branch' ? openWonDiag(null, stat.id) : openWonDiag(null, 'all', stat.id)} className="hover:underline text-green-600 font-bold">{stat.won.toLocaleString()}</button>
                                                </TableCell>
                                                <TableCell className="text-right py-4 font-bold text-blue-700 text-right text-slate-900">{showRate.toFixed(1)}%</TableCell>
                                                <TableCell className="text-right py-4 font-bold text-blue-700 text-right text-slate-900">{wonRate.toFixed(1)}%</TableCell>
                                                <TableCell className="text-right py-4 pr-8 font-black text-amber-600 text-right text-slate-900">{slaRate.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        );
                                    })
                                )}
                            </TableBody>
                            {!isAggregating && activeList.length > 0 && (
                                <TableFooter className="bg-slate-50/80 font-black border-t-2 sticky bottom-0 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] text-slate-900 text-left text-slate-900 text-left">
                                    <TableRow className="hover:bg-transparent text-slate-900 text-left text-slate-900">
                                        <TableCell colSpan={2} className="py-6 pl-10 uppercase text-[10px] text-slate-500 font-bold">TOTAL SUMMARY</TableCell>
                                        <TableCell className="text-right py-6 text-slate-900 text-lg font-black">{footerTotals.appointments.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-6 text-sky-600 text-lg font-black">{footerTotals.show.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-6 text-slate-900 text-lg font-black">{footerTotals.noShow.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-6 text-slate-900 text-lg font-black">{footerTotals.cancelled.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-6 text-green-600 text-lg font-black">{footerTotals.won.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-6 text-blue-700 text-lg font-black">
                                            {footerTotals.appointments > 0 ? ((footerTotals.show / footerTotals.appointments) * 100).toFixed(1) : '0.0'}%
                                        </TableCell>
                                        <TableCell className="text-right py-6 text-blue-700 text-lg font-black">
                                            {footerTotals.appointments > 0 ? ((footerTotals.won / footerTotals.appointments) * 100).toFixed(1) : '0.0'}%
                                        </TableCell>
                                        <TableCell className="text-right py-6 pr-8 text-amber-600 text-lg font-black">
                                            {footerTotals.leadsTotal > 0 ? ((footerTotals.slaMet / footerTotals.leadsTotal) * 100).toFixed(1) : '0.0'}%
                                        </TableCell>
                                    </TableRow>
                                </TableFooter>
                            )}
                        </Table>
                    </div>
                    {!isAggregating && activeList.length > pagination.pageSize && (
                        <div className="flex items-center justify-between p-4 border-t bg-white text-slate-900">
                            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">{activeList.length} items found</div>
                            <div className="flex items-center gap-2 text-slate-900">
                                <div className="flex items-center gap-2 text-slate-900">
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setPagination(p => ({...p, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4 text-slate-900" /></Button>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setPagination(p => ({...p, pageIndex: Math.max(0, p.pageIndex - 1)}))} disabled={pagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4 text-slate-900" /></Button>
                                </div>
                                <div className="bg-slate-50 px-3 py-1 rounded-lg text-[10px] font-black text-slate-500 uppercase tracking-widest text-slate-900">Page {pagination.pageIndex + 1} / {pageCount}</div>
                                <div className="flex items-center gap-2 text-slate-900 text-slate-900">
                                    <Button variant="outline" size="icon" className="rounded-lg h-8 w-8 border-slate-100 bg-blue-50 text-blue-600 border-blue-100" onClick={() => setPagination(p => ({...p, pageIndex: Math.min(pageCount - 1, p.pageIndex + 1)}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRightIcon className="h-4 w-4 text-slate-900" /></Button>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setPagination(p => ({...p, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4 text-slate-900" /></Button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Dialogs */}
            <Dialog open={isLeadsDialogOpen} onOpenChange={(open) => { setIsLeadsDialogOpen(open); if(!open) { setLeadsDrillDownLevel(0); setLeadsDrillDownGroup(null); setPagination({ pageIndex: 0, pageSize: 15 }); setDiagDateFilter(null); } }}>
                <DialogContent className="max-w-7xl h-[90vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-4 bg-white border-b text-left">
                        <div className="flex items-start justify-between text-left">
                            <div className="flex gap-4 text-left">
                                <div className="bg-blue-50 p-3 rounded-2xl text-blue-600 text-left"><Users size={32} strokeWidth={2.5} /></div>
                                <div className="space-y-1 text-left text-slate-900 text-left">
                                    <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left text-slate-900 text-left">รวม Leads ทั้งหมด</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900 text-left">{formatDateInPopup(diagDateFilter)}</DialogDescription>
                                </div>
                            </div>
                            <div className="flex gap-2 items-center text-slate-900 text-left">
                                {/* ─── FIXED Back Button ─── */}
                                {leadsDrillDownLevel > 0 && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="rounded-xl text-slate-900"
                                        onClick={handleLeadsDialogBack}
                                    >
                                        <ArrowLeft size={16} className="mr-2" /> Back
                                    </Button>
                                )}
                                {/* ────────────────────────── */}
                                <Button variant="outline" size="sm" className="rounded-xl font-bold text-xs uppercase text-slate-900" onClick={() => { if(leadsDrillDownLevel === 3) setLeadsDrillDownLevel(0); else setLeadsDrillDownLevel(3); }}>
                                    {leadsDrillDownLevel === 3 ? <BarChart3 className="mr-2 h-4 w-4" /> : <ClipboardList className="mr-2 h-4 w-4" />}
                                    {leadsDrillDownLevel === 3 ? 'Show Summary' : 'Show Details'}
                                </Button>
                            </div>
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left text-slate-900 text-left">
                        {leadsDrillDownLevel === 0 ? (
                            <div className="border rounded-2xl overflow-hidden shadow-sm text-left">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-left text-left">
                                            <TableHead className="py-4 pl-8 whitespace-nowrap text-left text-slate-900">Leads Group</TableHead>
                                            <TableHead className="text-right py-4 w-[150px] whitespace-nowrap text-right text-slate-900">Count</TableHead>
                                            <TableHead className="text-right py-4 pr-8 w-[150px] text-blue-600 whitespace-nowrap text-right text-slate-900">Percentage</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {leadsGroupsSummaryData.map(group => (
                                            <TableRow key={group.id} className="text-lg hover:bg-slate-50/30 border-b border-slate-50 last:border-none cursor-pointer text-left" onClick={() => { if(group.id === 'managed') { setLeadsDrillDownGroup('managed'); setLeadsDrillDownLevel(1); } else { setLeadsDrillDownGroup('unmanaged'); setLeadsDrillDownLevel(3); } }}>
                                                <TableCell className="py-4 pl-8 font-black text-blue-600 hover:underline uppercase text-left text-slate-900">{group.name}</TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-base text-right">{group.count.toLocaleString()}</TableCell>
                                                <TableCell className="text-right py-4 pr-8 font-black text-blue-600 text-base text-right">{group.percentage.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : leadsDrillDownLevel === 1 ? (
                            <div className="border rounded-2xl overflow-hidden shadow-sm text-left text-slate-900">
                                <Table>
                                    <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-left text-slate-900 text-left"><TableHead className="py-4 pl-8 uppercase text-slate-900 text-left">Group</TableHead><TableHead className="text-right py-4 w-[150px] uppercase text-slate-900 text-right text-slate-900">Count</TableHead><TableHead className="text-right py-4 pr-8 w-[150px] text-blue-600 uppercase text-slate-900 text-right text-slate-900">Percentage</TableHead></TableRow></TableHeader>
                                    <TableBody>{managedGroupsSummaryData.map(group => (<TableRow key={group.id} className="text-lg hover:bg-slate-50/30 border-b border-slate-50 last:border-none cursor-pointer text-left text-slate-900" onClick={() => { setLeadsDrillDownGroup(group.id as any); setLeadsDrillDownLevel(2); }}><TableCell className="py-4 pl-8 font-black text-blue-600 hover:underline uppercase text-left text-slate-900">{group.name}</TableCell><TableCell className="text-right py-4 font-black text-slate-900 text-base text-right text-slate-900">{group.count.toLocaleString()}</TableCell><TableCell className="text-right py-4 pr-8 font-black text-blue-600 text-base text-right text-slate-900">{group.percentage.toFixed(1)}%</TableCell></TableRow>))}</TableBody>
                                </Table>
                            </div>
                        ) : leadsDrillDownLevel === 2 ? (
                            renderStageSummaryTable(leadsDrillDownGroup === 'reachable' ? reachableSummaryData : notReachableSummaryData, (sName) => { setDiagStageFilter(sName); setLeadsDrillDownLevel(3); })
                        ) : (
                            renderLeadTableFinal(leadsDrillDownGroup === 'managed' ? managedLeadsList : (leadsDrillDownGroup === 'unmanaged' ? unmanagedLeadsList : allLeadsDetails))
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isReachableDialogOpen} onOpenChange={(open) => { setIsReachableDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setShowReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); } }}>
                <DialogContent className="max-w-6xl h-[80vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-4 bg-white border-b text-left">
                        <div className="flex items-start justify-between text-left">
                            <div className="flex gap-4 text-left">
                                <div className="bg-emerald-50 p-3 rounded-2xl text-emerald-600 text-left"><PhoneCall size={32} /></div>
                                <div className="space-y-1 text-left text-slate-900">
                                    <DialogTitle className="text-2xl font-black uppercase tracking-tight text-left text-slate-900">ติดต่อได้ (Reachable)</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">สรุปตาม Pipeline Stage</DialogDescription>
                                </div>
                            </div>
                            <Button variant="outline" size="sm" className="rounded-xl border-slate-200 h-9 font-bold text-xs uppercase text-slate-900" onClick={() => setShowReachableSummary(!showReachableSummary)}>{showReachableSummary ? <ClipboardList className="mr-2 h-4 w-4 text-slate-900" /> : <BarChart3 className="mr-2 h-4 w-4 text-slate-900" />}{showReachableSummary ? 'SHOW DETAILS' : 'Show Summary'}</Button>
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left text-slate-900">
                        {showReachableSummary ? renderStageSummaryTable(reachableSummaryData, (sName) => { setDiagStageFilter(sName); setShowReachableSummary(false); }) : renderLeadTableFinal(reachableLeadsDetails)}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isNotReachableDialogOpen} onOpenChange={(open) => { setIsNotReachableDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setShowNotReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); } }}>
                <DialogContent className="max-w-6xl h-[80vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 font-body text-left text-slate-900">
                    <DialogHeader className="p-10 pb-4 bg-white border-b text-left">
                        <div className="flex items-start justify-between text-left">
                            <div className="flex gap-4 text-left">
                                <div className="bg-rose-50 p-3 rounded-2xl text-rose-600 text-left"><PhoneOff size={32} /></div>
                                <div className="space-y-1 text-left text-slate-900"><DialogTitle className="text-2xl font-black uppercase tracking-tight text-left text-slate-900">ติดต่อไม่ได้ (Not Reachable)</DialogTitle><DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">สรุปตาม Pipeline Stage</DialogDescription></div>
                            </div>
                            <Button variant="outline" size="sm" className="rounded-xl border-slate-200 h-9 font-bold text-xs uppercase text-slate-900" onClick={() => setShowNotReachableSummary(!showNotReachableSummary)}>{showNotReachableSummary ? <ClipboardList className="mr-2 h-4 w-4 text-slate-900" /> : <BarChart3 className="mr-2 h-4 w-4 text-slate-900" />}{showNotReachableSummary ? 'SHOW DETAILS' : 'Show Summary'}</Button>
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left text-slate-900">
                        {showNotReachableSummary ? renderStageSummaryTable(notReachableSummaryData, (sName) => { setDiagStageFilter(sName); setShowNotReachableSummary(false); }) : renderLeadTableFinal(notReachableLeadsDetails)}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isBookedDialogOpen} onOpenChange={(open) => { setIsBookedDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagDateFilter(null); setShowBookedSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left"><DialogHeader className="p-10 pb-6 bg-white relative text-left"><div className="flex gap-6 items-start text-left"><div className="bg-purple-100 p-4 rounded-[1.25rem] text-purple-600 shadow-sm text-slate-900"><CalendarIcon size={32} strokeWidth={2.5} /></div><div className="space-y-1 text-left"><DialogTitle className="text-3xl font-black uppercase text-left text-slate-900">รายการนัดหมายทั้งหมด (Booked)</DialogTitle><DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">นัดหมายจองสำเร็จแยกตามสาขา</DialogDescription></div></div>
                {!showBookedSummary && (
                    <button onClick={() => { setShowBookedSummary(true); setDiagBranchFilter('all'); setDiagStaffFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                        <ArrowLeft size={16} /> Back to Summary
                    </button>
                )}
                </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left">
                        {showBookedSummary ? renderBranchSummaryTable('appointments') : renderApptTableFinal(bookedApptsDetails, 'Booked by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isShowDialogOpen} onOpenChange={(open) => { setIsShowDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagDateFilter(null); setShowShowedSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left">
                            <div className="bg-sky-50 p-4 rounded-[1.25rem] text-sky-600 shadow-sm text-left text-slate-900">
                                <UserCheck size={32} strokeWidth={2.5} />
                            </div>
                            <div className="space-y-1 text-left">
                                <DialogTitle className="text-3xl font-black uppercase text-left text-slate-900">มาตามนัด (Showed)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">มาปรากฏตัวจริงแยกตามสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showShowedSummary && (
                            <button onClick={() => { setShowShowedSummary(true); setDiagBranchFilter('all'); setDiagStaffFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left">
                        {showShowedSummary ? renderBranchSummaryTable('show') : renderApptTableFinal(showApptsDetails, 'Showed by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isNoShowDialogOpen} onOpenChange={(open) => { setIsNoShowDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagDateFilter(null); setShowNoShowSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left">
                            <div className="bg-rose-50 p-4 rounded-[1.25rem] text-rose-600 shadow-sm text-slate-900">
                                <UserX size={32} strokeWidth={2.5} />
                            </div>
                            <div className="space-y-1 text-left">
                                <DialogTitle className="text-3xl font-black uppercase text-left text-slate-900">ไม่มาตามนัด (No Show)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">นัดหมายที่ไม่มาแยกตามสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showNoShowSummary && (
                            <button onClick={() => { setShowNoShowSummary(true); setDiagBranchFilter('all'); setDiagStaffFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left">
                        {showNoShowSummary ? renderBranchSummaryTable('noShow') : renderApptTableFinal(noShowApptsDetails, 'NoShow by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isCancelledDialogOpen} onOpenChange={(open) => { setIsCancelledDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagDateFilter(null); setShowCancelledSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-slate-900 text-left">
                            <div className="bg-orange-50 p-4 rounded-[1.25rem] text-orange-600 shadow-sm text-slate-900">
                                <CalendarX size={32} strokeWidth={2.5} />
                            </div>
                            <div className="space-y-1 text-slate-900 text-left">
                                <DialogTitle className="text-3xl font-black uppercase text-left text-slate-900">ยกเลิกนัด (Cancelled)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">นัดหมายที่ถูกยกเลิกแยกตามสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showCancelledSummary && (
                            <button onClick={() => { setShowCancelledSummary(true); setDiagBranchFilter('all'); setDiagStaffFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left">
                        {showCancelledSummary ? renderBranchSummaryTable('cancelled') : renderApptTableFinal(cancelledApptsDetails, 'Cancelled by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isSlaMetDialogOpen} onOpenChange={(open) => { setIsSlaMetDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagDateFilter(null); setShowSlaSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-amber-50 p-4 rounded-[1.25rem] text-amber-600 shadow-sm text-left">
                                <Zap size={32} strokeWidth={2.5} />
                            </div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black uppercase text-left text-slate-900">SLA ใน 30 นาที (SLA in 30 Min)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">Leads ที่ตอบกลับได้ใน 30 นาทีสรุปตาม Stage</DialogDescription>
                            </div>
                        </div>
                        {!showSlaSummary && (
                            <button onClick={() => { setShowSlaSummary(true); setDiagBranchFilter('all'); setDiagStageFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left text-slate-900">
                        {showSlaSummary ? renderStageSummaryTable(slaMetSummaryData, (sName) => { setDiagStageFilter(sName); setShowSlaSummary(false); }) : renderLeadTableFinal(slaMetLeadsDetails)}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isWonDialogOpen} onOpenChange={(open) => { setIsWonDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagDateFilter(null); setApptPagination({ pageIndex: 0, pageSize: 10 }); setShowWonSummary(true); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-slate-900 text-left">
                            <div className="bg-green-50 p-4 rounded-[1.25rem] text-green-600 shadow-sm text-left text-slate-900">
                                <Target size={32} strokeWidth={2.5} />
                            </div>
                            <div className="space-y-1 text-left">
                                <DialogTitle className="text-3xl font-black uppercase text-left text-slate-900">ปิดการขายได้สำเร็จ (WON)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">สรุปผลการปิดการขายแยกตามรายสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showWonSummary && (
                            <button onClick={() => { setShowWonSummary(true); setDiagBranchFilter('all'); setDiagStaffFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left text-slate-900">
                        {showWonSummary ? renderBranchSummaryTable('won') : renderApptTableFinal(wonDetails, 'Won by')}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}