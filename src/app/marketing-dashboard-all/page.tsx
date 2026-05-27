
'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, getDocs, doc, writeBatch, collectionGroup, where } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import {
    Users,
    Calendar as CalendarIcon,
    Target,
    Loader2,
    Megaphone,
    Crown,
    Building,
    Search,
    ChevronRight,
    CheckCircle2,
    DollarSign,
    ArrowLeft,
    ChevronsLeft,
    ChevronLeft,
    ChevronsRight,
    MapPin,
    Building2,
    Sparkles,
    BarChart3,
    Layers,
    Rows,
    PhoneCall,
    FileJson,
    X,
    CalendarCheck,
    ClipboardList,
    Phone
} from "lucide-react";
import { startOfMonth, endOfMonth, startOfDay, endOfDay, format } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact, GHLInvoice, GHLUser } from '@/lib/types';
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface BranchBreakdown {
    branchId: string;
    branchName: string;
    leads: number;
    maleLeads: number;
    femaleLeads: number;
    otherLeads: number;
    won: number;
    appointments: number;
    revenue: number;
    order: number;
}

interface CampaignStat {
    utmId: string;
    campaignName: string;
    totalRevenue: number;
    leads: number;
    maleLeads: number;
    femaleLeads: number;
    otherLeads: number;
    won: number;
    appointments: number;
    branchBreakdown: BranchBreakdown[];
}

// ─── Helper: empty campaign entry ────────────────────────────────────────────
const makeCampaignEntry = (utmId: string, campaignName: string) => ({
    utmId,
    campaignName,
    totalRevenue: 0,
    leads: 0,
    maleLeads: 0,
    femaleLeads: 0,
    otherLeads: 0,
    won: 0,
    appointments: 0,
    branchMap: {} as Record<string, BranchBreakdown>,
});

const makeBranchEntry = (branch: Branch): BranchBreakdown => ({
    branchId: branch.id,
    branchName: branch.name,
    leads: 0,
    maleLeads: 0,
    femaleLeads: 0,
    otherLeads: 0,
    won: 0,
    appointments: 0,
    revenue: 0,
    order: branch.order || 0,
});

