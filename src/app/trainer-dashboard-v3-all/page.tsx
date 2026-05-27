
'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useFirestore, useMemoFirebase, useCollection, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, getDocs, doc, collectionGroup, where } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Search,
  Loader2,
  Eye,
  TrendingUp,
  ArrowLeft,
  User,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  FileJson,
  DollarSign,
  Calendar,
  Building,
  Sparkles,
  Rows,
  Layers,
  ShieldAlert,
  Phone,
  X,
  CalendarX,
  ClipboardList,
  BarChart3,
  Target,
  Clock,
  StickyNote,
  Crown,
  HandCoins,
  Wallet,
  CalendarCheck
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { startOfDay, endOfDay, format, eachDayOfInterval, differenceInMinutes } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { cn, sleep } from '@/lib/utils';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact, GHLInvoice, CustomerProgress, Role, UserProfile } from '@/lib/types';

const notReachableKeywords = ['no pickup', 'not picking up phone', 'deadends', 'pending', 'wrong number', 'invalid number', 'no pick up'];

const formatBaht = (amount: number | undefined) => {
  const val = typeof amount === 'number' ? amount : 0;
  return `฿${val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

const parseMoney = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, "");
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
};

const getPerfColors = (percent: number) => {
  if (percent >= 80) return { text: "text-emerald-500", bar: "bg-emerald-500" };
  if (percent >= 50) return { text: "text-amber-500", bar: "bg-amber-500" };
  return { text: "text-rose-500", bar: "bg-rose-500" };
};

interface BranchSummary {
  id: string;
  name: string;
  totalRevenue: number;
  leads: number;
  appointments: number;
  show: number;
  noShow: number;
  cancelled: number;
  won: number;
  train: number;
  renewUpsale: number;
  performanceScore: number;
  performancePercent: number;
  order: number;
}

interface TrainerSummary {
  id: string;
  name: string;
  branchId: string;
  branchName: string;
  totalRevenue: number;
  appointments: number;
  show: number;
  won: number;
  train: number;
  renewUpsale: number;
  performanceScore: number;
  performanceScoreTotal?: number;
  performancePercent: number;
}

interface TrainerDailyStat {
  date: string;
  totalRevenue: number;
  commission: number;
  appointments: number;
  show: number;
  won: number;
  train: number;
  renewUpsale: number;
  wonPerShow: number;
  performanceScore: number;
  performancePercent: number;
}

interface DetailItem {
  id: string;
  contact: string;
  contactId: string;
  branchId: string;
  branch: string;
  trainer: string;
  wonBy1Value: string;
  wonBy1Date: string;
  wonBy2Value: string;
  wonBy2Date: string;
  startDate: string;
  endDate: string;
  dateTime: string;
  statusProgress?: string;
  amount?: number;
}

export default function TrainerDashboardV3AllPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const backUrl = searchParams.get('back');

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

  const [searchTerm, setSearchTerm] = useState('');
  const [filterBranchId, setFilterBranchId] = useState('all');
  const [viewMode, setViewMode] = useState<'branch' | 'all'>('branch');
  const [isAggregating, setIsAggregating] = useState(false);
  const [branchSummaries, setBranchSummaries] = useState<BranchSummary[]>([]);
  const [trainerSummaries, setTrainerSummaries] = useState<TrainerSummary[]>([]);

  const [drillDownBranchId, setDrillDownBranchId] = useState<string | null>(null);
  const [drillDownTrainerId, setDrillDownTrainerId] = useState<string | null>(null);
  const [trainerDailyStats, setTrainerDailyStats] = useState<TrainerDailyStat[]>([]);
  const [isTrainerDailyLoading, setIsTrainerDailyLoading] = useState(false);

  const [popupLevel, setPopupLevel] = useState<'branch' | 'trainer' | 'detail'>('branch');
  const [popupType, setPopupType] = useState<'revenue' | 'show' | 'won' | 'train' | 'renewUpsale' | 'leads' | 'appointments' | 'noShow' | 'cancelled' | null>(null);
  const [popupBranchId, setPopupBranchId] = useState<string | null>(null);
  const [popupTrainerId, setPopupTrainerId] = useState<string | null>(null);
  const [isShowByMode, setIsShowByMode] = useState(false);
  const [popupStatDate, setPopupStatDate] = useState<string | null>(null);

  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState(false);
  const [detailTitle, setDetailTitle] = useState('');
  const [detailList, setDetailList] = useState<DetailItem[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
  const [detailPageIndex, setDetailPageIndex] = useState(0);
  const DETAIL_PAGE_SIZE = 50;

  const [extraData, setExtraData] = useState<Record<string, { note?: { body: string; date?: string; userId?: string }; task?: { title: string; date?: string }; isLoading?: boolean; error?: string }>>({});
  const [branchKpis, setBranchKpis] = useState({ appointments: 0, show: 0, won: 0, train: 0, renewUpsale: 0, revenue: 0 });
  const pendingRequests = useRef<Set<string>>(new Set());

  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const isSuperadmin = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    return userRole?.name?.toLowerCase() === 'superadmin';
  }, [user, userProfile, roles]);

  const hasAllBranchAccess = useMemo(() => {
    if (isSuperadmin) return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
      const permissions = JSON.parse(userRole.permissions);
      return !!permissions.view_all_branches;
    } catch (e) { return false; }
  }, [isSuperadmin, userProfile, roles]);

  const branchesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
  }, [firestore, user]);
  const { data: branches } = useCollection<Branch>(branchesQuery);

  const targetBranches = useMemo(() => {
    if (!branches) return [];
    if (isSuperadmin || hasAllBranchAccess) return branches;
    return branches.filter(b => b.id === userProfile?.branchId);
  }, [branches, isSuperadmin, hasAllBranchAccess, userProfile]);

  const allGhlUsersQuery = useMemoFirebase(() => firestore ? collectionGroup(firestore, 'ghl_users') : null, [firestore]);
  const { data: allGhlUsers } = useCollection<GHLUser>(allGhlUsersQuery);

  const usersLookupMap = useMemo(() => {
    const map = new Map<string, string>();
    allGhlUsers?.forEach(u => {
      if (!map.has(u.id)) map.set(u.id, u.name);
    });
    return map;
  }, [allGhlUsers]);

  const telesalesStaffIds = useMemo(() => {
    const set = new Set<string>();
    allGhlUsers?.forEach(u => {
      const job = (u.jobPosition || '').toLowerCase();
      if (job === 'telesales' || job === 'marketing') set.add(u.id);
    });
    return set;
  }, [allGhlUsers]);

  const activeList = useMemo(() => {
    if (drillDownTrainerId) return trainerDailyStats;
    if (drillDownBranchId) return trainerSummaries.filter(t => t.branchId === drillDownBranchId);
    if (viewMode === 'branch') {
      const list = filterBranchId === 'all' ? branchSummaries : branchSummaries.filter(s => s.id === filterBranchId);
      return list.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()));
    } else {
      const list = filterBranchId === 'all' ? trainerSummaries : trainerSummaries.filter(s => s.branchId === filterBranchId);
      return list.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()));
    }
  }, [viewMode, branchSummaries, trainerSummaries, filterBranchId, searchTerm, drillDownBranchId, drillDownTrainerId, trainerDailyStats]);

  const paginatedStats = useMemo(() => activeList.slice(
    pagination.pageIndex * pagination.pageSize,
    (pagination.pageIndex + 1) * pagination.pageSize
  ), [activeList, pagination]);

  const pageCount = Math.ceil(activeList.length / pagination.pageSize) || 1;

  const paginatedDetailList = useMemo(() => {
    return detailList.slice(
      detailPageIndex * DETAIL_PAGE_SIZE,
      (detailPageIndex + 1) * DETAIL_PAGE_SIZE
    );
  }, [detailList, detailPageIndex]);

  const detailPageCountFinal = Math.ceil(detailList.length / DETAIL_PAGE_SIZE) || 1;

  const totalsDataValue = useMemo(() => {
    const initial = { revenue: 0, show: 0, won: 0, train: 0, renewUpsale: 0, commission: 0, appointments: 0 };
    if (!activeList) return initial;
    return activeList.reduce((acc, curr: any) => {
      acc.revenue += (curr.totalRevenue || 0);
      acc.show += (curr.show || 0);
      acc.won += (curr.won || 0);
      acc.train += (curr.train || 0);
      acc.renewUpsale += (curr.renewUpsale || 0);
      acc.commission += (curr.commission || 0);
      acc.appointments += (curr.appointments || 0);
      return acc;
    }, { ...initial });
  }, [activeList]);

  const displayKpis = useMemo(() => {
    if (drillDownTrainerId) {
      return trainerDailyStats.reduce((acc, curr) => {
        acc.appointments += (curr.appointments || 0);
        acc.show += (curr.show || 0);
        acc.won += (curr.won || 0);
        acc.train += (curr.train || 0);
        acc.renewUpsale += (curr.renewUpsale || 0);
        acc.commission += (curr.commission || 0);
        acc.revenue += (curr.totalRevenue || 0);
        return acc;
      }, { appointments: 0, show: 0, won: 0, train: 0, renewUpsale: 0, commission: 0, revenue: 0 });
    }
    if (drillDownBranchId) {
      const b = branchSummaries.find(s => s.id === drillDownBranchId);
      return {
        appointments: b?.appointments || 0,
        show: b?.show || 0,
        won: b?.won || 0,
        train: b?.train || 0,
        renewUpsale: b?.renewUpsale || 0,
        revenue: b?.totalRevenue || 0,
        commission: 0
      };
    }
    return { ...branchKpis, commission: 0 };
  }, [drillDownTrainerId, drillDownBranchId, trainerDailyStats, branchSummaries, branchKpis]);

  const fetchExtraData = useCallback(async (contactId: string, bId: string) => {
    if (!targetBranches || !contactId || pendingRequests.current.has(contactId)) return;
    const currentBranch = targetBranches.find(b => b.id === bId);
    if (!currentBranch) return;

    pendingRequests.current.add(contactId);
    setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));

    const headers: HeadersInit = { 'Accept': 'application/json' };
    let version = 'v1'; let key = ''; let locId = '';
    if (currentBranch.contactsV2ApiKey) { version = 'v2'; key = currentBranch.contactsV2ApiKey; locId = currentBranch.contactsLocationId || ''; }
    else { key = currentBranch.contactsApiKey || ''; }

    try {
      const [noteRes, taskRes] = await Promise.all([
        fetch(`/api/ghl/notes?contactId=${contactId}`, { headers: { ...headers, 'x-ghl-api-key': key, 'x-ghl-api-version': version, 'x-ghl-location-id': locId } }),
        fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers: { ...headers, 'x-ghl-api-key': key, 'x-ghl-api-version': version, 'x-ghl-location-id': locId } })
      ]);
      const noteData = noteRes.ok ? await noteRes.json() : null;
      const taskData = taskRes.ok ? await taskRes.json() : null;
      setExtraData(prev => ({
        ...prev, [contactId]: {
          note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded, userId: noteData.notes[0].userId } : undefined,
          task: taskData?.tasks?.[0] ? { title: taskData.tasks[0].title, date: taskData.tasks[0].dueDate } : undefined,
          isLoading: false
        }
      }));
    } catch (e) {
      setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Failed' } }));
    } finally {
      pendingRequests.current.delete(contactId);
    }
  }, [targetBranches]);

  const aggregateData = useCallback(async () => {
    if (targetBranches.length === 0 || !date?.from || !firestore) return;

    setIsAggregating(true);
    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

    try {
      const bSummaries: BranchSummary[] = [];
      const allTrainerSummaries: TrainerSummary[] = [];

      const progressSnap = await getDocs(collection(firestore, 'customer_progress'));
      const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

      for (const branchItem of targetBranches) {
        try {
          const branchPath = `branches/${branchItem.id}`;
          const [whoOpenSnap, ghlInvoicesSnap, oppsSnap, apptsSnap, calendarsSnap, usersSnap, contactsSnap] = await Promise.all([
            getDocs(collection(firestore, branchPath, 'who_open_invoices')),
            getDocs(collection(firestore, branchPath, 'ghl_invoices')),
            getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
            getDocs(collection(firestore, branchPath, 'ghl_appointments')),
            getDocs(collection(firestore, branchPath, 'ghl_calendars')),
            getDocs(collection(firestore, branchPath, 'ghl_users')),
            getDocs(collection(firestore, branchPath, 'ghl_contacts')),
          ]);

          const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
          const ghlInvoices = ghlInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
          const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
          const appointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
          const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
          const users = usersSnap.docs.map(d => d.data() as GHLUser);
          const contacts = contactsSnap.docs.map(d => d.data() as GHLContact);

          const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
          const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

          const usersMap = new Map(users.map(u => [u.id, u]));
          const trainerIds = new Set(users.filter(u => u.jobPosition?.toLowerCase() === 'trainer').map(u => u.id));

          const branchTrainerMap: Record<string, TrainerSummary> = {};

          users.filter(u => u.jobPosition?.toLowerCase() === 'trainer').forEach(trainer => {
            branchTrainerMap[trainer.id] = {
              id: trainer.id,
              name: trainer.name,
              branchId: branchItem.id,
              branchName: branchItem.name,
              totalRevenue: 0,
              appointments: 0,
              show: 0,
              won: 0,
              train: 0,
              renewUpsale: 0,
              performanceScore: 0,
              performancePercent: 0
            };
          });

          const ensureTrainer = (id: string | undefined) => {
            const ownerId = id || 'unassigned';
            const targetId = (ownerId !== 'unassigned' && trainerIds.has(ownerId)) ? ownerId : 'unassigned';

            if (!branchTrainerMap[targetId]) {
              const userObj = usersMap.get(targetId);
              branchTrainerMap[targetId] = {
                id: targetId,
                name: targetId === 'unassigned' ? 'Unassigned' : (userObj?.name || 'Unknown Trainer'),
                branchId: branchItem.id,
                branchName: branchItem.name,
                totalRevenue: 0,
                appointments: 0,
                show: 0,
                won: 0,
                train: 0,
                renewUpsale: 0,
                performanceScore: 0,
                performancePercent: 0
              };
            }
            return branchTrainerMap[targetId];
          };

          // 1. Revenue
          whoOpenInvoices.filter(inv => {
            const s = (inv.status || '').toLowerCase();
            return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
          }).forEach(inv => {
            const assignedTo = inv.assignedTo || 'unassigned';
            const t = ensureTrainer(assignedTo);
            if (t) t.totalRevenue += parseMoney(inv.total);
          });

          // 2. APPT: T-T Calendar all appointments
          appointments.filter(app => ttCalendar && app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
            .forEach(app => { const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId; const t = ensureTrainer(ownerId); if (t) t.appointments++; });

          // 3. SHOW: T-T Calendar + confirmed/showed
          appointments.filter(app => ttCalendar && app.calendarId === ttCalendar.id && (['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
            .forEach(app => { const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId; const t = ensureTrainer(ownerId); if (t) t.show++; });

          // 4. Deduplicate Opportunities by Contact ID
          const contactToLatestOppMap = new Map<string, GhlOpportunity>();
          opportunities.forEach(opp => {
            const cId = opp.contact?.id || (opp as any).contactId;
            if (!cId) return;
            const current = contactToLatestOppMap.get(cId);
            const oppDate = new Date(opp.updatedAt || opp.createdAt).getTime();
            const currentDate = current ? new Date(current.updatedAt || current.createdAt).getTime() : 0;
            if (!current || oppDate > currentDate) {
              contactToLatestOppMap.set(cId, opp);
            }
          });

          // 5. WON: From GHL Opportunities strictly status 'won' (deduplicated)
          contactToLatestOppMap.forEach(opp => {
            if (opp.status === 'won') {
              const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
              if (dateToUse) {
                const wonDate = new Date(dateToUse);
                if (wonDate >= fromDate && wonDate <= toDate) {
                  const ownerId = opp.assignedTo;
                  const t = ensureTrainer(ownerId);
                  if (t) t.won++;
                }
              }
            }

            // RENEW / UPSALE from Customer Progress
            const contactId = opp.contact?.id;
            const p = contactId ? progressMap.get(contactId) : null;
            if (p?.wonBy2Date) {
              const won2Date = new Date(p.wonBy2Date);
              if (won2Date >= fromDate && won2Date <= toDate) {
                const ownerId = opp.assignedTo;
                const t = ensureTrainer(ownerId);
                if (t) t.renewUpsale++;
              }
            }
          });

          // 6. TRAIN: Regular Training Calendar + confirmed or showed
          appointments.filter(app => trainingCalendar && app.calendarId === trainingCalendar.id && (['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate)
            .forEach(app => { const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId; const t = ensureTrainer(ownerId); if (t) t.train++; });

          const finalBranchTrainers = Object.values(branchTrainerMap).map(t => {
            const score = (t.show * 90) + (t.train * 30);
            return { ...t, performanceScore: score, performancePercent: (score / 15000) * 100 };
          });

          allTrainerSummaries.push(...finalBranchTrainers);

          // Branch Row Calculation
          const branchRev = ghlInvoices
            .filter(inv => {
              const s = (inv.status || '').toLowerCase();
              return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
            })
            .reduce((sum, inv) => sum + parseMoney(inv.total), 0);

          const branchLeads = contacts.filter(c => c.dateAdded && new Date(c.dateAdded) >= fromDate && new Date(c.dateAdded) <= toDate).length;
          const branchAppointments = appointments.filter(app => ttCalendar && app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate).length;
          const branchShow = appointments.filter(app => ttCalendar && app.calendarId === ttCalendar.id && (['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate).length;
          const branchNoShow = appointments.filter(app => ttCalendar && app.calendarId === ttCalendar.id && (['noshow'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate).length;
          const branchCancelled = appointments.filter(app => ttCalendar && app.calendarId === ttCalendar.id && (['cancelled'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate).length;

          const branchWon = Array.from(contactToLatestOppMap.values()).filter(opp => {
            if (opp.status !== 'won') return false;
            const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
            if (!dStr) return false;
            const d = new Date(dStr);
            return d >= fromDate && d <= toDate;
          }).length;

          const branchRenewUpsale = finalBranchTrainers.reduce((s, t) => s + t.renewUpsale, 0);
          const branchTrain = appointments.filter(app => trainingCalendar && app.calendarId === trainingCalendar.id && (['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate).length;

          const branchPerfScore = finalBranchTrainers.reduce((s, t) => s + t.performanceScore, 0);
          const branchPerfCount = finalBranchTrainers.filter(t => t.id !== 'unassigned').length || 1;

          bSummaries.push({
            id: branchItem.id,
            name: branchItem.name,
            totalRevenue: branchRev,
            leads: branchLeads,
            appointments: branchAppointments,
            show: branchShow,
            noShow: branchNoShow,
            cancelled: branchCancelled,
            won: branchWon,
            train: branchTrain,
            renewUpsale: branchRenewUpsale,
            performanceScore: branchPerfScore,
            performancePercent: (branchPerfScore / (15000 * branchPerfCount)) * 100,
            order: branchItem.order || 0
          });

        } catch (branchError) { console.error(`Error aggregating data for branch ${branchItem.name}:`, branchError); }
      }

      setBranchSummaries(bSummaries.sort((a, b) => b.totalRevenue - a.totalRevenue));

      const filteredTrainerSummaries = allTrainerSummaries.filter(t => {
        if (t.id === 'unassigned') {
          return t.totalRevenue > 0 || t.show > 0 || t.won > 0 || t.train > 0 || t.appointments > 0;
        }
        return true;
      });
      setTrainerSummaries(filteredTrainerSummaries.sort((a, b) => b.totalRevenue - a.totalRevenue));

      setBranchKpis({
        appointments: bSummaries.reduce((s, b) => s + b.appointments, 0),
        show: bSummaries.reduce((s, b) => s + b.show, 0),
        won: bSummaries.reduce((s, b) => s + b.won, 0),
        train: bSummaries.reduce((s, b) => s + b.train, 0),
        renewUpsale: bSummaries.reduce((s, b) => s + b.renewUpsale, 0),
        revenue: bSummaries.reduce((s, b) => s + b.totalRevenue, 0),
      });

    } catch (error) { console.error("Critical aggregation error:", error); } finally { setIsAggregating(false); }
  }, [date, firestore, targetBranches, telesalesStaffIds, usersLookupMap]);

  useEffect(() => {
    if (targetBranches.length > 0 && date?.from) {
      aggregateData();
    }
  }, [targetBranches, date, aggregateData]);

  const aggregateTrainerDailyStats = useCallback(async (trainerId: string, bId: string) => {
    if (!date?.from || !firestore) return;
    setIsTrainerDailyLoading(true);
    const fromDate = startOfDay(date.from);
    const toDate = date.to ? endOfDay(date.to) : endOfDay(fromDate);

    try {
      const branchPath = `branches/${bId}`;
      const [whoOpenSnap, oppsSnap, apptsSnap, calendarsSnap, progressSnap] = await Promise.all([
        getDocs(collection(firestore, branchPath, 'who_open_invoices')),
        getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
        getDocs(collection(firestore, branchPath, 'ghl_appointments')),
        getDocs(collection(firestore, branchPath, 'ghl_calendars')),
        getDocs(collection(firestore, 'customer_progress')),
      ]);

      const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
      const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
      const appointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

      const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
      const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

      const contactToLatestOppMap = new Map<string, GhlOpportunity>();
      opportunities.forEach(opp => {
        const cId = opp.contact?.id || (opp as any).contactId;
        if (!cId) return;
        const current = contactToLatestOppMap.get(cId);
        const oppDate = new Date(opp.updatedAt || opp.createdAt).getTime();
        const currentDate = current ? new Date(current.updatedAt || current.createdAt).getTime() : 0;
        if (!current || oppDate > currentDate) {
          contactToLatestOppMap.set(cId, opp);
        }
      });

      const dateInterval = eachDayOfInterval({ start: fromDate, end: toDate });
      const dailyStats: TrainerDailyStat[] = dateInterval.map(day => {
        const dayStart = startOfDay(day);
        const dayEnd = endOfDay(day);
        const dayString = format(day, 'yyyy-MM-dd');

        const rev = whoOpenInvoices
          .filter(inv => {
            const s = (inv.status || '').toLowerCase();
            const currentAssignedTo = inv.assignedTo || 'unassigned';
            return (currentAssignedTo === trainerId) && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= dayStart && new Date(inv.createdAt) <= dayEnd;
          })
          .reduce((sum, inv) => sum + (parseMoney(inv.total) || 0), 0);

        const tAppt = appointments.filter(app => {
          const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
          return ttCalendar && app.calendarId === ttCalendar.id && ownerId === trainerId && app.startTime && new Date(app.startTime) >= dayStart && new Date(app.startTime) <= dayEnd;
        }).length;

        const tShow = appointments.filter(app => {
          const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
          return ttCalendar && app.calendarId === ttCalendar.id && ownerId === trainerId && (['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= dayStart && new Date(app.startTime) <= dayEnd;
        }).length;

        const tWon = Array.from(contactToLatestOppMap.values()).filter(opp => {
          const ownerId = opp.assignedTo || 'unassigned';
          if (ownerId !== trainerId || opp.status !== 'won') return false;
          const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
          if (!dStr) return false;
          const wonDate = new Date(dStr);
          return wonDate >= dayStart && wonDate <= dayEnd;
        }).length;

        const tRenewUpsale = Array.from(contactToLatestOppMap.values()).filter(opp => {
          const ownerId = opp.assignedTo || 'unassigned';
          if (ownerId !== trainerId) return false;
          const contactId = opp.contact?.id;
          const p = contactId ? progressMap.get(contactId) : null;
          if (!p?.wonBy2Date) return false;
          const won2Date = new Date(p.wonBy2Date);
          return won2Date >= dayStart && won2Date <= dayEnd;
        }).length;

        const tTrain = appointments.filter(app => {
          const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
          return trainingCalendar && app.calendarId === trainingCalendar.id && ownerId === trainerId && (['confirmed', 'showed'].includes((app.appointmentStatus || app.status || '').toLowerCase().trim())) && app.startTime && new Date(app.startTime) >= dayStart && new Date(app.startTime) <= dayEnd;
        }).length;

        const score = (tShow * 90) + (tTrain * 30);
        return { date: dayString, totalRevenue: rev, commission: 0, appointments: tAppt, show: tShow, won: tWon, train: tTrain, renewUpsale: tRenewUpsale, wonPerShow: tShow > 0 ? (tWon / tShow) * 100 : 0, performanceScore: score, performancePercent: (score / 15000) * 100 };
      }).filter(s => s.totalRevenue > 0 || s.appointments > 0 || s.show > 0 || s.won > 0 || s.train > 0);

      setTrainerDailyStats(dailyStats.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    } catch (e) { console.error(e); } finally { setIsTrainerDailyLoading(false); }
  }, [date, firestore, telesalesStaffIds, usersLookupMap]);

  // เพิ่มตรงนี้ ✅
  useEffect(() => {
    if (drillDownTrainerId && drillDownBranchId && date?.from) {
      aggregateTrainerDailyStats(drillDownTrainerId, drillDownBranchId);
    }
  }, [date, drillDownTrainerId, drillDownBranchId, aggregateTrainerDailyStats]);

  const handleTrainerClickLoc = (tId: string, bId: string) => {
    setDrillDownTrainerId(tId);
    setDrillDownBranchId(bId);
    aggregateTrainerDailyStats(tId, bId);
  };

  const handleBranchSelectInPopup = (bId: string) => {
    setPopupBranchId(bId);
    setPopupLevel('trainer');
  };

  const handleTrainerSelectInPopup = (tId: string) => {
    setPopupTrainerId(tId);
    setPopupLevel('detail');
    fetchDetailList(popupType!, popupBranchId!, tId);
  };

  const handleKpiClick = (type: 'revenue' | 'show' | 'won' | 'train' | 'renewUpsale' | 'leads' | 'appointments' | 'noShow' | 'cancelled', bId?: string, tId?: string, statDate?: string) => {
    setPopupType(type);
    setPopupStatDate(statDate || null);

    const titles: Record<string, string> = {
      revenue: 'TOTAL REVENUE (ยอดรายได้รวม)',
      show: 'TOTAL SHOW (ที่มาตามนัด)',
      won: 'TOTAL WON (ปิดการขายรวม)',
      train: 'TRAINING (ชั่วโมงเทรนที่สำเร็จ)',
      renewUpsale: 'RENEW / UPSALE (ต่ออายุ/ขายเพิ่ม)',
      leads: 'TOTAL LEADS (จำนวนลีดทั้งหมด)',
      appointments: 'TOTAL APPT (จำนวนนัดหมายทั้งหมด)',
      noShow: 'NO SHOW (ไม่มาตามนัด)',
      cancelled: 'CANCELLED (ยกเลิกนัด)'
    };
    setDetailTitle(titles[type] || type.toUpperCase());

    if (bId && tId) {
      setPopupBranchId(bId);
      setPopupTrainerId(tId);
      setPopupLevel('detail');
      fetchDetailList(type, bId, tId, statDate);
    } else if (bId) {
      setPopupBranchId(bId);
      setPopupLevel('trainer');
    } else {
      setPopupLevel('branch');
    }
    setIsDetailDialogOpen(true);
  };

  const fetchDetailList = async (kpiType: 'revenue' | 'show' | 'won' | 'train' | 'renewUpsale' | 'leads' | 'appointments' | 'noShow' | 'cancelled', bId: string, tId: string, statDate?: string) => {
    if (!firestore || !date?.from) return;
    setIsDetailLoading(true); setDetailList([]); setDetailPageIndex(0);
    const fromDate = statDate ? startOfDay(new Date(statDate.replace(/-/g, '/'))) : startOfDay(date.from);
    const toDate = statDate ? endOfDay(new Date(statDate.replace(/-/g, '/'))) : (date.to ? endOfDay(date.to) : endOfDay(fromDate));

    try {
      const progressSnap = await getDocs(collection(firestore, 'customer_progress'));
      const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

      let allDetails: DetailItem[] = [];
      const branchesToFetch = bId === 'all_branches' ? targetBranches : targetBranches.filter(b => b.id === bId);

      for (const currentBranch of branchesToFetch) {
        const branchPath = `branches/${currentBranch.id}`;
        const [contactsSnap, whoOpenSnap, ghlInvoicesSnap, oppsSnap, apptsSnap, calendarsSnap, usersSnap] = await Promise.all([
          getDocs(collection(firestore, branchPath, 'ghl_contacts')),
          getDocs(collection(firestore, branchPath, 'who_open_invoices')),
          getDocs(collection(firestore, branchPath, 'ghl_invoices')),
          getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
          getDocs(collection(firestore, branchPath, 'ghl_appointments')),
          getDocs(collection(firestore, branchPath, 'ghl_calendars')),
          getDocs(collection(firestore, branchPath, 'ghl_users')),
        ]);

        const contactsMap = new Map();
        contactsSnap.docs.forEach(d => { const data = d.data() as GHLContact; contactsMap.set(d.id, `${data.firstName || ''} ${data.lastName || ''}`.trim()); });
        const usersMap = new Map(usersSnap.docs.map(d => [d.id, (d.data() as GHLUser).name]));

        const contactToOppMap = new Map();
        oppsSnap.docs.forEach(d => {
          const oppData = d.data() as GhlOpportunity;
          if (oppData.contact?.id) contactToOppMap.set(oppData.contact.id, d.id);
        });

        const safeFormatDate = (dateStr: string | undefined) => {
          if (!dateStr) return '-';
          try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return '-';
            return format(d, 'dd/MM/yyyy HH:mm');
          } catch (e) { return '-'; }
        }

        const getStartDate = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          if (!p?.membershipStartDate) return '-';
          try { return format(new Date(p.membershipStartDate), 'dd MMM yyyy'); } catch (e) { return p.membershipStartDate; }
        };

        const getEndDate = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          if (!p?.membershipEndDate) return '-';
          try { return format(new Date(p.membershipEndDate), 'dd MMM yyyy'); } catch (e) { return p.membershipEndDate; }
        };

        const getWonBy1 = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          return p?.wonBy || '-';
        };

        const getWonBy1Date = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          return safeFormatDate(p?.wonByDate);
        };

        const getWonBy2 = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          return p?.wonBy2 || '-';
        };

        const getWonBy2Date = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          return safeFormatDate(p?.wonBy2Date);
        };

        const getStatusProgress = (cId: string | undefined) => {
          const p = cId ? progressMap.get(cId) : null;
          return p?.progress || '-';
        };

        if (kpiType === 'revenue') {
          const filtered = whoOpenSnap.docs.map(d => d.data() as GHLInvoice)
            .filter(inv => {
              const s = (inv.status || '').toLowerCase();
              const currentAssignedTo = inv.assignedTo || 'unassigned';
              const matchesTrainer = tId === 'all_trainers' || currentAssignedTo === tId;
              return matchesTrainer && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
            });
          allDetails.push(...filtered.map(inv => {
            const currentAssignedTo = inv.assignedTo || 'unassigned';
            return { id: contactToOppMap.get(inv.contactDetails?.id) || inv.id || Math.random().toString(), contact: inv.contactDetails?.name || 'N/A', contactId: inv.contactDetails?.id || '', branchId: currentBranch.id, branch: currentBranch.name, trainer: usersMap.get(currentAssignedTo) || 'Unassigned', wonBy1Value: getWonBy1(inv.contactDetails?.id), wonBy1Date: getWonBy1Date(inv.contactDetails?.id), wonBy2Value: getWonBy2(inv.contactDetails?.id), wonBy2Date: getWonBy2Date(inv.contactDetails?.id), startDate: getStartDate(inv.contactDetails?.id), endDate: getEndDate(inv.contactDetails?.id), dateTime: inv.createdAt, statusProgress: getStatusProgress(inv.contactDetails?.id), amount: parseMoney(inv.total) };
          }));
        } else if (kpiType === 'show' || kpiType === 'train' || kpiType === 'appointments' || kpiType === 'noShow' || kpiType === 'cancelled') {
          let calName = 'Regular Training';
          if (kpiType === 'show' || kpiType === 'appointments' || kpiType === 'noShow' || kpiType === 'cancelled') calName = 'T-T';
          const cal = calendarsSnap.docs.map(d => d.data() as GHLCalendar).find(c => c.name?.trim().toUpperCase() === calName.toUpperCase());
          if (cal) {
            const filtered = apptsSnap.docs.map(d => d.data() as GHLAppointment).filter(app => {
              const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
              const matchesTrainer = tId === 'all_trainers' || ownerId === tId;
              if (!matchesTrainer || app.calendarId !== cal.id || !app.startTime) return false;
              const aDate = new Date(app.startTime);
              if (aDate < fromDate || aDate > toDate) return false;

              const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
              if (kpiType === 'show') return s === 'confirmed' || s === 'showed';
              if (kpiType === 'train') return s === 'confirmed' || s === 'showed';
              if (kpiType === 'appointments') return true;
              if (kpiType === 'noShow') return s === 'noshow';
              if (kpiType === 'cancelled') return s === 'cancelled';
              return false;
            });
            allDetails.push(...filtered.map(app => {
              const currentCId = app.contactId || app.contact?.id;
              return {
                id: contactToOppMap.get(currentCId) || app.id,
                contact: (currentCId ? contactsMap.get(currentCId) : null) || app.contact?.name || 'Unknown',
                contactId: currentCId || '',
                branchId: currentBranch.id,
                branch: currentBranch.name,
                trainer: usersMap.get(app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned') || 'Unassigned',
                wonBy1Value: getWonBy1(currentCId),
                wonBy1Date: getWonBy1Date(currentCId),
                wonBy2Value: getWonBy2(currentCId),
                wonBy2Date: getWonBy2Date(currentCId),
                startDate: getStartDate(currentCId),
                endDate: getEndDate(currentCId),
                dateTime: app.startTime,
                statusProgress: getStatusProgress(currentCId)
              };
            }));
          }
        } else if (kpiType === 'won' || kpiType === 'renewUpsale') {
          const latestOpps = new Map<string, GhlOpportunity>();
          oppsSnap.docs.forEach(d => {
            const opp = d.data() as GhlOpportunity;
            const cId = opp.contact?.id || (opp as any).contactId;
            if (!cId) return;
            const current = latestOpps.get(cId);
            if (!current || new Date(opp.updatedAt || opp.createdAt) > new Date(current.updatedAt || current.createdAt)) {
              latestOpps.set(cId, opp);
            }
          });

          if (kpiType === 'won') {
            const filtered = Array.from(latestOpps.values()).filter(opp => {
              const ownerId = opp.assignedTo || 'unassigned';
              const matchesTrainer = tId === 'all_trainers' || ownerId === tId;
              if (!matchesTrainer || opp.status !== 'won') return false;
              const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
              if (!dStr) return false;
              const wonDate = new Date(dStr);
              return wonDate >= fromDate && wonDate <= toDate;
            });
            allDetails.push(...filtered.map(opp => ({ id: opp.id, contact: (opp.contact?.id ? contactsMap.get(opp.contact.id) : null) || opp.contact?.name || 'Unknown', contactId: opp.contact?.id || '', branchId: currentBranch.id, branch: currentBranch.name, trainer: usersMap.get(opp.assignedTo || '') || 'Unassigned', wonBy1Value: getWonBy1(opp.contact?.id), wonBy1Date: getWonBy1Date(opp.contact?.id), wonBy2Value: getWonBy2(opp.contact?.id), wonBy2Date: getWonBy2Date(opp.contact?.id), startDate: getStartDate(opp.contact?.id), endDate: getEndDate(opp.contact?.id), dateTime: opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt, statusProgress: getStatusProgress(opp.contact?.id) })));
          } else { // renewUpsale
            const filtered = Array.from(latestOpps.values()).filter(opp => {
              const ownerId = opp.assignedTo || 'unassigned';
              const matchesTrainer = tId === 'all_trainers' || ownerId === tId;
              const contactId = opp.contact?.id;
              const p = contactId ? progressMap.get(contactId) : null;
              if (!matchesTrainer || !p?.wonBy2Date) return false;
              const won2Date = new Date(p.wonBy2Date);
              return won2Date >= fromDate && won2Date <= toDate;
            });
            allDetails.push(...filtered.map(opp => ({ id: opp.id, contact: (opp.contact?.id ? contactsMap.get(opp.contact.id) : null) || opp.contact?.name || 'Unknown', contactId: opp.contact?.id || '', branchId: currentBranch.id, branch: currentBranch.name, trainer: usersMap.get(opp.assignedTo || '') || 'Unassigned', wonBy1Value: getWonBy1(opp.contact?.id), wonBy1Date: getWonBy1Date(opp.contact?.id), wonBy2Value: getWonBy2(opp.contact?.id), wonBy2Date: getWonBy2Date(opp.contact?.id), startDate: getStartDate(opp.contact?.id), endDate: getEndDate(opp.contact?.id), dateTime: progressMap.get(opp.contact?.id || '')?.wonBy2Date, statusProgress: getStatusProgress(opp.contact?.id) })));
          }
        } else if (kpiType === 'leads') {
          const filtered = contactsSnap.docs.map(d => d.data() as GHLContact).filter(c => c.dateAdded && new Date(c.dateAdded) >= fromDate && new Date(c.dateAdded) <= toDate);
          allDetails.push(...filtered.map(c => ({ id: contactToOppMap.get(c.id) || c.id, contact: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown', contactId: c.id, branchId: currentBranch.id, branch: currentBranch.name, trainer: 'Unassigned', wonBy1Value: getWonBy1(c.id), wonBy1Date: getWonBy1Date(c.id), wonBy2Value: getWonBy2(c.id), wonBy2Date: getWonBy2Date(c.id), startDate: getStartDate(c.id), endDate: getEndDate(c.id), dateTime: c.dateAdded, statusProgress: getStatusProgress(c.id) })));
        }
      }

      setDetailList(allDetails.sort((a, b) => { const dateA = a.dateTime ? new Date(a.dateTime).getTime() : 0; const dateB = b.dateTime ? new Date(b.dateTime).getTime() : 0; return dateB - dateA; }));
    } catch (e: any) { toast({ variant: 'destructive', title: 'Error', description: e.message }); } finally { setIsDetailLoading(false); }
  };

  const getKpiValue = (item: any, type: string | null) => {
    if (!type) return 0;
    if (type === 'revenue') return item.totalRevenue || 0;
    if (type === 'renewUpsale') return item.renewUpsale || 0;
    return (item as any)[type] || 0;
  };

  const handleBackInPopup = () => {
    if (targetBranches.length === 1 || (drillDownBranchId && !isShowByMode)) {
      if (popupLevel === 'detail' && !drillDownTrainerId) setPopupLevel('trainer');
      return;
    }
    if (popupLevel === 'detail') {
      if (drillDownTrainerId) return;
      if (isShowByMode) {
        setIsShowByMode(false);
        setPopupLevel('branch');
        setPopupBranchId(null);
        setPopupTrainerId(null);
        return;
      }
      setPopupLevel('trainer');
    }
    else if (popupLevel === 'trainer') setPopupLevel('branch');
  };

  const formatDateInPopup = (val: string | null) => {
    if (!val) return 'All Selected Period';
    try {
      const d = new Date(val.replace(/-/g, '/'));
      return isNaN(d.getTime()) ? 'All Selected Period' : `วันที่ ${format(d, 'dd MMM yyyy')}`;
    } catch (e) { return 'All Selected Period'; }
  }

  useEffect(() => {
    if (paginatedDetailList.length > 0) {
      paginatedDetailList.forEach(item => {
        if (item.contactId && !extraData[item.contactId]) {
          fetchExtraData(item.contactId, item.branchId);
        }
      });
    }
  }, [paginatedDetailList, fetchExtraData, extraData]);

  return (
    <div className="p-4 sm:p-8 space-y-8 bg-slate-50/50 min-h-screen text-slate-900 font-body text-center">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 text-left">
        <div className="flex items-center gap-4 text-left">
          {backUrl && (
            <button
              onClick={() => router.push(backUrl)}
              className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          )}
          {(drillDownBranchId || drillDownTrainerId) && <Button variant="outline" size="icon" onClick={() => drillDownTrainerId ? setDrillDownTrainerId(null) : setDrillDownBranchId(null)} className="rounded-full h-10 w-10 border-slate-200 bg-white shadow-sm"><ArrowLeft size={18} /></Button>}
          <div className="text-left">
            <h1 className="text-3xl font-black text-slate-900 tracking-tight uppercase">{drillDownTrainerId ? trainerSummaries.find(t => t.id === drillDownTrainerId && t.branchId === drillDownBranchId)?.name : drillDownBranchId ? branchSummaries.find(b => b.id === drillDownBranchId)?.name : 'TRAINER DASHBOARD V3 ALL'}</h1>
            <p className="text-slate-400 font-medium mt-1">{drillDownTrainerId ? 'Daily performance breakdown for this trainer.' : drillDownBranchId ? 'Performance summary for all trainers in this branch.' : 'Performance overview across the company.'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
        </div>
      </div>

      <div className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-4 text-left">
        {(!drillDownBranchId && !drillDownTrainerId) ? null : (
          <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]" onClick={() => handleKpiClick('revenue', drillDownBranchId!, drillDownTrainerId!)}>
            <CardContent className="p-6">
              <div className="flex flex-col gap-1 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900 uppercase tracking-tight">TOTAL REVENUE (ยอดรายได้รวม)</span>
                  <div className="bg-emerald-100 p-2 rounded-lg text-emerald-600"><DollarSign size={18} strokeWidth={2.5} /></div>
                </div>
                <div className="text-3xl font-black text-slate-900 mt-2">{isAggregating || isTrainerDailyLoading ? <Loader2 className="h-6 w-6 animate-spin text-slate-900" /> : formatBaht(displayKpis.revenue)}</div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">รายได้รวมในช่วงเวลาที่เลือก</span>
              </div>
            </CardContent>
          </Card>
        )}

        {(drillDownTrainerId) && (
          <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]">
            <CardContent className="p-6 text-left">
              <div className="flex flex-col gap-1 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900 uppercase tracking-tight text-left">COMMISSION (ค่าคอมมิชชั่น)</span>
                  <div className="bg-emerald-100 p-2 rounded-lg text-green-600"><Wallet size={18} strokeWidth={2.5} /></div>
                </div>
                <div className="text-3xl font-black text-green-600 mt-2">{isAggregating || isTrainerDailyLoading ? <Loader2 className="h-6 w-6 animate-spin text-green-600" /> : formatBaht(Math.round(displayKpis.commission))}</div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-left">รายได้ส่วนแบ่งจากการขาย</span>
              </div>
            </CardContent>
          </Card>
        )}
        <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]" onClick={() => handleKpiClick('appointments', drillDownBranchId!, drillDownTrainerId!)}>
          <CardContent className="p-6">
            <div className="flex flex-col gap-1 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 uppercase tracking-tight">TOTAL APPT (จำนวนนัดหมาย)</span>
                <div className="bg-orange-100 p-2 rounded-lg text-orange-600"><CalendarCheck size={18} strokeWidth={2.5} /></div>
              </div>
              <div className="text-3xl font-black text-slate-900 mt-2">{isAggregating || isTrainerDailyLoading ? <Loader2 className="h-6 w-6 animate-spin text-slate-900" /> : displayKpis.appointments.toLocaleString()}</div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">นัดหมายจองสำเร็จ</span>
            </div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]" onClick={() => handleKpiClick('show', drillDownBranchId!, drillDownTrainerId!)}>
          <CardContent className="p-6">
            <div className="flex flex-col gap-1 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 uppercase tracking-tight">TOTAL SHOW (ที่มาตามนัด)</span>
                <div className="bg-sky-100 p-2 rounded-lg text-sky-600"><Eye size={18} strokeWidth={2.5} /></div>
              </div>
              <div className="text-3xl font-black text-slate-900 mt-2">{isAggregating || isTrainerDailyLoading ? <Loader2 className="h-6 w-6 animate-spin text-slate-900" /> : displayKpis.show.toLocaleString()}</div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">มาปรากฏตัวจริง</span>
            </div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]" onClick={() => handleKpiClick('won', drillDownBranchId!, drillDownTrainerId!)}>
          <CardContent className="p-6 text-left">
            <div className="flex flex-col gap-1 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 uppercase tracking-tight text-left">TOTAL WON (ปิดการขายรวม)</span>
                <div className="bg-purple-100 p-2 rounded-lg text-purple-600"><Target size={18} strokeWidth={2.5} /></div>
              </div>
              <div className="text-3xl font-black text-slate-900 mt-2">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin text-slate-900" /> : (displayKpis.won ?? 0).toLocaleString()}</div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-left">จำนวนปิดการขายได้สำเร็จ</span>
            </div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]" onClick={() => handleKpiClick('renewUpsale', drillDownBranchId!, drillDownTrainerId!)}>
          <CardContent className="p-6">
            <div className="flex flex-col gap-1 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 uppercase tracking-tight text-left">RENEW / UPSALE (ต่ออายุ/ขายเพิ่ม)</span>
                <div className="bg-emerald-100 p-2 rounded-lg text-emerald-600"><HandCoins size={18} strokeWidth={2.5} /></div>
              </div>
              <div className="text-3xl font-black text-slate-900 mt-2">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin text-slate-900" /> : (displayKpis.renewUpsale ?? 0).toLocaleString()}</div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-left">ต่ออายุ/ซื้อแพ็กเกจเพิ่ม</span>
            </div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-xl bg-white cursor-pointer hover:shadow-md transition-all active:scale-[0.98]" onClick={() => handleKpiClick('train', drillDownBranchId!, drillDownTrainerId!)}>
          <CardContent className="p-6 text-left">
            <div className="flex flex-col gap-1 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 uppercase tracking-tight">TRAINING (ชั่วโมงเทรนที่สำเร็จ)</span>
                <div className="bg-blue-100 p-2 rounded-lg text-blue-600"><TrendingUp size={18} strokeWidth={2.5} /></div>
              </div>
              <div className="text-3xl font-black text-slate-900 mt-2">{isAggregating ? <Loader2 className="h-6 w-6 animate-spin text-slate-900" /> : displayKpis.train.toLocaleString()}</div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">From "Regular Training" calendar</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {!drillDownBranchId && !drillDownTrainerId && (
        <div className="flex flex-wrap items-center gap-4 bg-white p-6 rounded-[1.5rem] shadow-sm border border-slate-200">
          <div className="relative w-full sm:w-[350px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input placeholder={viewMode === 'branch' ? "ค้นหาสาขา..." : "ค้นหาเทรนเนอร์..."} value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9 h-11 bg-slate-50 border-slate-100 rounded-xl" />
          </div>
          <div className="flex-grow" />
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit text-slate-900">
              <button onClick={() => { setViewMode('branch'); setPagination(p => ({ ...p, pageIndex: 0 })); }} className={cn("px-6 py-2 text-sm font-bold rounded-lg transition-all", viewMode === 'branch' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>Branch</button>
              <button onClick={() => { setViewMode('trainer'); setPagination(p => ({ ...p, pageIndex: 0 })); }} className={cn("px-6 py-2 text-sm font-bold rounded-lg transition-all", viewMode === 'trainer' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>Trainer</button>
            </div>
            {hasAllBranchAccess && (
              <Select value={filterBranchId} onValueChange={(v) => { setFilterBranchId(v); setPagination(p => ({ ...p, pageIndex: 0 })); }}>
                <SelectTrigger className="w-[220px] h-11 bg-slate-50 border-slate-100 rounded-xl font-bold text-slate-700 focus:ring-0 shadow-sm"><SelectValue placeholder="ทุกสาขา (All Branches)" /></SelectTrigger>
                <SelectContent className="rounded-xl border-none shadow-xl text-slate-900"><SelectItem value="all">ทุกสาขา (All Branches)</SelectItem>{targetBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
        </div>
      )}

      <div className="bg-white rounded-[2rem] shadow-sm border border-slate-200 overflow-hidden mt-8 text-center text-slate-900">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[13px] font-black text-slate-400 uppercase tracking-wider border-b text-slate-900">
              {!drillDownTrainerId && <TableHead className="py-6 text-center w-[80px] text-slate-900">RANKING</TableHead>}
              <TableHead className="py-6 text-center text-slate-900 w-[200px]">{drillDownTrainerId ? 'DATE' : (drillDownBranchId || viewMode === 'trainer' ? 'TRAINER' : 'BRANCH')}</TableHead>
              {viewMode === 'trainer' && !drillDownBranchId && !drillDownTrainerId && <TableHead className="py-6 text-center text-slate-900">Branch</TableHead>}
              <TableHead className="py-6 text-center w-[150px] text-slate-900">TOTAL (REV)</TableHead>
              {drillDownTrainerId && <TableHead className="py-6 text-center w-[150px] text-emerald-600">COMMISSION</TableHead>}
              <TableHead className="py-8 text-center w-[100px] text-slate-900">APPT</TableHead>
              <TableHead className="py-6 text-center w-[100px] text-slate-900">SHOW</TableHead>
              <TableHead className="py-6 text-center w-[100px] text-slate-900">WON</TableHead>
              <TableHead className="py-6 text-center w-[100px] text-slate-900">RENEW/UPSALE</TableHead>
              <TableHead className="py-6 text-center w-[100px] text-slate-900">TRAIN</TableHead>
              <TableHead className="py-6 text-center w-[120px] text-slate-900">% Won/Show</TableHead>
              {(drillDownBranchId || drillDownTrainerId || viewMode === 'trainer') && <TableHead className="py-6 text-center w-[220px] text-slate-900">Trainer Performance</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isAggregating || isTrainerDailyLoading ? (
              <TableRow><TableCell colSpan={12} className="h-[400px] text-center"><div className="flex flex-col items-center justify-center gap-4 text-center"><Loader2 className="h-12 w-12 animate-spin text-primary" /><p className="text-sm font-bold text-slate-400 uppercase tracking-widest text-center">Aggregating Data...</p></div></TableCell></TableRow>
            ) : drillDownTrainerId ? (
              paginatedStats.map((stat: any, idx) => {
                const wonColors = getPerfColors(stat.wonPerShow); const perfColors = getPerfColors(stat.performancePercent || 0);
                return (
                  <TableRow key={`trainer-daily-${stat.date}-${idx}`} className="hover:bg-slate-50/30 transition-colors text-[13px] border-b border-slate-50 last:border-none text-slate-900 text-center">
                  <TableCell className="py-6 font-bold text-slate-700 text-center whitespace-nowrap w-[200px] pl-6">{format(new Date(stat.date.replace(/-/g, '/')), 'dd MMM yyyy')}</TableCell>
                  <TableCell className="py-6 text-center font-bold text-blue-600 whitespace-nowrap"><button onClick={() => handleKpiClick('revenue', drillDownBranchId!, drillDownTrainerId!, stat.date)} className="hover:underline bg-transparent border-none font-bold text-blue-600">{formatBaht(stat.totalRevenue)}</button></TableCell>
                  <TableCell className="py-6 text-center font-bold text-emerald-600 whitespace-nowrap">{formatBaht(Math.round(stat.commission || 0))}</TableCell>
                  <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap"><button onClick={() => handleKpiClick('appointments', drillDownBranchId!, drillDownTrainerId!, stat.date)} className="hover:underline bg-transparent border-none font-bold text-slate-700">{stat.appointments}</button></TableCell>
                  <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap"><button onClick={() => handleKpiClick('show', drillDownBranchId!, drillDownTrainerId!, stat.date)} className="hover:underline bg-transparent border-none font-bold text-slate-700">{stat.show}</button></TableCell>
                  <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap"><button onClick={() => handleKpiClick('won', drillDownBranchId!, drillDownTrainerId!, stat.date)} className="hover:underline bg-transparent border-none font-bold text-slate-700">{stat.won}</button></TableCell>
                  <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap"><button onClick={() => handleKpiClick('renewUpsale', drillDownBranchId!, drillDownTrainerId!, stat.date)} className="hover:underline bg-transparent border-none font-bold text-slate-700">{stat.renewUpsale}</button></TableCell>
                  <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap"><button onClick={() => handleKpiClick('train', drillDownBranchId!, drillDownTrainerId!, stat.date)} className="hover:underline bg-transparent border-none font-bold text-slate-700">{stat.train}</button></TableCell>
                 
{/* เพิ่ม 2 cells นี้ */}
<TableCell className={cn("py-6 text-center font-bold whitespace-nowrap", getPerfColors(stat.wonPerShow).text)}>
  {stat.wonPerShow.toFixed(1)}%
</TableCell>
<TableCell className="py-6 text-center text-slate-900">
  <div className="flex flex-col items-center whitespace-nowrap">
    <span className={cn("text-[11px] font-black", getPerfColors(stat.performancePercent || 0).text)}>
      {(stat.performancePercent || 0).toFixed(1)}%
    </span>
    <span className="text-xs font-black">{(stat.performanceScore || 0).toLocaleString()}</span>
  </div>
</TableCell>
                 
                  </TableRow>
                );
              })
            ) : drillDownBranchId ? (
              paginatedStats.map((trainer: any, index) => {
                const wonPerShow = trainer.show > 0 ? (trainer.won / trainer.show) * 100 : 0; const wonColors = getPerfColors(wonPerShow); const perfColors = getPerfColors(trainer.performancePercent || 0);
                return (
                  <TableRow key={`branch-drilldown-${trainer.branchId}-${trainer.id}-${index}`} className="hover:bg-slate-50/30 transition-colors text-[13px] group border-b border-slate-50 last:border-none text-slate-900 text-center">
                    <TableCell className="py-6 text-center font-bold text-slate-400 text-slate-900">#{pagination.pageIndex * pagination.pageSize + index + 1}</TableCell>
                    <TableCell className="py-6 font-bold text-blue-600 hover:underline cursor-pointer text-left whitespace-nowrap" onClick={() => handleTrainerClickLoc(trainer.id, trainer.branchId)}>{trainer.name}</TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-900 whitespace-nowrap text-slate-900"><button onClick={() => handleKpiClick('revenue', trainer.branchId, trainer.id)} className="hover:underline bg-transparent border-none font-bold text-slate-900 text-slate-900">{formatBaht(trainer.totalRevenue)}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => handleKpiClick('appointments', trainer.branchId, trainer.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{trainer.appointments}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => handleKpiClick('show', trainer.branchId, trainer.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{trainer.show}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => handleKpiClick('won', trainer.branchId, trainer.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{trainer.won}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => handleKpiClick('renewUpsale', trainer.branchId, trainer.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{trainer.renewUpsale}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => handleKpiClick('train', trainer.branchId, trainer.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{trainer.train}</button></TableCell>
                    <TableCell className={cn("py-6 text-center font-bold whitespace-nowrap text-slate-900", wonColors.text)}>{wonPerShow.toFixed(1)}%</TableCell>
                    <TableCell className="py-6 text-center text-slate-900">
                      <div className="flex flex-col items-center whitespace-nowrap text-slate-900">
                        <span className={cn("text-[11px] font-black", perfColors.text)}>{(trainer.performancePercent || 0).toFixed(1)}%</span>
                        <span className="text-xs font-black">{(trainer.performanceScore || 0).toLocaleString()}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              paginatedStats.map((item: any, index) => {
                const wonPerShow = item.show > 0 ? (item.won / item.show) * 100 : 0; const isBranchMode = viewMode === 'branch'; const wonColors = getPerfColors(wonPerShow);
                return (
                  <TableRow key={isBranchMode ? `branch-${item.id}-${index}` : `trainer-${(item as TrainerSummary).branchId}-${item.id}-${index}`} className="hover:bg-slate-50/30 transition-colors text-[13px] group border-b border-slate-50 last:border-none text-slate-900 text-center">
                    <TableCell className="py-6 text-center font-bold text-slate-400 text-slate-900">#{pagination.pageIndex * pagination.pageSize + index + 1}</TableCell>
                    <TableCell className="py-6 font-bold hover:underline cursor-pointer text-left whitespace-nowrap text-blue-600" onClick={() => isBranchMode ? setDrillDownBranchId(item.id) : handleTrainerClickLoc(item.id, (item as TrainerSummary).branchId)}>{item.name}</TableCell>
                    {!isBranchMode && <TableCell className="py-6 text-center text-blue-600 font-bold text-slate-400 uppercase text-[10px] whitespace-nowrap text-slate-900">{(item as TrainerSummary).branchName}</TableCell>}
                    <TableCell className="py-6 text-center font-bold text-slate-900 whitespace-nowrap text-slate-900"><button onClick={() => isBranchMode ? handleKpiClick('revenue', item.id) : handleKpiClick('revenue', item.branchId, item.id)} className="hover:underline bg-transparent border-none font-bold text-slate-900 text-slate-900">{formatBaht(item.totalRevenue)}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => isBranchMode ? handleKpiClick('appointments', item.id) : handleKpiClick('appointments', item.branchId, item.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{(item.appointments ?? 0).toLocaleString()}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => isBranchMode ? handleKpiClick('show', item.id) : handleKpiClick('show', item.branchId, item.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{(item.show ?? 0).toLocaleString()}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => isBranchMode ? handleKpiClick('won', item.id) : handleKpiClick('won', item.branchId, item.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{(item.won ?? 0).toLocaleString()}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => isBranchMode ? handleKpiClick('renewUpsale', item.id) : handleKpiClick('renewUpsale', item.branchId, item.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{(item.renewUpsale ?? 0).toLocaleString()}</button></TableCell>
                    <TableCell className="py-6 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900"><button onClick={() => isBranchMode ? handleKpiClick('train', item.id) : handleKpiClick('train', item.branchId, item.id)} className="hover:underline bg-transparent border-none font-bold text-slate-700 text-slate-900">{(item.train ?? 0).toLocaleString()}</button></TableCell>
                    <TableCell className={cn("py-8 text-center font-bold whitespace-nowrap text-slate-900", wonColors.text)}>{wonPerShow.toFixed(1)}%</TableCell>
                    {viewMode === 'trainer' && (
                      <TableCell className="py-6 text-center text-slate-900">
                        <div className="flex flex-col items-center whitespace-nowrap text-slate-900">
                          <span className={cn("text-[11px] font-black", getPerfColors(item.performancePercent || 0).text)}>{(item.performancePercent || 0).toFixed(1)}%</span>
                          <span className="text-xs font-black text-slate-900">{(item.performanceScore || 0).toLocaleString()}</span>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {!isAggregating && !drillDownTrainerId && activeList.length > 0 && !isTrainerDailyLoading && (
            <TableFooter className="bg-slate-50/80 font-black border-t-2 border-slate-100 text-slate-900">
              <TableRow className="hover:bg-transparent text-center text-slate-900">
                <TableCell colSpan={drillDownBranchId ? 2 : (viewMode === 'trainer' ? 3 : 2)} className="pl-10 py-6 text-left uppercase text-xs font-black tracking-widest text-slate-500 font-black">TOTAL</TableCell>
                <TableCell className="text-center py-10 text-blue-600 text-xl font-black whitespace-nowrap">{formatBaht(totalsDataValue.revenue)}</TableCell>
                <TableCell className="text-center py-10 text-slate-700 font-bold whitespace-nowrap">{(totalsDataValue.appointments ?? 0).toLocaleString()}</TableCell>
                <TableCell className="text-center py-10 text-slate-700 font-bold whitespace-nowrap">{(totalsDataValue.show ?? 0).toLocaleString()}</TableCell>
                <TableCell className="text-center py-10 text-slate-700 font-bold whitespace-nowrap">{(totalsDataValue.won ?? 0).toLocaleString()}</TableCell>
                <TableCell className="text-center py-10 text-slate-700 font-bold whitespace-nowrap">{(totalsDataValue.renewUpsale ?? 0).toLocaleString()}</TableCell>
                <TableCell className="text-center py-10 text-slate-700 font-bold whitespace-nowrap">{(totalsDataValue.train ?? 0).toLocaleString()}</TableCell>
                <TableCell className="text-center py-10 text-blue-600 font-black text-xl whitespace-nowrap">{totalsDataValue.show > 0 ? `${((totalsDataValue.won / totalsDataValue.show) * 100).toFixed(1)}%` : '0.0%'}</TableCell>
                {(drillDownBranchId || (!drillDownTrainerId && viewMode === 'trainer')) && <TableCell></TableCell>}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      {!isAggregating && !isTrainerDailyLoading && activeList.length > pagination.pageSize && (
        <div className="flex items-center justify-between p-4 border-t bg-white text-slate-900">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider text-slate-900">{activeList.length} items found</div>
          <div className="flex items-center gap-2 text-slate-900">
            <div className="flex items-center gap-2 text-slate-900">
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100 text-slate-900" onClick={() => setPagination(p => ({ ...p, pageIndex: 0 }))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
              <Button variant="outline" size="icon" className="rounded-lg h-8 w-8 border-slate-100 text-slate-900" onClick={() => setPagination(p => ({ ...p, pageIndex: Math.max(0, p.pageIndex - 1) }))} disabled={pagination.pageIndex === 0}><ChevronLeft size={20} /></Button>
            </div>
            <div className="bg-slate-50 px-3 py-1 rounded-lg text-[10px] font-black text-slate-500 uppercase tracking-widest text-slate-900">Page {pagination.pageIndex + 1} / {pageCount}</div>
            <div className="flex items-center gap-2 text-slate-900">
              <Button variant="outline" size="icon" className="rounded-lg h-8 w-8 border-slate-100 bg-blue-50 text-blue-600 border-blue-100 text-slate-900" onClick={() => setPagination(p => ({ ...p, pageIndex: Math.min(pageCount - 1, p.pageIndex + 1) }))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight size={20} /></Button>
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-slate-100 text-slate-900" onClick={() => setPagination(p => ({ ...p, pageIndex: pageCount - 1 }))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={isDetailDialogOpen} onOpenChange={setIsDetailDialogOpen}>
        <DialogContent className="max-w-7xl h-[85vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body">
          <DialogHeader className="p-10 pb-6 bg-white relative text-left border-b text-slate-900">
            <div className="space-y-1 text-left text-slate-900">
              <div className="flex items-center gap-4 text-left text-slate-900">
                {(popupLevel !== 'branch' || isShowByMode) && <Button variant="ghost" size="icon" onClick={handleBackInPopup} className="h-10 w-10 rounded-full hover:bg-slate-100 text-slate-900"><ArrowLeft size={20} /></Button>}
                <div className="text-left text-slate-900">
                  <DialogTitle className="text-2xl font-black tracking-tight uppercase text-left text-slate-900">{detailTitle} DETAILS</DialogTitle>
                  <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left text-slate-900">
                    {popupLevel === 'branch' ? 'SELECT A BRANCH TO SEE ITS CONTRIBUTORS.' :
                      popupLevel === 'trainer' ? `BRANCH: ${targetBranches.find(b => b.id === popupBranchId)?.name || 'N/A'}` :
                        `TRAINER: ${usersLookupMap.get(popupTrainerId || '') || 'N/A'}`}
                  </DialogDescription>
                </div>
              </div>
            </div>
          </DialogHeader>
          <div className="px-10 pb-10 flex flex-col flex-1 min-h-0 overflow-hidden text-slate-900">
            <div className="overflow-y-auto custom-scrollbar mt-6 min-h-0 flex-1 text-slate-900" style={{ minHeight: 0 }}>
              {isDetailLoading && popupLevel === 'detail' ? (
                <div className="flex flex-col items-center justify-center py-20 gap-4 text-center text-slate-900"><Loader2 className="h-12 w-12 animate-spin text-orange-500" /><p className="text-sm font-bold text-slate-400 uppercase tracking-widest text-slate-900">Loading Details...</p></div>
              ) : popupLevel === 'branch' ? (
                <div className="border border-slate-50 rounded-[2rem] overflow-hidden shadow-sm text-slate-900">
                  <Table>
                    <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[13px] font-black text-slate-400 uppercase tracking-wider border-b text-slate-900"><TableHead className="py-4 pl-10 text-left uppercase text-slate-900">Branch Name</TableHead><TableHead className="text-center py-4 pr-10 uppercase text-slate-900">VALUE</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {branchSummaries.map((b, bIdx) => (
                        <TableRow key={`${b.id}-popup-${bIdx}`} className="hover:bg-slate-50/50 transition-colors cursor-pointer border-b border-slate-50 last:border-none text-slate-900" onClick={() => handleBranchSelectInPopup(b.id)}>
                          <TableCell className="py-5 pl-10 font-bold text-blue-600 flex items-center gap-3 text-left"><Building size={16} className="text-slate-400" />{b.name}</TableCell>
                          <TableCell className="py-5 pr-10 text-center font-black text-slate-900 text-base">{popupType === 'revenue' ? formatBaht(b.totalRevenue) : (getKpiValue(b, popupType) || 0).toLocaleString()}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter className="bg-slate-50/80 border-t-2 border-slate-100">
                      <TableRow className="hover:bg-transparent">
                        <TableCell className="py-5 pl-10 text-left text-xs font-black uppercase tracking-widest text-slate-500">TOTAL</TableCell>
                        <TableCell className="py-5 pr-10 text-center font-black text-blue-600 text-base">
                          {popupType === 'revenue'
                            ? formatBaht(branchSummaries.reduce((s, b) => s + b.totalRevenue, 0))
                            : branchSummaries.reduce((s, b) => s + (getKpiValue(b, popupType) || 0), 0).toLocaleString()
                          }
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              ) : popupLevel === 'trainer' ? (
                <div className="border border-slate-50 rounded-[2rem] overflow-hidden shadow-sm text-slate-900">
                  <Table>
                    <TableHeader><TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[13px] font-black text-slate-400 uppercase tracking-wider border-b text-slate-900"><TableHead className="py-4 pl-10 text-left uppercase text-slate-900">Staff Name</TableHead><TableHead className="text-center py-4 pr-10 uppercase text-slate-900">VALUE</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {trainerSummaries.filter(t => t.branchId === popupBranchId).map((t, tIdx) => (
                        <TableRow key={`${t.branchId}-${t.id}-popup-${tIdx}`} className="hover:bg-slate-50/30 transition-colors cursor-pointer border-b border-slate-50 last:border-none text-slate-900" onClick={() => handleTrainerSelectInPopup(t.id)}>
                          <TableCell className="py-5 pl-10 font-bold text-blue-600 flex items-center gap-3 text-left"><User size={16} className="text-slate-400" />{t.name}</TableCell>
                          <TableCell className="py-5 pr-10 text-center font-black text-slate-900 text-base">{popupType === 'revenue' ? formatBaht(t.totalRevenue) : (getKpiValue(t, popupType) || 0).toLocaleString()}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter className="bg-slate-50/80 border-t-2 border-slate-100">
                      <TableRow className="hover:bg-transparent">
                        <TableCell className="py-5 pl-10 text-left text-xs font-black uppercase tracking-widest text-slate-500">TOTAL</TableCell>
                        <TableCell className="py-5 pr-10 text-center font-black text-blue-600 text-base">
                          {popupType === 'revenue'
                            ? formatBaht(trainerSummaries.filter(t => t.branchId === popupBranchId).reduce((s, t) => s + t.totalRevenue, 0))
                            : trainerSummaries.filter(t => t.branchId === popupBranchId).reduce((s, t) => s + (getKpiValue(t, popupType) || 0), 0).toLocaleString()
                          }
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              ) : (
                <div className="border border-slate-50 rounded-[2rem] overflow-hidden shadow-sm text-slate-900">
                  <Table>
                    <TableHeader><TableRow className="bg-slate-50/30 text-[10px] font-black text-slate-300 uppercase tracking-widest border-b text-slate-900">
                      <TableHead className="py-6 pl-10 text-left uppercase whitespace-nowrap text-slate-900">ชื่อลูกค้า</TableHead>
                      {popupType === 'revenue' && (
                        <>
                          <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">ยอดเงิน</TableHead>
                          <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">วันที่ชำระ</TableHead>
                        </>
                      )}
                      {popupType !== 'revenue' && (popupType === 'show' || popupType === 'won') && (
                        <>
                          <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">Won By 1</TableHead>
                          <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">datewonby1</TableHead>
                        </>
                      )}
                      {popupType !== 'revenue' && <>
                        {popupType === 'renewUpsale' && (
                          <>
                            <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">Won By 2</TableHead>
                            <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">datewonby2</TableHead>
                          </>
                        )}
                        <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">NOTE</TableHead>
                        <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900">TASK</TableHead>
                        {popupType === 'train' && (
                          <>
                            <TableHead className="py-6 text-center uppercase whitespace-nowrap text-slate-900 text-slate-900">วันนัด</TableHead>
                            <TableHead className="py-6 pr-10 text-center uppercase whitespace-nowrap text-slate-900 text-slate-900">Status Progress</TableHead>
                          </>
                        )}
                        {popupType === 'won' || popupType === 'train' || popupType === 'renewUpsale' ? (
                          <TableHead className="py-6 pr-10 text-center uppercase whitespace-nowrap text-slate-900">วันที่สิ้นสุด</TableHead>
                        ) : (
                          <TableHead className="py-6 pr-10 text-center uppercase whitespace-nowrap text-slate-900">วันนัด</TableHead>
                        )}
                      </>}
                    </TableRow></TableHeader>
                    <TableBody>
                      {paginatedDetailList.length === 0 ? (
                        <TableRow><TableCell colSpan={popupType === 'show' || popupType === 'won' || popupType === 'renewUpsale' ? 8 : (popupType === 'won' || popupType === 'train' ? 7 : 6)} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-slate-900">No data found</TableCell></TableRow>
                      ) : (
                        paginatedDetailList.map((item, detailIdx) => {
                          const data = extraData[item.contactId];
                          return (
                            <TableRow key={`${item.id}-${detailIdx}-detail`} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] text-slate-900">
                              <TableCell className="py-5 pl-10 text-left text-slate-900">
                                <div className="flex items-center gap-4 text-slate-900">
                                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 flex-shrink-0 text-slate-900"><User size={18} /></div>
                                  <div className="flex flex-col text-left text-slate-900">
                                    <Link
                                      href={`/member-progress/${item.id}?branchId=${item.branchId}`}
                                      className="text-sm font-bold text-blue-600 hover:underline whitespace-nowrap"
                                    >
                                      {item.contact}
                                    </Link>
                                    <span className="text-[10px] font-mono text-slate-400 text-slate-900">ID: {item.contactId || '-'}</span>
                                  </div>
                                </div>
                              </TableCell>
                              {popupType === 'revenue' && (
                                <>
                                  <TableCell className="py-5 text-center font-black text-blue-600 whitespace-nowrap text-slate-900">
                                    {formatBaht(item.amount)}
                                  </TableCell>
                                  <TableCell className="py-5 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900">
                                    {item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}
                                  </TableCell>
                                </>
                              )}
                              {(popupType === 'show' || popupType === 'won') && (
                                <>
                                  <TableCell className="py-5 text-center font-medium text-slate-700 capitalize text-slate-900">{item.wonBy1Value || '-'}</TableCell>
                                  <TableCell className="py-5 text-center font-medium text-slate-700 text-slate-900">{item.wonBy1Date || '-'}</TableCell>
                                </>
                              )}
                              {popupType === 'renewUpsale' && (
                                <>
                                  <TableCell className="py-5 text-center font-medium text-slate-700 capitalize text-slate-900">{item.wonBy2Value || '-'}</TableCell>
                                  <TableCell className="py-5 text-center font-medium text-slate-700 text-slate-900">{item.wonBy2Date || '-'}</TableCell>
                                </>
                              )}
                              {popupType !== 'revenue' && <>
                                <TableCell className="py-5 text-center max-w-[200px] text-slate-900">
                                  {data?.isLoading ? <Loader2 className="h-4 w-4 animate-spin mx-auto text-primary text-slate-900" /> :
                                    data?.note?.body && !data.note.body.includes("Error") && data.note.body !== 'No notes found.' ? (
                                      <div className="text-[11px] leading-tight line-clamp-3 text-slate-600 text-left text-slate-900" dangerouslySetInnerHTML={{ __html: data.note.body }} />
                                    ) : <span className="text-[11px] text-slate-300 italic text-slate-900 text-slate-900">No Note</span>}
                                </TableCell>
                                <TableCell className="py-5 text-center max-w-[150px] text-slate-900">
                                  {data?.isLoading ? <Loader2 className="h-4 w-4 animate-spin mx-auto text-primary text-slate-900" /> :
                                    data?.task?.title && !data.task.title.includes("Error") && data.task.title !== 'No tasks found.' ? (
                                      <div className="text-[11px] leading-tight line-clamp-3 text-slate-600 text-left text-slate-900">{data.task.title}</div>
                                    ) : <span className="text-[11px] text-slate-300 italic text-slate-900 text-slate-900">No Task</span>}
                                </TableCell>
                                {popupType === 'train' && (
                                  <>
                                    <TableCell className="py-5 text-center text-sm font-bold text-slate-700 whitespace-nowrap text-slate-900">
                                      {item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}
                                    </TableCell>
                                    <TableCell className="py-5 text-center text-slate-900">
                                      <Badge variant={item.statusProgress === 'good' ? 'default' : item.statusProgress === 'bad' ? 'destructive' : 'outline'} className={cn(item.statusProgress === 'good' && "bg-green-100 text-green-800", "uppercase text-[10px] text-slate-900")}>
                                        {item.statusProgress || '-'}
                                      </Badge>
                                    </TableCell>
                                  </>
                                )}
                                {popupType === 'won' || popupType === 'train' || popupType === 'renewUpsale' ? (
                                  <TableCell className="py-5 pr-10 text-center text-sm font-bold text-slate-700 whitespace-nowrap text-slate-900">{item.endDate}</TableCell>
                                ) : (
                                  <TableCell className="py-5 pr-10 text-center text-sm font-bold text-slate-700 whitespace-nowrap text-slate-900">
                                    {item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}
                                  </TableCell>
                                )}
                              </>}
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
            {!isDetailLoading && detailList.length > 0 && (
              <div className="flex items-center justify-between mt-8 text-slate-900">
                <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
                  {detailList.length} total found
                </span>
                {detailList.length > DETAIL_PAGE_SIZE && (
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400 text-slate-900" onClick={() => setDetailPageIndex(prev => Math.max(0, prev - 1))} disabled={detailPageIndex === 0}><ChevronLeft size={20} /></Button>
                    <span className="text-xs font-bold text-slate-400 px-4 text-slate-900">Page {detailPageIndex + 1} / {detailPageCountFinal}</span>
                    <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400 text-slate-900" onClick={() => setDetailPageIndex(prev => Math.min(detailPageCountFinal - 1, prev + 1))} disabled={detailPageIndex >= detailPageCountFinal - 1}><ChevronRight size={20} /></Button>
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
