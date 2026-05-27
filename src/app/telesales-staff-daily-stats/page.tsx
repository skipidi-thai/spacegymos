'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
  Users, PhoneCall, PhoneOff, CalendarCheck, UserCheck, UserX, CalendarX, Zap,
  Loader2, ArrowLeft, Calendar as CalendarIcon, Phone, Mail, Clock, Search,
  ClipboardList, StickyNote, ChevronRight, ChevronsLeft, ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, ChevronsRight,
  Database, Info, X, Target, Crown, BarChart3, Layers, User as UserIcon, Save, Building, Headset
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from 'react-day-picker';
import { startOfDay, endOfDay, format, eachDayOfInterval, differenceInMinutes } from 'date-fns';
import { cn, sleep } from '@/lib/utils';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, getDocs, orderBy, collectionGroup, doc, writeBatch, where } from 'firebase/firestore';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact, GHLInvoice, GHLUser, Role, UserProfile, CustomerProgress } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Link from 'next/link';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface DailyStaffStat {
    date: string;
    leads: number;
    leadsIntake: number;
    reachable: number;
    notReachable: number;
    appointments: number;
    show: number;
    noShow: number;
    cancelled: number;
    slaMet: number;
    won: number;
}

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

export default function TelesalesStaffDailyStatsPage() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const firestore = useFirestore();
    const { user } = useUser();
    const staffId = searchParams.get('staffId');
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');

    const [date, setDate] = useState<DateRange | undefined>(() => {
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
    const [staffName, setStaffName] = useState('Loading...');
    const [dailyStats, setDailyStats] = useState<DailyStaffStat[]>([]);

    const [allLeadsDetails, setAllLeadsDetails] = useState<LeadDetail[]>([]);
    const [reachableLeadsDetails, setReachableLeadsDetails] = useState<LeadDetail[]>([]);
    const [notReachableLeadsDetails, setNotReachableLeadsDetails] = useState<LeadDetail[]>([]);
    const [slaMetLeadsDetails, setSlaMetLeadsDetails] = useState<LeadDetail[]>([]);
    const [bookedApptsDetails, setBookedApptsDetails] = useState<ApptDetail[]>([]);
    const [showApptsDetails, setShowApptsDetails] = useState<ApptDetail[]>([]);
    const [noShowApptsDetails, setNoShowApptsDetails] = useState<ApptDetail[]>([]);
    const [cancelledApptsDetails, setCancelledApptsDetails] = useState<ApptDetail[]>([]);
    const [wonDetails, setWonDetails] = useState<ApptDetail[]>([]);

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
    const [dailyPagination, setDailyPagination] = useState({ pageIndex: 0, pageSize: 20 });
    const [extraData, setExtraData] = useState<Record<string, { note?: { body: string; date?: string; userId?: string }; task?: { title: string; date?: string; userId?: string }; isLoading?: boolean; error?: string }>>({});
    const pendingRequests = useRef<Set<string>>(new Set());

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
        return new Set(allGhlUsersFiltered.filter(u => {
            const job = (u.jobPosition || '').toLowerCase();
            return job === 'telesales' || job === 'marketing';
        }).map(u => u.id));
    }, [allGhlUsersFiltered]);

    const notReachableKeywords = useMemo(() => ['no pickup', 'not picking up phone', 'deadends', 'pending', 'wrong number', 'invalid number', 'no pick up'], []);

    const managedLeadsList = useMemo(() => (allLeadsDetails || []).filter(l => l.pipelineStageName !== '-' && l.pipelineStageName !== ''), [allLeadsDetails]);

    const leadsGroupsSummaryData = useMemo(() => {
        const total = (allLeadsDetails || []).length;
        const managedCount = managedLeadsList.length;
        return [
            { id: 'managed', name: 'LEADS INTAKE (MANAGED)', count: managedCount, percentage: total > 0 ? (managedCount / total) * 100 : 0 },
            { id: 'unmanaged', name: 'NEW LEADS (UNMANAGED)', count: total - managedCount, percentage: total > 0 ? ((total - managedCount) / total) * 100 : 0 }
        ];
    }, [allLeadsDetails, managedLeadsList]);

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
        if (!branches || !date?.from || !firestore || !staffId || allGhlUsersFiltered.length === 0) return;

        setIsAggregating(true);
        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

        const dailyMap = new Map<string, DailyStaffStat>();
        const dateInterval = eachDayOfInterval({ start: fromDate, end: toDate });
        dateInterval.forEach(day => {
            const dStr = format(day, 'yyyy-MM-dd');
            dailyMap.set(dStr, { date: dStr, leads: 0, leadsIntake: 0, reachable: 0, notReachable: 0, appointments: 0, show: 0, noShow: 0, cancelled: 0, slaMet: 0, won: 0 });
        });

        const leadList: LeadDetail[] = [];
        const reachList: LeadDetail[] = [];
        const notReachList: LeadDetail[] = [];
        const slaMetList: LeadDetail[] = [];
        const bookedList: ApptDetail[] = [];
        const showList: ApptDetail[] = [];
        const noShowList: ApptDetail[] = [];
        const cancelledList: ApptDetail[] = [];
        const wonList: ApptDetail[] = [];

        let nameFound = 'Loading...';

        try {
            for (const branch of branches) {
                const [usersSnap, contactsSnap, oppsSnap, apptsSnap, calendarsSnap] = await Promise.all([
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_users')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_contacts')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_opportunities')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_appointments')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_calendars')),
                ]);

                const staffUser = usersSnap.docs.find(d => d.id === staffId);
                if (staffUser) nameFound = staffUser.data().name;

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

                const contactMap = new Map(contactsSnap.docs.map(d => [d.id, d.data() as GHLContact]));
                const ttCalendar = calendarsSnap.docs.map(d => d.data() as GHLCalendar).find(c => c.name?.trim().toUpperCase() === 'T-T');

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

                contactsSnap.docs.forEach(doc => {
                    const c = doc.data() as GHLContact;
                    if (!c.dateAdded) return;
                    const cDate = new Date(c.dateAdded);
                    if (cDate < fromDate || cDate > toDate) return;

                    const opp = oppsSnap.docs.map(d => d.data() as GhlOpportunity).find(o => o.contact?.id === doc.id);
                    const bookerIdFromAppt = contactToAgentMap.get(doc.id);
                    const targetStaffId = (bookerIdFromAppt && telesalesStaffIds.has(bookerIdFromAppt)) 
                        ? bookerIdFromAppt 
                        : (opp?.assignedTo && telesalesStaffIds.has(opp.assignedTo)) ? opp.assignedTo : '';

                    if (targetStaffId !== staffId) return;

                    const dayStr = format(cDate, 'yyyy-MM-dd');
                    const stat = dailyMap.get(dayStr);
                    if (stat) {
                        stat.leads++;
                        const rawStageName = opp ? (stageIdToName.get(opp.pipelineStageId) || '') : '';
                        const isManaged = rawStageName !== '-' && rawStageName !== '';
                        if (isManaged) stat.leadsIntake++;

                        let slaMetThisContact = false;
                        if (opp && c.dateAdded) {
                            const mins = differenceInMinutes(new Date(opp.createdAt), new Date(c.dateAdded));
                            if (mins >= 0 && mins <= 30) {
                                stat.slaMet++;
                                slaMetThisContact = true;
                            }
                        }

                        const detail: LeadDetail = { id: doc.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown', phone: c.phone || '-', email: c.email || '-', branchId: branch.id, branchName: branch.name, dateAdded: c.dateAdded, slaStatus: slaMetThisContact ? 'In Time' : 'Overdue', apptStatus: '-', pipelineStageName: rawStageName || '-', staffId: staffId, staffName: nameFound };
                        leadList.push(detail);
                        if (isManaged) {
                            const stageLower = rawStageName.toLowerCase();
                            const isNotReachable = notReachableKeywords.some(k => stageLower.includes(k));
                            if (isNotReachable) { stat.notReachable++; notReachList.push(detail); }
                            else { stat.reachable++; reachList.push(detail); }
                        }
                        if (slaMetThisContact) slaMetList.push(detail);
                    }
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

                    if (ttCalendar && app.calendarId === ttCalendar.id && targetStaffId === staffId) {
                        const dayStr = format(new Date(app.startTime), 'yyyy-MM-dd');
                        const stat = dailyMap.get(dayStr);
                        if (stat) {
                            stat.appointments++;
                            const detail: ApptDetail = { id: app.id, contactId: cId, name: contactData ? `${contactData.firstName || ''} ${contactData.lastName || ''}`.trim() : (app.contact?.name || 'Unknown'), phone: contactData?.phone || app.contact?.phone || '-', branchId: branch.id, branchName: branch.name, staffId: staffId, staffName: nameFound, startTime: app.startTime, status: app.appointmentStatus || app.status || 'Scheduled' };
                            bookedList.push(detail);
                            if (rawS === 'confirmed' || rawS === 'showed') { stat.show++; detail.status = 'Showed'; showList.push(detail); }
                            else if (rawS === 'noshow') { stat.noShow++; detail.status = 'No Show'; noShowList.push(detail); }
                            else if (rawS === 'cancelled') { stat.cancelled++; detail.status = 'Cancelled'; cancelledList.push(detail); }
                        }
                    }
                });

                // Dedup won opps per contact — take latest updated, same as Dashboard All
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

                        if (targetStaffId !== staffId) return;

                        const dayStr = format(dateToUse, 'yyyy-MM-dd');
                        const stat = dailyMap.get(dayStr);
                        if (stat) {
                            stat.won++;
                            wonList.push({ id: opp.id, contactId: cId || '', name: contactData ? `${contactData.firstName || ''} ${contactData.lastName || ''}`.trim() : (opp.contact?.name || 'Unknown'), phone: contactData?.phone || '-', branchId: branch.id, branchName: branch.name, staffId: staffId, staffName: nameFound, startTime: dateToUse.toISOString(), status: 'WON' });
                        }
                    }
                });
            }

            setStaffName(nameFound);
            setDailyStats(Array.from(dailyMap.values()).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
            setAllLeadsDetails(leadList); setReachableLeadsDetails(reachList); setNotReachableLeadsDetails(notReachList); setSlaMetLeadsDetails(slaMetList);
            setBookedApptsDetails(bookedList); setShowApptsDetails(showList); setNoShowApptsDetails(noShowList); setCancelledApptsDetails(cancelledList); setWonDetails(wonList);

        } catch (error) { console.error(error); } finally { setIsAggregating(false); }
    }, [branches, date, firestore, staffId, allGhlUsersFiltered, telesalesStaffIds, usersLookupMap, notReachableKeywords]);

    useEffect(() => { if (branches && branches.length > 0 && date?.from && staffId) aggregateData(); }, [branches, date, aggregateData, staffId]);

    const openLeadsDiag = (dStr: string | null = null) => {
        setDiagSearch(''); setDiagDateFilter(dStr); setDiagBranchFilter('all'); setDiagStageFilter('all'); setLeadsDrillDownLevel(0); setLeadsDrillDownGroup(null); setPagination({ pageIndex: 0, pageSize: 15 }); setIsLeadsDialogOpen(true);
    };
    const openReachableDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagStageFilter('all'); setDiagDateFilter(dStr); setShowReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); setIsReachableDialogOpen(true); };
    const openNotReachableDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagStageFilter('all'); setDiagDateFilter(dStr); setShowNotReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); setIsNotReachableDialogOpen(true); };
    const openBookedDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagDateFilter(dStr); setApptPagination({ pageIndex: 0, pageSize: 10 }); setShowBookedSummary(dStr === null); setIsBookedDialogOpen(true); };
    const openShowDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagDateFilter(dStr); setApptPagination({ pageIndex: 0, pageSize: 10 }); setShowShowedSummary(dStr === null); setIsShowDialogOpen(true); };
    const openNoShowDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagDateFilter(dStr); setApptPagination({ pageIndex: 0, pageSize: 10 }); setShowNoShowSummary(dStr === null); setIsNoShowDialogOpen(true); };
    const openCancelledDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagDateFilter(dStr); setApptPagination({ pageIndex: 0, pageSize: 10 }); setShowCancelledSummary(dStr === null); setIsCancelledDialogOpen(true); };
    const openSlaMetDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagStageFilter('all'); setDiagDateFilter(dStr); setPagination({ pageIndex: 0, pageSize: 15 }); setShowSlaSummary(dStr === null); setIsSlaMetDialogOpen(true); };
    const openWonDiag = (dStr: string | null = null) => { setDiagSearch(''); setDiagBranchFilter('all'); setDiagDateFilter(dStr); setApptPagination({ pageIndex: 0, pageSize: 10 }); setShowWonSummary(dStr === null); setIsWonDialogOpen(true); };

    // KPI values derived directly from detail arrays
    const kpiTotals = useMemo(() => ({
        leads: allLeadsDetails.length,
        leadsIntake: managedLeadsList.length,
        reachable: reachableLeadsDetails.length,
        notReachable: notReachableLeadsDetails.length,
        appointments: bookedApptsDetails.length,
        show: showApptsDetails.length,
        noShow: noShowApptsDetails.length,
        cancelled: cancelledApptsDetails.length,
        slaMet: slaMetLeadsDetails.length,
        won: wonDetails.length,
    }), [allLeadsDetails, managedLeadsList, reachableLeadsDetails, notReachableLeadsDetails, bookedApptsDetails, showApptsDetails, noShowApptsDetails, cancelledApptsDetails, slaMetLeadsDetails, wonDetails]);

    // Daily table footer totals
    const dailyTotals = useMemo(() => dailyStats.reduce((acc, curr) => {
        acc.leads += curr.leads; acc.leadsIntake += curr.leadsIntake; acc.appointments += curr.appointments;
        acc.show += curr.show; acc.noShow += curr.noShow; acc.cancelled += curr.cancelled;
        acc.slaMet += curr.slaMet; acc.won += curr.won;
        return acc;
    }, { leads: 0, leadsIntake: 0, appointments: 0, show: 0, noShow: 0, cancelled: 0, slaMet: 0, won: 0 }), [dailyStats]);

    // KPI Cards — with description matching TelesalesDashboardAllPage
    const kpiLeadsCards = useMemo(() => [
        {
            title: "Leads Intake (Managed)",
            description: "Leads ที่ถูกรับเข้า Pipeline แล้ว (มี Opportunity)",
            value: kpiTotals.leadsIntake.toLocaleString(),
            icon: Layers,
            color: "text-indigo-600",
            bg: "bg-indigo-50",
            onClick: () => { setLeadsDrillDownGroup('managed'); setLeadsDrillDownLevel(1); setIsLeadsDialogOpen(true); }
        },
        {
            title: "ติดต่อได้ (Reachable)",
            description: "Leads ที่ติดต่อได้ ไม่อยู่ใน Stage ติดต่อไม่ได้",
            value: kpiTotals.reachable.toLocaleString(),
            icon: PhoneCall,
            color: "text-emerald-600",
            bg: "bg-emerald-50",
            onClick: () => openReachableDiag()
        },
        {
            title: "ติดต่อไม่ได้ (Not Reachable)",
            description: "Leads ที่ไม่รับสาย / เบอร์ผิด / ไม่ตอบสนอง",
            value: kpiTotals.notReachable.toLocaleString(),
            icon: PhoneOff,
            color: "text-rose-600",
            bg: "bg-rose-50",
            onClick: () => openNotReachableDiag()
        },
    ], [kpiTotals]);

    const kpiSlaCard = useMemo(() => ({
        title: "SLA ใน 30 นาที (SLA in 30 Min)",
        description: "% Leads ที่สร้าง Opportunity ภายใน 30 นาทีหลังเข้าระบบ",
        value: kpiTotals.leads > 0 ? `${((kpiTotals.slaMet / kpiTotals.leads) * 100).toFixed(1)}%` : "0.0%",
        icon: Zap,
        color: "text-amber-600",
        bg: "bg-amber-50",
        onClick: () => openSlaMetDiag()
    }), [kpiTotals]);

    const kpiApptCards = useMemo(() => [
        {
            title: "นัดหมาย (Appointments)",
            description: "นัดหมายทั้งหมดในปฏิทิน T-T ที่จองสำเร็จ",
            value: kpiTotals.appointments.toLocaleString(),
            icon: CalendarCheck,
            color: "text-purple-600",
            bg: "bg-purple-50",
            onClick: () => openBookedDiag()
        },
        {
            title: "มาตามนัด (Showed)",
            description: "ลูกค้าที่มาปรากฏตัวจริงตามวันนัดหมาย",
            value: kpiTotals.show.toLocaleString(),
            icon: UserCheck,
            color: "text-sky-600",
            bg: "bg-sky-50",
            onClick: () => openShowDiag()
        },
        {
            title: "ไม่มาตามนัด (No Show)",
            description: "ลูกค้าที่ไม่มาตามนัดโดยไม่แจ้งล่วงหน้า",
            value: kpiTotals.noShow.toLocaleString(),
            icon: UserX,
            color: "text-red-600",
            bg: "bg-red-50",
            onClick: () => openNoShowDiag()
        },
        {
            title: "ยกเลิก (Cancelled)",
            description: "นัดหมายที่ถูกยกเลิกโดย Staff หรือลูกค้า",
            value: kpiTotals.cancelled.toLocaleString(),
            icon: CalendarX,
            color: "text-orange-600",
            bg: "bg-orange-50",
            onClick: () => openCancelledDiag()
        },
    ], [kpiTotals]);

    const kpiWonCard = useMemo(() => ({
        title: "ปิดการขาย (Won)",
        description: "Opportunities ที่ถูกเปลี่ยนสถานะเป็น Won",
        value: kpiTotals.won.toLocaleString(),
        icon: Target,
        color: "text-green-600",
        bg: "bg-green-50",
        onClick: () => openWonDiag()
    }), [kpiTotals]);

    const paginatedDailyStats = useMemo(() => dailyStats.slice(
        dailyPagination.pageIndex * dailyPagination.pageSize,
        (dailyPagination.pageIndex + 1) * dailyPagination.pageSize
    ), [dailyStats, dailyPagination]);

    const dailyPageCount = Math.ceil(dailyStats.length / dailyPagination.pageSize) || 1;

    const getFilteredLeadList = useCallback((list: LeadDetail[]) => {
        return (list || []).filter(l => {
            const matchesSearch = !diagSearch || l.name.toLowerCase().includes(diagSearch.toLowerCase()) || l.phone.includes(diagSearch);
            const matchesBranch = diagBranchFilter === 'all' || l.branchId === diagBranchFilter;
            const matchesStage = diagStageFilter === 'all' || l.pipelineStageName === diagStageFilter;
            const matchesDate = !diagDateFilter || format(new Date(l.dateAdded), 'yyyy-MM-dd') === diagDateFilter;
            return matchesSearch && matchesBranch && matchesStage && matchesDate;
        });
    }, [diagSearch, diagBranchFilter, diagStageFilter, diagDateFilter]);

    const getFilteredApptList = useCallback((list: ApptDetail[]) => {
        return (list || []).filter(a => {
            const matchesSearch = !diagSearch || a.name.toLowerCase().includes(diagSearch.toLowerCase()) || a.phone.includes(diagSearch);
            const matchesBranch = diagBranchFilter === 'all' || a.branchId === diagBranchFilter;
            const matchesDate = !diagDateFilter || format(new Date(a.startTime), 'yyyy-MM-dd') === diagDateFilter;
            return matchesSearch && matchesBranch && matchesDate;
        });
    }, [diagSearch, diagBranchFilter, diagDateFilter]);

    useEffect(() => {
        let activeList: (LeadDetail | ApptDetail)[] = [];
        let currentPagination = pagination;

        if (isLeadsDialogOpen) {
            activeList = getFilteredLeadList(leadsDrillDownGroup === 'managed' ? managedLeadsList : allLeadsDetails);
            currentPagination = pagination;
        } else if (isReachableDialogOpen) {
            activeList = getFilteredLeadList(reachableLeadsDetails);
            currentPagination = pagination;
        } else if (isNotReachableDialogOpen) {
            activeList = getFilteredLeadList(notReachableLeadsDetails);
            currentPagination = pagination;
        } else if (isSlaMetDialogOpen) {
            activeList = getFilteredLeadList(slaMetLeadsDetails);
            currentPagination = pagination;
        } else if (isBookedDialogOpen) {
            activeList = getFilteredApptList(bookedApptsDetails);
            currentPagination = apptPagination;
        } else if (isShowDialogOpen) {
            activeList = getFilteredApptList(showApptsDetails);
            currentPagination = apptPagination;
        } else if (isNoShowDialogOpen) {
            activeList = getFilteredApptList(noShowApptsDetails);
            currentPagination = apptPagination;
        } else if (isCancelledDialogOpen) {
            activeList = getFilteredApptList(cancelledApptsDetails);
            currentPagination = apptPagination;
        } else if (isWonDialogOpen) {
            activeList = getFilteredApptList(wonDetails);
            currentPagination = apptPagination;
        }

        if (activeList.length > 0) {
            const start = currentPagination.pageIndex * currentPagination.pageSize;
            const end = start + currentPagination.pageSize;
            const visibleItems = activeList.slice(start, end); 
            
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
        allLeadsDetails, managedLeadsList, reachableLeadsDetails, notReachableLeadsDetails, slaMetLeadsDetails, 
        bookedApptsDetails, showApptsDetails, noShowApptsDetails, cancelledApptsDetails, wonDetails, 
        fetchExtraData, extraData, pagination.pageIndex, pagination.pageSize, 
        apptPagination.pageIndex, apptPagination.pageSize, 
        getFilteredLeadList, getFilteredApptList, leadsDrillDownGroup
    ]);

    const renderStageSummaryTable = (summaryData: { name: string, count: number, percentage: number }[], onStageClick: (stageName: string) => void) => {
        const total = summaryData.reduce((acc, curr) => acc + curr.count, 0);
        return (
            <div className="border rounded-2xl overflow-hidden shadow-sm text-slate-900 font-body text-left max-h-[60vh] overflow-y-auto">
                <Table>
                    <TableHeader>
                        <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-slate-900 text-left">
                            <TableHead className="py-6 pl-10 text-left text-slate-900 whitespace-nowrap uppercase">PIPELINE STAGE</TableHead>
                            <TableHead className="py-6 text-right w-[150px] text-slate-900 whitespace-nowrap uppercase">COUNT</TableHead>
                            <TableHead className="py-6 pr-10 text-right w-[150px] text-blue-600 whitespace-nowrap uppercase">PERCENTAGE</TableHead>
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
                    <TableFooter className="bg-slate-50/80 font-black border-t-2 sticky bottom-0 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] text-slate-900">
                        <TableRow className="hover:bg-transparent text-slate-900 text-left">
                            <TableCell className="py-6 pl-10 uppercase text-[10px] text-slate-500 font-bold">TOTAL</TableCell>
                            <TableCell className="py-6 text-right text-slate-900 text-xl font-black">{total.toLocaleString()}</TableCell>
                            <TableCell className="py-6 pr-10 text-right text-blue-600 text-xl font-black">100.0%</TableCell>
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        );
    };

    const renderBranchSummaryTable = (list: ApptDetail[] | LeadDetail[], onBranchClick: (bId: string) => void) => {
        const countMap = new Map<string, { name: string; count: number }>();
        list.forEach((item) => {
            const existing = countMap.get(item.branchId);
            if (existing) existing.count++;
            else countMap.set(item.branchId, { name: item.branchName, count: 1 });
        });
        const rows = Array.from(countMap.entries()).map(([id, v]) => ({ id, name: v.name, count: v.count })).sort((a, b) => b.count - a.count);
        const total = rows.reduce((s, r) => s + r.count, 0);
        return (
            <div className="border rounded-2xl overflow-hidden shadow-sm max-h-[75vh] overflow-y-auto">
                <Table>
                    <TableHeader><TableRow className="bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-left text-slate-900"><TableHead className="py-4 pl-10 whitespace-nowrap uppercase text-slate-900">BRANCH NAME</TableHead><TableHead className="text-right py-4 pr-10 whitespace-nowrap uppercase text-slate-900">VALUE</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {rows.length === 0 ? (
                            <TableRow><TableCell colSpan={2} className="h-40 text-center text-slate-300 font-bold uppercase tracking-widest">No data found</TableCell></TableRow>
                        ) : rows.map(item => (
                            <TableRow key={item.id} className="hover:bg-slate-50/30 cursor-pointer" onClick={() => onBranchClick(item.id)}>
                                <TableCell className="py-5 pl-10 font-bold text-blue-600 text-left">
                                    <div className="flex items-center gap-3">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>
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
                            <TableCell className="py-6 pr-10 text-right text-slate-900 text-xl font-black">{total.toLocaleString()}</TableCell>
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        );
    };

    const renderLeadTable = (list: LeadDetail[]) => {
        const filtered = getFilteredLeadList(list);
        const paged = filtered.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize);
        const count = Math.ceil(filtered.length / pagination.pageSize) || 1;
        return (
            <div className="flex flex-col h-full font-body text-left text-slate-900">
                <div className="flex-1 overflow-auto border rounded-xl shadow-sm text-left text-slate-900">
                    <Table>
                        <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-left uppercase text-slate-900"><TableHead className="py-4 pl-6 text-left text-slate-900 whitespace-nowrap">Contact & Phone</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">Branch</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">Date Added</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">SLA (30M)</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">Assigned By</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">Latest Task</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">Latest Note</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap">Status</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {paged.length === 0 ? (<TableRow><TableCell colSpan={8} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest text-center text-slate-900">ไม่พบข้อมูล</TableCell></TableRow>) : paged.map((lead) => (
                                <TableRow key={lead.id} className="hover:bg-slate-50/30 transition-colors text-[13px] border-b border-slate-50 last:border-none text-slate-900 text-left">
                                    <TableCell className="py-4 pl-6 text-left text-slate-900"><div className="flex flex-col text-left text-slate-900"><span className="font-bold text-slate-800">{lead.name}</span><div className="flex items-center gap-1.5 text-slate-400 mt-0.5 font-medium"><Phone size={12} /><span>{lead.phone}</span></div></div></TableCell>
                                    <TableCell className="py-4 font-medium text-slate-600 uppercase text-xs text-slate-900">{lead.branchName}</TableCell>
                                    <TableCell className="py-4 text-slate-500 text-slate-900">{format(new Date(lead.dateAdded), 'dd MMM yyyy, HH:mm')}</TableCell>
                                    <TableCell className="py-4 text-slate-900"><Badge variant={lead.slaStatus === 'In Time' ? 'secondary' : 'destructive'} className={cn(lead.slaStatus === 'In Time' && "bg-green-100 text-green-700 border-green-200")}>{lead.slaStatus}</Badge></TableCell>
                                    <TableCell className="py-4 font-medium text-slate-700 uppercase text-slate-900">{lead.staffName}</TableCell>
                                    <TableCell className="py-4 text-left text-slate-900"><div className="flex flex-col gap-1 min-w-[120px] text-left text-slate-900">{extraData[lead.id]?.isLoading ? (<Loader2 className="h-3 w-3 animate-spin text-slate-300" />) : extraData[lead.id]?.task ? (<div className="text-[11px] leading-tight text-slate-600 text-left text-slate-900"><span className="font-bold line-clamp-2 text-slate-900">{extraData[lead.id].task?.title}</span>{extraData[lead.id].task?.userId && <span className="block text-purple-600 font-bold mt-1 text-[10px] uppercase">By: {usersLookupMap.get(extraData[lead.id].task!.userId!) || 'Staff'}</span>}</div>) : <span className="text-[11px] text-slate-300 italic">No Task</span>}</div></TableCell>
                                    <TableCell className="py-4 text-left text-slate-900"><div className="flex flex-col gap-1 min-w-[150px] text-left text-slate-900">{extraData[lead.id]?.isLoading ? (<Loader2 className="h-3 w-3 animate-spin text-slate-300" />) : extraData[lead.id]?.note ? (<div className="text-[11px] leading-tight text-slate-600 text-left text-slate-900"><div className="line-clamp-2" dangerouslySetInnerHTML={{ __html: extraData[lead.id].note!.body }} />{extraData[lead.id].note?.userId && <span className="block text-blue-600 font-bold mt-1 text-[10px] uppercase">By: {usersLookupMap.get(extraData[lead.id].note!.userId!) || 'Staff'}</span>}</div>) : <span className="text-[11px] text-slate-300 italic">No Note</span>}</div></TableCell>
                                    <TableCell className="py-4 text-left text-slate-900"><Badge variant="outline" className="capitalize">{lead.pipelineStageName}</Badge></TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
                <div className="flex items-center justify-between py-4 text-slate-900"><div className="text-sm text-slate-500 font-medium">{(filtered || []).length} total found</div><div className="flex items-center gap-2"><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: p.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4" /></Button><span className="text-xs font-medium px-4">Page {pagination.pageIndex + 1} / {count}</span><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: p.pageIndex + 1}))} disabled={pagination.pageIndex >= count - 1}><ChevronRightIcon className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPagination(p => ({...p, pageIndex: count - 1}))} disabled={pagination.pageIndex >= count - 1}><ChevronsRight className="h-4 w-4" /></Button></div></div>
            </div>
        );
    };

    const renderApptTable = (list: ApptDetail[], staffHeader: string = 'ASSIGNED BY') => {
        const filtered = getFilteredApptList(list);
        const paged = filtered.slice(apptPagination.pageIndex * apptPagination.pageSize, (apptPagination.pageIndex + 1) * apptPagination.pageSize);
        const count = Math.ceil(filtered.length / apptPagination.pageSize) || 1;
        return (
            <div className="flex flex-col h-full text-slate-900 font-body text-left">
                <div className="flex-1 overflow-auto border rounded-xl shadow-sm text-left text-slate-900">
                    <Table>
                        <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-left uppercase text-slate-900"><TableHead className="py-4 pl-6 text-left text-slate-900 whitespace-nowrap uppercase">Contact & Phone</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap uppercase">Branch</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap uppercase">{staffHeader}</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap uppercase">Latest Task</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap uppercase">Latest Note</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap uppercase">Date & Time</TableHead><TableHead className="py-4 text-left text-slate-900 whitespace-nowrap uppercase">Status</TableHead></TableRow></TableHeader><TableBody>
                            {paged.length === 0 ? (<TableRow><TableCell colSpan={7} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest text-center">ไม่พบข้อมูล</TableCell></TableRow>) : paged.map((app) => (
                                <TableRow key={app.id} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-left text-slate-900 font-body"><TableCell className="py-4 pl-6 font-bold text-slate-800 text-left text-slate-900 text-left"><div className="flex flex-col text-left text-slate-900"><span>{app.name}</span><div className="flex items-center gap-1.5 text-slate-400 font-normal mt-0.5"><Phone size={12} /><span>{app.phone}</span></div></div></TableCell><TableCell className="py-4 font-medium text-slate-600 uppercase text-xs text-slate-900">{app.branchName}</TableCell><TableCell className="py-4 font-bold text-slate-700 uppercase text-xs text-slate-900">{app.staffName}</TableCell><TableCell className="py-4 text-left text-slate-900"><div className="flex flex-col gap-1 min-w-[120px] text-left text-slate-900">{extraData[app.contactId]?.isLoading ? (<Loader2 className="h-3 w-3 animate-spin text-slate-300" />) : extraData[app.contactId]?.task ? (<div className="text-[11px] leading-tight text-slate-600 text-left text-slate-900"><span className="font-bold line-clamp-2 text-slate-900">{extraData[app.contactId].task?.title}</span>{extraData[app.contactId].task?.userId && <span className="block text-purple-600 font-bold mt-1 text-[10px] uppercase">By: {usersLookupMap.get(extraData[app.contactId].task!.userId!) || 'Staff'}</span>}</div>) : <span className="text-[11px] text-slate-300 italic">No Task</span>}</div></TableCell><TableCell className="py-4 text-left text-slate-900"><div className="flex flex-col gap-1 min-w-[150px] text-left text-slate-900">{extraData[app.contactId]?.isLoading ? (<Loader2 className="h-3 w-3 animate-spin text-slate-300" />) : extraData[app.contactId]?.note ? (<div className="text-[11px] leading-tight text-slate-600 text-left text-slate-900"><div className="line-clamp-2" dangerouslySetInnerHTML={{ __html: extraData[app.contactId].note!.body }} />{extraData[app.contactId].note?.userId && <span className="block text-blue-600 font-bold mt-1 text-[10px] uppercase">By: {usersLookupMap.get(extraData[app.contactId].note!.userId!) || 'Staff'}</span>}</div>) : <span className="text-[11px] text-slate-300 italic">No Note</span>}</div></TableCell><TableCell className="py-4 text-slate-500 text-slate-900">{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell><TableCell className="py-4 text-left text-slate-900"><Badge variant="outline" className="capitalize">{app.status}</Badge></TableCell></TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
                <div className="flex items-center justify-between py-4 text-slate-900"><div className="text-sm text-slate-500 font-medium text-left">{(filtered || []).length} total found</div><div className="flex items-center gap-2 text-left"><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: 0}))} disabled={apptPagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: p.pageIndex - 1}))} disabled={apptPagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4" /></Button><span className="text-xs font-medium px-4">Page {apptPagination.pageIndex + 1} / {count}</span><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: p.pageIndex + 1}))} disabled={apptPagination.pageIndex >= count - 1}><ChevronRightIcon className="h-4 w-4" /></Button><Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setApptPagination(p => ({...p, pageIndex: count - 1}))} disabled={apptPagination.pageIndex >= count - 1}><ChevronsRight className="h-4 w-4" /></Button></div></div>
            </div>
        );
    };

    const formatDateInPopup = (val: string | null) => {
        if (!val) return 'All Selected Period';
        try {
            const d = new Date(val.replace(/-/g, '/'));
            return isNaN(d.getTime()) ? 'All Selected Period' : `วันที่ ${format(d, 'dd MMM yyyy')}`;
        } catch (e) { return 'All Selected Period'; }
    }

    // Shared KPI card renderer with description — matches TelesalesDashboardAllPage style
    const renderKpiCard = (card: { title: string; description: string; value: string; icon: React.ElementType; color: string; bg: string; onClick: () => void }, borderColor: string) => {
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

    return (
        <div className="p-4 sm:p-8 space-y-10 bg-[#F8FAFC] min-h-screen text-slate-900 font-body text-left">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left text-slate-900">
                <div className="flex items-center gap-4 text-left text-slate-900">
                    <Button variant="outline" size="icon" onClick={() => router.back()} className="rounded-full h-10 w-10 border-slate-200 bg-white shadow-sm text-slate-900"><ArrowLeft size={18} /></Button>
                    <div className="text-left">
                        <h2 className="text-3xl font-bold tracking-tight flex items-center gap-2 uppercase text-slate-900"><Headset className="h-8 w-8 text-primary" />{staffName}</h2>
                        <p className="text-muted-foreground mt-1 text-sm font-medium">สถิติประสิทธิภาพการทำงานรายวัน (ปฏิทิน T-T เท่านั้น)</p>
                    </div>
                </div>
                <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            </div>

            {/* Leads Section */}
            <div className="space-y-4 p-6 bg-white/50 rounded-[2.5rem] border border-blue-100 shadow-sm text-left">
                <div className="flex items-center gap-3 px-1">
                    <div className="bg-blue-600 w-1.5 h-6 rounded-full" />
                    <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight text-slate-900">Leads & Communication</h3>
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {[...kpiLeadsCards, kpiSlaCard].map((card, i) => (
                        <React.Fragment key={i}>
                            {renderKpiCard(card, "border-t-blue-500")}
                        </React.Fragment>
                    ))}
                </div>
            </div>

            {/* Appointments Section */}
            <div className="space-y-4 p-6 bg-white/50 rounded-[2.5rem] border border-purple-100 shadow-sm text-left">
                <div className="flex items-center gap-3 px-1">
                    <div className="bg-purple-600 w-1.5 h-6 rounded-full" />
                    <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight text-slate-900">Appointments & Sales</h3>
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {kpiApptCards.map((card, i) => (
                        <React.Fragment key={i}>
                            {renderKpiCard(card, "border-t-purple-500")}
                        </React.Fragment>
                    ))}
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {renderKpiCard(kpiWonCard, "border-t-purple-500")}
                </div>
            </div>

            {/* Daily Breakdown Table */}
            <Card className="border-none shadow-sm overflow-hidden bg-white text-left text-slate-900">
                <CardHeader className="bg-white border-b border-slate-100 pb-4 text-left text-slate-900">
                    <div className="flex items-center gap-3 text-left">
                        <div className="bg-blue-50 p-2.5 rounded-xl text-blue-600"><CalendarIcon size={20} /></div>
                        <div className="text-left">
                            <CardTitle className="text-lg font-bold text-slate-800 uppercase tracking-tight">Daily Performance Breakdown</CardTitle>
                            <CardDescription className="text-xs font-medium text-slate-400">Activity summary by date.</CardDescription>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0 text-left text-slate-900">
                    <div className="overflow-x-auto text-slate-900">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-left text-slate-900 uppercase">
                                    <TableHead className="py-4 pl-10 text-left text-slate-900 whitespace-nowrap">Date</TableHead>
                                    <TableHead className="text-right py-4 w-[100px] text-slate-900 whitespace-nowrap">Appt</TableHead>
                                    <TableHead className="text-right py-4 w-[100px] text-sky-600 whitespace-nowrap">Show</TableHead>
                                    <TableHead className="text-right py-4 w-[100px] text-slate-900 whitespace-nowrap">No Show</TableHead>
                                    <TableHead className="text-right py-4 w-[100px] text-slate-900 whitespace-nowrap">Cancelled</TableHead>
                                    <TableHead className="text-right py-4 w-[100px] text-green-600 whitespace-nowrap">Won</TableHead>
                                    <TableHead className="text-right py-4 w-[150px] text-blue-600 whitespace-nowrap uppercase">% SHOW/APPT</TableHead>
                                    <TableHead className="text-right py-4 w-[150px] text-blue-600 whitespace-nowrap uppercase">% WON/SHOW</TableHead>
                                    <TableHead className="text-right py-4 pr-10 w-[150px] text-amber-600 whitespace-nowrap uppercase">% SLA MET</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isAggregating ? (
                                    <TableRow><TableCell colSpan={9} className="h-60 text-center text-slate-900"><Loader2 className="h-10 w-10 animate-spin mx-auto text-primary" /></TableCell></TableRow>
                                ) : dailyStats.length === 0 ? (
                                    <TableRow><TableCell colSpan={9} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest text-slate-900">ไม่พบข้อมูล</TableCell></TableRow>
                                ) : paginatedDailyStats.map((stat) => {
                                    const showRate = stat.appointments > 0 ? (stat.show / stat.appointments) * 100 : 0;
                                    const wonPerAppt = stat.show > 0 ? (stat.won / stat.show * 100) : 0;
                                    const slaRate = stat.leads > 0 ? (stat.slaMet / stat.leads) * 100 : 0;
                                    return (
                                        <TableRow key={stat.date} className="hover:bg-slate-50/50 transition-colors border-b border-slate-50 last:border-none text-[13px] text-slate-900">
                                            <TableCell className="py-6 pl-10 text-left text-slate-900">
                                                <div className="flex items-center gap-4 text-slate-900 text-left">
                                                    <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-100 flex items-center justify-center text-slate-400">
                                                        <CalendarIcon size={18} />
                                                    </div>
                                                    <span className="text-sm font-bold text-slate-700">{format(new Date(stat.date.replace(/-/g, '/')), 'dd MMM yyyy')}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right py-4 font-medium text-slate-900">
                                                <button onClick={() => openBookedDiag(stat.date)} className="hover:underline text-blue-600 font-bold">{stat.appointments.toLocaleString()}</button>
                                            </TableCell>
                                            <TableCell className="text-right py-4 font-medium text-sky-600 font-bold">
                                                <button onClick={() => openShowDiag(stat.date)} className="hover:underline text-sky-600 font-bold">{stat.show.toLocaleString()}</button>
                                            </TableCell>
                                            <TableCell className="text-right py-4 font-medium text-slate-400">
                                                <button onClick={() => openNoShowDiag(stat.date)} className="hover:underline font-bold">{stat.noShow.toLocaleString()}</button>
                                            </TableCell>
                                            <TableCell className="text-right py-4 font-medium text-slate-400">
                                                <button onClick={() => openCancelledDiag(stat.date)} className="hover:underline font-bold">{stat.cancelled.toLocaleString()}</button>
                                            </TableCell>
                                            <TableCell className="text-right py-4 font-bold text-green-600">
                                                <button onClick={() => openWonDiag(stat.date)} className="hover:underline font-bold text-green-600">{stat.won.toLocaleString()}</button>
                                            </TableCell>
                                            <TableCell className="text-right py-4 font-bold text-blue-600 text-sm">{showRate.toFixed(1)}%</TableCell>
                                            <TableCell className="text-right py-4 font-bold text-blue-600 text-sm">{wonPerAppt.toFixed(1)}%</TableCell>
                                            <TableCell className="text-right py-4 pr-10 font-bold text-amber-600 text-sm">
                                                <button onClick={() => openSlaMetDiag(stat.date)} className="hover:underline font-bold text-amber-600">
                                                    {slaRate.toFixed(1)}% ({stat.slaMet})
                                                </button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                            {!isAggregating && dailyStats.length > 0 && (
                                <TableFooter className="bg-slate-50/80 font-black border-t-2 border-slate-100 text-slate-900">
                                    <TableRow className="hover:bg-transparent text-slate-900">
                                        <TableCell className="py-5 pl-10 text-left uppercase text-xs font-black tracking-widest text-slate-500">Total Summary</TableCell>
                                        <TableCell className="text-right py-5 text-slate-900 text-lg font-bold">{dailyTotals.appointments.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-5 text-sky-600 text-lg font-bold">{dailyTotals.show.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-5 text-slate-400 text-lg font-bold">{dailyTotals.noShow.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-5 text-slate-400 text-lg font-bold">{dailyTotals.cancelled.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-5 text-green-600 text-lg font-bold">{dailyTotals.won.toLocaleString()}</TableCell>
                                        <TableCell className="text-right py-5 text-blue-600 text-sm font-black">{(dailyTotals.appointments > 0 ? (dailyTotals.show / dailyTotals.appointments * 100) : 0).toFixed(1)}%</TableCell>
                                        <TableCell className="text-right py-5 text-blue-600 text-sm font-black">{(dailyTotals.appointments > 0 ? (dailyTotals.won / dailyTotals.appointments * 100) : 0).toFixed(1)}%</TableCell>
                                        <TableCell className="text-right py-5 pr-10 text-amber-600 text-sm font-black">
                                            {dailyTotals.leads > 0 ? `${(dailyTotals.slaMet / dailyTotals.leads * 100).toFixed(1)}% (${dailyTotals.slaMet})` : "0.0% (0)"}
                                        </TableCell>
                                    </TableRow>
                                </TableFooter>
                            )}
                        </Table>
                    </div>
                    {dailyStats.length > dailyPagination.pageSize && (
                        <div className="flex items-center justify-between p-4 border-t bg-white">
                            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">{dailyStats.length} total days found</div>
                            <div className="flex items-center gap-2">
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setDailyPagination(p => ({...p, pageIndex: 0}))} disabled={dailyPagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setDailyPagination(p => ({...p, pageIndex: Math.max(0, p.pageIndex - 1)}))} disabled={dailyPagination.pageIndex === 0}><ChevronLeftIcon className="h-4 w-4" /></Button>
                                <div className="bg-slate-50 px-3 py-1 rounded-lg text-[10px] font-black text-slate-500 uppercase tracking-widest">Page {dailyPagination.pageIndex + 1} / {dailyPageCount}</div>
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100 bg-blue-50 text-blue-600 border-blue-100" onClick={() => setDailyPagination(p => ({...p, pageIndex: Math.min(dailyPageCount - 1, p.pageIndex + 1)}))} disabled={dailyPagination.pageIndex >= dailyPageCount - 1}><ChevronRightIcon className="h-4 w-4" /></Button>
                                <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setDailyPagination(p => ({...p, pageIndex: dailyPageCount - 1}))} disabled={dailyPagination.pageIndex >= dailyPageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Dialogs */}
            <Dialog open={isLeadsDialogOpen} onOpenChange={(open) => { setIsLeadsDialogOpen(open); if(!open) { setLeadsDrillDownLevel(0); setLeadsDrillDownGroup(null); setPagination({ pageIndex: 0, pageSize: 15 }); setDiagDateFilter(null); } }}>
                <DialogContent className="max-w-7xl h-[90vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-4 bg-white border-b text-left">
                        <div className="flex items-start justify-between text-left">
                            <div className="flex gap-4 text-left">
                                <div className="bg-blue-50 p-3 rounded-2xl text-blue-600"><Users size={32} strokeWidth={2.5} /></div>
                                <div className="space-y-1 text-left text-slate-900">
                                    <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">รวม Leads ทั้งหมด</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left">{staffName} - {formatDateInPopup(diagDateFilter)}</DialogDescription>
                                </div>
                            </div>
                            <div className="flex gap-2 items-center text-slate-900">
                                {leadsDrillDownLevel > 0 && (<Button variant="outline" size="sm" className="rounded-xl text-slate-900" onClick={() => { if (leadsDrillDownLevel === 1) setLeadsDrillDownLevel(0); else if (leadsDrillDownLevel === 2) setLeadsDrillDownLevel(1); else if (leadsDrillDownLevel === 3) setLeadsDrillDownLevel(2); }}><ArrowLeft className="mr-2 h-4 w-4 text-slate-900" /> Back</Button>)}
                                <Button variant="outline" size="sm" className="rounded-xl font-bold text-xs uppercase text-slate-900" onClick={() => { if(leadsDrillDownLevel === 3) setLeadsDrillDownLevel(0); else setLeadsDrillDownLevel(3); }}>
                                    {leadsDrillDownLevel === 3 ? <BarChart3 className="mr-2 h-4 w-4" /> : <ClipboardList className="mr-2 h-4 w-4" />}
                                    {leadsDrillDownLevel === 3 ? 'Show Summary' : 'Show Details'}
                                </Button>
                            </div>
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left text-slate-900">
                        {leadsDrillDownLevel === 0 ? (
                            <div className="border rounded-2xl overflow-hidden shadow-sm text-left">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-slate-900 text-left">
                                            <TableHead className="py-4 pl-8 whitespace-nowrap uppercase text-slate-900">Leads Group</TableHead>
                                            <TableHead className="text-right py-4 w-[150px] whitespace-nowrap uppercase text-right text-slate-900">Count</TableHead>
                                            <TableHead className="text-right py-4 pr-8 w-[150px] text-blue-600 whitespace-nowrap uppercase text-slate-900 text-right">Percentage</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {leadsGroupsSummaryData.map(group => (
                                            <TableRow key={group.id} className="text-lg hover:bg-slate-50/30 border-b border-slate-50 last:border-none text-slate-900 text-left">
                                                <TableCell className="py-4 pl-8 font-black text-blue-600 cursor-pointer hover:underline uppercase text-left" onClick={() => { if(group.id === 'managed') { setLeadsDrillDownGroup('managed'); setLeadsDrillDownLevel(1); } else { setLeadsDrillDownGroup('unmanaged'); setLeadsDrillDownLevel(3); } }}>{group.name}</TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-base text-right">{group.count.toLocaleString()}</TableCell>
                                                <TableCell className="text-right py-4 pr-8 font-black text-blue-600 text-base text-right">{group.percentage.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : leadsDrillDownLevel === 1 ? (
                            <div className="border rounded-2xl overflow-hidden shadow-sm text-left">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b text-slate-900 text-left">
                                            <TableHead className="py-4 pl-8 whitespace-nowrap uppercase text-slate-900 text-left">Managed Group</TableHead>
                                            <TableHead className="text-right py-4 w-[150px] whitespace-nowrap uppercase text-right text-slate-900">Count</TableHead>
                                            <TableHead className="text-right py-4 pr-8 w-[150px] text-blue-600 whitespace-nowrap uppercase text-right text-slate-900">Percentage</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {managedGroupsSummaryData.map(group => (
                                            <TableRow key={group.id} className="text-lg hover:bg-slate-50/30 border-b border-slate-50 last:border-none text-slate-900 text-left">
                                                <TableCell className="py-4 pl-8 font-black text-blue-600 cursor-pointer hover:underline uppercase text-left" onClick={() => { setLeadsDrillDownGroup(group.id as any); setLeadsDrillDownLevel(2); }}>{group.name}</TableCell>
                                                <TableCell className="text-right py-4 font-black text-slate-900 text-base">{group.count.toLocaleString()}</TableCell>
                                                <TableCell className="text-right py-4 pr-8 font-black text-blue-600 text-base text-right">{group.percentage.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : leadsDrillDownLevel === 2 ? (
                            renderStageSummaryTable(leadsDrillDownGroup === 'reachable' ? reachableSummaryData : notReachableSummaryData, (sName) => { setDiagStageFilter(sName); setLeadsDrillDownLevel(3); })
                        ) : (
                            renderLeadTable(leadsDrillDownGroup === 'managed' ? managedLeadsList : allLeadsDetails)
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isReachableDialogOpen} onOpenChange={(open) => { setIsReachableDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setShowReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); } }}>
                <DialogContent className="max-w-6xl h-[80vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-4 bg-white border-b text-left">
                        <div className="flex items-start justify-between text-left">
                            <div className="flex gap-4 text-left">
                                <div className="bg-emerald-50 p-3 rounded-2xl text-emerald-600"><PhoneCall className="h-8 w-8 text-emerald-600" /></div>
                                <div className="space-y-1 text-left">
                                    <DialogTitle className="text-2xl font-black text-slate-900 uppercase tracking-tight text-left">ติดต่อได้ (Reachable)</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">Managed leads who answered the call</DialogDescription>
                                </div>
                            </div>
                            <Button variant="outline" size="sm" className="rounded-xl border-slate-200 h-9 font-bold text-xs uppercase" onClick={() => { setShowReachableSummary(!showReachableSummary); setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); }}>{showReachableSummary ? <ClipboardList className="mr-2 h-4 w-4" /> : <BarChart3 className="mr-2 h-4 w-4" />}{showReachableSummary ? 'SHOW DETAILS' : 'Show Stage Summary'}</Button>
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left">
                        {showReachableSummary ? renderStageSummaryTable(reachableSummaryData, (sName) => { setDiagStageFilter(sName); setShowReachableSummary(false); }) : renderLeadTable(reachableLeadsDetails)}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isNotReachableDialogOpen} onOpenChange={(open) => { setIsNotReachableDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); setShowNotReachableSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); } }}>
                <DialogContent className="max-w-6xl h-[80vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-4 bg-white border-b text-left text-slate-900">
                        <div className="flex items-start justify-between text-left">
                            <div className="flex gap-4 text-left">
                                <div className="bg-rose-50 p-3 rounded-2xl text-rose-600"><PhoneOff className="h-8 w-8 text-rose-600" /></div>
                                <div className="space-y-1 text-left">
                                    <DialogTitle className="text-2xl font-black text-slate-900 uppercase tracking-tight text-left">ติดต่อไม่ได้ (Not Reachable)</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">Managed leads who did not answer or have bad info</DialogDescription>
                                </div>
                            </div>
                            <Button variant="outline" size="sm" className="rounded-xl border-slate-200 h-9 font-bold text-xs uppercase text-slate-900" onClick={() => { setShowNotReachableSummary(!showNotReachableSummary); setDiagBranchFilter('all'); setDiagStaffFilter('all'); setDiagStageFilter('all'); }}>{showNotReachableSummary ? <ClipboardList className="mr-2 h-4 w-4" /> : <BarChart3 className="mr-2 h-4 w-4" />}{showNotReachableSummary ? 'SHOW DETAILS' : 'Show Stage Summary'}</Button>
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left">
                        {showNotReachableSummary ? renderStageSummaryTable(notReachableSummaryData, (sName) => { setDiagStageFilter(sName); setShowNotReachableSummary(false); }) : renderLeadTable(notReachableLeadsDetails)}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isBookedDialogOpen} onOpenChange={(open) => { setIsBookedDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagDateFilter(null); setShowBookedSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-purple-100 p-4 rounded-[1.25rem] text-purple-600 shadow-sm"><CalendarIcon size={32} strokeWidth={2.5} /></div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">รายการนัดหมายทั้งหมด (Booked)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm text-left uppercase tracking-widest text-slate-900">นัดหมายจองสำเร็จสำหรับ {staffName} - {formatDateInPopup(diagDateFilter)}</DialogDescription>
                            </div>
                        </div>
                        {!showBookedSummary && (
                            <button onClick={() => { setShowBookedSummary(true); setDiagBranchFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left">
                        {showBookedSummary ? renderBranchSummaryTable(bookedApptsDetails, (bId) => { setDiagBranchFilter(bId); setShowBookedSummary(false); }) : renderApptTable(bookedApptsDetails, 'Booked by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isShowDialogOpen} onOpenChange={(open) => { setIsShowDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagDateFilter(null); setShowShowedSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-sky-50 p-4 rounded-[1.25rem] text-sky-600 shadow-sm"><UserCheck size={32} strokeWidth={2.5} /></div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">มาตามนัด (Showed)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">มาปรากฏตัวจริงแยกตามสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showShowedSummary && (
                            <button onClick={() => { setShowShowedSummary(true); setDiagBranchFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-slate-900">
                        {showShowedSummary ? renderBranchSummaryTable(showApptsDetails, (bId) => { setDiagBranchFilter(bId); setShowShowedSummary(false); }) : renderApptTable(showApptsDetails, 'Showed by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isNoShowDialogOpen} onOpenChange={(open) => { setIsNoShowDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagDateFilter(null); setShowNoShowSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-rose-50 p-4 rounded-[1.25rem] text-rose-600 shadow-sm"><UserX size={32} strokeWidth={2.5} /></div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">ไม่มาตามนัด (No Show)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">นัดหมายที่ไม่มาแยกตามสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showNoShowSummary && (
                            <button onClick={() => { setShowNoShowSummary(true); setDiagBranchFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-slate-900 text-left">
                        {showNoShowSummary ? renderBranchSummaryTable(noShowApptsDetails, (bId) => { setDiagBranchFilter(bId); setShowNoShowSummary(false); }) : renderApptTable(noShowApptsDetails, 'NoShow by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isCancelledDialogOpen} onOpenChange={(open) => { setIsCancelledDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagDateFilter(null); setShowCancelledSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-orange-50 p-4 rounded-[1.25rem] text-orange-600 shadow-sm"><CalendarX size={32} strokeWidth={2.5} /></div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">ยกเลิกนัด (Cancelled)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">นัดหมายที่ถูกยกเลิกแยกตามสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showCancelledSummary && (
                            <button onClick={() => { setShowCancelledSummary(true); setDiagBranchFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-slate-900 text-left">
                        {showCancelledSummary ? renderBranchSummaryTable(cancelledApptsDetails, (bId) => { setDiagBranchFilter(bId); setShowCancelledSummary(false); }) : renderApptTable(cancelledApptsDetails, 'Cancelled by')}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isSlaMetDialogOpen} onOpenChange={(open) => { setIsSlaMetDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagStageFilter('all'); setDiagDateFilter(null); setShowSlaSummary(true); setPagination({ pageIndex: 0, pageSize: 15 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left text-slate-900">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-amber-50 p-4 rounded-[1.25rem] text-amber-600 shadow-sm"><Zap size={32} strokeWidth={2.5} /></div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">SLA ใน 30 นาที (SLA in 30 Min)</DialogTitle>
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
                        {showSlaSummary ? renderStageSummaryTable(slaMetSummaryData, (sName) => { setDiagStageFilter(sName); setShowSlaSummary(false); }) : renderLeadTable(slaMetLeadsDetails)}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isWonDialogOpen} onOpenChange={(open) => { setIsWonDialogOpen(open); if(!open) { setDiagBranchFilter('all'); setDiagDateFilter(null); setShowWonSummary(true); setApptPagination({ pageIndex: 0, pageSize: 10 }); } }}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-white relative text-left text-slate-900">
                        <div className="flex gap-6 items-start text-left text-slate-900">
                            <div className="bg-green-50 p-4 rounded-[1.25rem] text-green-600 shadow-sm"><Target size={32} strokeWidth={2.5} /></div>
                            <div className="space-y-1 text-left text-slate-900">
                                <DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">ปิดการขายได้สำเร็จ (WON)</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">สรุปผลการปิดการขายแยกตามรายสาขา</DialogDescription>
                            </div>
                        </div>
                        {!showWonSummary && (
                            <button onClick={() => { setShowWonSummary(true); setDiagBranchFilter('all'); }} className="absolute top-10 right-10 flex items-center gap-2 px-4 py-2 border rounded-xl hover:bg-slate-50 transition-colors font-bold text-xs uppercase text-slate-900">
                                <ArrowLeft size={16} /> Back to Summary
                            </button>
                        )}
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh] text-left text-slate-900">
                        {showWonSummary ? renderBranchSummaryTable(wonDetails, (bId) => { setDiagBranchFilter(bId); setShowWonSummary(false); }) : renderApptTable(wonDetails, 'Won by')}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}