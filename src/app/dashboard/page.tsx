'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { useDoc, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { collection, doc, query, getDocs, writeBatch, where, setDoc, orderBy, limit } from 'firebase/firestore';
import type { Branch, GHLInvoice, GHLContact, GhlOpportunity, GHLCalendar, GHLAppointment, DailySummary, CompanySummaryStats, GHLUser } from '@/lib/types';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { OverviewChart } from '@/components/dashboard/overview-chart';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Calendar as CalendarIcon, Loader2, DollarSign, Users, Target, Sparkles, UserCheck, Dumbbell, RefreshCw, Check, X, ChevronLeft, ChevronRight, ArrowLeft, History, Briefcase, UserX, BarChart3, ChevronsLeft, ChevronsRight, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format, startOfDay, endOfDay, subDays, startOfWeek, endOfWeek, subWeeks, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { cn } from '@/lib/utils';
import { summarizeInvoices, type SummarizeInvoicesInput } from '@/ai/flows/summarize-invoices';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";


const formatCurrencyNoDecimal = (amount: number) => {
    const parsedAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
    return `฿${parsedAmount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

const formatCurrency = (amount: number, currency: string = 'THB') => {
    const symbol = currency === 'THB' ? '฿' : currency;
    const parsedAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;

    if (parsedAmount >= 1_000_000) {
        return `${symbol}${(parsedAmount / 1_000_000).toFixed(2)}M`;
    }
    return `${symbol}${parsedAmount.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
}

const getInitials = (name: string = ''): string => {
    if (!name || name === 'Unknown') return '??';
    return name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
};

export default function DashboardPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const firestore = useFirestore();
  const { toast } = useToast();
  const branchId = searchParams.get('branchId');
  const fromParam = searchParams.get('from');

  const [date, setDate] = useState<DateRange | undefined>(() => {
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    if (from && to) {
        return { from: new Date(from.replace(/-/g, '/')), to: new Date(to.replace(/-/g, '/')) };
    }
    return { from: new Date(), to: new Date() };
  });
  
  useEffect(() => {
    const from = searchParams.get('from');
    const to = searchParams.get('to');
     if (from && to) {
        const fromDate = new Date(from.replace(/-/g, '/'));
        const toDate = new Date(to.replace(/-/g, '/'));
        setDate({ from: fromDate, to: toDate });
    }
  }, [searchParams])

  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [summaryResult, setSummaryResult] = useState<any[] | null>(null);
  const [summaryDateRange, setSummaryDateRange] = useState<{start: Date, end: Date} | null>(null);

  const [isRevenueDialogOpen, setIsRevenueDialogOpen] = useState(false);
  const [revenueForDialog, setRevenueForDialog] = useState<any[]>([]);
  const [isLoadingRevenueForDialog, setIsLoadingRevenueForDialog] = useState(false);

  const [isLeadsDialogOpen, setIsLeadsDialogOpen] = useState(false);
  const [leadsForDialog, setLeadsForDialog] = useState<any[]>([]);
  const [isLoadingLeadsForDialog, setIsLoadingLeadsForDialog] = useState(false);
  const [leadsPipelineFilter, setLeadsPipelineFilter] = useState('all');
  const [leadsStageFilter, setLeadsStageFilter] = useState('all');
  const [leadsStatusFilter, setLeadsStatusFilter] = useState('all');
  const [leadsAssignedToFilter, setLeadsAssignedToFilter] = useState('all');
  const [leadsPagination, setLeadsPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [allPipelines, setAllPipelines] = useState<any[]>([]);
  const [showStageSummary, setShowStageSummary] = useState(false);


  const [isAppointmentsDialogOpen, setIsAppointmentsDialogOpen] = useState(false);
  const [appointmentsForDialog, setAppointmentsForDialog] = useState<any[]>([]);
  const [isLoadingAppointmentsForDialog, setIsLoadingAppointmentsForDialog] = useState(false);

  const [isShowDialogOpen, setIsShowDialogOpen] = useState(false);
  const [showForDialog, setShowForDialog] = useState<any[]>([]);
  const [isLoadingShowForDialog, setIsLoadingShowForDialog] = useState(false);
  
  const [isNoShowDialogOpen, setIsNoShowDialogOpen] = useState(false);
  const [noShowForDialog, setNoShowForDialog] = useState<any[]>([]);
  const [isLoadingNoShowForDialog, setIsLoadingNoShowForDialog] = useState(false);

  const [isWonDialogOpen, setIsWonDialogOpen] = useState(false);
  const [wonForDialog, setWonForDialog] = useState<any[]>([]);
  const [isLoadingWonForDialog, setIsLoadingWonForDialog] = useState(false);
  
  const [isTrainingDialogOpen, setIsTrainingDialogOpen] = useState(false);
  const [trainingForDialog, setTrainingForDialog] = useState<any[]>([]);
  const [isLoadingTrainingForDialog, setIsLoadingTrainingForDialog] = useState(false);

  const branchesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
  }, [firestore]);
  const { data: allBranches, isLoading: isLoadingAllBranches } = useCollection<Branch>(branchesQuery);

  const summariesQuery = useMemoFirebase(() => {
    if (!firestore || !date?.from) return null;
    const from = startOfDay(date.from);
    const to = date.to ? endOfDay(date.to) : endOfDay(date.from);
    const startDateString = format(from, 'yyyy-MM-dd');
    const endDateString = format(to, 'yyyy-MM-dd');
    return query(
        collection(firestore, 'dailySummaries'),
        where('date', '>=', startDateString),
        where('date', '<=', endDateString)
    );
  }, [firestore, date]);
  const { data: dailySummaries, isLoading: isLoadingSummaries } = useCollection<DailySummary>(summariesQuery);
  
  const branchQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return doc(firestore, 'branches', branchId);
  }, [firestore, branchId]);
  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
  }, [firestore, branchId]);
  const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const ghlUsersMap = useMemo(() => {
    if (!ghlUsers) return new Map<string, string>();
    return new Map(ghlUsers.map(user => [user.id, user.name]));
  }, [ghlUsers]);

  const { aggregatedStats, chartData } = useMemo(() => {
    const stats = {
        totalRevenue: 0, paidInvoicesCount: 0, totalLeads: 0, totalAppointments: 0,
        totalShow: 0, totalNoShow: 0, totalWon: 0, totalTraining: 0,
      };

      const revenueByDay: { [key: string]: number } = {};
      if (!dailySummaries || !branchId || !date?.from) return { aggregatedStats: stats, chartData: [] };

      const from = date.from;
      const to = date.to || from;

      for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
        const dayStr = format(d, 'yyyy-MM-dd');
        revenueByDay[dayStr] = 0;
      }

      dailySummaries.forEach(summary => {
        const branchStat = summary.branchStats.find(bs => bs.id === branchId);
        if (branchStat) {
          stats.totalRevenue += branchStat.totalRevenue || 0;
          stats.paidInvoicesCount += branchStat.paidInvoicesCount || 0;
          stats.totalLeads += branchStat.leads || 0;
          stats.totalAppointments += branchStat.appointments || 0;
          stats.totalShow += branchStat.show || 0;
          stats.totalNoShow += branchStat.noShow || 0;
          stats.totalWon += branchStat.won || 0;
          stats.totalTraining += branchStat.training || 0;
          revenueByDay[summary.date] = (revenueByDay[summary.date] || 0) + (branchStat.totalRevenue || 0);
        }
      });
      
      const chart = Object.keys(revenueByDay)
        .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
        .map(dayStr => ({
          name: format(new Date(dayStr.replace(/-/g, '/')), 'dd MMM'),
          total: revenueByDay[dayStr],
        }));

      return { aggregatedStats: stats, chartData: chart };

  }, [dailySummaries, branchId, date]);


  const handleRevenueCardClick = async () => {
    if (!firestore || !branchId || !date?.from) return;
    setIsRevenueDialogOpen(true);
    setIsLoadingRevenueForDialog(true);
    setRevenueForDialog([]);

    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

    try {
        const invoicesRef = collection(firestore, 'branches', branchId, 'ghl_invoices');
        const invoicesSnap = await getDocs(invoicesRef);
        const paidInvoices = invoicesSnap.docs
            .map(d => d.data() as GHLInvoice)
            .filter(inv => {
                const isPaid = inv.status === 'paid' || inv.status === 'partially_paid';
                if (!isPaid || !inv.createdAt) return false;
                const invoiceDate = new Date(inv.createdAt);
                return invoiceDate >= fromDate && invoiceDate <= toDate;
            });
        setRevenueForDialog(paidInvoices.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error fetching paid invoices', description: error.message });
    } finally {
        setIsLoadingRevenueForDialog(false);
    }
  };

  const handleLeadsCardClick = async () => {
    if (!firestore || !branch || !date?.from) return;
    setIsLeadsDialogOpen(true);
    setIsLoadingLeadsForDialog(true);
    setLeadsForDialog([]);
    setAllPipelines([]); // Reset
    
    // Reset filters
    setLeadsPipelineFilter('all');
    setLeadsStageFilter('all');
    setLeadsStatusFilter('all');
    setLeadsAssignedToFilter('all');
    setLeadsPagination({ pageIndex: 0, pageSize: 10 });

    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
    let leadsWithStatus: any[] = [];
    let fetchedPipelines: any[] = [];

    try {
        const v2Key = branch.opportunitiesV2ApiKey;
        const locId = branch.opportunitiesLocationId;

        if (v2Key && locId) {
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
                fetchedPipelines = data.pipelines || [];
                setAllPipelines(fetchedPipelines); // Store pipelines
            } else {
                console.warn(`Failed to fetch V2 pipelines for ${branch.name}: ${response.status}`);
            }
        }

        const pipelinesMap = new Map(fetchedPipelines.map(p => [p.id, p]));
        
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
            const assignedToName = opportunity?.assignedTo ? ghlUsersMap.get(opportunity.assignedTo) : undefined;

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
        leadsWithStatus.push(...leadsForBranch);
        
        setLeadsForDialog(leadsWithStatus.sort((a, b) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()));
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
  
  const handleAppointmentsCardClick = async () => {
    if (!firestore || !branchId || !date?.from) return;
    setIsAppointmentsDialogOpen(true);
    setIsLoadingAppointmentsForDialog(true);
    setAppointmentsForDialog([]);

    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);

    try {
        const calendarsRef = collection(firestore, 'branches', branchId, 'ghl_calendars');
        const appointmentsRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
        const contactsRef = collection(firestore, 'branches', branchId, 'ghl_contacts');

        const calendarsSnap = await getDocs(calendarsRef);
        const appointmentsSnap = await getDocs(appointmentsRef);
        const contactsSnap = await getDocs(contactsRef);

        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const ttCalendar = calendars.find(cal => cal.name === "T-T");
        if (!ttCalendar) {
            setIsLoadingAppointmentsForDialog(false);
            return;
        }

        const contactMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));
        
        const branchAppts = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
            .filter(app => app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
            .map(app => {
                const contact = contactMap.get(app.contactId || '');
                return { 
                    id: app.id,
                    name: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown',
                    phone: contact?.phone || app.contact?.phone || '-',
                    startTime: app.startTime,
                    status: app.appointmentStatus || app.status || 'Unknown'
                };
            });

        setAppointmentsForDialog(branchAppts.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error fetching appointments', description: error.message });
    } finally {
        setIsLoadingAppointmentsForDialog(false);
    }
  }

  const handleShowCardClick = async () => {
    if (!firestore || !branchId || !date?.from) return;
    setIsShowDialogOpen(true);
    setIsLoadingShowForDialog(true);
    setShowForDialog([]);
    
    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
    try {
        const calendarsRef = collection(firestore, 'branches', branchId, 'ghl_calendars');
        const appointmentsRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
        const contactsRef = collection(firestore, 'branches', branchId, 'ghl_contacts');

        const calendarsSnap = await getDocs(calendarsRef);
        const appointmentsSnap = await getDocs(appointmentsRef);
        const contactsSnap = await getDocs(contactsRef);

        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const ttCalendar = calendars.find(cal => cal.name === "T-T");
        if (!ttCalendar) {
             setIsLoadingShowForDialog(false);
             return;
        }
        
        const contactMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));

        // ✅ FIXED: รวม 'showed' เพิ่มจาก 'confirmed'
        const confirmedApps = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
            .filter(app =>
                app.calendarId === ttCalendar.id &&
                ['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase()) &&
                app.startTime &&
                new Date(app.startTime) >= fromDate &&
                new Date(app.startTime) <= toDate
            ).map(app => {
                const contact = contactMap.get(app.contactId || '');
                return { ...app, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
            });

        setShowForDialog(confirmedApps.sort((a,b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error fetching confirmed appointments', description: error.message });
    } finally {
        setIsLoadingShowForDialog(false);
    }
  }

  const handleNoShowCardClick = async () => {
    if (!firestore || !branchId || !date?.from) return;
    setIsNoShowDialogOpen(true);
    setIsLoadingNoShowForDialog(true);
    setNoShowForDialog([]);

    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
    try {
        const calendarsRef = collection(firestore, 'branches', branchId, 'ghl_calendars');
        const appointmentsRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
        const contactsRef = collection(firestore, 'branches', branchId, 'ghl_contacts');

        const calendarsSnap = await getDocs(calendarsRef);
        const appointmentsSnap = await getDocs(appointmentsRef);
        const contactsSnap = await getDocs(contactsRef);

        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const ttCalendar = calendars.find(cal => cal.name === "T-T");
        if (!ttCalendar) {
            setIsLoadingNoShowForDialog(false);
            return;
        }

        const contactMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));

        const noShowApps = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
            .filter(app =>
                app.calendarId === ttCalendar.id &&
                (app.appointmentStatus || app.status || '').toLowerCase() === 'noshow' &&
                app.startTime &&
                new Date(app.startTime) >= fromDate &&
                new Date(app.startTime) <= toDate
            ).map(app => {
                const contact = contactMap.get(app.contactId || '');
                return { ...app, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
            });
        
        setNoShowForDialog(noShowApps.sort((a,b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error fetching No Show appointments', description: error.message });
    } finally {
        setIsLoadingNoShowForDialog(false);
    }
  }

  const handleWonCardClick = async () => {
    if (!firestore || !branchId || !date?.from) return;
    setIsWonDialogOpen(true);
    setIsLoadingWonForDialog(true);
    setWonForDialog([]);
    setPopupPagination({ pageIndex: 0, pageSize: 50 });

    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

    try {
        const [oppsSnap, contactsSnap] = await Promise.all([
            getDocs(collection(firestore, 'branches', branchId, 'ghl_opportunities')),
            getDocs(collection(firestore, 'branches', branchId, 'ghl_contacts'))
        ]);

        const contactMap = new Map(contactsSnap.docs.map(d => [d.id, d.data() as GHLContact]));

        const branchWon = oppsSnap.docs.map(doc => doc.data() as GhlOpportunity)
            .filter(opp => {
                const d = opp.lastStatusChangeAt || opp.createdAt;
                return opp.status === 'won' && d && new Date(d) >= fromDate && new Date(d) <= toDate;
            })
            .map(opp => {
                const contact = opp.contact?.id ? contactMap.get(opp.contact.id) : null;
                return {
                    id: opp.id,
                    name: contact ? `${contact.firstName || ''} ${contact.lastName || ''}`.trim() : (opp.contact?.name || 'Unknown'),
                    value: opp.monetaryValue || 0,
                    date: opp.lastStatusChangeAt || opp.createdAt
                };
            });
        setWonForDialog(branchWon.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error fetching Won opportunities', description: error.message });
    } finally {
        setIsLoadingWonForDialog(false);
    }
  }

  const handleTrainingCardClick = async () => {
    if (!firestore || !branchId || !date?.from) return;
    setIsTrainingDialogOpen(true);
    setIsLoadingTrainingForDialog(true);
    setTrainingForDialog([]);
    
    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(date.from);
    
    try {
        const calendarsRef = collection(firestore, 'branches', branchId, 'ghl_calendars');
        const appointmentsRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
        const contactsRef = collection(firestore, 'branches', branchId, 'ghl_contacts');

        const calendarsSnap = await getDocs(calendarsRef);
        const appointmentsSnap = await getDocs(appointmentsRef);
        const contactsSnap = await getDocs(contactsRef);

        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const trainingCalendar = calendars.find(cal => cal.name === "Regular Training");
        if (!trainingCalendar) {
            setIsLoadingTrainingForDialog(false);
            return;
        }

        const contactMap = new Map(contactsSnap.docs.map(doc => [doc.id, doc.data() as GHLContact]));
        
        const trainingApps = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment)
            .filter(app =>
                app.calendarId === trainingCalendar.id &&
                (app.appointmentStatus || app.status || '').toLowerCase() === 'confirmed' &&
                app.startTime &&
                new Date(app.startTime) >= fromDate &&
                new Date(app.startTime) <= toDate
            ).map(app => {
                const contact = contactMap.get(app.contactId || '');
                return { ...app, contactName: contact ? `${contact.firstName} ${contact.lastName}` : app.contact?.name || 'Unknown' };
            });

        setTrainingForDialog(trainingApps.sort((a,b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error fetching Training appointments', description: error.message });
    } finally {
        setIsLoadingTrainingForDialog(false);
    }
  }

  const getOpportunityStatusBadge = (status: string) => {
    const s = status?.toLowerCase();
    switch (s) {
        case 'won': return <Badge variant="secondary" className="bg-green-100 text-green-700 border-green-200">{s}</Badge>;
        case 'open': return <Badge variant="secondary" className="bg-blue-100 text-blue-700 border-blue-200">{s}</Badge>;
        case 'lost': case 'abandoned': return <Badge variant="destructive" className="bg-red-100 text-red-700 border-red-200">{s}</Badge>;
        default: return <Badge variant="outline">{s || 'no opportunity'}</Badge>;
    }
  };

  const getAppointmentStatusBadge = (status: string) => {
    const s = status?.toLowerCase();
    switch (s) {
        case 'confirmed': case 'showed': return <Badge variant="secondary" className="bg-green-100 text-green-700 border-green-200">{s}</Badge>;
        case 'new': case 'scheduled': return <Badge variant="secondary" className="bg-blue-100 text-blue-700 border-blue-200">{s}</Badge>;
        case 'cancelled': case 'invalid': case 'noshow': return <Badge variant="destructive" className="bg-red-100 text-red-700 border-red-200">{s}</Badge>;
        default: return <Badge variant="outline">{s || 'Unknown'}</Badge>;
    }
  };

  // --- AI Summary ---
    const handleGenerateSummary = async () => {
        if (!firestore || !branchId || !date?.from) {
            toast({ variant: 'destructive', title: 'Please select a date range with available data.' });
            return;
        }

        setIsSummarizing(true);
        setSummaryResult(null);
        setSummaryDateRange(null);
        try {
            const invoicesRef = collection(firestore, 'branches', branchId, 'ghl_invoices');
            const invoicesSnap = await getDocs(invoicesRef);
            const allInvoices = invoicesSnap.docs.map(d => d.data() as GHLInvoice);
            
            const fromDate = date.from;
            const toDate = date.to || fromDate;
            
            const relevantInvoices = allInvoices.filter(inv => {
                if (inv.status !== 'paid') return false;
                if (!inv.createdAt) return false;
                const invDate = new Date(inv.createdAt);
                return invDate >= startOfDay(fromDate) && invDate <= endOfDay(toDate);
            });

            if (relevantInvoices.length === 0) {
                toast({ title: 'No paid invoices found in the selected date range.'});
                setIsSummarizing(false);
                return;
            }
            const invoicesForAI: SummarizeInvoicesInput = {
                invoices: relevantInvoices.map(inv => ({
                termsNotes: inv.termsNotes || '',
                total: typeof inv.total === 'number' ? inv.total : 0,
                }))
            };
            const result = await summarizeInvoices(invoicesForAI);
            result.summary.sort((a, b) => b.totalAmount - a.totalAmount);
            setSummaryResult(result.summary);
            setSummaryDateRange({ start: date.from, end: date.to ?? date.from });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'AI Summary Failed', description: error.message || 'Could not generate summary.' });
        } finally {
            setIsSummarizing(false);
        }
    };

    const calculateAndSaveSummaryForDate = async (targetDate: Date) => {
        if (!allBranches || !firestore) throw new Error("Branches or Firestore not available");

        const branchStatsPromises = allBranches.map(async (b) => {
            const fromDate = startOfDay(targetDate);
            const toDate = endOfDay(targetDate);

            const [invoicesSnap, contactsSnap, opportunitiesSnap, calendarsSnap, appointmentsSnap] = await Promise.all([
                getDocs(collection(firestore, 'branches', b.id, 'ghl_invoices')),
                getDocs(collection(firestore, 'branches', b.id, 'ghl_contacts')),
                getDocs(collection(firestore, 'branches', b.id, 'ghl_opportunities')), 
                getDocs(collection(firestore, 'branches', b.id, 'ghl_calendars')),
                getDocs(collection(firestore, 'branches', b.id, 'ghl_appointments')),
            ]);
            
            const invoices = invoicesSnap.docs.map(doc => doc.data() as GHLInvoice).filter(item => item.createdAt && new Date(item.createdAt) >= fromDate && new Date(item.createdAt) <= toDate);
            const contacts = contactsSnap.docs.map(doc => doc.data() as GHLContact).filter(item => item.dateAdded && new Date(item.dateAdded) >= fromDate && new Date(item.dateAdded) <= toDate);
            const appointments = appointmentsSnap.docs.map(doc => doc.data() as GHLAppointment).filter(item => item.startTime && new Date(item.startTime) >= fromDate && new Date(item.startTime) <= toDate);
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

            // ✅ FIXED: รวม 'showed' เพิ่มจาก 'confirmed' ในการคำนวณ summary
            const confirmedAppointments = ttAppointments.filter(app =>
                ['confirmed', 'showed'].includes((app.appointmentStatus || app.status)?.toLowerCase() ?? '')
            );
            const noShowAppointments = ttAppointments.filter(app => (app.appointmentStatus || app.status)?.toLowerCase() === 'noshow');

            const trainingAppointments = trainingCalendar ? appointments.filter(app => app.calendarId === trainingCalendar.id && (app.appointmentStatus || app.status)?.toLowerCase() === 'confirmed') : [];
            const allTrainingAppointmentsForBranch = trainingCalendar ? appointments.filter(app => app.calendarId === trainingCalendar.id) : [];

            const wonOpportunities = Array.from(contactToLatestOppMap.values()).filter(opp => {
                if (opp.status !== 'won') return false;
                const dateToUse = opp.lastStatusChangeAt || opp.createdAt;
                if (!dateToUse) return false;
                const wonDate = new Date(dateToUse);
                return !isNaN(wonDate.getTime()) && wonDate >= fromDate && wonDate <= toDate;
            }).length;

            return {
                id: b.id, name: b.name, totalRevenue, paidInvoicesCount: paidInvoices.length, leads: contacts.length,
                appointments: ttAppointments.length, show: confirmedAppointments.length, noShow: noShowAppointments.length, won: wonOpportunities,
                training: trainingAppointments.length, totalTrainingAppointments: allTrainingAppointmentsForBranch.length,
            };
        });

        const dailyBranchStats = await Promise.all(branchStatsPromises);

        const dailyCompanySummary: CompanySummaryStats = dailyBranchStats.reduce((acc, stat) => {
            acc.totalRevenue += stat.totalRevenue; acc.totalPaidInvoices += stat.paidInvoicesCount; acc.totalLeads += stat.leads;
            acc.totalAppointments += stat.appointments; acc.totalShow += stat.show; acc.totalNoShow += stat.noShow; acc.totalWon += stat.won; acc.totalTraining += stat.training;
            acc.totalTrainingAppointments += stat.totalTrainingAppointments;
            return acc;
        }, { totalRevenue: 0, totalPaidInvoices: 0, totalLeads: 0, totalAppointments: 0, totalShow: 0, totalNoShow: 0, totalCancelled: 0, totalWon: 0, totalTraining: 0, totalTrainingAppointments: 0 });

        const summaryDocId = format(targetDate, 'yyyy-MM-dd');
        const dailySummaryDoc: DailySummary = {
            id: summaryDocId,
            date: summaryDocId,
            summary: dailyCompanySummary,
            branchStats: dailyBranchStats
        };

        const docRef = doc(firestore, 'dailySummaries', summaryDocId);
        await setDoc(docRef, dailySummaryDoc);
      };

    const handleBranchBackfill = async () => {
        if (!firestore || !allBranches) {
            toast({ variant: 'destructive', title: 'Cannot backfill', description: 'Firestore or branches not available.' });
            return;
        }

        setIsBackfilling(true);
        toast({ title: 'Starting data backfill...', description: 'Checking for missing days since 2024 and refreshing Today +/- 7 days.' });
    
        try {
            const today = startOfDay(new Date());
            const startDate = new Date(2024, 0, 1);
            const backfillEndDate = new Date(today);
            backfillEndDate.setDate(today.getDate() + 7);

            const forcedRefreshStart = subDays(today, 7);
            const forcedRefreshEnd = new Date(today);
            forcedRefreshEnd.setDate(today.getDate() + 7);

            // Fetch existing summaries to find gaps
            const existingSummariesSnap = await getDocs(collection(firestore, 'dailySummaries'));
            const existingSummaryIds = new Set(existingSummariesSnap.docs.map(d => d.id));

            const processingQueue: Date[] = [];

            for (let d = new Date(startDate); d <= backfillEndDate; d.setDate(d.getDate() + 1)) {
                const currentDate = new Date(d);
                const dateId = format(currentDate, 'yyyy-MM-dd');
                
                const isMissing = !existingSummaryIds.has(dateId);
                const isForcedRange = currentDate >= forcedRefreshStart && currentDate <= forcedRefreshEnd;

                if (isMissing || isForcedRange) {
                    processingQueue.push(currentDate);
                }
            }

            if (processingQueue.length === 0) {
                 toast({ title: 'Data is complete', description: 'No missing or near-term days to process.' });
                 setIsBackfilling(false);
                 return;
            }

            toast({ title: `Processing ${processingQueue.length} days...`, description: 'This will update your dashboard with latest GHL data.' });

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
    
    // Filtering Logic for Leads Dialog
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
            : allPipelines.filter(p => p.name === leadsPipelineFilter);
        
        relevantPipelines.forEach(p => {
            p.stages?.forEach((s: any) => {
                if (s.name) stageNames.add(s.name);
            });
        });
        return Array.from(stageNames).sort();
    }, [leadsPipelineFilter, allPipelines]);
    
    const filteredLeads = useMemo(() => {
        return leadsForDialog.filter(lead => {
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

            return matchesPipeline && matchesStage && matchesStatus && matchesAssignedTo;
        });
    }, [leadsForDialog, leadsPipelineFilter, leadsStageFilter, leadsStatusFilter, leadsAssignedToFilter, allPipelines]);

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

    const [popupPagination, setPopupPagination] = useState({ pageIndex: 0, pageSize: 50 });


  const dashboardTitle = isBranchLoading ? 'Loading Dashboard...' : branch ? `Dashboard: ${branch.name}` : 'Dashboard';
  const isLoading = isBranchLoading || isLoadingSummaries || isLoadingGhlUsers;

  return (
    <div className="flex-1 space-y-4 p-4 sm:p-8 pt-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4 text-slate-900">
            {fromParam && (
                 <Button variant="outline" onClick={() => router.push(`/dashboard-all?branchId=${branchId}&from=${fromParam}&to=${searchParams.get('to')}`)}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Daily Summary
                </Button>
            )}
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">{dashboardTitle}</h2>
        </div>
        <div className="flex items-center space-x-2 text-slate-900">
            <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            <Button onClick={handleGenerateSummary} disabled={isSummarizing || !date?.from || !branchId}>
                {isSummarizing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                <Sparkles className="w-4 h-4 mr-2" />
                Summarize Sales
            </Button>
             <Button onClick={handleBranchBackfill} disabled={isBackfilling || isLoading || !branchId}>
                {isBackfilling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <History className="mr-2 h-4 w-4" />}
                Backfill Data
            </Button>
        </div>
      </div>
      
      {isLoading ? (
        <div className="flex h-24 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Dialog open={isRevenueDialogOpen} onOpenChange={setIsRevenueDialogOpen}><DialogTrigger asChild><Card onClick={handleRevenueCardClick} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-base font-bold text-slate-900 uppercase">ยอดรายได้รวม (Total Revenue)</CardTitle><CardDescription>จาก {aggregatedStats.paidInvoicesCount} invoices ที่ชำระแล้ว</CardDescription></div><div className="bg-green-100 p-3 rounded-full"><DollarSign className="h-6 w-6 text-green-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-green-600">{formatCurrencyNoDecimal(aggregatedStats.totalRevenue)}</p><p className="text-xs text-muted-foreground">รายได้ที่คำนวณจากใบแจ้งหนี้ที่ชำระเงินแล้วในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>Paid Invoices ({date?.from ? format(date.from, 'dd MMM') : ''} - {date?.to ? format(date.to, 'dd MMM') : ''})</DialogTitle></DialogHeader>{isLoadingRevenueForDialog ? (<div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div>) : (<div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Customer</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader><TableBody>{revenueForDialog.length === 0 ? (<TableRow><TableCell colSpan={4} className="text-center h-24">No paid invoices found.</TableCell></TableRow>) : (revenueForDialog.map((inv, index) => (<TableRow key={`${inv.id}-${index}`}><TableCell>{inv.invoiceNumber}</TableCell><TableCell>{inv.contactDetails?.name || 'N/A'}</TableCell><TableCell>{format(new Date(inv.createdAt), 'dd MMM yyyy')}</TableCell><TableCell className="text-right">{formatCurrencyNoDecimal(inv.total)}</TableCell></TableRow>)))}</TableBody></Table></div>)}</DialogContent></Dialog>
            
            <Dialog open={isLeadsDialogOpen} onOpenChange={(isOpen) => { setIsLeadsDialogOpen(isOpen); if (!isOpen) { setShowStageSummary(false); } }}>
                <DialogTrigger asChild>
                    <Card onClick={handleLeadsCardClick} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-base font-bold text-slate-900 uppercase">ยอด LEADS รวม (TOTAL LEADS)</CardTitle><CardDescription>Leads ใหม่ในช่วงเวลาที่เลือก</CardDescription></div><div className="bg-blue-100 p-3 rounded-full"><Users className="h-6 w-6 text-blue-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-blue-600">{aggregatedStats.totalLeads.toLocaleString()}</p><p className="text-xs text-muted-foreground">จำนวนผู้ติดต่อทั้งหมดที่เพิ่มเข้ามาใหม่</p></CardContent></Card>
                </DialogTrigger>
                <DialogContent className="max-w-7xl">
                    <DialogHeader>
                        <div className="flex justify-between items-center text-slate-900">
                            <div>
                                <DialogTitle>Leads ({date?.from ? format(date.from, 'dd MMM') : ''} - {date?.to ? format(date.to, 'dd MMM') : ''})</DialogTitle>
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
                                        <Select value={leadsPipelineFilter} onValueChange={(value) => { setLeadsPipelineFilter(value); setLeadsStageFilter('all'); }}>
                                            <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Filter by pipeline..." /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="all">All Pipelines</SelectItem>
                                                {uniquePipelineNamesForFilter.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                        <Select value={leadsStageFilter} onValueChange={setLeadsStageFilter} disabled={leadsPipelineFilter === 'all'}>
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
                                                {ghlUsers?.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="max-h-[60vh] overflow-y-auto border rounded-md mt-4">
                                        <Table>
                                            <TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Date Added</TableHead><TableHead>Assigned To</TableHead><TableHead>Opportunity Status</TableHead><TableHead>Pipeline</TableHead><TableHead>Opportunity Stage</TableHead></TableRow></TableHeader>
                                            <TableBody>
                                                {paginatedLeads.length === 0 ? (
                                                    <TableRow><TableCell colSpan={6} className="text-center h-24">No leads match the current filters.</TableCell></TableRow>
                                                ) : (
                                                    paginatedLeads.map((lead) => (
                                                        <TableRow key={`${lead.id}-${lead.branchId}`}>
                                                            <TableCell>{lead.firstName} {lead.lastName}</TableCell>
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
                                    <div className="flex items-center justify-between p-2 text-slate-900">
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

            <Dialog open={isAppointmentsDialogOpen} onOpenChange={setIsAppointmentsDialogOpen}><DialogTrigger asChild><Card onClick={handleAppointmentsCardClick} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 text-slate-900"><div><CardTitle className="text-base font-bold text-slate-900 uppercase">จำนวนนัดหมาย (TOTAL APPT)</CardTitle><CardDescription>นัดหมายจากปฏิทิน "T-T"</CardDescription></div><div className="bg-purple-100 p-3 rounded-full"><CalendarIcon className="h-6 w-6 text-purple-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-purple-600">{aggregatedStats.totalAppointments.toLocaleString()}</p><p className="text-xs text-muted-foreground">จำนวนนัดหมายในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900"><DialogHeader className="p-10 pb-6 bg-white relative text-left text-slate-900"><div className="flex gap-6 items-start text-left text-slate-900"><div className="bg-purple-100 p-4 rounded-[1.25rem] text-purple-600 shadow-sm"><CalendarIcon size={32} strokeWidth={2.5} /></div><div className="space-y-1 text-left text-slate-900"><DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">รายการนัดหมายทั้งหมด (Booked)</DialogTitle><DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest">All Appointments booked in selected period</DialogDescription></div></div></DialogHeader><div className="px-10 pb-10 flex flex-col max-h-[75vh] text-slate-900"><div className="flex-1 overflow-auto border rounded-[1.5rem] bg-white shadow-sm text-slate-900 text-left"><Table><TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-black text-slate-300 uppercase tracking-widest border-b text-slate-900"><TableHead className="py-6 text-left pl-10 text-slate-900">CONTACT & PHONE</TableHead><TableHead className="py-6 text-left text-slate-900">DATE & TIME</TableHead><TableHead className="py-6 pr-10 text-center text-slate-900">STATUS</TableHead></TableRow></TableHeader><TableBody>{isLoadingAppointmentsForDialog ? (<TableRow><TableCell colSpan={3} className="h-80 text-center text-slate-900"><Loader2 className="h-10 w-10 animate-spin text-purple-500" /></TableCell></TableRow>) : appointmentsForDialog.length === 0 ? (<TableRow><TableCell colSpan={3} className="h-60 text-center text-slate-300 font-black uppercase tracking-widest text-slate-900 text-center">No appointments found</TableCell></TableRow>) : (appointmentsForDialog.slice(popupPagination.pageIndex * popupPagination.pageSize, (popupPagination.pageIndex + 1) * popupPagination.pageSize).map((app, idx) => (<TableRow key={`${app.id}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-slate-900 text-left"><TableCell className="py-6 pl-10 text-left"><div className="flex flex-col text-left text-slate-900"><span className="font-bold text-slate-800 text-sm">{app.name}</span><div className="flex items-center gap-1.5 text-slate-400 mt-1 font-medium text-xs"><Phone size={12} className="text-slate-300" /><span>{app.phone}</span></div></div></TableCell><TableCell className="py-6 text-left"><span className="text-sm font-bold text-slate-700">{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</span></TableCell><TableCell className="py-6 pr-10 text-center"><Badge variant="outline" className="bg-white text-slate-900 border-slate-200 font-black text-[10px] px-4 py-1.5 rounded-full uppercase tracking-tighter shadow-sm">{app.status}</Badge></TableCell></TableRow>)))}</TableBody></Table></div>{!isLoadingAppointmentsForDialog && appointmentsForDialog.length > popupPagination.pageSize && (<div className="flex items-center justify-end gap-3 mt-6"><Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100" onClick={() => setPopupPagination(p => ({...p, pageIndex: Math.max(0, p.pageIndex - 1)}))} disabled={popupPagination.pageIndex === 0}><ChevronLeft size={20} /></Button><div className="bg-slate-50 px-4 py-2 rounded-xl text-[10px] font-black text-slate-500 uppercase tracking-widest">Page {popupPagination.pageIndex + 1} / {Math.ceil(appointmentsForDialog.length / popupPagination.pageSize)}</div><Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100" onClick={() => setPopupPagination(p => ({...p, pageIndex: Math.min(Math.ceil(appointmentsForDialog.length / popupPagination.pageSize) - 1, p.pageIndex + 1)}))} disabled={popupPagination.pageIndex >= Math.ceil(appointmentsForDialog.length / popupPagination.pageSize) - 1}><ChevronRight size={20} /></Button></div>)}</div></DialogContent></Dialog>
            <Dialog open={isShowDialogOpen} onOpenChange={setIsShowDialogOpen}><DialogTrigger asChild><Card onClick={handleShowCardClick} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">คนมาตามนัด (Confirmed / Showed)</CardTitle><CardDescription>จากปฏิทิน "T-T"</CardDescription></div><div className="bg-sky-100 p-3 rounded-full"><UserCheck className="h-6 w-6 text-sky-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-sky-600">{aggregatedStats.totalShow.toLocaleString()}</p><p className="text-xs text-muted-foreground">นัดหมายที่ confirmed / showed ในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>Confirmed / Showed Appointments (T-T)</DialogTitle></DialogHeader>{isLoadingShowForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Date & Time</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{showForDialog.length === 0 ? <TableRow><TableCell colSpan={3} className="text-center">No confirmed/showed appointments found.</TableCell></TableRow> : showForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell><TableCell>{getAppointmentStatusBadge(app.appointmentStatus || app.status)}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
            <Dialog open={isNoShowDialogOpen} onOpenChange={setIsNoShowDialogOpen}><DialogTrigger asChild><Card onClick={handleNoShowCardClick} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 text-slate-900"><div><CardTitle className="text-sm font-medium">ไม่มาตามนัด (No Show)</CardTitle><CardDescription>จากปฏิทิน "T-T"</CardDescription></div><div className="bg-rose-100 p-3 rounded-full"><UserX className="h-6 w-6 text-rose-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-rose-600">{aggregatedStats.totalNoShow.toLocaleString()}</p><p className="text-xs text-muted-foreground">นัดหมายที่ไม่มาในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>No Show Appointments (T-T)</DialogTitle></DialogHeader>{isLoadingNoShowForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Date & Time</TableHead></TableRow></TableHeader><TableBody>{noShowForDialog.length === 0 ? <TableRow><TableCell colSpan={2} className="text-center">No "No Show" appointments found.</TableCell></TableRow> : noShowForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
            <Dialog open={isWonDialogOpen} onOpenChange={setIsWonDialogOpen}><DialogTrigger asChild><Card onClick={handleWonCardClick} className="cursor-pointer hover:shadow-lg transition-shadow text-slate-900"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 text-slate-900"><div><CardTitle className="text-base font-bold text-slate-900 uppercase">ปิดการขายรวม (TOTAL WON)</CardTitle><CardDescription>โอกาสการขายที่สำเร็จ</CardDescription></div><div className="bg-orange-100 p-3 rounded-full"><Target className="h-6 w-6 text-orange-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-orange-600">{aggregatedStats.totalWon.toLocaleString()}</p><p className="text-xs text-muted-foreground">จำนวนโอกาสการขายที่ปิดได้ในช่วงเวลาที่เลือก</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-6xl p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900"><DialogHeader className="p-10 pb-6 bg-white relative text-left text-slate-900"><div className="flex gap-6 items-start text-left text-slate-900"><div className="bg-green-100 p-4 rounded-[1.25rem] text-green-600 shadow-sm"><Target size={32} strokeWidth={2.5} /></div><div className="space-y-1 text-left text-slate-900"><DialogTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">รายการปิดการขายได้ (Won)</DialogTitle><DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest">Opportunities closed as Won in selected period</DialogDescription></div></div></DialogHeader><div className="px-10 pb-10 flex flex-col max-h-[75vh] text-slate-900"><div className="flex-1 overflow-auto border rounded-[1.5rem] bg-white shadow-sm text-slate-900 text-left"><Table><TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[10px] font-black text-slate-300 uppercase tracking-widest border-b text-slate-900 text-left"><TableHead className="py-6 text-left pl-10 text-slate-900">CUSTOMER NAME</TableHead><TableHead className="py-6 text-center text-slate-900">WON DATE</TableHead><TableHead className="py-6 pr-10 text-right text-slate-900">VALUE</TableHead></TableRow></TableHeader><TableBody>{isLoadingWonForDialog ? (<TableRow><TableCell colSpan={3} className="h-80 text-center text-slate-900"><Loader2 className="h-10 w-10 animate-spin text-green-500" /></TableCell></TableRow>) : wonForDialog.length === 0 ? (<TableRow><TableCell colSpan={3} className="h-60 text-center text-slate-300 font-black uppercase tracking-widest text-slate-900 text-center">No records found</TableCell></TableRow>) : (wonForDialog.slice(popupPagination.pageIndex * popupPagination.pageSize, (popupPagination.pageIndex + 1) * popupPagination.pageSize).map((won, idx) => (<TableRow key={`${won.id}-${idx}`} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-[13px] text-slate-900 text-left"><TableCell className="py-6 pl-10 font-bold text-slate-800 text-left text-slate-900">{won.name}</TableCell><TableCell className="py-6 text-slate-500 text-center">{format(new Date(won.date), 'dd MMM yyyy')}</TableCell><TableCell className="py-6 pr-10 text-right font-black text-slate-900 text-base">{formatCurrencyNoDecimal(won.value)}</TableCell></TableRow>)))}</TableBody></Table></div>{!isLoadingWonForDialog && wonForDialog.length > popupPagination.pageSize && (<div className="flex items-center justify-end gap-3 mt-6"><Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100" onClick={() => setPopupPagination(p => ({...p, pageIndex: Math.max(0, p.pageIndex - 1)}))} disabled={popupPagination.pageIndex === 0}><ChevronLeft size={20} /></Button><div className="bg-slate-50 px-4 py-2 rounded-xl text-[10px] font-black text-slate-500 uppercase tracking-widest">Page {popupPagination.pageIndex + 1} / {Math.ceil(wonForDialog.length / popupPagination.pageSize)}</div><Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100" onClick={() => setPopupPagination(p => ({...p, pageIndex: Math.min(Math.ceil(wonForDialog.length / popupPagination.pageSize) - 1, p.pageIndex + 1)}))} disabled={popupPagination.pageIndex >= Math.ceil(wonForDialog.length / popupPagination.pageSize) - 1}><ChevronRight size={20} /></Button></div>)}</div></DialogContent></Dialog>
            <Dialog open={isTrainingDialogOpen} onOpenChange={setIsTrainingDialogOpen}><DialogTrigger asChild><Card onClick={handleTrainingCardClick} className="cursor-pointer hover:shadow-lg transition-shadow"><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><div><CardTitle className="text-sm font-medium">Training (Booked-Showed)</CardTitle><CardDescription>From "Regular Training" calendar</CardDescription></div><div className="bg-yellow-100 p-3 rounded-full"><Dumbbell className="h-6 w-6 text-yellow-600" /></div></CardHeader><CardContent><p className="text-3xl font-bold text-yellow-600">{aggregatedStats.totalTraining.toLocaleString()}</p><p className="text-xs text-muted-foreground">Confirmed appointments in the selected period.</p></CardContent></Card></DialogTrigger><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>Confirmed Training Sessions</DialogTitle></DialogHeader>{isLoadingTrainingForDialog ? <div className="flex justify-center items-center h-48"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div> : <div className="max-h-[60vh] overflow-y-auto"><Table><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Date & Time</TableHead></TableRow></TableHeader><TableBody>{trainingForDialog.length === 0 ? <TableRow><TableCell colSpan={2} className="text-center">No confirmed training sessions found.</TableCell></TableRow> : trainingForDialog.map((app, index) => (<TableRow key={`${app.id}-${index}`}><TableCell>{app.contactName}</TableCell><TableCell>{format(new Date(app.startTime), 'dd MMM yyyy, HH:mm')}</TableCell></TableRow>))}</TableBody></Table></div>}</DialogContent></Dialog>
        </div>
      )}

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Overview</CardTitle>
            <CardDescription>A summary of your paid invoices for the selected period.</CardDescription>
          </CardHeader>
          <CardContent className="pl-2">
            <OverviewChart data={chartData} />
          </CardContent>
        </Card>
      </div>

      {summaryResult && (
        <div className="mt-8 animate-in fade-in-50">
            <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-3 text-slate-900">
                <Sparkles className="w-6 h-6 text-primary" />
                AI Sales Summary
                </CardTitle>
                <CardDescription>
                  {summaryDateRange?.start && summaryDateRange.end ? (
                    <>
                      Summary of total sales by name for the period: <br />
                      <span className="font-semibold text-primary">{format(summaryDateRange.start, "PPP")}</span> to <span className="font-semibold text-primary">{format(summaryDateRange.end, "PPP")}</span>.
                    </>
                  ) : (
                    'Summary of total sales by name identified in invoice notes for the selected period.'
                  )}
                </CardDescription>
            </CardHeader>
            <CardContent>
                {summaryResult.length === 0 ? (
                <p className="text-muted-foreground text-center">No sales data could be summarized for the selected period.</p>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {summaryResult.map((item, index) => (
                    <Card key={index} className="flex flex-col text-slate-900">
                        <CardHeader className="flex-row items-center gap-4 pb-2 text-slate-900">
                        <Avatar>
                            <AvatarFallback>{getInitials(item.name)}</AvatarFallback>
                        </Avatar>
                        <div className="text-slate-900">
                            <CardTitle className="text-lg text-slate-900">{item.name}</CardTitle>
                            <CardDescription>{item.invoiceCount} invoices</CardDescription>
                        </div>
                        </CardHeader>
                        <CardContent className="mt-auto text-slate-900">
                        <p className="text-3xl font-bold text-green-600">{formatCurrency(item.totalAmount)}</p>
                        </CardContent>
                    </Card>
                    ))}
                </div>
                )}
            </CardContent>
            </Card>
            <div className="text-center mt-4">
                <Button variant="ghost" onClick={() => { setSummaryResult(null); setSummaryDateRange(null); }}>Clear Summary</Button>
            </div>
        </div>
      )}
    </div>
  );
}
