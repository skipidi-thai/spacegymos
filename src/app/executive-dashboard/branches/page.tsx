'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useUser as useUserHook, useFirestore, useMemoFirebase, useCollection, useDoc } from '@/firebase';
import { collection, getDocs, doc, query, orderBy, getDoc, updateDoc, where } from 'firebase/firestore'; 
import { startOfDay, endOfDay, format, startOfMonth, endOfMonth, subDays, addDays } from 'date-fns'; 
import {
  Loader2,
  ArrowLeft,
  Crown,
  Users,
  TrendingUp,
  ChevronDown,
  Filter,
  User as UserIcon,
  CheckCircle,
  StickyNote as NoteIcon,
  CheckSquare,
  X,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Table as TableIcon,
  Calendar,
  AlarmClock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type {
  Branch, GhlOpportunity, GHLAppointment, GHLCalendar,
  GHLContact, GHLInvoice, CustomerProgress, UserProfile, Role
} from '@/lib/types';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import Link from 'next/link';

// ── Constants ─────────────────────────────────────────────────────
const DETAIL_PAGE_SIZE = 50;

// ── Types ─────────────────────────────────────────────────────────
interface GHLUser {
  id: string;
  name: string;
  jobPosition?: string;
}

interface BranchSummaryRow {
  id: string;
  name: string;
  ptCount: number;
  ptList: { id: string; name: string }[];
  revenue: number;
  leads: number;
  appt: number;
  show: number;
  won: number;
  training: number;
  order: number;
}

interface DetailItem {
  id: string;
  contact: string;
  contactId: string;
  branchId: string;
  branch: string;
  ptName: string;
  telesalesName: string;
  amount?: number;
  paidDate?: string;
  dateTime: string;
  invoiceNumber?: string;
  status?: string;
  dateAddedAppt?: string;
  adName?: string;
  stageName?: string;
  packageName?: string;
  purchasedDate?: string;
  endDate?: string;
  purchasedCount?: number;
  attendedCount?: number;
  remainingCount?: number;
}

// ── Helpers ───────────────────────────────────────────────────────
const parseMoney = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
};

