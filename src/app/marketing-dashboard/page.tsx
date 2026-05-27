'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useDoc, useFirestore, useMemoFirebase, useCollection, useUser } from '@/firebase';
import { collection, doc, getDocs, orderBy, where, query } from 'firebase/firestore';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact, GHLUser } from '@/lib/types';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { 
  Megaphone, 
  Users, 
  Target, 
  CalendarCheck, 
  Loader2, 
  ArrowLeft, 
  Search, 
  ChevronRight,
  Phone,
  X,
  ChevronLeft,
  Crown,
  DollarSign,
  FileJson,
  Sparkles
} from 'lucide-react';
import { format, startOfDay, endOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from 'react-day-picker';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

const DETAIL_PAGE_SIZE = 50;

const formatBaht = (amount: number) => {
  return `฿${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

interface CampaignStat {
  utmId: string;
  name: string;
  leads: number;
  maleLeads: number;
  femaleLeads: number;
  otherLeads: number;
  appointments: number;
  won: number;
  apptRate: number;
  wonRate: number;
}

interface DetailItem {
    id: string;
    name: string;
    phone: string;
    email: string;
    dateAdded: string;
    status: string;
    assignedToName: string;
    value: number;
}

export default function MarketingDashboardPage() {
  const { user } = useUser();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const firestore = useFirestore();
  const branchId = searchParams.get('branchId');

  const [date, setDate] = useState<DateRange | undefined>(() => {
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    if (from && to) {
      try {
        const fromDate = new Date(from.replace(/-/g, '/'));
        const toDate = new Date(to.replace(/-/g, '/'));
        if (!isNaN(fromDate.getTime()) && !isNaN(toDate.getTime())) {
          return { from: fromDate, to: toDate };
        }
      } catch (e) {}
    }
    const today = new Date();
    return { from: today, to: today };
  });

  // Sync state to URL when date changes
  useEffect(() => {
    if (!date?.from || !branchId) return;
    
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
  }, [date, pathname, router, searchParams, branchId]);

  const [isAggregating, setIsAggregating] = useState(false);
  const [campaignStats, setCampaignStats] = useState<CampaignStat[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [selectedCampaign, setSelectedCampaign] = useState<string | null>(null);
  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState(false);
  const [detailLeads, setDetailLeads] = useState<DetailItem[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailPageIndex, setDetailPageIndex] = useState(0);

  const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'));
  }, [firestore, branchId, user]);
  const { data: ghlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const usersLookupMap = useMemo(() => {
    const map = new Map<string, string>();
    ghlUsers?.forEach(u => map.set(u.id, u.name));
    return map;
  }, [ghlUsers]);

  const aggregateCampaignData = useCallback(async () => {
    if (!branchId || !date?.from || !firestore) return;

    setIsAggregating(true);
    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

    try {
      const [contactsSnap, oppsSnap, apptsSnap, calendarsSnap] = await Promise.all([
        getDocs(collection(firestore, 'branches', branchId, 'ghl_contacts')),
        getDocs(collection(firestore, 'branches', branchId, 'ghl_opportunities')),
        getDocs(collection(firestore, 'branches', branchId, 'ghl_appointments')),
        getDocs(collection(firestore, 'branches', branchId, 'ghl_calendars')),
      ]);

      const allContacts = contactsSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
      const allOpps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
      const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const ttCalendar = calendars.find(c => c.name === 'T-T');

      const campMap: Record<string, { utmId: string; leads: number; maleLeads: number; femaleLeads: number; otherLeads: number; appointments: number; won: number }> = {};

      const getCampaignInfo = (contact: any) => {
        const attribution = contact?.attributions?.[0] || {};
        const name = attribution.utmCampaign || 'Other';
        const utmId = attribution.utmCampaignId || 'UTM_N/A';
        const gender = (attribution.utmMedium || '').toUpperCase();
        return { name, utmId, gender };
      };

      allContacts.forEach(c => {
        if (!c.dateAdded) return;
        const d = new Date(c.dateAdded);
        if (d >= fromDate && d <= toDate) {
          const { name, utmId, gender } = getCampaignInfo(c);
          if (!campMap[name]) campMap[name] = { utmId, leads: 0, maleLeads: 0, femaleLeads: 0, otherLeads: 0, appointments: 0, won: 0 };
          
          campMap[name].leads++;
          if (gender === 'M') campMap[name].maleLeads++;
          else if (gender === 'F') campMap[name].femaleLeads++;
          else campMap[name].otherLeads++;
        }
      });

      allOpps.forEach(opp => {
        if (opp.status !== 'won') return;
        const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
        if (!dStr) return;
        const d = new Date(dStr);
        if (d >= fromDate && d <= toDate) {
          const contactId = opp.contact?.id || (opp as any).contactId;
          const contact = allContacts.find(c => c.id === contactId);
          const { name, utmId } = getCampaignInfo(contact);
          if (!campMap[name]) campMap[name] = { utmId, leads: 0, maleLeads: 0, femaleLeads: 0, otherLeads: 0, appointments: 0, won: 0 };
          campMap[name].won++;
        }
      });

      allAppts.forEach(app => {
        if (!app.startTime || !ttCalendar || app.calendarId !== ttCalendar.id) return;
        const d = new Date(app.startTime);
        if (d >= fromDate && d <= toDate) {
          const contactId = app.contactId || app.contact?.id;
          const contact = allContacts.find(c => c.id === contactId);
          const { name, utmId } = getCampaignInfo(contact);
          if (!campMap[name]) campMap[name] = { utmId, leads: 0, maleLeads: 0, femaleLeads: 0, otherLeads: 0, appointments: 0, won: 0 };
          campMap[name].appointments++;
        }
      });

      const stats: CampaignStat[] = Object.entries(campMap).map(([name, data]) => ({
        name,
        ...data,
        apptRate: data.leads > 0 ? (data.appointments / data.leads) * 100 : 0,
        wonRate: data.leads > 0 ? (data.won / data.leads) * 100 : 0
      })).sort((a, b) => b.leads - a.leads);

      setCampaignStats(stats);
    } catch (error) {
      console.error("Aggregation error:", error);
    } finally {
      setIsAggregating(false);
    }
  }, [branchId, date, firestore]);

  useEffect(() => {
    if (branchId && date?.from) aggregateCampaignData();
  }, [branchId, date, aggregateCampaignData]);

  const kpis = useMemo(() => {
    return campaignStats.reduce((acc, curr) => {
      acc.leads += curr.leads;
      acc.appointments += curr.appointments;
      acc.won += curr.won;
      return acc;
    }, { leads: 0, appointments: 0, won: 0 });
  }, [campaignStats]);

  const filteredStats = campaignStats.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()) || s.utmId.toLowerCase().includes(searchTerm.toLowerCase()));

  const handleCampaignClick = async (campName: string) => {
    setSelectedCampaign(campName);
    setIsDetailDialogOpen(true);
    setIsDetailLoading(true);
    setDetailPageIndex(0);
    
    if (!branchId || !date?.from || !firestore) return;
    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

    try {
        const [contactsSnap, oppsSnap] = await Promise.all([
            getDocs(collection(firestore, 'branches', branchId, 'ghl_contacts')),
            getDocs(collection(firestore, 'branches', branchId, 'ghl_opportunities')),
        ]);
        
        const allContacts = contactsSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        const allOpps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
        const oppMap = new Map(allOpps.map(o => [o.contact?.id || (o as any).contactId, o]));

        const list = allContacts.filter(c => {
            const cDate = c.dateAdded ? new Date(c.dateAdded) : null;
            const cCamp = c?.attributions?.[0]?.utmCampaign || 'Other';
            return cDate && cDate >= fromDate && cDate <= toDate && cCamp === campName;
        }).map(c => {
            const opp = oppMap.get(c.id);
            return {
                id: c.id,
                name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown',
                phone: c.phone || '-',
                email: c.email || '-',
                dateAdded: c.dateAdded,
                status: opp?.status || 'new',
                assignedToName: opp?.assignedTo ? usersLookupMap.get(opp.assignedTo) || 'Unassigned' : 'Unassigned',
                value: opp?.monetaryValue || 0
            };
        });

        setDetailLeads(list.sort((a,b) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()));
    } catch (e) {
        console.error(e);
    } finally {
        setIsDetailLoading(false);
    }
  };

  const detailPageCount = Math.ceil(detailLeads.length / DETAIL_PAGE_SIZE) || 1;

  if (!branchId) return <div className="p-8 text-center text-slate-900"><Building className="mx-auto h-12 w-12 text-slate-300 mb-4" /><h2 className="text-xl font-bold">Please select a branch</h2></div>;

  return (
    <div className="p-4 sm:p-8 space-y-8 bg-slate-50/30 min-h-screen font-body text-slate-900">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left">
        <div className="flex items-center gap-4 text-left">        
          <div className="text-left">
            <h2 className="text-3xl font-black tracking-tight flex items-center gap-3 text-slate-900 uppercase">
              <Megaphone className="h-8 w-8 text-primary" />
              Marketing Dashboard
            </h2>
            <p className="text-slate-400 font-bold mt-1 uppercase text-xs tracking-widest text-left">Branch: <span className="text-slate-900">{branch?.name || 'Loading...'}</span></p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="border-none shadow-sm rounded-2xl bg-white text-slate-900">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base font-bold text-slate-900 uppercase tracking-tight text-left text-slate-900">ยอด LEADS รวม (TOTAL LEADS)</CardTitle>
            <div className="bg-blue-50 p-2 rounded-lg text-blue-600 shadow-sm"><Users size={18} strokeWidth={2.5} /></div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-blue-600 text-left">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin" /> : kpis.leads.toLocaleString()}</div>
            <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-tighter text-left">Leads ใหม่ในช่วงเวลาที่เลือก</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-2xl bg-white text-slate-900">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base font-bold text-slate-900 uppercase tracking-tight text-left text-slate-900">จำนวนนัดหมาย (TOTAL APPT)</CardTitle>
            <div className="bg-purple-50 p-2 rounded-lg text-purple-600 shadow-sm"><CalendarCheck size={18} strokeWidth={2.5} /></div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-purple-600 text-left">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin" /> : kpis.appointments.toLocaleString()}</div>
            <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-tighter text-left">นัดหมายจองสำเร็จ</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-2xl bg-white text-slate-900">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base font-bold text-slate-900 uppercase tracking-tight text-left text-slate-900">ปิดการขาย (WON)</CardTitle>
            <div className="bg-green-100 p-2 rounded-lg text-green-600 shadow-sm"><Target size={18} strokeWidth={2.5} /></div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-green-600 text-left">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin" /> : kpis.won.toLocaleString()}</div>
            <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-tighter text-left">โอกาสการขายที่สำเร็จ</p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 px-1 text-slate-900">
            <div className="text-left text-slate-900">
                <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight text-left">Campaign Performance</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-left">ประสิทธิภาพแยกตามแคมเปญโฆษณา (UTM CAMPAIGN)</p>
            </div>
            <div className="relative w-full sm:w-[350px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input 
                    placeholder="ค้นหาแคมเปญ..." 
                    value={searchTerm} 
                    onChange={(e) => setSearchTerm(e.target.value)} 
                    className="pl-9 h-11 bg-white border-slate-200 rounded-xl shadow-sm focus:ring-primary"
                />
            </div>
        </div>

        <div className="bg-white rounded-[2rem] border border-slate-200 shadow-sm overflow-hidden text-slate-900 text-center">
          <div className="overflow-x-auto text-slate-900">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[11px] font-black text-slate-400 uppercase tracking-widest border-b text-slate-900">
                  <TableHead className="py-6 pl-10 text-center w-[80px] text-slate-900">RANKING</TableHead>
                  <TableHead className="py-6 text-left text-slate-900">UTM ID / CAMPAIGN NAME</TableHead>
                  <TableHead className="text-center py-6 w-[100px] text-slate-900">LEADS</TableHead>
                  <TableHead className="text-center py-6 w-[80px] text-blue-500">MEN</TableHead>
                  <TableHead className="text-center py-6 w-[80px] text-rose-400">FEMALE</TableHead>
                  <TableHead className="text-center py-6 w-[80px] text-slate-400">OTHER</TableHead>
                  <TableHead className="text-center py-6 w-[100px] text-slate-900">APPT</TableHead>
                  <TableHead className="text-center py-6 w-[100px] text-blue-600">WON</TableHead>
                  <TableHead className="text-center py-6 w-[140px] text-rose-500">% APPT/LEAD</TableHead>
                  <TableHead className="text-center py-6 pr-10 w-[140px] text-slate-900">% WON/LEAD</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isAggregating ? (
                  <TableRow><TableCell colSpan={10} className="h-80 text-center"><Loader2 className="h-10 w-10 animate-spin mx-auto text-primary" /><p className="text-sm font-bold text-slate-400 mt-4 uppercase tracking-widest text-center">Aggregating Data...</p></TableCell></TableRow>
                ) : filteredStats.length === 0 ? (
                  <TableRow><TableCell colSpan={10} className="h-80 text-center text-slate-300 font-bold uppercase tracking-widest opacity-20 text-center"><Megaphone size={48} className="mx-auto mb-4" /><p>No campaign data found</p></TableCell></TableRow>
                ) : (
                  filteredStats.map((stat, idx) => (
                    <TableRow key={`${stat.utmId}-${idx}`} className="hover:bg-slate-50/30 transition-colors text-[13px] border-b border-slate-50 last:border-none text-slate-900">
                      <TableCell className="py-6 pl-10 text-center font-bold text-slate-900">
                        {idx === 0 ? <Crown className="mx-auto h-5 w-5 text-amber-500" /> : <span className="text-slate-300">#{idx + 1}</span>}
                      </TableCell>
                      <TableCell className="py-6 text-left">
                        <div className="flex flex-col text-left">
                          <span className="text-[10px] font-black text-slate-300 uppercase mb-0.5 tracking-tighter">{stat.utmId}</span>
                          <span className="font-bold text-blue-600 leading-tight">{stat.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center py-6 font-black text-slate-900 text-base">{stat.leads.toLocaleString()}</TableCell>
                      <TableCell className="text-center py-6 font-bold text-blue-500 text-base">{stat.maleLeads.toLocaleString()}</TableCell>
                      <TableCell className="text-center py-6 font-bold text-rose-400 text-base">{stat.femaleLeads.toLocaleString()}</TableCell>
                      <TableCell className="text-center py-6 font-bold text-slate-400 text-base">{stat.otherLeads.toLocaleString()}</TableCell>
                      <TableCell className="text-center py-6 font-bold text-slate-900 text-base">{stat.appointments.toLocaleString()}</TableCell>
                      <TableCell className="text-center py-6 font-bold text-blue-600 text-base">{stat.won.toLocaleString()}</TableCell>
                      <TableCell className="text-center py-6 font-bold text-rose-500 text-base">{stat.apptRate.toFixed(1)}%</TableCell>
                      <TableCell className="text-center py-6 pr-10 font-black text-slate-900 text-base">{stat.wonRate.toFixed(1)}%</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {!isAggregating && filteredStats.length > 0 && (
                <TableFooter className="bg-slate-50/80 font-black border-t-2 text-slate-900">
                  <TableRow className="hover:bg-transparent text-slate-900 text-center">
                    <TableCell colSpan={2} className="pl-10 py-6 uppercase tracking-widest text-left text-slate-500 font-black text-xs text-left">TOTAL CAMPAIGNS</TableCell>
                    <TableCell className="text-center py-6 text-slate-900 font-black text-xl">{kpis.leads.toLocaleString()}</TableCell>
                    <TableCell className="text-center py-6 text-blue-500 font-black text-lg">{filteredStats.reduce((s,c) => s + c.maleLeads, 0).toLocaleString()}</TableCell>
                    <TableCell className="text-center py-6 text-rose-400 font-black text-lg">{filteredStats.reduce((s,c) => s + c.femaleLeads, 0).toLocaleString()}</TableCell>
                    <TableCell className="text-center py-6 text-slate-400 font-black text-lg">{filteredStats.reduce((s,c) => s + c.otherLeads, 0).toLocaleString()}</TableCell>
                    <TableCell className="text-center py-6 text-slate-900 font-black text-xl">{kpis.appointments.toLocaleString()}</TableCell>
                    <TableCell className="text-center py-6 text-blue-600 font-black text-xl">{kpis.won.toLocaleString()}</TableCell>
                    <TableCell className="text-center py-6 text-rose-500 font-black text-lg">{(kpis.leads > 0 ? (kpis.appointments / kpis.leads * 100) : 0).toFixed(1)}%</TableCell>
                    <TableCell className="text-center py-6 pr-10 text-slate-900 font-black text-xl">{(kpis.leads > 0 ? (kpis.won / kpis.leads * 100) : 0).toFixed(1)}%</TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </div>
      </div>

      <Dialog open={isDetailDialogOpen} onOpenChange={setIsDetailDialogOpen}>
        <DialogContent className="max-w-6xl h-[85vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body">
          <DialogHeader className="p-10 pb-6 bg-white border-b text-left">
            <div className="flex items-start justify-between">
              <div className="flex gap-6 items-start text-left">
                <div className="bg-blue-50 p-4 rounded-3xl text-blue-600 shadow-sm shadow-blue-100">
                  <Megaphone size={32} strokeWidth={2.5} />
                </div>
                <div className="space-y-1 text-left">
                  <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">Campaign Details</DialogTitle>
                  <DialogDescription className="text-blue-600 font-bold text-base uppercase tracking-tight text-left">แคมเปญ: {selectedCampaign}</DialogDescription>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setIsDetailDialogOpen(false)} className="rounded-full h-10 w-10 text-slate-400 hover:bg-slate-100">
                <X size={24} />
              </Button>
            </div>
          </DialogHeader>
          
          <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-slate-900 text-center">
            {isDetailLoading ? (
              <div className="h-full flex flex-col items-center justify-center gap-4 text-center">
                <Loader2 className="h-12 w-12 animate-spin text-blue-500" />
                <p className="text-sm font-bold text-slate-400 uppercase tracking-widest text-center">Loading leads for campaign...</p>
              </div>
            ) : (
              <div className="flex flex-col h-full text-center">
                <div className="flex-1 overflow-auto border border-slate-50 rounded-[2rem] bg-white shadow-sm text-center">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b text-left text-slate-900">
                        <TableHead className="py-6 pl-10 text-left text-slate-900">Contact & Phone</TableHead>
                        <TableHead className="py-6 text-left text-slate-900">Date Added</TableHead>
                        <TableHead className="py-6 text-left text-slate-900 uppercase">ASSIGNED BY</TableHead>
                        <TableHead className="py-6 text-center text-slate-900">Status</TableHead>
                        <TableHead className="py-6 pr-10 text-right text-slate-900">Value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailLeads.length === 0 ? (
                        <TableRow><TableCell colSpan={5} className="h-60 text-center text-slate-300 font-black uppercase tracking-widest text-center">No leads found for this campaign</TableCell></TableRow>
                      ) : (
                        detailLeads.slice(detailPageIndex * DETAIL_PAGE_SIZE, (detailPageIndex + 1) * DETAIL_PAGE_SIZE).map((lead, idx) => (
                          <TableRow key={`${lead.id}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-[13px] text-slate-900">
                            <TableCell className="py-6 pl-10 text-left">
                              <div className="flex flex-col text-left text-slate-900 text-left">
                                <span className="font-bold text-slate-800 text-sm">{lead.name}</span>
                                <div className="flex items-center gap-1.5 text-slate-400 mt-1 font-medium text-xs">
                                  <Phone size={12} className="text-slate-300" />
                                  <span>{lead.phone}</span>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-6 text-left text-slate-500 font-medium font-mono text-[11px]">
                              {format(new Date(lead.dateAdded), 'dd MMM yyyy, HH:mm')}
                            </TableCell>
                            <TableCell className="py-6 text-left font-bold text-slate-700 uppercase text-xs">
                              {lead.assignedToName}
                            </TableCell>
                            <TableCell className="py-6 text-center">
                              <Badge variant={lead.status === 'won' ? 'secondary' : 'outline'} className={cn(lead.status === 'won' && "bg-green-100 text-green-700 border-green-200", "font-black text-[10px] uppercase px-3 py-1.5 rounded-full")}>
                                {lead.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-6 pr-10 text-right font-black text-slate-900 text-base">
                              {formatBaht(lead.value)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
                
                {detailLeads.length > DETAIL_PAGE_SIZE && (
                  <div className="flex items-center justify-end gap-3 mt-8 text-center">
                    <Button 
                      variant="outline" size="icon" className="rounded-xl h-11 w-11 border-slate-100 text-slate-400" 
                      onClick={() => setDetailPageIndex(prev => Math.max(0, prev - 1))} disabled={detailPageIndex === 0}
                    >
                      <ChevronLeft size={24} />
                    </Button>
                    <div className="bg-slate-50 px-6 py-2 rounded-xl text-xs font-black text-slate-500 uppercase tracking-widest text-center">
                      PAGE {detailPageIndex + 1} / {detailPageCount}
                    </div>
                    <Button 
                      variant="outline" size="icon" className="rounded-xl h-11 w-11 border-slate-100 bg-blue-50 text-blue-600 border-blue-100" 
                      onClick={() => setDetailPageIndex(prev => Math.min(detailPageCount - 1, prev + 1))} disabled={detailPageIndex >= detailPageCount - 1}
                    >
                      <ChevronRight size={24} />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