const formatCurrency = (amount: number) => {
    const parsedAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
    return `฿${parsedAmount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

const parseMoney = (val: any): number => {
    if (typeof val === 'number') return val;
    if (!val) return 0;
    const cleaned = String(val).replace(/[^0-9.-]+/g, "");
    const result = parseFloat(cleaned);
    return isNaN(result) ? 0 : result;
};

// ─── Helper: extract campaign info from contact ───────────────────────────────
const getCampaignInfo = (contact: any) => {
    const firstAttribution = contact?.attributions?.[0] || {};
    const campaignName = firstAttribution.utmCampaign || 'Other';
    const utmId = firstAttribution.utmCampaignId || 'UTM_N/A';
    const gender = (firstAttribution.utmMedium || '').toUpperCase();
    return { campaignName, utmId, gender };
};

export default function MarketingDashboardAllPage() {
    const firestore = useFirestore();
    const searchParams = useSearchParams();
    const router = useRouter();
    const backUrl = searchParams.get('back');
    const pathname = usePathname();

    // Default to current day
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
            } catch (e) { }
        }
        const today = new Date();
        return { from: startOfDay(today), to: endOfDay(today) };
    });

    // Sync state to URL when changed by user
    useEffect(() => {
        if (!date?.from) return;
        const currentFrom = searchParams.get('from');
        const currentTo = searchParams.get('to');
        const newFrom = format(date.from, 'yyyy-MM-dd');
        const newTo = format(date.to || date.from, 'yyyy-MM-dd');
        if (currentFrom !== newFrom || currentTo !== newTo) {
            const params = new URLSearchParams(searchParams.toString());
            params.set('from', newFrom);
            params.set('to', newTo);
            router.replace(`${pathname}?${params.toString()}`, { scroll: false });
        }
    }, [date, pathname, router, searchParams]);

    const [viewMode, setViewMode] = useState<'branch' | 'all'>('branch');
    const [sortMode, setSortMode] = useState<'leads' | 'branch'>('leads');
    const [campaignStats, setCampaignStats] = useState<CampaignStat[]>([]);
    const [isAggregating, setIsAggregating] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCampaign, setSelectedCampaign] = useState<CampaignStat | null>(null);
    const [isBranchLeadsDialogOpen, setIsBranchLeadsDialogOpen] = useState(false);
    const [isBranchApptsDialogOpen, setIsBranchApptsDialogOpen] = useState(false);
    const [isBranchWonDialogOpen, setIsBranchWonDialogOpen] = useState(false);

    // Pagination State
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });

    // ─── In-memory cache: key = "fromISO_toISO" ──────────────────────────────
    const cacheRef = useRef<Record<string, CampaignStat[]>>({});

    const branchesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
    }, [firestore]);
    const { data: branches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

    // ─── OPTIMISED fetch: all branches in parallel ────────────────────────────
    const fetchAndAggregateCampaignData = useCallback(async () => {
        if (!branches || branches.length === 0 || !date?.from || !firestore) return;

        const fromDate = startOfDay(date.from);
        const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

        // ── Cache check ──────────────────────────────────────────────────────
        const cacheKey = `${fromDate.toISOString()}_${toDate.toISOString()}`;
        if (cacheRef.current[cacheKey]) {
            setCampaignStats(cacheRef.current[cacheKey]);
            return;
        }

        setIsAggregating(true);

        type CampaignMapValue = ReturnType<typeof makeCampaignEntry> & { branchMap: Record<string, BranchBreakdown> };
        const campaignMap: Record<string, CampaignMapValue> = {};

        try {
            // ── Fetch ALL branches in parallel ───────────────────────────────
            await Promise.all(
                branches.map(async (branch) => {

                    // ── 5 collections fetched in parallel per branch ─────────
                    // Note: We fetch full collections and filter in memory to ensure 
                    // consistent results across all dashboards despite timezone offsets in ISO strings.
                    const [
                        contactsSnap,
                        oppsSnap,
                        apptsSnap,
                        calendarsSnap,
                        invoicesSnap,
                    ] = await Promise.all([
                        getDocs(collection(firestore, 'branches', branch.id, 'ghl_contacts')),
                        getDocs(query(collection(firestore, 'branches', branch.id, 'ghl_opportunities'), where('status', '==', 'won'))),
                        getDocs(collection(firestore, 'branches', branch.id, 'ghl_appointments')),
                        getDocs(collection(firestore, 'branches', branch.id, 'ghl_calendars')),
                        getDocs(collection(firestore, 'branches', branch.id, 'ghl_invoices')),
                    ]);

                    const allBranchContacts = contactsSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
                    const branchOpps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
                    const branchAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
                    const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                    const branchInvoices = invoicesSnap.docs.map(d => d.data() as GHLInvoice);

                    const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
                    const contactMap = new Map(allBranchContacts.map((c: any) => [c.id, c]));

                    // ── 1. Leads (Filter date in JS for accuracy) ─────────
                    allBranchContacts.forEach((contact: any) => {
                        if (!contact.dateAdded) return;
                        const d = new Date(contact.dateAdded);
                        if (d < fromDate || d > toDate) return;

                        const { campaignName, utmId, gender } = getCampaignInfo(contact);
                        const key = campaignName;

                        if (!campaignMap[key]) campaignMap[key] = makeCampaignEntry(utmId, campaignName) as CampaignMapValue;
                        if (!campaignMap[key].branchMap[branch.id]) campaignMap[key].branchMap[branch.id] = makeBranchEntry(branch);

                        campaignMap[key].leads++;
                        campaignMap[key].branchMap[branch.id].leads++;

                        if (gender === 'M') {
                            campaignMap[key].maleLeads++;
                            campaignMap[key].branchMap[branch.id].maleLeads++;
                        } else if (gender === 'F') {
                            campaignMap[key].femaleLeads++;
                            campaignMap[key].branchMap[branch.id].femaleLeads++;
                        } else {
                            campaignMap[key].otherLeads++;
                            campaignMap[key].branchMap[branch.id].otherLeads++;
                        }
                    });

                    // ── 2. Won (Filter date in JS for accuracy) ───
                    branchOpps.forEach(opp => {
                        const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
                        if (!dateToUse) return;
                        const wonDate = new Date(dateToUse);
                        if (wonDate < fromDate || wonDate > toDate) return;

                        const contact = opp.contact?.id ? contactMap.get(opp.contact.id) : null;
                        const { campaignName, utmId } = getCampaignInfo(contact);
                        const key = campaignName;

                        if (!campaignMap[key]) campaignMap[key] = makeCampaignEntry(utmId, campaignName) as CampaignMapValue;
                        if (!campaignMap[key].branchMap[branch.id]) campaignMap[key].branchMap[branch.id] = makeBranchEntry(branch);

                        campaignMap[key].won++;
                        campaignMap[key].branchMap[branch.id].won++;
                    });

                    // ── 3. Appointments (Filter date in JS for accuracy) ──
                    branchAppts.forEach(app => {
                        if (!ttCalendar || app.calendarId !== ttCalendar.id || !app.startTime) return;
                        const appDate = new Date(app.startTime);
                        if (appDate < fromDate || appDate > toDate) return;

                        const contact = app.contactId ? contactMap.get(app.contactId) : null;
                        const { campaignName, utmId } = getCampaignInfo(contact);
                        const key = campaignName;

                        if (!campaignMap[key]) campaignMap[key] = makeCampaignEntry(utmId, campaignName) as CampaignMapValue;
                        if (!campaignMap[key].branchMap[branch.id]) campaignMap[key].branchMap[branch.id] = makeBranchEntry(branch);

                        campaignMap[key].appointments++;
                        campaignMap[key].branchMap[branch.id].appointments++;
                    });

                    // ── 4. Revenue (Filter date in JS for accuracy) ───────
                    branchInvoices.forEach(inv => {
                        if (inv.status !== 'paid' && inv.status !== 'partially_paid' || !inv.createdAt) return;
                        const invDate = new Date(inv.createdAt);
                        if (invDate < fromDate || invDate > toDate) return;

                        const contactId = inv.contactDetails?.id;
                        const contact = contactId ? contactMap.get(contactId) : null;
                        const { campaignName, utmId } = getCampaignInfo(contact);
                        const key = campaignName;

                        if (!campaignMap[key]) campaignMap[key] = makeCampaignEntry(utmId, campaignName) as CampaignMapValue;
                        if (!campaignMap[key].branchMap[branch.id]) campaignMap[key].branchMap[branch.id] = makeBranchEntry(branch);

                        const amount = parseMoney(inv.total);
                        campaignMap[key].totalRevenue += amount;
                        campaignMap[key].branchMap[branch.id].revenue += amount;
                    });
                })
            );

            const finalStats: CampaignStat[] = Object.values(campaignMap).map((data) => ({
                utmId: data.utmId,
                campaignName: data.campaignName,
                totalRevenue: data.totalRevenue,
                leads: data.leads,
                maleLeads: data.maleLeads,
                femaleLeads: data.femaleLeads,
                otherLeads: data.otherLeads,
                won: data.won,
                appointments: data.appointments,
                branchBreakdown: Object.values(data.branchMap).sort((a, b) => b.leads - a.leads),
            })).sort((a, b) => b.leads - a.leads);

            cacheRef.current[cacheKey] = finalStats;
            setCampaignStats(finalStats);

        } catch (error) {
            console.error("Aggregation error:", error);
        } finally {
            setIsAggregating(false);
        }
    }, [branches, date, firestore]);

    useEffect(() => {
        if (branches && branches.length > 0 && date?.from) {
            fetchAndAggregateCampaignData();
        }
    }, [branches, date, fetchAndAggregateCampaignData]);

    const filteredStats = useMemo(() => {
        return campaignStats.filter(stat => {
            const searchLower = searchTerm.toLowerCase();
            return stat.campaignName.toLowerCase().includes(searchLower) || stat.utmId.toLowerCase().includes(searchLower);
        });
    }, [campaignStats, searchTerm]);

    const branchAggregatedStats = useMemo(() => {
        if (!branches) return [];
        const branchMap: Record<string, BranchBreakdown> = {};

        campaignStats.forEach(camp => {
            camp.branchBreakdown.forEach(b => {
                if (!branchMap[b.branchId]) {
                    branchMap[b.branchId] = { ...b };
                } else {
                    branchMap[b.branchId].leads += b.leads;
                    branchMap[b.branchId].maleLeads += b.maleLeads;
                    branchMap[b.branchId].femaleLeads += b.femaleLeads;
                    branchMap[b.branchId].otherLeads += b.otherLeads;
                    branchMap[b.branchId].won += b.won;
                    branchMap[b.branchId].appointments += b.appointments;
                    branchMap[b.branchId].revenue += b.revenue;
                }
            });
        });

        const stats = Object.values(branchMap);
        if (sortMode === 'leads') {
            return stats.sort((a, b) => b.leads - a.leads);
        } else {
            return stats.sort((a, b) => a.order - b.order);
        }
    }, [campaignStats, branches, sortMode]);

    const kpiTotals = useMemo(() => {
        return filteredStats.reduce((acc, curr) => {
            acc.totalRevenue += curr.totalRevenue;
            acc.totalLeads += curr.leads;
            acc.totalMale += curr.maleLeads;
            acc.totalFemale += curr.femaleLeads;
            acc.totalOther += curr.otherLeads;
            acc.totalWon += curr.won;
            acc.totalAppts += curr.appointments;
            return acc;
        }, { totalRevenue: 0, totalLeads: 0, totalMale: 0, totalFemale: 0, totalOther: 0, totalWon: 0, totalAppts: 0 });
    }, [filteredStats]);

    const paginatedStats = useMemo(() => {
        return filteredStats.slice(
            pagination.pageIndex * pagination.pageSize,
            (pagination.pageIndex + 1) * pagination.pageSize
        );
    }, [filteredStats, pagination]);

    const paginatedBranchStats = useMemo(() => {
        return branchAggregatedStats.slice(
            pagination.pageIndex * pagination.pageSize,
            (pagination.pageIndex + 1) * pagination.pageSize
        );
    }, [branchAggregatedStats, pagination]);

    const activeListCount = viewMode === 'all' ? filteredStats.length : branchAggregatedStats.length;
    const pageCount = Math.ceil(activeListCount / pagination.pageSize) || 1;
    const fromDateString = date?.from ? format(date.from, 'yyyy-MM-dd') : '';
    const toDateString = date?.to ? format(date.to, 'yyyy-MM-dd') : fromDateString;

    return (
        <div className="p-4 sm:p-8 space-y-8 bg-slate-50/30 min-h-screen font-body text-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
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
                        <h2 className="text-3xl font-bold tracking-tight flex items-center gap-2 text-slate-900"><Megaphone className="h-8 w-8 text-primary" />Marketing Dashboard All</h2>
                        <p className="text-muted-foreground mt-1">สรุปประสิทธิภาพแคมเปญและการตลาดของทุกสาขา</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input placeholder="ค้นหาแคมเปญ..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9 w-[250px] bg-white border-slate-200" />
                    </div>
                    <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
                </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
                <Card
                    className="border-none shadow-sm bg-white text-slate-900 cursor-pointer hover:shadow-md transition-all active:scale-[0.98]"
                    onClick={() => setIsBranchLeadsDialogOpen(true)}
                >
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-base font-bold text-slate-900 uppercase">ยอด LEADS รวม (TOTAL LEADS)</CardTitle>
                        <div className="bg-blue-100 p-2 rounded-lg"><Users className="h-4 w-4 text-blue-600" /></div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-bold text-blue-600">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin" /> : kpiTotals.totalLeads.toLocaleString()}</div>
                        <p className="text-xs text-muted-foreground mt-1">Leads ใหม่ในช่วงเวลาที่เลือก</p>
                    </CardContent>
                </Card>
                <Card
                    className="border-none shadow-sm bg-white text-slate-900 cursor-pointer hover:shadow-md transition-all active:scale-[0.98]"
                    onClick={() => setIsBranchApptsDialogOpen(true)}
                >
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-base font-bold text-slate-900 uppercase">จำนวนนัดหมาย (TOTAL APPT)</CardTitle>
                        <div className="bg-purple-100 p-2 rounded-lg"><CalendarCheck className="h-4 w-4 text-purple-600" /></div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-bold text-purple-600">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin" /> : kpiTotals.totalAppts.toLocaleString()}</div>
                        <p className="text-xs text-muted-foreground mt-1">นัดหมายจองสำเร็จ</p>
                    </CardContent>
                </Card>
                <Card
                    className="border-none shadow-sm bg-white text-slate-900 cursor-pointer hover:shadow-md transition-all active:scale-[0.98]"
                    onClick={() => setIsBranchWonDialogOpen(true)}
                >
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-base font-bold text-slate-900 uppercase">ปิดการขาย (WON)</CardTitle>
                        <div className="bg-green-100 p-2 rounded-lg"><Target className="h-4 w-4 text-green-600" /></div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-bold text-green-600">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin" /> : kpiTotals.totalWon.toLocaleString()}</div>
                        <p className="text-xs text-muted-foreground mt-1">โอกาสการขายที่สำเร็จ</p>
                    </CardContent>
                </Card>
            </div>

            <div className="space-y-6">
                <div className="flex flex-col sm:flex-row justify-between items-center gap-4 px-1">
                    <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit">
                        <button
                            onClick={() => { setViewMode('branch'); setPagination(prev => ({ ...prev, pageIndex: 0 })); }}
                            className={cn(
                                "px-8 py-2 text-sm font-bold rounded-lg transition-all",
                                viewMode === 'branch' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                            )}
                        >
                            Branch Summary
                        </button>
                        <button
                            onClick={() => { setViewMode('all'); setPagination(prev => ({ ...prev, pageIndex: 0 })); }}
                            className={cn(
                                "px-8 py-2 text-sm font-bold rounded-lg transition-all",
                                viewMode === 'all' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                            )}
                        >
                            All Campaigns
                        </button>
                    </div>

                    {viewMode === 'branch' && (
                        <div className="flex items-center gap-3">
                            <Label className="text-[10px] font-black text-slate-300 uppercase tracking-widest">Sort By:</Label>
                            <Select value={sortMode} onValueChange={(v: any) => { setSortMode(v); setPagination(prev => ({ ...prev, pageIndex: 0 })); }}>
                                <SelectTrigger className="w-[180px] h-10 bg-white border-slate-200 rounded-xl font-bold text-slate-700 focus:ring-0 shadow-sm">
                                    <SelectValue placeholder="Sort..." />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl border-none shadow-xl">
                                    <SelectItem value="leads">ตามยอด Lead</SelectItem>
                                    <SelectItem value="branch">ตามลำดับสาขา</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[13px] font-black text-slate-400 uppercase tracking-wider border-b">
                                    <TableHead className="py-4 pl-8 text-center w-[80px]">RANKING</TableHead>
                                    <TableHead className="py-4 text-left">
                                        {viewMode === 'all' ? 'UTM ID / CAMPAIGN NAME' : 'BRANCH NAME'}
                                    </TableHead>
                                    <TableHead className="text-center py-4 w-[100px]">LEADS</TableHead>
                                    <TableHead className="text-center py-4 w-[80px] text-blue-500">MEN</TableHead>
                                    <TableHead className="text-center py-4 w-[80px] text-rose-400">FEMALE</TableHead>
                                    <TableHead className="text-center py-4 w-[80px] text-slate-500">OTHER</TableHead>
                                    <TableHead className="text-center py-4 w-[100px]">APPT</TableHead>
                                    <TableHead className="text-center py-4 w-[100px] text-blue-600">WON</TableHead>
                                    <TableHead className="text-center py-4 w-[140px] text-purple-600 whitespace-nowrap">% APPT/LEAD</TableHead>
                                    <TableHead className="text-center py-4 pr-8 w-[140px] text-slate-900 whitespace-nowrap">% WON/LEAD</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isAggregating ? (
                                    <TableRow><TableCell colSpan={10} className="h-80 text-center"><Loader2 className="h-10 w-10 animate-spin mx-auto text-primary" /><p className="text-sm font-bold text-slate-400 mt-4 uppercase tracking-widest">Aggregating Data...</p></TableCell></TableRow>
                                ) : viewMode === 'all' ? (
                                    paginatedStats.map((stat, index) => {
                                        const apptPerLead = stat.leads > 0 ? (stat.appointments / stat.leads * 100) : 0;
                                        const wonPerLead = stat.leads > 0 ? (stat.won / stat.leads * 100) : 0;
                                        const rank = pagination.pageIndex * pagination.pageSize + index + 1;
                                        return (
                                            <TableRow key={`${stat.utmId}-${index}`} className="hover:bg-slate-50/30 transition-colors text-sm border-b border-slate-50 last:border-none text-slate-900">
                                                <TableCell className="py-4 pl-8 text-center font-bold">
                                                    {rank === 1 ? <Crown className="mx-auto h-5 w-5 text-amber-500" /> : <span className="text-slate-300">#{rank}</span>}
                                                </TableCell>
                                                <TableCell className="py-4 text-left">
                                                    <button onClick={() => setSelectedCampaign(stat)} className="flex flex-col text-left hover:opacity-80 transition-opacity">
                                                        <span className="text-[10px] font-black text-slate-300 uppercase mb-0.5 tracking-tighter">{stat.utmId}</span>
                                                        <span className="font-bold text-blue-600 leading-tight">{stat.campaignName}</span>
                                                    </button>
                                                </TableCell>
                                                <TableCell className="text-center py-4 font-bold text-slate-800">{stat.leads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-blue-500">{stat.maleLeads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-rose-400">{stat.femaleLeads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-slate-400">{stat.otherLeads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-slate-800">{stat.appointments.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-blue-600">{stat.won.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-rose-500">{apptPerLead.toFixed(1)}%</TableCell>
                                                <TableCell className="text-center py-4 pr-8 font-bold text-slate-900">{wonPerLead.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        )
                                    })
                                ) : (
                                    paginatedBranchStats.map((stat, index) => {
                                        const apptPerLead = stat.leads > 0 ? (stat.appointments / stat.leads * 100) : 0;
                                        const wonPerLead = stat.leads > 0 ? (stat.won / stat.leads * 100) : 0;
                                        const rank = pagination.pageIndex * pagination.pageSize + index + 1;
                                        return (
                                            <TableRow key={stat.branchId} className="hover:bg-slate-50/30 transition-colors text-sm border-b border-slate-50 last:border-none text-slate-900">
                                                <TableCell className="py-4 pl-8 text-center font-bold">
                                                    {sortMode === 'leads' && rank === 1 ? <Crown className="mx-auto h-5 w-5 text-amber-500" /> : <span className="text-slate-300">#{rank}</span>}
                                                </TableCell>
                                                <TableCell className="py-4 text-left">
                                                    <Link
                                                        href={`/marketing-dashboard?branchId=${stat.branchId}&from=${fromDateString}&to=${toDateString}`}
                                                        className="font-bold text-blue-600 hover:underline uppercase text-[11px]"
                                                    >
                                                        {stat.branchName}
                                                    </Link>
                                                </TableCell>
                                                <TableCell className="text-center py-4 font-bold text-slate-800">{stat.leads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-blue-500">{stat.maleLeads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-rose-400">{stat.femaleLeads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-slate-400">{stat.otherLeads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-slate-800">{stat.appointments.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-blue-600">{stat.won.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-4 font-bold text-rose-500">{apptPerLead.toFixed(1)}%</TableCell>
                                                <TableCell className="text-center py-4 pr-8 font-bold text-slate-900">{wonPerLead.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        )
                                    })
                                )}
                            </TableBody>
                            {!isAggregating && activeListCount > 0 && (
                                <TableFooter className="bg-slate-50/80 font-bold border-t-2">
                                    <TableRow className="hover:bg-transparent text-sm">
                                        <TableCell colSpan={2} className="pl-8 py-4 uppercase tracking-widest text-left text-slate-500 font-bold">TOTAL</TableCell>
                                        <TableCell className="text-center py-4 text-slate-900 font-bold">{kpiTotals.totalLeads.toLocaleString()}</TableCell>
                                        <TableCell className="text-center py-4 text-blue-500 font-bold">{kpiTotals.totalMale.toLocaleString()}</TableCell>
                                        <TableCell className="text-center py-4 text-rose-400 font-bold">{kpiTotals.totalFemale.toLocaleString()}</TableCell>
                                        <TableCell className="text-center py-4 text-slate-400 font-bold">{kpiTotals.totalOther.toLocaleString()}</TableCell>
                                        <TableCell className="text-center py-4 text-slate-900 font-bold">{kpiTotals.totalAppts.toLocaleString()}</TableCell>
                                        <TableCell className="text-center py-4 text-blue-600 font-bold">{kpiTotals.totalWon.toLocaleString()}</TableCell>
                                        <TableCell className="text-center py-4 text-rose-500 font-bold">{(kpiTotals.totalLeads > 0 ? (kpiTotals.totalAppts / kpiTotals.totalLeads * 100) : 0).toFixed(1)}%</TableCell>
                                        <TableCell className="text-center py-4 pr-8 font-bold text-slate-900">{(kpiTotals.totalLeads > 0 ? (kpiTotals.totalWon / kpiTotals.totalLeads * 100) : 0).toFixed(1)}%</TableCell>
                                    </TableRow>
                                </TableFooter>
                            )}
                        </Table>
                    </div>
                    {activeListCount > pagination.pageSize && (
                        <div className="flex items-center justify-between p-4 border-t bg-white">
                            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">{activeListCount} {viewMode === 'all' ? 'campaigns' : 'branches'} found</div>
                            <div className="flex items-center gap-2">
                                <div className="flex items-center gap-2">
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setPagination(p => ({ ...p, pageIndex: 0 }))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setPagination(p => ({ ...p, pageIndex: Math.max(0, p.pageIndex - 1) }))} disabled={pagination.pageIndex === 0}><ChevronLeft size={20} /></Button>
                                </div>
                                <div className="bg-slate-50 px-3 py-1 rounded-lg text-[10px] font-black text-slate-500 uppercase tracking-widest">Page {pagination.pageIndex + 1} / {pageCount}</div>
                                <div className="flex items-center gap-2">
                                    <Button variant="outline" size="icon" className="rounded-lg h-8 w-8 border-slate-100 bg-blue-50 text-blue-600 border-blue-100" onClick={() => setPagination(p => ({ ...p, pageIndex: Math.min(pageCount - 1, p.pageIndex + 1) }))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight size={20} /></Button>
                                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100" onClick={() => setPagination(p => ({ ...p, pageIndex: pageCount - 1 }))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Branch Summary Popup triggered by TOTAL LEADS card */}
            <Dialog open={isBranchLeadsDialogOpen} onOpenChange={setIsBranchLeadsDialogOpen}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body">
                    <DialogHeader className="p-10 pb-6 bg-white">
                        <div className="flex items-start justify-between">
                            <div className="flex gap-6 items-start text-left">
                                <div className="bg-blue-50 p-4 rounded-3xl text-blue-600 shadow-sm shadow-blue-100">
                                    <Users size={32} strokeWidth={2.5} />
                                </div>
                                <div className="space-y-1 text-left">
                                    <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase">สรุปผลงานรายสาขา (LEADS)</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left">ข้อมูลประสิทธิภาพการตลาดแยกตามสาขา</DialogDescription>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <Label className="text-[10px] font-black text-slate-300 uppercase tracking-widest">SORT BY:</Label>
                                <Select value={sortMode} onValueChange={(v: any) => setSortMode(v)}>
                                    <SelectTrigger className="w-[180px] h-10 bg-slate-50 border-none rounded-xl font-bold text-slate-700 focus:ring-0 shadow-sm">
                                        <SelectValue placeholder="Sort..." />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-none shadow-xl">
                                        <SelectItem value="leads">ตามยอด Lead</SelectItem>
                                        <SelectItem value="branch">ตามลำดับสาขา</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh]">
                        <div className="flex-1 overflow-auto border border-slate-50 rounded-[2rem] bg-white shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b">
                                        <TableHead className="py-6 text-center w-[80px]">RANK</TableHead>
                                        <TableHead className="py-6 pl-10 text-left">BRANCH NAME</TableHead>
                                        <TableHead className="py-6 text-center">LEADS</TableHead>
                                        <TableHead className="py-6 text-center">APPT</TableHead>
                                        <TableHead className="py-6 text-center text-blue-600">WON</TableHead>
                                        <TableHead className="py-6 text-center text-purple-600">% APPT/LEAD</TableHead>
                                        <TableHead className="py-6 pr-10 text-center text-slate-900">% WON/LEAD</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {branchAggregatedStats.map((stat, idx) => {
                                        const apptRate = stat.leads > 0 ? (stat.appointments / stat.leads * 100) : 0;
                                        const wonRate = stat.leads > 0 ? (stat.won / stat.leads * 100) : 0;
                                        return (
                                            <TableRow key={`${stat.branchId}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none">
                                                <TableCell className="py-6 text-center font-bold">
                                                    {idx === 0 ? <Crown className="mx-auto h-5 w-5 text-amber-500" /> : <span className="text-slate-300">#{idx + 1}</span>}
                                                </TableCell>
                                                <TableCell className="py-6 pl-10 text-left">
                                                    <div className="flex flex-col text-left">
                                                        <Link
                                                            href={`/marketing-dashboard?branchId=${stat.branchId}&from=${fromDateString}&to=${toDateString}`}
                                                            className="font-black text-blue-600 hover:underline text-sm uppercase"
                                                        >
                                                            {stat.branchName}
                                                        </Link>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="py-6 text-center font-black text-slate-700 text-base">{stat.leads.toLocaleString()}</TableCell>
                                                <TableCell className="py-6 text-center font-black text-slate-700 text-base">{stat.appointments.toLocaleString()}</TableCell>
                                                <TableCell className="py-6 text-center font-black text-blue-600 text-base">{stat.won.toLocaleString()}</TableCell>
                                                <TableCell className="py-6 text-center font-black text-purple-600 text-base">{apptRate.toFixed(1)}%</TableCell>
                                                <TableCell className="py-6 pr-10 text-center font-black text-slate-900 text-base">{wonRate.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Branch Summary Popup triggered by TOTAL APPT card */}
            <Dialog open={isBranchApptsDialogOpen} onOpenChange={setIsBranchApptsDialogOpen}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body">
                    <DialogHeader className="p-10 pb-6 bg-white">
                        <div className="flex items-start justify-between">
                            <div className="flex gap-6 items-start text-left">
                                <div className="bg-purple-50 p-4 rounded-2xl text-purple-600 shadow-sm shadow-purple-100 flex items-center justify-center">
                                    <CalendarCheck size={32} strokeWidth={2.5} />
                                </div>
                                <div className="space-y-1 text-left">
                                    <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase">รายการนัดหมายทั้งหมด (BOOKED)</DialogTitle>
                                    <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left">นัดหมายจองสำเร็จ</DialogDescription>
                                </div>
                            </div>
                        </div>
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh]">
                        <div className="flex-1 overflow-auto border border-slate-100 rounded-[2rem] bg-white shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-white hover:bg-white text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b">
                                        <TableHead className="py-6 pl-10 text-left uppercase">BRANCH NAME</TableHead>
                                        <TableHead className="text-right py-6 pr-10 w-[150px] uppercase">COUNT</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {[...branchAggregatedStats].sort((a, b) => b.appointments - a.appointments).map((stat, idx) => (
                                        <TableRow key={`${stat.branchId}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none">
                                            <TableCell className="py-6 pl-10 text-left">
                                                <span className="font-bold text-slate-900 uppercase text-sm">{stat.branchName}</span>
                                            </TableCell>
                                            <TableCell className="text-right py-6 pr-10 font-black text-slate-900 text-base">
                                                {stat.appointments.toLocaleString()}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                                <TableFooter className="bg-slate-50/80 font-black border-t-2 sticky bottom-0 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                                    <TableRow className="hover:bg-transparent">
                                        <TableCell className="py-8 pl-10 uppercase text-[11px] font-bold text-slate-500">TOTAL</TableCell>
                                        <TableCell className="py-8 pr-10 text-right text-slate-900 text-2xl font-black">{kpiTotals.totalAppts.toLocaleString()}</TableCell>
                                    </TableRow>
                                </TableFooter>
                            </Table>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Branch Summary Popup triggered by TOTAL WON card */}
            <Dialog open={isBranchWonDialogOpen} onOpenChange={setIsBranchWonDialogOpen}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body">
                    <DialogHeader className="p-10 pb-6 bg-white relative">
                        <div className="space-y-1 text-left">
                            <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">ปิดการขาย (WON) DETAILS</DialogTitle>
                            <DialogDescription className="text-slate-900 font-bold text-sm uppercase tracking-tight text-left text-slate-900">SELECT A BRANCH TO SEE CONTRIBUTORS.</DialogDescription>
                        </div>
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh]">
                        <div className="flex-1 overflow-auto border border-slate-100 rounded-[2rem] bg-white shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-white hover:bg-white text-[11px] font-black text-slate-400 uppercase tracking-widest border-b">
                                        <TableHead className="py-6 pl-10 text-left uppercase">BRANCH NAME</TableHead>
                                        <TableHead className="text-right py-6 pr-10 w-[150px] uppercase">VALUE</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {[...branchAggregatedStats].sort((a, b) => a.order - b.order).map((stat, idx) => (
                                        <TableRow key={`${stat.branchId}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-slate-900">
                                            <TableCell className="py-6 pl-10 text-left">
                                                <div className="flex items-center gap-4">
                                                    <Building2 size={18} className="text-slate-900" />
                                                    <span className="font-bold text-slate-900 text-sm uppercase leading-tight">
                                                        {stat.branchName}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right py-6 pr-10 font-black text-slate-900 text-base">
                                                {stat.won.toLocaleString()}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Campaign Breakdown Popup */}
            <Dialog open={!!selectedCampaign} onOpenChange={(open) => !open && setSelectedCampaign(null)}>
                <DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900">
                    <DialogHeader className="p-10 pb-6 bg-white relative">
                        <div className="flex gap-6 items-start text-left">
                            <div className="bg-blue-50 p-4 rounded-3xl text-blue-600 shadow-sm shadow-blue-100 flex items-center justify-center">
                                <Megaphone size={32} strokeWidth={2.5} />
                            </div>
                            <div className="space-y-1 text-left">
                                <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">CAMPAIGN PERFORMANCE</DialogTitle>
                                <DialogDescription className="text-blue-600 font-bold text-base">แคมเปญ: {selectedCampaign?.campaignName}</DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>
                    <div className="px-10 pb-10 flex flex-col max-h-[75vh]">
                        <div className="flex-1 overflow-auto border border-slate-100 rounded-[2rem] bg-white shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-white hover:bg-white text-[11px] font-black text-slate-400 uppercase tracking-widest border-b">
                                        <TableHead className="py-6 pl-10 text-left">BRANCH NAME</TableHead>
                                        <TableHead className="text-center py-6 w-[100px]">LEADS</TableHead>
                                        <TableHead className="text-center py-6 w-[100px]">APPT</TableHead>
                                        <TableHead className="text-center py-6 w-[100px] text-blue-600">WON</TableHead>
                                        <TableHead className="text-center py-6 w-[140px] text-purple-600 whitespace-nowrap">% APPT/LEAD</TableHead>
                                        <TableHead className="text-center py-6 pr-10 w-[140px] text-slate-900 whitespace-nowrap">% WON/LEAD</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {selectedCampaign?.branchBreakdown.map((item) => {
                                        const apptRate = item.leads > 0 ? (item.appointments / item.leads * 100) : 0;
                                        const wonRate = item.leads > 0 ? (item.won / item.leads * 100) : 0;
                                        return (
                                            <TableRow key={item.branchId} className="hover:bg-slate-50/30 transition-colors text-sm border-b border-slate-50 last:border-none text-slate-900">
                                                <TableCell className="py-6 pl-10 text-left">
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 border border-blue-100 shadow-sm text-center">
                                                            <MapPin size={16} />
                                                        </div>
                                                        <div className="flex flex-col text-left">
                                                            <Link
                                                                href={`/marketing-dashboard?branchId=${item.branchId}&from=${fromDateString}&to=${toDateString}`}
                                                                className="font-bold text-blue-600 hover:underline text-sm uppercase leading-tight"
                                                            >
                                                                {item.branchName}
                                                            </Link>
                                                            <span className="text-[10px] font-black text-slate-300 uppercase tracking-tighter mt-0.5">VIEW DASHBOARD</span>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-center py-6 font-black text-slate-700 text-base">{item.leads.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-6 font-black text-slate-700 text-base">{item.appointments.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-6 font-black text-blue-600 text-base">{item.won.toLocaleString()}</TableCell>
                                                <TableCell className="text-center py-6 font-black text-purple-600 text-base">{apptRate.toFixed(1)}%</TableCell>
                                                <TableCell className="text-center py-6 pr-10 font-black text-slate-900 text-base">{wonRate.toFixed(1)}%</TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