const formatBaht = (amount: number) =>
  `฿${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

// ── NoteCell ─────────────────────────────────────────────────────
function NoteCell({ body, date }: { body?: string; date?: string }) {
  const [open, setOpen] = useState(false);
  if (!body || body === 'No notes found.') return <span className="text-[11px] text-slate-300 italic">No Note</span>;
  
  const plainText = body.replace(/<[^>]*>/g, '').trim();
  const isLong = plainText.length > 80;
  const formattedDate = date ? (() => { try { return format(new Date(date), 'dd/MM/yyyy HH:mm'); } catch { return date; } })() : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className={cn('text-left w-full group flex flex-col gap-1', isLong ? 'cursor-pointer' : 'cursor-default')} onClick={() => isLong && setOpen(true)}>
          {formattedDate && <span className="text-[10px] text-slate-400 font-mono mb-0.5">📅 {formattedDate}</span>}
          <div className="flex items-start gap-1.5 text-left text-slate-900">
            <NoteIcon size={12} className="text-amber-400 mt-0.5 flex-shrink-0" />
            <span className={cn('text-[11px] leading-relaxed text-slate-600 text-left', isLong && 'group-hover:text-blue-600 transition-colors')}
              style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
              dangerouslySetInnerHTML={{ __html: body }} />
          </div>
          {isLong && <span className="text-[10px] text-blue-400 font-semibold mt-0.5 block group-hover:underline text-left">อ่านเพิ่มเติม →</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="start" className="w-[420px] max-h-[60vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border border-slate-100 bg-white text-slate-900">
        <div className="p-4 bg-amber-50/60 border-b border-amber-100 flex items-center justify-between gap-2 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <NoteIcon size={14} className="text-amber-500" />
            <span className="text-xs font-black text-amber-700 uppercase tracking-widest">Note</span>
          </div>
          {formattedDate && <span className="text-[10px] text-amber-600 font-mono bg-amber-100/50 px-2 py-0.5 rounded-full">{formattedDate}</span>}
        </div>
        <div className="p-4 text-[13px] leading-relaxed text-slate-700 prose prose-sm max-w-none text-left" dangerouslySetInnerHTML={{ __html: body }} />
      </PopoverContent>
    </Popover>
  );
}

// ── TaskCell ─────────────────────────────────────────────────────
function TaskCell({ title, body, dueDate, dateAdded }: { title?: string; body?: string; dueDate?: string; dateAdded?: string }) {
  const [open, setOpen] = useState(false);
  if (!title || title === 'No tasks found.') return <span className="text-[11px] text-slate-300 italic">No Task</span>;
  
  const plainBody = body ? body.replace(/<[^>]*>/g, '').trim() : '';
  const hasBody = plainBody.length > 0;
  const isClickable = hasBody || !!dueDate || !!dateAdded;
  
  const formattedDue = dueDate ? (() => { try { return format(new Date(dueDate), 'dd/MM/yyyy HH:mm'); } catch { return dueDate; } })() : null;
  const formattedAdded = dateAdded ? (() => { try { return format(new Date(dateAdded), 'dd/MM/yyyy HH:mm'); } catch { return dateAdded; } })() : null;
  
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className={cn('text-left w-full group flex flex-col gap-1', isClickable ? 'cursor-pointer' : 'cursor-default')} onClick={() => isClickable && setOpen(true)}>
          {(formattedAdded || formattedDue) && (
            <div className="flex flex-col gap-0.5 mb-0.5 text-[9px] text-slate-400 font-mono">
              {formattedAdded && <span>➕ Added: {formattedAdded}</span>}
              {formattedDue && <span className="text-rose-400">⏰ Due: {formattedDue}</span>}
            </div>
          )}
          <div className="flex items-start gap-1.5 text-left">
            <CheckSquare size={12} className="text-sky-400 mt-0.5 flex-shrink-0" />
            <span className={cn('text-[11px] leading-relaxed text-slate-600 text-left', isClickable && 'group-hover:text-blue-600 transition-colors')}
              style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {title}
            </span>
          </div>
          {isClickable && <span className="text-[10px] text-blue-400 font-semibold mt-0.5 block group-hover:underline text-left">อ่านเพิ่มเติม →</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="start" className="w-[420px] max-h-[55vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border border-slate-100 bg-white text-slate-900">
        <div className="p-4 bg-sky-50/60 border-b border-sky-100 flex items-center justify-between gap-2 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <CheckSquare size={14} className="text-sky-500" />
            <span className="text-xs font-black text-sky-700 uppercase tracking-widest">Task</span>
          </div>
          <div className="flex flex-col items-end gap-1">
            {formattedAdded && <span className="text-[10px] text-sky-600 font-mono bg-sky-100/50 px-2 py-0.5 rounded-full">Added: {formattedAdded}</span>}
            {formattedDue && <span className="text-[10px] text-rose-500 font-mono bg-rose-100/50 px-2 py-0.5 rounded-full">Due: {formattedDue}</span>}
          </div>
        </div>
        <div className="p-4 space-y-3 text-left">
          <p className="text-[13px] leading-relaxed text-slate-800 font-semibold">{title}</p>
          {hasBody && <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-3"><div className="text-[12px] leading-relaxed text-slate-600 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: body! }} /></div>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── ContactCell ───────────────────────────────────────────────────
function ContactCell({ item }: { item: DetailItem }) {
  return (
    <div className="flex flex-col text-left">
      <Link href={`/member-progress/${item.id}?branchId=${item.branchId}`} className="font-bold text-blue-600 hover:underline">{item.contact}</Link>
      <span className="text-[10px] font-mono text-slate-400">ID: {item.contactId}</span>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────
export default function BranchExecutiveSummaryPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const firestore = useFirestore();
  const { user } = useUserHook();
  const { toast } = useToast();

  const [date, setDate] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: today, to: today };
  });

  const [isLoading, setIsLoading] = useState(false);
  const [branchSummaries, setBranchSummaries] = useState<BranchSummaryRow[]>([]);
  const [sortBy, setSortBy] = useState("เรียงตามสาขา");
  const [sortOpen, setSortOpen] = useState(false);

  // ── Popup State ──
  const [popupOpen, setPopupOpen] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [popupType, setPopupType] = useState<'revenue' | 'leads' | 'appt' | 'show' | 'won' | 'training' | null>(null);

  const detailTitleMap = {
    revenue: "REVENUE",
    leads: "LEADS",
    appt: "APPOINTMENTS",
    show: "SHOW",
    won: "WON",
    training: "TRAINING"
  };

  const [detailList, setDetailList] = useState<DetailItem[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailPageIndex, setDetailPageIndex] = useState(0);

  // Extra Data State
  const [extraData, setExtraData] = useState<Record<string, any>>({});
  const pendingRequests = useRef<Set<string>>(new Set());

  const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
  const { data: allBranches } = useCollection<Branch>(branchesQuery);

  const userProfileQuery = useMemoFirebase(() => user ? doc(firestore!, 'employees', user.uid) : null, [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const userRole = useMemo(() => { if (!userProfile || !roles) return null; return roles.find(r => r.id === userProfile.roleId); }, [userProfile, roles]);
  const permissions = useMemo(() => { if (!userRole?.permissions) return {} as any; try { return JSON.parse(userRole.permissions); } catch { return {}; } }, [userRole]);
  const isSuperadmin = useMemo(() => { if (user?.email === 'admin@skipidi.com') return true; return userRole?.name?.toLowerCase() === 'superadmin'; }, [user, userRole]);

  // ✅ Filtering Branches Based on Permissions
  const permittedBranches = useMemo(() => {
    if (!allBranches) return [];
    if (isSuperadmin) return allBranches;
    const ep = permissions.view_executive_dashboard;
    if (ep && typeof ep === 'object') {
      return allBranches.filter(b => ep[b.id] === true);
    }
    return [];
  }, [allBranches, isSuperadmin, permissions]);

  const fetchExtraData = useCallback(async (contactId: string, bId: string) => {
    if (!allBranches || !contactId || pendingRequests.current.has(contactId)) return;
    const bObj = allBranches.find(b => b.id === bId);
    if (!bObj) return;

    pendingRequests.current.add(contactId);
    setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));

    const headers: HeadersInit = { 'Accept': 'application/json' };
    let version = 'v1'; let key = ''; let locId = '';
    if (bObj.contactsV2ApiKey) { version = 'v2'; key = bObj.contactsV2ApiKey; locId = bObj.contactsLocationId || ''; }
    else { key = bObj.contactsApiKey || ''; }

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
          task: taskData?.tasks?.[0] ? { 
            title: taskData.tasks[0].title, 
            body: taskData.tasks[0].body, 
            dueDate: taskData.tasks[0].dueDate, 
            dateAdded: taskData.tasks[0].dateAdded || taskData.tasks[0].createdAt,
            userId: taskData.tasks[0].assignedTo || taskData.tasks[0].assignedUserId 
          } : undefined,
          isLoading: false
        }
      }));
    } catch {
      setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Failed' } }));
    } finally {
      pendingRequests.current.delete(contactId);
    }
  }, [allBranches]);

  const aggregateAllBranches = useCallback(async () => {
    if (!firestore || permittedBranches.length === 0) {
      setBranchSummaries([]);
      return;
    }
    setIsLoading(true);

    const fromDate = date?.from ? startOfDay(date.from) : startOfDay(new Date());
    const toDate = date?.to ? endOfDay(date.to) : endOfDay(fromDate);

    const queryFromStr = subDays(fromDate, 2).toISOString();
    const queryToStr = addDays(toDate, 2).toISOString();

    try {
      const results = await Promise.all(permittedBranches.map(async (branch) => {
        const branchPath = `branches/${branch.id}`;
        
        const [mainInvoicesSnap, whoOpenSnap, oppsSnap, apptsSnap, calendarsSnap, contactsSnap, usersSnap] = await Promise.all([
          getDocs(query(collection(firestore, branchPath, 'ghl_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
          getDocs(query(collection(firestore, branchPath, 'who_open_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
          getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
          getDocs(query(collection(firestore, branchPath, 'ghl_appointments'), where('startTime', '>=', queryFromStr), where('startTime', '<=', queryToStr))),
          getDocs(collection(firestore, branchPath, 'ghl_calendars')),
          getDocs(query(collection(firestore, branchPath, 'ghl_contacts'), where('dateAdded', '>=', queryFromStr), where('dateAdded', '<=', queryToStr))).catch(() => ({ docs: [] })),
          getDocs(collection(firestore, branchPath, 'ghl_users')),
        ]);

        const mainInvoices = mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
        const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
        const appointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const contacts = (contactsSnap as any).docs.map((d: any) => d.data() as GHLContact);
        const usersList = usersSnap.docs.map(d => d.data() as GHLUser);

        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
        const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

        // คำนวณ Revenue โดยดึงข้อมูลยอดเงินจาก mainInvoices
        const rev = mainInvoices.filter(inv => {
          const s = (inv.status || '').toLowerCase();
          return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
        }).reduce((sum, inv) => sum + parseMoney(inv.amount || inv.total), 0);

        const leads = contacts.filter(c => {
          const created = c.dateAdded || (c as any).createdAt;
          if (!created) return false;
          const d = new Date(created);
          return d >= fromDate && d <= toDate;
        }).length;

        const appts = ttCalendar ? appointments.filter(app => app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate).length : 0;

        const showed = ttCalendar ? appointments.filter(app => {
          const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
          return app.calendarId === ttCalendar.id && ['confirmed', 'showed'].includes(s) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
        }).length : 0;

        const contactToLatestOppMap = new Map<string, GhlOpportunity>();
        opportunities.forEach(opp => {
          const cId = opp.contact?.id || (opp as any).contactId;
          if (!cId) return;
          const current = contactToLatestOppMap.get(cId);
          if (!current || new Date(opp.updatedAt || opp.createdAt).getTime() > new Date(current.updatedAt || current.createdAt).getTime()) {
            contactToLatestOppMap.set(cId, opp);
          }
        });

        const wonCount = Array.from(contactToLatestOppMap.values()).filter(opp => {
          if (opp.status !== 'won') return false;
          const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
          if (!dStr) return false;
          const d = new Date(dStr);
          return d >= fromDate && d <= toDate;
        }).length;

        const trainCount = trainingCalendar ? appointments.filter(app => {
          const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
          return app.calendarId === trainingCalendar.id && ['confirmed', 'showed'].includes(s) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
        }).length : 0;

        const validTrainerIds = new Set(usersList.filter(u => (u.jobPosition || '').trim().toLowerCase() === 'trainer').map(u => u.id));
        const activeTrainerIds = new Set<string>();

        appointments.forEach(app => {
          if (app.startTime) {
            const aDate = new Date(app.startTime);
            if (aDate >= fromDate && aDate <= toDate) {
              const tId = app.assignedUserId || app.user?.id; 
              
              const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
              const isCancelled = ['cancelled', 'deleted'].includes(s);
              
              const isTargetCalendar = (ttCalendar && app.calendarId === ttCalendar.id) || 
                                       (trainingCalendar && app.calendarId === trainingCalendar.id);
        
              if (tId && validTrainerIds.has(tId) && isTargetCalendar && !isCancelled) {
                activeTrainerIds.add(tId);
              }
            }
          }
        });

        const ptList = Array.from(activeTrainerIds).map(id => {
          const u = usersList.find(user => user.id === id);
          return { id, name: u?.name || 'Unknown Trainer' };
        }).sort((a, b) => a.name.localeCompare(b.name));

        const ptCount = ptList.length;

        return {
          id: branch.id, name: branch.name, order: branch.order || 0,
          ptCount, ptList,
          revenue: rev, leads, appt: appts, show: showed, won: wonCount, training: trainCount
        };
      }));

      setBranchSummaries(results);
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to aggregate branch data.' });
    } finally {
      setIsLoading(false);
    }
  }, [firestore, permittedBranches, date, toast]);

  useEffect(() => { aggregateAllBranches(); }, [aggregateAllBranches]);

  const sortedBranchData = useMemo(() => {
    const data = [...branchSummaries];
    if (sortBy === "เรียงตามสาขา") return data.sort((a, b) => a.order - b.order);
    if (sortBy === "เรียงตาม REVENUE") return data.sort((a, b) => b.revenue - a.revenue);
    if (sortBy === "เรียงตาม %WON/SHOW") return data.sort((a, b) => { const rateA = a.show > 0 ? a.won / a.show : 0; const rateB = b.show > 0 ? b.won / b.show : 0; return rateB - rateA; });
    return data;
  }, [branchSummaries, sortBy]);

  const totals = useMemo(() => sortedBranchData.reduce((acc, row) => {
    acc.ptCount += row.ptCount;
    acc.revenue += row.revenue; acc.leads += row.leads; acc.appt += row.appt; acc.show += row.show;
    acc.won += row.won; acc.training += row.training;
    return acc;
  }, { ptCount: 0, revenue: 0, leads: 0, appt: 0, show: 0, won: 0, training: 0 }), [sortedBranchData]);

  const buildStageIdToName = useCallback(async (bId: string): Promise<Map<string, string>> => {
    const map = new Map<string, string>();
    const bObj = permittedBranches?.find(b => b.id === bId);
    if (!bObj?.opportunitiesV2ApiKey || !bObj?.opportunitiesLocationId) return map;
    try {
      const res = await fetch(
        `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${bObj.opportunitiesLocationId.trim()}`,
        {
          headers: {
            'Authorization': `Bearer ${bObj.opportunitiesV2ApiKey.trim()}`,
            'Version': '2021-07-28',
            'Accept': 'application/json',
          },
        }
      );
      if (res.ok) {
        const data = await res.json();
        data.pipelines?.forEach((p: any) =>
          p.stages?.forEach((s: any) => map.set(s.id, s.name.trim()))
        );
      }
    } catch (e) { }
    return map;
  }, [permittedBranches]);

  const handleKpiClick = async (bId: string, type: typeof popupType) => {
    setSelectedBranchId(bId);
    setPopupType(type);
    setPopupOpen(true);
    setIsDetailLoading(true);
    setDetailList([]);
    setDetailPageIndex(0);
    setExtraData({});

    const fromDate = date?.from ? startOfDay(date.from) : startOfDay(new Date());
    const toDate = date?.to ? endOfDay(date.to) : endOfDay(fromDate);
    const queryFromStr = subDays(fromDate, 2).toISOString();
    const queryToStr = addDays(toDate, 2).toISOString();

    try {
      const targetBranches = bId === 'all' ? (permittedBranches || []) : (permittedBranches?.filter(b => b.id === bId) || []);
      let combinedList: DetailItem[] = [];

      await Promise.all(targetBranches.map(async (targetBranch) => {
        const currentBId = targetBranch.id;
        const stageIdToName = await buildStageIdToName(currentBId);
        const branchPath = `branches/${currentBId}`;

        // 1. ดึง Calendars มาก่อน
        const calendarsSnap = await getDocs(collection(firestore!, branchPath, 'ghl_calendars'));
        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
        const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

        // 2. ดึงข้อมูลที่เหลือพร้อมประวัติ T-T (เปลี่ยนดึง invoices หลักมาด้วย)
        const [mainInvoicesSnap, whoOpenSnap, oppsSnap, apptsSnap, ttApptsSnap, usersSnap, contactsSnap] = await Promise.all([
          getDocs(query(collection(firestore!, branchPath, 'ghl_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
          getDocs(query(collection(firestore!, branchPath, 'who_open_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
          getDocs(collection(firestore!, branchPath, 'ghl_opportunities')),
          getDocs(query(collection(firestore!, branchPath, 'ghl_appointments'), where('startTime', '>=', queryFromStr), where('startTime', '<=', queryToStr))),
          ttCalendar ? getDocs(query(collection(firestore!, branchPath, 'ghl_appointments'), where('calendarId', '==', ttCalendar.id))) : Promise.resolve({ docs: [] }),
          getDocs(collection(firestore!, branchPath, 'ghl_users')),
          getDocs(collection(firestore!, branchPath, 'ghl_contacts')).catch(() => ({ docs: [] })), 
        ]);

        const mainInvoices = mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
        const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
        
        // สร้าง Map จับคู่ Invoice Number กับ ID ของ Trainer (assignedTo)
        const invoiceTrainerMap = new Map<string, string>();
        whoOpenInvoices.forEach(inv => {
          if (inv.invoiceNumber && inv.assignedTo) {
            invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
          }
        });

        const usersList = usersSnap.docs.map(d => ({ id: d.id, ...d.data() } as GHLUser));
        const usersMap = new Map(usersList.map(u => [u.id, u.name]));
        const teleStaffIds = new Set(usersList.filter(u => { const job = (u.jobPosition || '').toLowerCase(); return job === 'telesales' || job === 'marketing'; }).map(u => u.id));
        const validTrainerIds = new Set(usersList.filter(u => (u.jobPosition || '').trim().toLowerCase() === 'trainer').map(u => u.id));

        const contactsMap = new Map((contactsSnap as any).docs.map((d: any) => [d.id, d.data() as GHLContact]));
        const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
        const contacts = (contactsSnap as any).docs.map((d: any) => d.data() as GHLContact);

        const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
        const ttAppts = ttApptsSnap.docs.map(d => d.data() as GHLAppointment);

        // 3. สร้างแผนที่ชื่อ Telesales แบบครอบคลุม
        const contactToAgentMap = new Map<string, string>();
        ttAppts
          // ✅ เปลี่ยนเป็น b - a เพื่อดึงนัดหมาย T-T ที่ startTime ใหม่ล่าสุดขึ้นมาก่อน
          .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
          .forEach(app => {
            const cId = app.contactId || app.contact?.id;
            const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || '';
            if (cId && bookerId && teleStaffIds.has(bookerId) && !contactToAgentMap.has(cId)) {
              contactToAgentMap.set(cId, bookerId);
            }
          });

        const contactToLatestOppMap = new Map<string, GhlOpportunity>();
        opportunities.forEach(o => {
          const cId = o.contact?.id || (o as any).contactId;
          if (!cId) return;
          const cur = contactToLatestOppMap.get(cId);
          if (!cur || new Date(o.updatedAt || o.createdAt).getTime() > new Date(cur.updatedAt || cur.createdAt).getTime()) {
            contactToLatestOppMap.set(cId, o);
          }
        });

        const getStaffName = (id?: string | null) => {
          if (!id || id === 'unassigned') return 'Unassigned';
          return usersMap.get(id) || `Staff (${id.substring(0, 5)})`;
        };

        const getContactName = (id?: string) => {
          const c = id ? contactsMap.get(id) : null;
          return c ? (`${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown') : 'Unknown';
        };

        const getTelesalesName = (contactId: string, oppAssignedTo?: string) => {
          const teleId = contactToAgentMap.get(contactId) || (oppAssignedTo && teleStaffIds.has(oppAssignedTo) ? oppAssignedTo : null);
          return teleId ? (usersMap.get(teleId) || '-') : '-';
        };

        const resolveTrainerId = (rawId: string | undefined | null): string => {
          const id = rawId || 'unassigned';
          if (id !== 'unassigned' && !validTrainerIds.has(id)) return 'unassigned';
          return id;
        };

        const resolveStageName = (opp: GhlOpportunity | undefined): string => {
          if (!opp) return '-';
          const stageId = (opp as any).pipelineStageId;
          if (stageId && stageIdToName.has(stageId)) return stageIdToName.get(stageId)!;
          return (opp as any).pipelineStageName || '-';
        };

        let list: DetailItem[] = [];

        if (type === 'revenue') {
          // ใช้ mainInvoices (ghl_invoices)
          list = mainInvoices
            .filter(inv => {
              const s = (inv.status || '').toLowerCase();
              return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
            })
            .map(inv => {
              const cId = inv.contactDetails?.id || (inv as any).contactId || '';
              const opp = contactToLatestOppMap.get(cId);
              
              // Sync ข้อมูล Trainer ID จาก Map ถ้าไม่มีให้ fallback ไปใช้ assignedTo ปกติ
              const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
              const trainerId = resolveTrainerId(mappedTrainerId || inv.assignedTo);
              
              return {
                id: opp?.id || inv.id,
                contact: inv.contactDetails?.name || getContactName(cId), contactId: cId,
                branchId: currentBId, branch: targetBranch.name || '-',
                ptName: getStaffName(trainerId), telesalesName: getTelesalesName(cId, opp?.assignedTo),
                amount: parseMoney(inv.amount || inv.total), paidDate: inv.createdAt ? format(new Date(inv.createdAt), 'dd/MM/yyyy HH:mm') : '-',
                dateTime: inv.createdAt || '-', invoiceNumber: inv.invoiceNumber || 'N/A', status: inv.status || 'paid'
              };
            });

        } else if (type === 'appt' || type === 'show') {
          const targetCal = ttCalendar;
          if (targetCal) {
            list = allAppts
              .filter(app => {
                if (app.calendarId !== targetCal.id || !app.startTime) return false;
                const aDate = new Date(app.startTime);
                if (aDate < fromDate || aDate > toDate) return false;
                if (type === 'appt') return true;
                const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                return ['confirmed', 'showed'].includes(s);
              })
              .map(app => {
                const cId = app.contactId || app.contact?.id || '';
                const opp = contactToLatestOppMap.get(cId);
                const contact = contactsMap.get(cId);
                const trainerId = resolveTrainerId(app.assignedUserId || app.user?.id);
                return {
                  id: opp?.id || app.id,
                  contact: getContactName(cId), contactId: cId,
                  branchId: currentBId, branch: targetBranch.name || '-',
                  ptName: getStaffName(trainerId), telesalesName: getTelesalesName(cId, opp?.assignedTo),
                  adName: contact?.attributions?.[0]?.utmCampaign || '',
                  stageName: resolveStageName(opp),
                  dateTime: app.startTime, status: app.appointmentStatus || app.status || 'Scheduled',
                  dateAddedAppt: app.createdAt ? format(new Date(app.createdAt), 'dd/MM/yyyy') : (contact?.dateAdded ? format(new Date(contact.dateAdded), 'dd/MM/yyyy') : '-')
                };
              });
          }

        } else if (type === 'training') {
          const targetCal = trainingCalendar;
          if (targetCal) {
            const progressSnap = await getDocs(collection(firestore!, 'customer_progress'));
            const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

            list = allAppts
              .filter(app => {
                if (app.calendarId !== targetCal.id || !app.startTime) return false;
                const aDate = new Date(app.startTime);
                if (aDate < fromDate || aDate > toDate) return false;
                const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                return ['confirmed', 'showed'].includes(s);
              })
              .map(app => {
                const cId = app.contactId || app.contact?.id || '';
                const opp = contactToLatestOppMap.get(cId);
                const trainerId = resolveTrainerId(app.assignedUserId || app.user?.id);
                const p = progressMap.get(cId);
                
                return {
                  id: opp?.id || app.id,
                  contact: getContactName(cId), contactId: cId,
                  branchId: currentBId, branch: targetBranch.name || '-',
                  ptName: getStaffName(trainerId), telesalesName: getTelesalesName(cId, opp?.assignedTo),
                  dateTime: app.startTime, status: app.appointmentStatus || app.status || 'Scheduled',
                  packageName: p?.course || '-',
                  purchasedCount: p?.purchased,
                  attendedCount: (p as any)?.attended,
                  remainingCount: (p as any)?.remaining,
                  endDate: p?.membershipEndDate ? format(new Date(p.membershipEndDate), 'dd/MM/yyyy') : '-'
                };
              });
          }

        } else if (type === 'won') {
          const progressSnap = await getDocs(collection(firestore!, 'customer_progress'));
          const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

          list = Array.from(contactToLatestOppMap.values())
            .filter(opp => {
              if (opp.status !== 'won') return false;
              const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
              if (!dStr) return false;
              const d = new Date(dStr);
              return d >= fromDate && d <= toDate;
            })
            .map(opp => {
              const cId = opp.contact?.id || (opp as any).contactId || '';
              const p = progressMap.get(cId);
              const trainerId = resolveTrainerId(opp.assignedTo);
              return {
                id: opp.id,
                contact: opp.contact?.name || getContactName(cId), contactId: cId,
                branchId: currentBId, branch: targetBranch.name || '-',
                ptName: getStaffName(trainerId), telesalesName: getTelesalesName(cId, opp.assignedTo),
                dateTime: opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt, amount: parseMoney(opp.monetaryValue),
                packageName: p?.course || '-',
                purchasedCount: p?.purchased,
                endDate: p?.membershipEndDate ? format(new Date(p.membershipEndDate), 'dd/MM/yyyy') : '-',
                status: opp.status
              };
            });

        } else if (type === 'leads') {
          const progressSnap = await getDocs(collection(firestore!, 'customer_progress'));
          const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

          list = contacts.filter(c => {
            const created = c.dateAdded || (c as any).createdAt;
            return created && new Date(created) >= fromDate && new Date(created) <= toDate;
          }).map(c => {
            const opp = contactToLatestOppMap.get(c.id);
            const trainerId = resolveTrainerId(opp?.assignedTo);
            return {
              id: opp?.id || c.id,
              contactId: c.id, contact: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown',
              branchId: currentBId, branch: targetBranch.name || '-',
              ptName: getStaffName(trainerId), telesalesName: getTelesalesName(c.id, opp?.assignedTo),
              dateTime: c.dateAdded || (c as any).createdAt,
              adName: c?.attributions?.[0]?.utmCampaign || '',
              stageName: resolveStageName(opp)
            };
          });
        }

        combinedList.push(...list);
      }));

      setDetailList(combinedList.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()));
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to fetch detail list.' });
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleUpdateCampaign = async (contactId: string, newCampaign: string) => {
    if (!firestore || !contactId) return;

    const itemInfo = detailList.find(d => d.contactId === contactId);
    if (!itemInfo) return;
    const realBranchId = itemInfo.branchId;

    try {
      const contactRef = doc(firestore, 'branches', realBranchId, 'ghl_contacts', contactId);
      const snap = await getDoc(contactRef);
      if (snap.exists()) {
        const attributions = snap.data().attributions || [{}];
        attributions[0].utmCampaign = newCampaign;
        await updateDoc(contactRef, { attributions });
        setDetailList(prev => prev.map(item => item.contactId === contactId ? { ...item, adName: newCampaign } : item));
        toast({ title: 'Updated Successfully' });
      }
    } catch (e: any) { toast({ variant: 'destructive', title: 'Update Failed', description: e.message }); }
  };

  const paginatedDetailList = useMemo(() => detailList.slice(detailPageIndex * DETAIL_PAGE_SIZE, (detailPageIndex + 1) * DETAIL_PAGE_SIZE), [detailList, detailPageIndex]);

  useEffect(() => {
    if (popupOpen && paginatedDetailList.length > 0) {
      paginatedDetailList.forEach(item => {
        if (item.contactId && !extraData[item.contactId]) {
          fetchExtraData(item.contactId, item.branchId);
        }
      });
    }
  }, [popupOpen, detailPageIndex, paginatedDetailList, fetchExtraData]);

  const NoteTaskCells = ({ contactId }: { contactId: string }) => {
    const data = extraData[contactId];
    return (
      <React.Fragment>
        <TableCell className="py-5 text-left max-w-[240px] align-top">
          {data?.isLoading ? <Loader2 size={14} className="animate-spin text-emerald-500" /> : <NoteCell body={data?.note?.body} date={data?.note?.date} />}
        </TableCell>
        <TableCell className="py-5 text-left max-w-[200px] align-top">
          {data?.isLoading ? <Loader2 size={14} className="animate-spin text-emerald-500" /> : <TaskCell title={data?.task?.title} body={data?.task?.body} dueDate={data?.task?.dueDate} dateAdded={data?.task?.dateAdded} />}
        </TableCell>
      </React.Fragment>
    );
  };

  const currentFrom = date?.from ? format(date.from, 'yyyy-MM-dd') : '';
  const currentTo = date?.to ? format(date.to, 'yyyy-MM-dd') : '';
  const qStr = `from=${currentFrom}&to=${currentTo}`;

  const KpiLink = ({ val, bId, type, className }: { val: string | number, bId: string, type: typeof popupType, className?: string }) => (
    <button
      onClick={() => handleKpiClick(bId, type)}
      className={cn("bg-transparent border-none p-0 font-bold hover:text-blue-600 hover:underline cursor-pointer", className || "text-slate-700")}
    >
      {val}
    </button>
  );

  const TH = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <TableHead className={cn('py-6 text-left whitespace-nowrap text-[10px] font-black text-slate-500 uppercase tracking-widest', className)}>{children}</TableHead>
  );

  return (
    <div className="min-h-screen bg-[#f8fafc] pb-20 font-sans text-left text-slate-900">
      <div className="max-w-[1600px] mx-auto px-4 md:px-8 pt-8 text-left text-slate-900">

        {/* Header */}
        <div className="flex flex-col gap-4 mb-10 text-left text-slate-900">
        <div className="flex justify-end items-start">

            <div className="flex gap-3 pt-2 text-left">
              <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center">
                <Link href={`/executive-dashboard/daily?${qStr}`} className="px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest text-slate-400 hover:text-slate-600">
                  DAILY
                </Link>

                <button className="px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1 bg-white text-blue-600 shadow-sm">
                  <Users size={12} />
                  BRANCH
                </button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1 outline-none text-slate-400 hover:text-slate-600">
                      <TrendingUp size={12} />
                      OVERVIEW
                      <ChevronDown className="h-3 w-3" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="rounded-xl border border-slate-100 shadow-xl bg-white p-1">
                    <DropdownMenuItem asChild className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 text-slate-700">
                      <Link href={`/executive-dashboard?${qStr}`}>
                        <LayoutGrid size={14} />
                        1. OVERVIEW
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 text-slate-700">
                      <Link href={`/executive-dashboard/performance?${qStr}`}>
                        <TableIcon size={14} />
                        2. PERFORMANCE
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              
              <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            </div>
          </div>

          <h2 className="text-3xl font-black tracking-tight text-slate-900 uppercase text-left">BRANCH PERFORMANCE REPORT</h2>

          <div className="flex justify-end text-left">
            <div className="relative text-left">
              <button type="button" className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl shadow-sm text-slate-600 font-bold text-xs hover:bg-slate-50 transition-all" onClick={() => setSortOpen(!sortOpen)}>
                <Filter size={14} className="text-slate-400" /> {sortBy}
                <ChevronDown size={14} className={cn("transition-transform", sortOpen ? "rotate-180" : "")} />
              </button>
              {sortOpen && (
                <div className="absolute top-[calc(100%+8px)] left-0 min-w-[180px] bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden z-[100] animate-in slide-in-from-top-2 duration-200 text-slate-900">
                  {["เรียงตามสาขา", "เรียงตาม REVENUE", "เรียงตาม %WON/SHOW"].map(opt => (
                    <div key={opt} className={cn("px-5 py-3 text-sm font-semibold cursor-pointer hover:bg-emerald-50", opt === sortBy ? "text-[#0e7c5b]" : "text-slate-600")}
                      onClick={() => { setSortBy(opt); setSortOpen(false); }}>{opt}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Summary Table ── */}
        <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/50 border border-slate-100 overflow-hidden text-slate-900 text-left flex flex-col">
          <div className="w-full text-left [&>div]:max-h-[75vh] [&>div]:overflow-auto [&>div::-webkit-scrollbar]:w-2 [&>div::-webkit-scrollbar-thumb]:bg-slate-200 [&>div::-webkit-scrollbar-thumb]:rounded-full [&>div::-webkit-scrollbar-track]:bg-transparent">
            <Table className="font-body text-slate-900 text-left relative">
              <TableHeader className="sticky top-0 z-30 shadow-sm outline outline-1 outline-slate-100 bg-slate-50">
                <TableRow className="border-none hover:bg-slate-50 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                  <TableHead className="py-6 text-center w-20 text-slate-900">RANKING</TableHead>
                  <TableHead className="py-6 text-left pl-6 text-slate-900">BRANCH NAME</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">PT</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">TOTAL REVENUE</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">TOTAL LEADS</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">TOTAL APPT</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">TOTAL SHOW</TableHead>
                  <TableHead className="py-6 text-center text-blue-600 whitespace-nowrap">%SHOW/APPT</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">TOTAL WON</TableHead>
                  <TableHead className="py-6 text-center text-blue-600 whitespace-nowrap">%WON/SHOW</TableHead>
                  <TableHead className="py-6 text-center text-slate-900">TOTAL TRAINING</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={11} className="h-80 text-center"><Loader2 className="h-10 w-10 animate-spin mx-auto text-emerald-500" /></TableCell></TableRow>
                ) : sortedBranchData.map((row, idx) => {
                  const showRate = row.appt > 0 ? (row.show / row.appt * 100) : 0;
                  const wonRate = row.show > 0 ? (row.won / row.show * 100) : 0;
                  return (
                    <TableRow key={row.id} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-left text-slate-900">
                      <TableCell className="py-6 text-center font-bold text-slate-300">
                        {sortBy === "เรียงตาม REVENUE" && idx === 0 ? <div className="flex justify-center"><Crown size={18} className="text-amber-500" /></div> : `#${idx + 1}`}
                      </TableCell>
                      <TableCell className="py-6 pl-6 font-black text-slate-700 uppercase text-sm text-left">
                        {row.name}
                      </TableCell>
                      
                      <TableCell className="py-6 text-center font-bold text-slate-700">
                        {row.ptCount > 0 ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button className="bg-transparent border-none p-0 font-bold text-slate-700 hover:text-blue-600 hover:underline cursor-pointer">
                                {row.ptCount}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent side="bottom" align="center" className="w-auto min-w-[140px] p-3 rounded-xl shadow-xl border border-slate-100 bg-white">
                              <div className="flex flex-col gap-2">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 pb-1.5 text-left">
                                  Training/T-T Activity
                                </span>
                                <ul className="flex flex-col gap-1.5 text-xs text-slate-700 font-semibold text-left max-h-[200px] overflow-y-auto pr-2">
                                  {row.ptList.map(pt => (
                                    <li key={pt.id} className="flex items-center gap-2">
                                      <div className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0" />
                                      <span className="truncate">{pt.name}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </PopoverContent>
                          </Popover>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </TableCell>

                      <TableCell className="py-6 text-center font-black text-slate-900">
                        <button onClick={() => handleKpiClick(row.id, 'revenue')} className="bg-transparent border-none p-0 font-black text-slate-900 hover:text-blue-600 hover:underline cursor-pointer">{formatBaht(row.revenue)}</button>
                      </TableCell>
                      <TableCell className="py-6 text-center text-slate-700">
                        <KpiLink val={row.leads} bId={row.id} type="leads" />
                      </TableCell>
                      <TableCell className="py-6 text-center text-slate-700">
                        <KpiLink val={row.appt} bId={row.id} type="appt" />
                      </TableCell>
                      <TableCell className="py-6 text-center text-slate-700">
                        <KpiLink val={row.show} bId={row.id} type="show" />
                      </TableCell>
                      <TableCell className={cn("py-6 text-center font-black whitespace-nowrap", showRate > 50 ? "text-emerald-600" : "text-rose-600")}>
                        {row.show}/{row.appt} {showRate.toFixed(1)}%
                      </TableCell>
                      <TableCell className="py-6 text-center font-bold text-emerald-600">
                        <KpiLink val={row.won} bId={row.id} type="won" className="text-emerald-600" />
                      </TableCell>
                      <TableCell className={cn("py-6 text-center font-black whitespace-nowrap", wonRate > 50 ? "text-emerald-600" : "text-rose-600")}>
                        {row.won}/{row.show} {wonRate.toFixed(1)}%
                      </TableCell>
                      <TableCell className="py-6 text-center font-bold text-slate-700">
                        <KpiLink val={row.training} bId={row.id} type="training" />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter className="sticky bottom-0 z-30 bg-slate-50 font-black border-t-2 border-slate-200 text-slate-900 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                <TableRow className="hover:bg-transparent text-slate-900">
                  <TableCell colSpan={2} className="py-8 pl-10 uppercase text-[11px] font-black text-slate-500 font-bold text-left">GRAND TOTAL</TableCell>
                  <TableCell className="text-center text-slate-700 font-bold">{totals.ptCount.toLocaleString()}</TableCell>
                  <TableCell className="text-center font-black text-xl text-blue-600">
                    <button onClick={() => handleKpiClick('all', 'revenue')} className="bg-transparent border-none p-0 font-black text-blue-600 hover:text-blue-800 hover:underline cursor-pointer">{formatBaht(totals.revenue)}</button>
                  </TableCell>
                  <TableCell className="text-center text-slate-700 font-bold">
                    <KpiLink val={totals.leads.toLocaleString()} bId="all" type="leads" />
                  </TableCell>
                  <TableCell className="text-center text-slate-700 font-bold">
                    <KpiLink val={totals.appt.toLocaleString()} bId="all" type="appt" />
                  </TableCell>
                  <TableCell className="text-center text-slate-700 font-bold">
                    <KpiLink val={totals.show.toLocaleString()} bId="all" type="show" />
                  </TableCell>
                  <TableCell className={cn("text-center font-black whitespace-nowrap", totals.appt > 0 && (totals.show / totals.appt * 100) > 50 ? "text-emerald-600" : "text-rose-600")}>
                    {totals.show}/{totals.appt} {totals.appt > 0 ? (totals.show / totals.appt * 100).toFixed(1) : "0.0"}%
                  </TableCell>
                  <TableCell className="text-center text-emerald-600 font-bold">
                    <KpiLink val={totals.won.toLocaleString()} bId="all" type="won" className="text-emerald-600" />
                  </TableCell>
                  <TableCell className={cn("text-center font-black whitespace-nowrap", totals.show > 0 && (totals.won / totals.show * 100) > 50 ? "text-emerald-600" : "text-rose-600")}>
                    {totals.won}/{totals.show} {totals.show > 0 ? (totals.won / totals.show * 100).toFixed(1) : "0.0"}%
                  </TableCell>
                  <TableCell className="text-center text-slate-700 font-bold">
                    <KpiLink val={totals.training.toLocaleString()} bId="all" type="training" />
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </div>
      </div>

     {/* ── Detail Dialog ── */}
     <Dialog open={popupOpen} onOpenChange={(open) => !open && setPopupOpen(false)}>
        <DialogContent className="w-[98vw] max-w-[1920px] h-[96vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
          <DialogHeader className="p-10 pb-6 bg-white border-b text-left">
            <div className="flex items-center gap-4 text-left">
              <div className="text-left text-slate-900">
                <DialogTitle className="text-2xl font-black tracking-tight uppercase text-slate-900 text-left">
                  {popupType ? detailTitleMap[popupType] : 'DETAIL LIST'}
                </DialogTitle>
                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left">
                  BRANCH: {selectedBranchId === 'all' ? 'ALL BRANCHES' : (permittedBranches?.find(b => b.id === selectedBranchId)?.name || 'N/A')} — ALL TRAINERS
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="px-10 pb-10 flex flex-col flex-1 min-h-0 overflow-hidden text-left text-slate-900">
            <div className="mt-6 flex flex-col flex-1 min-h-0 text-slate-900 gap-4">

              {isDetailLoading ? (
                <div className="flex flex-col items-center justify-center flex-1 gap-4 text-center">
                  <Loader2 className="h-12 w-12 animate-spin text-emerald-500" />
                  <p className="text-sm font-bold text-slate-400 uppercase tracking-widest text-center">Loading...</p>
                </div>
              ) : popupType === 'revenue' ? (
                <div className="border border-slate-200 rounded-[1.5rem] overflow-hidden shadow-sm bg-white text-left text-slate-900 flex flex-col flex-1 min-h-0 [&>div]:flex-1 [&>div]:overflow-auto [&>div::-webkit-scrollbar]:w-2 [&>div::-webkit-scrollbar-thumb]:bg-slate-200 [&>div::-webkit-scrollbar-thumb]:rounded-full [&>div::-webkit-scrollbar-track]:bg-transparent">
                  <Table className="text-left text-slate-900 relative">
                    <TableHeader className="sticky top-0 z-30 shadow-sm outline outline-1 outline-slate-100 bg-slate-50">
                      <TableRow className="border-none hover:bg-slate-50 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                        <TH className="pl-10">Contact</TH>
                        <TH>Branch</TH>
                        <TH className="text-right">Amount</TH>
                        <TH className="text-center uppercase whitespace-nowrap">Date Added (Paid)</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="pr-10 text-center uppercase whitespace-nowrap">Invoice #</TH>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedDetailList.length === 0 ? (
                        <TableRow><TableCell colSpan={9} className="h-60 text-center text-slate-300 font-bold uppercase tracking-widest">No records found</TableCell></TableRow>
                      ) : paginatedDetailList.map((item, idx) => (
                        <TableRow key={`${item.id}-${idx}`} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] align-top text-left text-slate-900">
                          <TableCell className="py-5 pl-10"><ContactCell item={item} /></TableCell>
                          <TableCell className="py-5 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</TableCell>
                          <TableCell className="py-5 text-right font-black text-blue-600 font-bold">{formatBaht(item.amount ?? 0)}</TableCell>
                          <TableCell className="py-5 text-center text-slate-500 whitespace-nowrap font-medium">{item.paidDate}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</TableCell>
                          <NoteTaskCells contactId={item.contactId} />
                          <TableCell className="py-5 pr-10 text-center font-mono text-[11px] text-slate-400 font-bold">{item.invoiceNumber}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : popupType === 'appt' || popupType === 'show' ? (
                <div className="border border-slate-200 rounded-[1.5rem] overflow-hidden shadow-sm bg-white text-left text-slate-900 flex flex-col flex-1 min-h-0 [&>div]:flex-1 [&>div]:overflow-auto [&>div::-webkit-scrollbar]:w-2 [&>div::-webkit-scrollbar-thumb]:bg-slate-200 [&>div::-webkit-scrollbar-thumb]:rounded-full [&>div::-webkit-scrollbar-track]:bg-transparent">
                  <Table className="text-left text-slate-900 relative">
                    <TableHeader className="sticky top-0 z-30 shadow-sm outline outline-1 outline-slate-100 bg-slate-50">
                      <TableRow className="border-none hover:bg-slate-50 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                        <TH className="pl-10">Contact</TH>
                        <TH>Branch</TH>
                        <TH className="min-w-[200px]">AD (Campaign)</TH>
                        {popupType !== 'show' && <TH className="text-center uppercase whitespace-nowrap">Date Added</TH>}
                        <TH>Opp Stage</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="uppercase whitespace-nowrap">Date &amp; Time</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="pr-10 text-center uppercase whitespace-nowrap">Status</TH>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedDetailList.length === 0 ? (
                        <TableRow><TableCell colSpan={popupType === 'show' ? 10 : 11} className="h-60 text-center text-slate-300 font-bold uppercase tracking-widest">No records found</TableCell></TableRow>
                      ) : paginatedDetailList.map((item, idx) => (
                        <TableRow key={`${item.id}-${idx}`} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] align-top text-left text-slate-900">
                          <TableCell className="py-5 pl-10"><ContactCell item={item} /></TableCell>
                          <TableCell className="py-5 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</TableCell>
                          <TableCell className="py-5 text-left"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={handleUpdateCampaign} /></TableCell>
                          {popupType !== 'show' && <TableCell className="py-5 text-center text-slate-500 font-mono text-[11px] font-medium">{item.dateAddedAppt || '-'}</TableCell>}
                          <TableCell className="py-5 text-left"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 whitespace-nowrap text-left">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</TableCell>
                          <NoteTaskCells contactId={item.contactId} />
                          <TableCell className="py-5 pr-10 text-center text-slate-900 font-bold"><Badge variant="outline" className="capitalize text-[10px] h-5 px-2 font-black">{item.status || 'Active'}</Badge></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : popupType === 'won' ? (
                <div className="border border-slate-200 rounded-[1.5rem] overflow-hidden shadow-sm bg-white text-left text-slate-900 flex flex-col flex-1 min-h-0 [&>div]:flex-1 [&>div]:overflow-auto [&>div::-webkit-scrollbar]:w-2 [&>div::-webkit-scrollbar-thumb]:bg-slate-200 [&>div::-webkit-scrollbar-thumb]:rounded-full [&>div::-webkit-scrollbar-track]:bg-transparent">
                  <Table className="text-left text-slate-900 relative">
                    <TableHeader className="sticky top-0 z-30 shadow-sm outline outline-1 outline-slate-100 bg-slate-50">
                      <TableRow className="border-none hover:bg-slate-50 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                        <TH className="pl-10">Contact</TH>
                        <TH>Branch</TH>
                        <TH className="min-w-[180px]">Package</TH>
                        <TH className="text-center uppercase whitespace-nowrap">Purchased</TH>
                        <TH className="text-right">Amount</TH>
                        <TH className="text-center uppercase whitespace-nowrap">Date Added (Paid)</TH>
                        <TH className="text-center uppercase whitespace-nowrap">End Date</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="pr-10 text-center uppercase whitespace-nowrap">Progress</TH>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedDetailList.length === 0 ? (
                        <TableRow><TableCell colSpan={12} className="h-60 text-center text-slate-300 font-bold uppercase tracking-widest">No records found</TableCell></TableRow>
                      ) : paginatedDetailList.map((item, idx) => (
                        <TableRow key={`${item.id}-${idx}`} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] align-top text-left text-slate-900">
                          <TableCell className="py-5 pl-10"><ContactCell item={item} /></TableCell>
                          <TableCell className="py-5 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</TableCell>
                          <TableCell className="py-5 text-left"><span className="text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</span></TableCell>
                          <TableCell className="py-5 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</TableCell>
                          <TableCell className="py-5 text-right font-black text-emerald-600 font-bold">{formatBaht(item.amount ?? 0)}</TableCell>
                          <TableCell className="py-5 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap font-medium">{item.paidDate || '-'}</TableCell>
                          <TableCell className="py-5 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap font-medium">{item.endDate || '-'}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</TableCell>
                          <NoteTaskCells contactId={item.contactId} />
                          <ProgressCell contactId={item.contactId} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : popupType === 'training' ? (
                <div className="border border-slate-200 rounded-[1.5rem] overflow-hidden shadow-sm bg-white text-left text-slate-900 flex flex-col flex-1 min-h-0 [&>div]:flex-1 [&>div]:overflow-auto [&>div::-webkit-scrollbar]:w-2 [&>div::-webkit-scrollbar-thumb]:bg-slate-200 [&>div::-webkit-scrollbar-thumb]:rounded-full [&>div::-webkit-scrollbar-track]:bg-transparent">
                  <Table className="text-left text-slate-900 relative">
                    <TableHeader className="sticky top-0 z-30 shadow-sm outline outline-1 outline-slate-100 bg-slate-50">
                      <TableRow className="border-none hover:bg-slate-50 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                        <TH className="pl-10">Contact</TH>
                        
                        {/* เช็คเงื่อนไข: แสดงคอลัมน์ Branch เฉพาะตอนกดรวมสาขา */}
                        {selectedBranchId === 'all' && <TH>Branch</TH>}
                        
                        <TH className="min-w-[180px]">Package</TH>
                        <TH className="text-center uppercase whitespace-nowrap">Purchased</TH>
                        <TH className="text-center uppercase whitespace-nowrap">Attended</TH>
                        <TH className="text-center uppercase whitespace-nowrap">Remaining</TH>
                        <TH className="uppercase whitespace-nowrap">Date &amp; Time</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="text-center uppercase whitespace-nowrap">End Date</TH>
                        <TH className="pr-10 text-center uppercase whitespace-nowrap">Progress</TH>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedDetailList.length === 0 ? (
                        <TableRow><TableCell colSpan={selectedBranchId === 'all' ? 13 : 12} className="h-60 text-center text-slate-300 font-bold uppercase tracking-widest">No records found</TableCell></TableRow>
                      ) : paginatedDetailList.map((item, idx) => (
                        <TableRow key={`${item.id}-${idx}`} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] align-top text-left text-slate-900">
                          <TableCell className="py-5 pl-10"><ContactCell item={item} /></TableCell>
                          {selectedBranchId === 'all' && (
                            <TableCell className="py-5 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</TableCell>
                          )}
                          
                          <TableCell className="py-5 text-left"><span className="text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</span></TableCell>
                          <TableCell className="py-5 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</TableCell>
                          <TableCell className="py-5 text-center font-bold text-slate-600">{item.attendedCount ?? '-'}</TableCell>
                          <TableCell className="py-5 text-center font-bold text-slate-600">{item.remainingCount ?? '-'}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 whitespace-nowrap text-left">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</TableCell>
                          <NoteTaskCells contactId={item.contactId} />
                          <TableCell className="py-5 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap font-medium">{item.endDate || '-'}</TableCell>
                          <ProgressCell contactId={item.contactId} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : popupType === 'leads' ? (
                <div className="border border-slate-200 rounded-[1.5rem] overflow-hidden shadow-sm bg-white text-left text-slate-900 flex flex-col flex-1 min-h-0 [&>div]:flex-1 [&>div]:overflow-auto [&>div::-webkit-scrollbar]:w-2 [&>div::-webkit-scrollbar-thumb]:bg-slate-200 [&>div::-webkit-scrollbar-thumb]:rounded-full [&>div::-webkit-scrollbar-track]:bg-transparent">
                  <Table className="text-left text-slate-900 relative">
                    <TableHeader className="sticky top-0 z-30 shadow-sm outline outline-1 outline-slate-100 bg-slate-50">
                      <TableRow className="border-none hover:bg-slate-50 text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                        <TH className="pl-10">Contact</TH>
                        <TH>Branch</TH>
                        <TH className="min-w-[200px]">AD (Campaign)</TH>
                        <TH>Opp Stage</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="uppercase whitespace-nowrap">Date Added</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px] pr-10">Task</TH>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedDetailList.length === 0 ? (
                        <TableRow><TableCell colSpan={9} className="h-60 text-center text-slate-300 font-bold uppercase tracking-widest">No records found</TableCell></TableRow>
                      ) : paginatedDetailList.map((item, idx) => (
                        <TableRow key={`${item.id}-${idx}`} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] align-top text-left text-slate-900">
                          <TableCell className="py-5 pl-10"><ContactCell item={item} /></TableCell>
                          <TableCell className="py-5 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</TableCell>
                          <TableCell className="py-5 text-left"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={handleUpdateCampaign} /></TableCell>
                          <TableCell className="py-5 text-left"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</TableCell>
                          <TableCell className="py-5 font-bold text-slate-700 whitespace-nowrap text-left">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy') : '-'}</TableCell>
                          <NoteTaskCells contactId={item.contactId} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}

              {!isDetailLoading && detailList.length > DETAIL_PAGE_SIZE && (
                <div className="flex items-center justify-between mt-2 flex-shrink-0 text-left text-slate-900">
                  <span className="text-xs font-black text-slate-400 uppercase tracking-widest">{detailList.length} total records</span>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400 bg-white shadow-sm" onClick={() => setDetailPageIndex(prev => Math.max(0, prev - 1))} disabled={detailPageIndex === 0}>
                      <ChevronLeft size={20} />
                    </Button>
                    <span className="text-xs font-bold text-slate-400 px-4">Page {detailPageIndex + 1} / {Math.ceil(detailList.length / DETAIL_PAGE_SIZE)}</span>
                    <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400 bg-white shadow-sm" onClick={() => setDetailPageIndex(prev => Math.min(Math.ceil(detailList.length / DETAIL_PAGE_SIZE) - 1, prev + 1))} disabled={detailPageIndex >= Math.ceil(detailList.length / DETAIL_PAGE_SIZE) - 1}>
                      <ChevronRight size={20} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const ProgressCell = ({ contactId }: { contactId: string }) => {
  return (
    <TableCell className="py-5 pr-10 text-center">
      <span className="text-[11px] text-slate-300 italic">—</span>
    </TableCell>
  );
};

const ADCell = ({
  contactId,
  adName,
  onUpdate
}: {
  contactId: string;
  adName?: string;
  onUpdate: (id: string, newCampaign: string) => void;
}) => {
  const [isEditing, useStateEditing] = useState(false);
  const [value, setValue] = useState(adName || '');

  const handleSave = () => {
    onUpdate(contactId, value);
    useStateEditing(false);
  };

  if (isEditing) {
    return (
      <div className="flex items-center gap-1.5">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-6 w-32 text-[10px]"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
            if (e.key === 'Escape') {
              setValue(adName || '');
              useStateEditing(false);
            }
          }}
        />
        <button onClick={handleSave} className="text-emerald-500 hover:text-emerald-600 transition-colors">
          <CheckCircle size={14} />
        </button>
        <button onClick={() => { setValue(adName || ''); useStateEditing(false); }} className="text-slate-400 hover:text-rose-500 transition-colors">
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div
      className="group flex items-center gap-2 cursor-pointer w-fit"
      onClick={() => useStateEditing(true)}
      title="Click to edit campaign"
    >
      <Badge variant="outline" className="text-[10px] font-semibold text-blue-600 border-blue-200 bg-blue-50 whitespace-nowrap">
        {adName || 'No Campaign'}
      </Badge>
    </div>
  );
};