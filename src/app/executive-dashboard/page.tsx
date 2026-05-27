"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Badge } from "@/components/ui/badge";
import {
  LayoutDashboard, Users, Calendar, CheckCircle, TrendingUp, Activity,
  CreditCard, UserMinus, UserPlus, ChevronDown, CalendarDays,
  ArrowUpRight, TrendingDown, Loader2, X, ArrowLeft, ChevronRight, ChevronLeft,
  Building2 as Building, User as UserIcon, DollarSign, Award,
  Layers, StickyNote as NoteIcon, CheckSquare, Tag, Phone, Briefcase, ClipboardList, BarChart3,
  LayoutGrid,
  Table as TableIcon
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useUser, useFirestore, useCollection, useMemoFirebase, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, getDocs, where, setDoc, serverTimestamp, writeBatch, getDoc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, UserProfile, Role, GHLUser, GHLInvoice, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact, CustomerProgress } from '@/lib/types';
import { startOfDay, endOfDay, startOfMonth, endOfMonth, format, subDays, addDays } from 'date-fns';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from 'react-day-picker';
import { enUS } from "date-fns/locale";

const INITIAL_KPI_DATA = {
  totalRevenue: 0,
  totalLeads: 0,
  totalAppointment: 0,
  totalShow: 0,
  totalWon: 0,
  totalCurrent: 0,
  totalTraining: 0,
  totalEmployeeExpenses: 0,
  totalRenewUpsale: 0,
  totalLost: 0,
  avgRevenue: 0,
  avgWonShow: 0,
  avgShowAppt: 0,
  avgRenewUpsale: 0,
  avgLost: 0,
  avgMemberProgress: 0,
};

const Months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const growthOptions = ["Overview", "Performance"];

function formatNumber(num: number) {
  const val = typeof num === 'number' && !isNaN(num) ? num : 0;
  if (val >= 1000000) return (val / 1000000).toFixed(2) + "M";
  return val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatNumberWithCommas(num: number | string) {
  const val = typeof num === 'string' ? parseFloat(num) : num;
  if (isNaN(val)) return String(num);
  return val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatDateEN(date: Date | null) {
  if (!date) return "";
  try {
    return format(date, "d MMM yyyy", { locale: enUS });
  } catch {
    return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
  }
}

function parseMoney(val: any): number {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
}

function calcTrainingCommission(train: number) {
  const base = train * 60;
  if (train <= 30) return 0;
  if (train <= 99) return base;
  if (train <= 199) return base + train * 40;
  return base + train * 140;
}

function calcSaleCommission(revenue: number, won: number, show: number) {
  if (show === 0) return 0;
  const closingRate = (won / show) * 100;
  if (revenue <= 500000 && closingRate > 0.5) return revenue * 0.027;
  if (revenue <= 500000 && closingRate <= 0.5) return revenue * 0.027;
  if (revenue > 500000 && closingRate <= 0.5) return revenue * 0.03;
  return revenue * 0.05;
}

// ── NoteCell ─────────────────────────────────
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

// ── TaskCell ─────────────────────────────────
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

function KPICard({ title, value, description, isLarge, isRevenue, isPercent, accent, icon: Icon, useFullNumber, isLoading, onClick, showAsPending }: { title: string, value: number, description: string, isLarge?: boolean, isRevenue?: boolean, isPercent?: boolean, accent?: string, icon?: any, useFullNumber?: boolean, isLoading?: boolean, onClick?: () => void, showAsPending?: boolean }) {
  const [isHovered, setIsHovered] = useState(false);
  const borderColor = isRevenue ? "#0e7c5b30" : (accent || "#e8edf2");
  const formattedValue = useFullNumber ? formatNumberWithCommas(value) : formatNumber(value);

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
      style={{
        background: "white", borderRadius: 14,
        padding: isLarge ? "28px 32px" : "20px 24px",
        boxShadow: isHovered ? "0 12px 32px rgba(0,0,0,0.08)" : "0 2px 16px rgba(0,0,0,0.04)",
        border: `1.5px solid ${borderColor}`,
        display: "flex", flexDirection: "column", gap: 6,
        position: "relative", overflow: "hidden",
        transform: isHovered ? "translateY(-3px)" : "translateY(0)",
        transition: "all 0.18s ease-in-out",
        cursor: onClick ? "pointer" : "default", height: "100%",
      }}
    >
      <div className="flex justify-between items-start text-left">
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", color: "#000000", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase" }}>
          {title}
        </div>
        {Icon && <Icon size={18} color="#000000" />}
      </div>
      <div style={{ fontSize: isLarge ? 42 : 30, fontWeight: 800, color: "#000000", fontFamily: "'DM Sans',sans-serif", lineHeight: 1.1, letterSpacing: "-0.02em" }}>
        {isLoading ? (
          <Loader2 className="animate-spin h-8 w-8 text-black" />
        ) : showAsPending ? (
          <span className="text-2xl text-slate-300 font-bold tracking-normal">N/A</span>
        ) : (
          <>
            {isRevenue ? "฿" : ""}
            {isPercent ? (Number(value || 0).toFixed(2)) + "%" : formattedValue}
          </>
        )}
      </div>
      <div style={{ fontSize: 11, color: "#000000", fontFamily: "'Sarabun',sans-serif", lineHeight: 1.5, marginTop: 4 }}>
        {description}
      </div>
    </div>
  );
}

export default function ExecutiveDashboardPage() {
  const [activeTab, setActiveTab] = useState("c1");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [growth, setGrowth] = useState("Overview");
  const [growthOpen, setGrowthOpen] = useState(false);
  const [isExpensesOpen, setIsExpensesOpen] = useState(false);
  const [isCommissionOpen, setIsCommissionOpen] = useState(false);
  const [isOthersOpen, setIsOthersOpen] = useState(false);
  const [selectedBranchForExpenses, setSelectedBranchForExpenses] = useState<Branch | null>(null);
  const [selectedTrainerForExpenses, setSelectedTrainerForExpenses] = useState<any | null>(null);
  const [branchStaff, setBranchStaff] = useState<any[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);

  const [isCurrentOpen, setIsCurrentOpen] = useState(false);
  const [currentMembersList, setCurrentMembersList] = useState<any[]>([]);
  const [isCurrentListLoading, setIsCurrentListLoading] = useState(false);
  const [branchSummariesData, setBranchSummariesData] = useState<any[]>([]);
  const [usersMap, setUsersMap] = useState<Map<string, string>>(new Map());

  const [currentMembersPage, setCurrentMembersPage] = useState(1);
  const MEMBERS_PER_PAGE = 50;

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: startOfMonth(today), to: endOfMonth(today) };
  });

  const [dateRangeBottom, setDateRangeBottom] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: startOfMonth(today), to: endOfMonth(today) };
  });

  const [viewModeBottom, setViewModeBottom] = useState('month');
  const [selectedMonthBottom, setSelectedMonthBottom] = useState(new Date().getMonth());
  const [selectedQuarterBottom, setSelectedQuarterBottom] = useState(Math.floor(new Date().getMonth() / 3));
  const [selectedYearBottom, setSelectedYearBottom] = useState(new Date().getFullYear());
  const [availableYears, setAvailableYears] = useState<number[]>([
    new Date().getFullYear()
  ]);

  const [isMainLoading, setIsMainLoading] = useState(false);
  const [isBottomLoading, setIsBottomLoading] = useState(false);

  const [mainKpiData, setMainKpiData] = useState(INITIAL_KPI_DATA);
  const [bottomKpiData, setBottomKpiData] = useState({
    avgRevenue: 0,
    avgWonShow: 0,
    avgShowAppt: 0,
    avgRenewUpsale: 0,
    avgLost: 0,
    avgMemberProgress: 0,
  });

  const [extraData, setExtraData] = useState<Record<string, any>>({});
  const pendingRequests = useRef<Set<string>>(new Set());

  // ── Permission & Branch Logic ──
  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const userRole = useMemo(() => {
    if (!userProfile || !roles) return null;
    return roles.find(r => r.id === userProfile.roleId);
  }, [userProfile, roles]);

  const permissions = useMemo(() => {
    if (!userRole?.permissions) return {};
    try {
      return JSON.parse(userRole.permissions);
    } catch {
      return {};
    }
  }, [userRole]);

  const isSuperadmin = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    return userRole?.name?.toLowerCase() === 'superadmin';
  }, [user, userRole]);

  const branchesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
  }, [firestore, user]);
  
  const { data: allBranches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

  const branches = useMemo(() => {
    if (!allBranches) return undefined;
    if (isSuperadmin) return allBranches;
    const ep = permissions.view_executive_dashboard;
    if (ep && typeof ep === 'object') {
      return allBranches.filter(b => ep[b.id] === true);
    }
    return [];
  }, [allBranches, isSuperadmin, permissions]);

  const customerProgressQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'customer_progress') : null, [firestore, user]);
  const { data: customerProgressData } = useCollection<CustomerProgress>(customerProgressQuery);

  const progressMapGlobal = useMemo(() => {
    const map = new Map<string, CustomerProgress>();
    customerProgressData?.forEach(p => map.set(p.id, p));
    return map;
  }, [customerProgressData]);

  const totalMemberPages = Math.ceil(currentMembersList.length / MEMBERS_PER_PAGE);
  const paginatedMembers = useMemo(() => {
    const start = (currentMembersPage - 1) * MEMBERS_PER_PAGE;
    return currentMembersList.slice(start, start + MEMBERS_PER_PAGE);
  }, [currentMembersList, currentMembersPage]);

  const isBottomPeriodComplete = useMemo(() => {
    if (viewModeBottom === 'range') return true;
    if (!dateRangeBottom?.to) return true;
    return new Date().getTime() > dateRangeBottom.to.getTime();
  }, [dateRangeBottom, viewModeBottom]);

  // ── fetchExtraData ────────────────
  const fetchExtraData = useCallback(async (contactId: string, bId: string) => {
    if (!branches || !contactId || pendingRequests.current.has(contactId)) return;
    const bObj = branches.find(b => b.id === bId);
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
          note: noteData?.notes?.[0] ? { 
            body: noteData.notes[0].body, 
            date: noteData.notes[0].dateAdded, 
            userId: noteData.notes[0].userId 
          } : undefined,
          task: taskData?.tasks?.[0] ? { 
            title: taskData.tasks[0].title, 
            dueDate: taskData.tasks[0].dueDate, 
            dateAdded: taskData.tasks[0].dateAdded || taskData.tasks[0].createdAt,
            body: taskData.tasks[0].body,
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
  }, [branches]);

  useEffect(() => {
    if (isCurrentOpen && paginatedMembers.length > 0) {
      paginatedMembers.forEach((member) => {
        const targetId = member.resolvedContactId || member.id;
        if (targetId && !extraData[targetId]) {
          fetchExtraData(targetId, member.branchId);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCurrentOpen, paginatedMembers, fetchExtraData]);

  const aggregateKpis = useCallback(async (start: Date, end: Date, isBottom: boolean = false, bottomDivisor: number = 1) => {
    if (!firestore || !branches || branches.length === 0) return;

    if (isBottom) setIsBottomLoading(true);
    else setIsMainLoading(true);

    const fromDate = startOfDay(start);
    const toDate = endOfDay(end);
    
    const queryFromStr = subDays(fromDate, 2).toISOString();
    const queryToStr = addDays(toDate, 2).toISOString();

    try {
      const branchStatsPromises = branches.map(async (branch) => {
        const branchPath = `branches/${branch.id}`;

        const [invoicesSnap, contactsSnap, oppsSnap, apptsSnap, calendarsSnap, usersSnap, whoOpenInvoicesSnap] = await Promise.all([
          getDocs(query(collection(firestore, branchPath, 'ghl_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
          getDocs(query(collection(firestore, branchPath, 'ghl_contacts'), where('dateAdded', '>=', queryFromStr), where('dateAdded', '<=', queryToStr))),
          getDocs(collection(firestore, branchPath, 'ghl_opportunities')), 
          getDocs(query(collection(firestore, branchPath, 'ghl_appointments'), where('startTime', '>=', queryFromStr), where('startTime', '<=', queryToStr))),
          getDocs(collection(firestore, branchPath, 'ghl_calendars')),
          getDocs(collection(firestore, branchPath, 'ghl_users')),
          getDocs(query(collection(firestore, branchPath, 'who_open_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
        ]);

        const invoices = invoicesSnap.docs.map(d => d.data() as GHLInvoice);
        const contacts = contactsSnap.docs.map(d => d.data() as GHLContact);
        const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
        const appointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);

        const whoOpenInvoices = whoOpenInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
        const users = usersSnap.docs.map(d => ({ id: d.id, ...(d.data() as GHLUser) }));

        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
        const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');
        const currentPipelineName = 'Current Members';

        let currentPipelineId = '';
        if (branch.opportunitiesV2ApiKey && branch.opportunitiesLocationId) {
          try {
            const pipeUrl = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
            const pipeRes = await fetch(pipeUrl, {
              headers: {
                'Authorization': `Bearer ${branch.opportunitiesV2ApiKey.trim()}`,
                'Version': '2021-07-28',
                'Accept': 'application/json'
              }
            });
            if (pipeRes.ok) {
              const pipeData = await pipeRes.json();
              const pipe = pipeData.pipelines?.find((p: any) => p.name === currentPipelineName);
              if (pipe) currentPipelineId = pipe.id;
            }
          } catch (e) { }
        }

        const revenue = invoices
          .filter(inv => {
            const s = (inv.status || '').toLowerCase();
            return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
          })
          .reduce((sum, inv) => sum + parseMoney(inv.total), 0);

        const leads = contacts.filter(c => {
          const d = c.dateAdded ? new Date(c.dateAdded) : null;
          return d && d >= fromDate && d <= toDate;
        }).length;

        const appt = ttCalendar
          ? appointments.filter(a => a.calendarId === ttCalendar.id && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate).length
          : 0;

        const show = ttCalendar
          ? appointments.filter(a => {
            const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
            return a.calendarId === ttCalendar.id && ['confirmed', 'showed'].includes(s) && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
          }).length
          : 0;

        const contactToLatestOppMap = new Map<string, GhlOpportunity>();
        opportunities.forEach(opp => {
          const cId = opp.contact?.id || (opp as any).contactId;
          if (!cId) return;
          const current = contactToLatestOppMap.get(cId);
          if (!current || new Date(opp.updatedAt || opp.createdAt).getTime() > new Date(current.updatedAt || current.createdAt).getTime()) {
            contactToLatestOppMap.set(cId, opp);
          }
        });

        const won = Array.from(contactToLatestOppMap.values()).filter(opp => {
          if (opp.status !== 'won') return false;
          const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
          if (!dStr) return false;
          const d = new Date(dStr);
          return d >= fromDate && d <= toDate;
        }).length;

        const currentMembersCount = opportunities.filter(opp =>
          (opp as any).pipelineName === currentPipelineName || opp.pipelineId === currentPipelineId
        ).length;

        const training = trainingCalendar
          ? appointments.filter(a => {
            const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
            return a.calendarId === trainingCalendar.id && ['confirmed', 'showed'].includes(s) && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
          }).length
          : 0;

        const lost = opportunities.filter(opp => {
          if (opp.status !== 'lost' && opp.status !== 'abandoned') return false;
          const dStr = opp.updatedAt || opp.createdAt;
          return dStr && new Date(dStr) >= fromDate && new Date(dStr) <= toDate;
        }).length;

        const branchDateStrings = [
          ...opportunities.map(o => o.createdAt || o.updatedAt || o.lastStatusChangeAt),
          ...appointments.map(a => a.startTime || a.createdAt),
        ].filter(Boolean);

        let branchTrueExpenses = 0;
        users.forEach(userData => {
          if ((userData.jobPosition || '').toLowerCase() !== 'trainer') return;
          const trainerId = userData.id;

          const trainerRev = whoOpenInvoices
            .filter(inv => {
              const s = (inv.status || '').toLowerCase();
              return (inv.assignedTo === trainerId) && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
            })
            .reduce((sum, inv) => sum + (parseMoney(inv.total) || 0), 0);

          const trainCount = trainingCalendar
            ? appointments.filter(a => {
              const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
              const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
              return a.calendarId === trainingCalendar.id && oid === trainerId && ['confirmed', 'showed'].includes(s) && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
            }).length : 0;

          const showCount = ttCalendar
            ? appointments.filter(a => {
              const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
              const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
              return a.calendarId === ttCalendar.id && oid === trainerId && ['confirmed', 'showed'].includes(s) && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
            }).length : 0;

          const wonCount = opportunities.filter(opp => {
            if (opp.assignedTo !== trainerId || opp.status !== 'won') return false;
            const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
            return dStr && new Date(dStr) >= fromDate && new Date(dStr) <= toDate;
          }).length;

          const tComm = calcTrainingCommission(trainCount);
          const sComm = calcSaleCommission(trainerRev, wonCount, showCount);
          const salaryVal = parseMoney((userData as any).salary) || 0;
          const othersVal = parseMoney((userData as any).others) || 0;

          branchTrueExpenses += (salaryVal + tComm + sComm + othersVal);
        });

        return {
          id: branch.id, name: branch.name, currentPipelineId, revenue, leads, appt, show, won,
          currentMembersCount, training, lost, branchDateStrings,
          totalEmployeeExpenses: branchTrueExpenses
        };
      });

      const branchResultsRaw = await Promise.all(branchStatsPromises);

      if (!isBottom) {
        setBranchSummariesData(branchResultsRaw);
      }

      const uniqueYears = new Set<number>();
      uniqueYears.add(new Date().getFullYear());

      branchResultsRaw.forEach(res => {
        res.branchDateStrings.forEach(dateStr => {
          const year = new Date(dateStr as string).getFullYear();
          if (!isNaN(year) && year > 2000) {
            uniqueYears.add(year);
          }
        });
      });

      const sortedYears = Array.from(uniqueYears).sort((a, b) => a - b);
      setAvailableYears(prev => {
        const merged = new Set([...prev, ...sortedYears]);
        return Array.from(merged).sort((a, b) => a - b);
      });

      const progressSnap = await getDocs(collection(firestore, 'customer_progress'));
      const progressDocs = progressSnap.docs.map(d => d.data() as CustomerProgress);
      const renewUpsaleCount = progressDocs.filter(p => {
        if (!p.wonBy2Date) return false;
        const dDate = new Date(p.wonBy2Date);
        return dDate >= fromDate && dDate <= toDate;
      }).length;

      const totalRevenue = branchResultsRaw.reduce((s, b) => s + b.revenue, 0);
      const totalLeads = branchResultsRaw.reduce((s, b) => s + b.leads, 0);
      const totalAppt = branchResultsRaw.reduce((s, b) => s + b.appt, 0);
      const totalShow = branchResultsRaw.reduce((s, b) => s + b.show, 0);
      const totalWon = branchResultsRaw.reduce((s, b) => s + b.won, 0);
      const totalCurrent = branchResultsRaw.reduce((s, b) => s + b.currentMembersCount, 0);
      const totalTraining = branchResultsRaw.reduce((s, b) => s + b.training, 0);
      const totalLost = branchResultsRaw.reduce((s, b) => s + b.lost, 0);

      const totalExpenses = branchResultsRaw.reduce((s, b) => s + (b.totalEmployeeExpenses || 0), 0);

      if (isBottom) {
        const totalOutcome = renewUpsaleCount + totalLost;
        const goodProgressCount = progressDocs.filter(p => p.progress === 'good').length;

        setBottomKpiData({
          avgRevenue: totalRevenue / (branches?.length || 1) / bottomDivisor,
          avgWonShow: totalShow > 0 ? (totalWon / totalShow) * 100 : 0,
          avgShowAppt: totalAppt > 0 ? (totalShow / totalAppt) * 100 : 0,
          avgRenewUpsale: totalOutcome > 0 ? (renewUpsaleCount / totalOutcome) * 100 : 0,
          avgLost: totalOutcome > 0 ? (totalLost / totalOutcome) * 100 : 0,
          avgMemberProgress: totalCurrent > 0 ? (goodProgressCount / totalCurrent) * 100 : 0,
        });
      } else {
        setMainKpiData({
          totalRevenue,
          totalLeads,
          totalAppointment: totalAppt,
          totalShow,
          totalWon,
          totalCurrent,
          totalTraining,
          totalEmployeeExpenses: totalExpenses,
          totalRenewUpsale: renewUpsaleCount,
          totalLost,
          avgRevenue: 0, avgWonShow: 0, avgShowAppt: 0, avgRenewUpsale: 0, avgLost: 0, avgMemberProgress: 0,
        });
      }

    } catch (e) {
      console.error("Aggregation error:", e);
      toast({ variant: 'destructive', title: 'Data aggregation failed', description: 'Check console for details.' });
    } finally {
      if (isBottom) setIsBottomLoading(false);
      else setIsMainLoading(false);
    }
  }, [firestore, branches, toast]);

  useEffect(() => {
    if (branches && branches.length > 0 && dateRange?.from) {
      aggregateKpis(dateRange.from, dateRange.to || dateRange.from, false);
    }
  }, [branches, dateRange, aggregateKpis]);

  useEffect(() => {
    let start, end;
    const year = selectedYearBottom;

    if (viewModeBottom === 'month') {
      start = startOfMonth(new Date(year, selectedMonthBottom));
      end = endOfMonth(new Date(year, selectedMonthBottom));
    } else if (viewModeBottom === 'quarter') {
      const qStartMonth = selectedQuarterBottom * 3;
      start = startOfMonth(new Date(year, qStartMonth));
      end = endOfMonth(new Date(year, qStartMonth + 2));
    } else if (viewModeBottom === 'year') {
      start = new Date(year, 0, 1);
      end = new Date(year, 11, 31, 23, 59, 59, 999);
    } else if (viewModeBottom === 'range') {
      return;
    } else {
      return;
    }
    setDateRangeBottom({ from: startOfDay(start), to: endOfDay(end) } as DateRange);
  }, [viewModeBottom, selectedMonthBottom, selectedQuarterBottom, selectedYearBottom]);

  useEffect(() => {
    if (branches && branches.length > 0 && dateRangeBottom?.from) {
      const divisor = viewModeBottom === 'month' ? 1 : viewModeBottom === 'quarter' ? 3 : viewModeBottom === 'year' ? 12 : 1;
      aggregateKpis(dateRangeBottom.from, dateRangeBottom.to || dateRangeBottom.from, true, divisor);
    }
  }, [branches, dateRangeBottom, aggregateKpis, viewModeBottom]);

  useEffect(() => {
    const fetchStaff = async () => {
      if (!selectedBranchForExpenses?.id || !firestore || !dateRange?.from) {
        setBranchStaff([]);
        return;
      }
      setIsLoadingStaff(true);
      const fromDate = startOfDay(dateRange.from);
      const toDate = endOfDay(dateRange.to || dateRange.from);

      const queryFromStr = subDays(fromDate, 2).toISOString();
      const queryToStr = addDays(toDate, 2).toISOString();

      try {
        const branchPath = `branches/${selectedBranchForExpenses.id}`;
        
        const [usersSnap, invoicesSnap, oppsSnap, apptsSnap, calendarsSnap] = await Promise.all([
          getDocs(collection(firestore, branchPath, 'ghl_users')),
          getDocs(query(collection(firestore, branchPath, 'who_open_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))),
          getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
          getDocs(query(collection(firestore, branchPath, 'ghl_appointments'), where('startTime', '>=', queryFromStr), where('startTime', '<=', queryToStr))),
          getDocs(collection(firestore, branchPath, 'ghl_calendars')),
        ]);

        const allInvoices = invoicesSnap.docs.map(d => d.data() as GHLInvoice);
        const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
        const allOpps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);

        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
        const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

        const staff = usersSnap.docs.map(d => {
          const userData = d.data() as GHLUser;
          if ((userData.jobPosition || '').toLowerCase() !== 'trainer') return null;

          const trainerId = d.id;

          const rev = allInvoices
            .filter(inv => {
              const s = (inv.status || '').toLowerCase();
              return (inv.assignedTo === trainerId) && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
            })
            .reduce((sum, inv) => sum + (parseMoney(inv.total) || 0), 0);

          const trainCount = trainingCalendar
            ? allAppts.filter(a => {
              const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
              const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
              return a.calendarId === trainingCalendar.id && oid === trainerId && ['confirmed', 'showed'].includes(s) && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
            }).length
            : 0;

          const showCount = ttCalendar
            ? allAppts.filter(a => {
              const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
              const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
              return a.calendarId === ttCalendar.id && oid === trainerId && ['confirmed', 'showed'].includes(s) && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
            }).length
            : 0;

          const wonCount = allOpps.filter(opp => {
            if (opp.assignedTo !== trainerId || opp.status !== 'won') return false;
            const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
            return dStr && new Date(dStr) >= fromDate && new Date(dStr) <= toDate;
          }).length;

          const tComm = calcTrainingCommission(trainCount);
          const sComm = calcSaleCommission(rev, wonCount, showCount);

          const salaryVal = parseMoney((userData as any).salary) || 0;
          const othersVal = parseMoney((userData as any).others) || 0;

          return {
            ...userData,
            id: trainerId,
            revenue: rev,
            trainCount,
            wonCount,
            showCount,
            trainingCommission: tComm,
            saleCommission: sComm,
            salary: salaryVal,
            others: othersVal,
            totalExpenses: salaryVal + tComm + sComm + othersVal
          };
        }).filter(Boolean);

        staff.sort((a: any, b: any) => a.name.localeCompare(b.name));
        setBranchStaff(staff);
      } catch (e: any) {
        console.error("Error fetching staff:", e);
        toast({ variant: 'destructive', title: 'Error', description: 'Failed to load staff data' });
      } finally {
        setIsLoadingStaff(false);
      }
    };
    fetchStaff();
  }, [selectedBranchForExpenses, firestore, toast, dateRange]);

  const handleBranchClick = (branch: Branch) => {
    setSelectedBranchForExpenses(branch);
    setSelectedTrainerForExpenses(null);
  };

  const handleTrainerClick = (trainer: any) => {
    setSelectedTrainerForExpenses(trainer);
  };

  const handleBackNavigation = () => {
    if (selectedTrainerForExpenses) {
      setSelectedTrainerForExpenses(null);
    } else if (selectedBranchForExpenses) {
      setSelectedBranchForExpenses(null);
    }
  };

  const fetchAllCurrentMembers = async () => {
    setIsCurrentListLoading(true);
    setCurrentMembersList([]);
    setCurrentMembersPage(1);

    try {
      const allMembers: any[] = [];
      const newUsersMap = new Map<string, string>();

      const branchPromises = branches?.map(async (branch) => {
        const summary = branchSummariesData.find(s => s.id === branch.id);
        const pipeId = summary?.currentPipelineId;
        const branchPath = `branches/${branch.id}`;

        const [oppsSnap, contactsSnap, apptsSnap, calendarsSnap, usersSnap] = await Promise.all([
          getDocs(collection(firestore!, branchPath, 'ghl_opportunities')),
          getDocs(collection(firestore!, branchPath, 'ghl_contacts')).catch(() => ({ docs: [] })),
          getDocs(collection(firestore!, branchPath, 'ghl_appointments')),
          getDocs(collection(firestore!, branchPath, 'ghl_calendars')),
          getDocs(collection(firestore!, branchPath, 'ghl_users'))
        ]);

        const usersList = usersSnap.docs.map(d => ({ id: d.id, ...(d.data() as GHLUser) }));
        const teleStaffIds = new Set();
        usersList.forEach(u => {
          if (u.name) newUsersMap.set(u.id, u.name);
          const job = (u.jobPosition || "").toLowerCase();
          if (job === "telesales" || job === "marketing") {
            teleStaffIds.add(u.id);
          }
        });

        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === "T-T");

        const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
        const contactToAgentMap = new Map<string, string>();

        allAppts
          .filter(app => ttCalendar && app.calendarId === ttCalendar.id)
          // ✅ เปลี่ยนบรรทัดนี้ เพื่อเรียงจาก ใหม่ ไป เก่า (b - a)
          .sort((a, b) => new Date(b.startTime || 0).getTime() - new Date(a.startTime || 0).getTime())
          .forEach(app => {
            const cId = app.contactId || app.contact?.id;
            const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || "";
            if (cId && bookerId && teleStaffIds.has(bookerId) && !contactToAgentMap.has(cId)) {
              contactToAgentMap.set(cId, bookerId);
            }
          });

        const contactsMap = new Map();
        const contactsList = (contactsSnap as any).docs.map((d: any) => ({ id: d.id, ...d.data() }));
        contactsList.forEach((c: any) => contactsMap.set(c.id, c));

        const members = oppsSnap.docs
          .map(d => ({ docId: d.id, ...(d.data() as GhlOpportunity) }))
          .filter(opp =>
            (opp as any).pipelineName === 'Current Members' || (pipeId && opp.pipelineId === pipeId)
          )
          .map(opp => {
            let contactId = opp.contact?.id || (opp as any).contactId || (opp as any).contact_id || "";

            if (!contactId) {
              const oppName = (opp.contact?.name || opp.name || "").toLowerCase().trim();
              if (oppName) {
                const match = contactsList.find((c: any) => {
                  const cName = `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase();
                  return cName === oppName || c.name?.toLowerCase() === oppName;
                });
                if (match) contactId = match.id;
              }
            }

            const finalTargetId = contactId || (opp as any).docId;
            const cData = contactsMap.get(finalTargetId);
            const fullName = cData ? `${cData.firstName || ''} ${cData.lastName || ''}`.trim() : "";
            const finalName = fullName || opp.contact?.name || (opp as any).name || "-";

            let computedTeleId = contactToAgentMap.get(finalTargetId);
            if (!computedTeleId && opp.assignedTo && teleStaffIds.has(opp.assignedTo)) {
              computedTeleId = opp.assignedTo;
            }

            return {
              ...opp,
              resolvedContactId: finalTargetId,
              resolvedContactName: finalName,
              computedTelesalesId: computedTeleId || null,
              branchId: branch.id,
              branchName: branch.name
            };
          });

        allMembers.push(...members);
      }) || [];

      await Promise.all(branchPromises);
      setUsersMap(newUsersMap);
      setCurrentMembersList(allMembers);
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to load member list' });
    } finally {
      setIsCurrentListLoading(false);
    }
  };

  const currentFrom = dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : '';
  const currentTo = (dateRange?.to || dateRange?.from) ? format(dateRange?.to || dateRange?.from!, 'yyyy-MM-dd') : '';
  const branchIdParam = searchParams.get('branchId');
  const qStr = `from=${currentFrom}&to=${currentTo}${branchIdParam ? `&branchId=${branchIdParam}` : ''}`;

  return (
    <div className="min-h-screen bg-[#f8fafc] pb-20 font-sans text-slate-900 text-left">
      <header className="sticky top-0 z-50 bg-white border-b border-slate-100 shadow-sm px-4 md:px-8 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-left">
        <div className="flex items-center gap-3 text-left">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0e7c5b] to-[#00dc9f] flex items-center justify-center shadow-lg shadow-emerald-100 text-left">
            <LayoutDashboard size={22} color="white" strokeWidth={2.5} />
          </div>
          <h1 className="text-xl font-extrabold text-slate-800 tracking-tight text-left">Executive Dashboard</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center">
            <Link href={`/executive-dashboard/daily?${qStr}`} className="px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest text-slate-400 hover:text-slate-600">
              DAILY
            </Link>

            <Link href={`/executive-dashboard/branches?${qStr}`} className="px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1 text-slate-400 hover:text-slate-600">
              <Users size={12} />
              BRANCH
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1 outline-none bg-white text-blue-600 shadow-sm">
                  <TrendingUp size={12} />
                  OVERVIEW
                  <ChevronDown className="h-3 w-3" />
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="rounded-xl border border-slate-100 shadow-xl bg-white p-1">
                <DropdownMenuItem asChild className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 text-blue-600 bg-slate-50 focus:bg-slate-50 focus:text-blue-600">
                  <Link href={`/executive-dashboard?${qStr}`}>
                    <LayoutGrid size={14} />
                    1. OVERVIEW
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuItem asChild className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 text-slate-700 hover:text-blue-600 hover:bg-slate-50 focus:bg-slate-50 focus:text-blue-600">
                  <Link href={`/executive-dashboard/performance?${qStr}`}>
                    <TableIcon size={14} />
                    2. PERFORMANCE
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <CustomDateRangePicker date={dateRange} onDateChange={setDateRange} align="end" />
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 md:p-8 text-left space-y-6">
        {/* Band 1: Light Purple */}
        <section style={{ backgroundColor: "#f3e8ff" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-left">
            <div className="lg:col-span-5 text-left">
              <KPICard
                title="TOTAL REVENUE"
                value={mainKpiData.totalRevenue}
                description="รายได้รวมที่คำนวณจากใบแจ้งหนี้ที่ชำระเงินแล้วในช่วงเวลาที่เลือก"
                isRevenue isLarge icon={TrendingUp} useFullNumber
                isLoading={isMainLoading}
              />
            </div>
          </div>
        </section>

        {/* Band 2: Light Blue */}
        <section style={{ backgroundColor: "#e0f2fe" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-left">
            <KPICard title="TOTAL LEADS" value={mainKpiData.totalLeads} description="จำนวนผู้ติดต่อทั้งหมดที่เพิ่มเข้ามาใหม่ในช่วงเวลาที่เลือก" accent="#29b6f620" icon={Users} isLoading={isMainLoading} />
            <KPICard title="TOTAL APPOINTMENT" value={mainKpiData.totalAppointment} description="จำนวนนัดหมายทั้งหมดในช่วงเวลาที่เลือก" accent="#29b6f620" icon={Calendar} isLoading={isMainLoading} />
            <KPICard title="TOTAL SHOW" value={mainKpiData.totalShow} description="จำนวน Leads ที่มาปรากฏตัวทั้งหมดในช่วงเวลาที่เลือก" accent="#29b6f620" icon={CheckCircle} isLoading={isMainLoading} />
            <KPICard title="TOTAL WON" value={mainKpiData.totalWon} description="จำนวนการปิดการขายทั้งหมดในช่วงเวลาที่เลือก" accent="#29b6f620" icon={TrendingUp} isLoading={isMainLoading} />
          </div>
        </section>

        {/* Band 3: Light Green */}
        <section style={{ backgroundColor: "#dcfce3" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-5 text-left">
            <KPICard
              title="TOTAL CURRENT MEMBERS"
              value={mainKpiData.totalCurrent}
              description="จำนวนลูกค้า ณ ปัจจุบัน ทั้งหมดในช่วงเวลาที่เลือก"
              accent="#ffb30020"
              icon={Users}
              isLoading={isMainLoading}
              onClick={() => {
                setIsCurrentOpen(true);
                fetchAllCurrentMembers();
              }}
            />
            <KPICard 
              title="TOTAL TRAINING" 
              value={mainKpiData.totalTraining} 
              description="จำนวน Training ทั้งหมดในช่วงเวลาที่เลือก" 
              accent="#ffb30020" 
              icon={Activity} 
              isLoading={isMainLoading} 
            />
          </div>
        </section>

        {/* Band 4: Light Yellow */}
        <section style={{ backgroundColor: "#fef9c3" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-5 text-left">
            <KPICard title="TOTAL RENEW AND UPSALE" value={mainKpiData.totalRenewUpsale} description="จำนวนรวมของลูกค้าที่ต่อ package และอัพ package ในช่วงเวลาที่เลือก" accent="#ff572220" icon={UserPlus} isLoading={isMainLoading} />
            <KPICard title="TOTAL LOST" value={0} description="จำนวนลูกค้าที่ไม่ต่อ package และ package หมดอายุในช่วงเวลาที่เลือก" accent="#ff572220" icon={UserMinus} isLoading={isMainLoading} />
          </div>
        </section>

        {/* Band 5: Light Orange */}
        <section style={{ backgroundColor: "#ffedd5" }} className="p-6 rounded-2xl space-y-6 text-left">
          <div className="flex justify-end text-left">
            <div className="flex items-center gap-3 text-left">
              <Select value={viewModeBottom} onValueChange={(v: any) => setViewModeBottom(v)}>
                <SelectTrigger className="w-[120px] bg-white border-gray-200">
                  <SelectValue placeholder="Period" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="month">Month</SelectItem>
                  <SelectItem value="quarter">Quarter</SelectItem>
                  <SelectItem value="year">Year</SelectItem>
                </SelectContent>
              </Select>

              {viewModeBottom === 'month' && (
                <Select
                  value={selectedMonthBottom.toString()}
                  onValueChange={(v) => setSelectedMonthBottom(Number(v))}
                >
                  <SelectTrigger className="w-[140px] !bg-white !border !border-gray-200 !shadow-none">
                    <SelectValue placeholder="Month" />
                  </SelectTrigger>
                  <SelectContent>
                    {Months.map((m, i) => (
                      <SelectItem key={i} value={i.toString()}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {viewModeBottom === 'quarter' && (
                <Select
                  value={selectedQuarterBottom.toString()}
                  onValueChange={(v) => setSelectedQuarterBottom(Number(v))}
                >
                  <SelectTrigger className="w-[160px] bg-white border border-gray-200">
                    <SelectValue placeholder="Quarter" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Q1 (Jan-Mar)</SelectItem>
                    <SelectItem value="1">Q2 (Apr-Jun)</SelectItem>
                    <SelectItem value="2">Q3 (Jul-Sep)</SelectItem>
                    <SelectItem value="3">Q4 (Oct-Dec)</SelectItem>
                  </SelectContent>
                </Select>
              )}

              {viewModeBottom !== 'range' && (
                <Select
                  value={selectedYearBottom.toString()}
                  onValueChange={(v) => setSelectedYearBottom(Number(v))}
                >
                  <SelectTrigger className="w-[100px] bg-white border border-gray-200">
                    <SelectValue placeholder="Year" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {availableYears.map(year => (
                      <SelectItem key={year} value={year.toString()}>
                        {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {viewModeBottom === 'range' && (
                <CustomDateRangePicker date={dateRangeBottom} onDateChange={setDateRangeBottom} align="end" />
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-left text-slate-900">
            {/* ✅ ถอด showAsPending ออก, แปลงเป็น Revenue */}
            <KPICard title="AVG REVENUE" value={bottomKpiData.avgRevenue} isLoading={isBottomLoading} description="รายได้เฉลี่ยต่อสาขา" accent="#dd191d20" isRevenue useFullNumber icon={TrendingUp} />
            <KPICard title="AVG %WON/SHOW" value={bottomKpiData.avgWonShow} isLoading={isBottomLoading} showAsPending={!isBottomPeriodComplete} description="ค่าเฉลี่ยการปิดการขายรวมของทุกสาขา" accent="#dd191d20" isPercent icon={CheckCircle} />
            <KPICard title="AVG %SHOW/APPT" value={bottomKpiData.avgShowAppt} isLoading={isBottomLoading} showAsPending={!isBottomPeriodComplete} description="ค่าเฉลี่ยการปรากฏตัวรวมของทุกสาขา" accent="#dd191d20" isPercent icon={Users} />
            <KPICard title="AVG %RENEW&UPSALE" value={bottomKpiData.avgRenewUpsale} isLoading={isBottomLoading} showAsPending={!isBottomPeriodComplete} description="ค่าเฉลี่ยการต่อ package รวมของทุกสาขา" accent="#dd191d20" isPercent icon={TrendingUp} />
            <KPICard title="AVG %LOST" value={0} isLoading={isBottomLoading} showAsPending={!isBottomPeriodComplete} description="ค่าเฉลี่ยการสูญเสียรวมของทุกสาขา" accent="#dd191d20" isPercent icon={TrendingDown} />
            <KPICard title="AVG %MEMBER PROGRESS" value={bottomKpiData.avgMemberProgress} isLoading={isBottomLoading} showAsPending={!isBottomPeriodComplete} description="ค่าเฉลี่ยการเติบโตของลูกค้ารวมของทุกสาขา" accent="#dd191d20" isPercent icon={Activity} />
          </div>
        </section>
      </main>

      {/* Employee Expenses Dialog */}
      <Dialog open={isExpensesOpen} onOpenChange={(open) => {
        setIsExpensesOpen(open);
        if (!open) {
          setSelectedBranchForExpenses(null);
          setSelectedTrainerForExpenses(null);
        }
      }}>
        <DialogContent
          className="font-sans text-left text-slate-900"
          style={{
            maxWidth: 900, width: "95vw", borderRadius: 12,
            background: "white", border: "1px solid #e2e8f0",
            boxShadow: "0 8px 40px rgba(0,0,0,0.10)",
            padding: 0, overflow: "hidden",
          }}
        >
          <div style={{ padding: "28px 32px 20px", borderBottom: "1px solid #e8edf2" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {(selectedBranchForExpenses || selectedTrainerForExpenses) && (
                <button
                  onClick={handleBackNavigation}
                  style={{
                    width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                    background: "none", border: "none",
                    display: "flex", alignItems: "center", justifyItems: "center",
                    cursor: "pointer", color: "#64748b",
                  }}
                >
                  <ArrowLeft size={18} color="#64748b" />
                </button>
              )}
              <div className="text-left text-slate-900">
                <DialogTitle style={{
                  fontSize: 20, fontWeight: 800, color: "#0f172a",
                  letterSpacing: "-0.01em", fontFamily: "'DM Sans',sans-serif",
                  textTransform: "uppercase", margin: 0, lineHeight: 1.2,
                }}>
                  {selectedTrainerForExpenses
                    ? `TOTAL EMPLOYEE EXPENSES`
                    : selectedBranchForExpenses
                      ? `TOTAL EMPLOYEE EXPENSES`
                      : `TOTAL EMPLOYEE EXPENSES`}
                </DialogTitle>
                <DialogDescription style={{
                  fontSize: 11, fontWeight: 700, color: "#64748b",
                  letterSpacing: "0.1em", textTransform: "uppercase",
                  fontFamily: "'DM Sans',sans-serif", marginTop: 4,
                }}>
                  {selectedTrainerForExpenses
                    ? `STAFF NAME: ${selectedTrainerForExpenses.name.toUpperCase()}`
                    : selectedBranchForExpenses
                      ? `BRANCH: ${selectedBranchForExpenses.name.toUpperCase()}`
                      : "OVERVIEW BY BRANCH"}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="custom-scrollbar text-left text-slate-900" style={{ maxHeight: "62vh", overflowY: "auto" }}>
            {!selectedBranchForExpenses ? (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={{ padding: "12px 32px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
                      BRANCH NAME
                    </th>
                    <th style={{ padding: "12px 32px", textAlign: "right", fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
                      VALUE
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoadingBranches ? (
                    <tr>
                      <td colSpan={2} className="py-10 text-center">
                        <Loader2 className="animate-spin mx-auto h-6 w-6 text-slate-300" />
                      </td>
                    </tr>
                  ) : (
                    branches?.map((b) => {
                      const summary = branchSummariesData.find(s => s.id === b.id);
                      const branchExpenses = summary ? summary.totalEmployeeExpenses : 0;

                      return (
                        <tr
                          key={b.id}
                          onClick={() => handleBranchClick(b)}
                          style={{ borderBottom: "1px solid #f1f5f9", cursor: "pointer", transition: "background 0.1s" }}
                          onMouseEnter={e => (e.currentTarget.style.background = "#f8fafc")}
                          onMouseLeave={e => (e.currentTarget.style.background = "white")}
                        >
                          <td style={{ padding: "16px 32px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                              <Building size={15} color="#94a3b8" />
                              <span style={{ fontSize: 14, fontWeight: 600, color: "#2563eb", fontFamily: "'DM Sans',sans-serif" }}>
                                {b.name}
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: "16px 32px", textAlign: "right", fontSize: 14, fontWeight: 700, color: "#0f172a", fontFamily: "'DM Sans',sans-serif" }}>
                            {formatNumberWithCommas(Math.round(branchExpenses))}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#f0f4ff", borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "16px 32px", fontSize: 13, fontWeight: 800, color: "#475569", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      TOTAL
                    </td>
                    <td style={{ padding: "16px 32px", textAlign: "right", fontSize: 16, fontWeight: 900, color: "#2563eb", fontFamily: "'DM Sans',sans-serif", letterSpacing: "-0.02em" }}>
                      {formatNumberWithCommas(Math.round(mainKpiData.totalEmployeeExpenses))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : !selectedTrainerForExpenses ? (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={{ padding: "12px 32px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
                      TRAINER NAME
                    </th>
                    <th style={{ padding: "12px 32px", textAlign: "right", fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
                      VALUE
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoadingStaff ? (
                    <tr>
                      <td colSpan={2} className="py-10 text-center">
                        <Loader2 className="animate-spin mx-auto h-6 w-6 text-slate-300" />
                      </td>
                    </tr>
                  ) : branchStaff.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="py-10 text-center text-slate-400 font-medium italic">
                        No trainers found for this branch.
                      </td>
                    </tr>
                  ) : (
                    branchStaff.map((staff) => (
                      <tr
                        key={staff.id}
                        style={{ borderBottom: "1px solid #f1f5f9" }}
                      >
                        <td style={{ padding: "16px 32px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <UserIcon size={15} color="#94a3b8" />
                            <button
                              onClick={() => handleTrainerClick(staff)}
                              className="text-left text-blue-600 hover:underline font-semibold text-sm transition-all"
                            >
                              {staff.name}
                            </button>
                          </div>
                        </td>
                        <td style={{ padding: "16px 32px", textAlign: "right", fontSize: 14, fontWeight: 700, color: "#0f172a", fontFamily: "'DM Sans',sans-serif" }}>
                          {formatNumberWithCommas(Math.round(staff.totalExpenses))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#f0f4ff", borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "16px 32px", fontSize: 13, fontWeight: 800, color: "#475569", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      TOTAL {selectedBranchForExpenses.name.toUpperCase()}
                    </td>
                    <td style={{ padding: "16px 32px", textAlign: "right", fontSize: 16, fontWeight: 900, color: "#2563eb", fontFamily: "'DM Sans',sans-serif", letterSpacing: "-0.02em" }}>
                      {formatNumberWithCommas(Math.round(branchStaff.reduce((sum, staff) => sum + (staff.totalExpenses || 0), 0)))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <div style={{ padding: "24px 32px 32px" }}>
                {[
                  { label: "Salary", value: formatNumberWithCommas(Math.round(selectedTrainerForExpenses?.salary || 0)), clickable: false },
                  { label: "Training and Sale Commission", value: formatNumberWithCommas(Math.round((selectedTrainerForExpenses?.trainingCommission || 0) + (selectedTrainerForExpenses?.saleCommission || 0))), clickable: true, onClick: () => setIsCommissionOpen(true) },
                  { label: "Others", value: formatNumberWithCommas(Math.round(selectedTrainerForExpenses?.others || 0)), clickable: true, onClick: () => setIsOthersOpen(true) },
                ].map(({ label, value, clickable, onClick }, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex", alignItems: "center", justifyItems: "space-between",
                      padding: "14px 0",
                      borderBottom: "1px solid #f1f5f9",
                    }}
                  >
                    <button
                      disabled={!clickable}
                      onClick={onClick}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        fontSize: 14,
                        fontWeight: 600,
                        color: clickable ? "#2563eb" : "#334155",
                        fontFamily: "'DM Sans',sans-serif",
                        textAlign: "left",
                        cursor: clickable ? "pointer" : "default",
                      }}
                    >
                      {label}
                    </button>
                    <div className="flex-1 text-right" style={{
                      fontSize: 15,
                      fontWeight: 700,
                      color: "#0f172a",
                      fontFamily: "'DM Sans',sans-serif",
                    }}>
                      {value}
                    </div>
                  </div>
                ))}

                <div style={{ height: 32 }} />

                <div style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  paddingTop: 4,
                }}>
                  <div
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      fontSize: 14,
                      fontWeight: 700,
                      color: "#64748b",
                    }}
                  >
                    Total expenses
                  </div>
                  <div
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      fontSize: 18,
                      fontWeight: 900,
                      color: "#64748b",
                    }}
                  >
                    {formatNumberWithCommas(Math.round(selectedTrainerForExpenses.totalExpenses))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Training & Sale Commission Popup */}
      <Dialog open={isCommissionOpen} onOpenChange={setIsCommissionOpen}>
        <DialogContent className="max-w-4xl rounded-[2.5rem] bg-white p-0 overflow-hidden border-none shadow-2xl text-slate-900">
          <DialogHeader className="p-10 pb-6 border-b border-slate-50 bg-white relative text-left">
            <div className="flex justify-between items-start text-left">
              <div className="flex items-start gap-4 text-left">
                <button
                  onClick={() => setIsCommissionOpen(false)}
                  className="mt-1 text-slate-500 hover:text-slate-900 transition"
                >
                  <ArrowLeft size={20} />
                </button>
                <div className="text-left">
                  <DialogTitle className="text-3xl font-black uppercase text-slate-900 tracking-tight text-left">
                    TOTAL COMMISSION
                  </DialogTitle>
                  <DialogDescription className="text-slate-500 font-bold text-sm mt-1 text-left">
                    STAFF NAME : {selectedTrainerForExpenses?.name}
                  </DialogDescription>
                </div>
              </div>
            </div>
          </DialogHeader>

          <div className="p-10 space-y-10 text-left text-slate-900">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab("c1")}
                className={`px-6 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all
                  ${activeTab === "c1"
                    ? "bg-slate-900 text-white shadow"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  }`}
              >
                COMMISSION 1
              </button>
              <button
                onClick={() => setActiveTab("c2")}
                className={`px-6 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all
                    ${activeTab === "c2"
                    ? "bg-slate-900 text-white shadow"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  }`}
              >
                COMMISSION 2
              </button>
            </div>

            <div className="space-y-6">
              <div className="flex items-center gap-6">
                <div className="min-w-[240px] text-left">
                  <span className="text-sm font-black text-slate-700 uppercase tracking-tight">
                    Training Commission
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-sm font-bold text-slate-400">
                    Training
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-lg font-black text-slate-900 border-b-2 border-slate-900 px-4 min-w-[60px] text-center">
                    {selectedTrainerForExpenses?.trainCount || 0}
                  </span>
                </div>
                <div className="min-w-[180px] text-right">
                  <div className="text-lg font-black text-slate-900 bg-slate-50 px-6 py-2 rounded-xl">
                    ฿{(selectedTrainerForExpenses?.trainingCommission || 0).toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-6 text-left">
                <div className="min-w-[240px] text-left">
                  <span className="text-sm font-black text-slate-700 uppercase tracking-tight text-left">
                    Sale Commission
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center text-left">
                  <span className="text-sm font-black text-slate-400">
                    Revenue
                  </span>
                </div>
                <div className="flex-1 flex items-center justify-center text-left">
                  <span className="text-lg font-black text-slate-900 border-b-2 border-slate-900 px-4 min-w-[60px] text-center">
                    {(selectedTrainerForExpenses?.revenue || 0).toLocaleString()}
                  </span>
                </div>
                <div className="min-w-[180px] text-right">
                  <span className="text-lg font-black text-slate-900 bg-slate-50 px-6 py-2 rounded-xl">
                    ฿{(selectedTrainerForExpenses?.saleCommission || 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center mt-8 pt-6 border-t border-slate-200 text-left">
              <span className="text-sm font-bold text-slate-500 uppercase tracking-widest text-left">
                Total commission
              </span>
              <span className="text-2xl font-black text-slate-900 text-left">
                ฿{((selectedTrainerForExpenses?.trainingCommission || 0) + (selectedTrainerForExpenses?.saleCommission || 0)).toLocaleString()}
              </span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Others Popup */}
      <Dialog open={isOthersOpen} onOpenChange={setIsOthersOpen}>
        <DialogContent className="max-w-md rounded-2xl bg-white p-8 text-slate-900 text-left">
          <DialogHeader className="text-left text-slate-900">
            <DialogTitle className="text-xl font-black uppercase text-slate-900 tracking-tight text-left">Other Expenses</DialogTitle>
            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1 text-left">
              MISCELLANEOUS EXPENSES FOR {selectedTrainerForExpenses?.name?.toUpperCase()}
            </DialogDescription>
          </DialogHeader>
          <div className="py-10 flex items-center justify-center text-slate-300 font-bold italic border-2 border-dashed border-slate-100 rounded-2xl mt-4">
            Under Construction
          </div>
          <div className="mt-6 flex justify-end">
            <Button onClick={() => setIsOthersOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-6">Close</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Current Members Dialog */}
      <Dialog open={isCurrentOpen} onOpenChange={(open) => {
        setIsCurrentOpen(open);
        if (!open) {
          setCurrentMembersList([]);
          setCurrentMembersPage(1);
        }
      }}>
        <DialogContent className="max-w-[98vw] w-[98vw] xl:max-w-[1800px] xl:w-[95vw] h-[90vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
          <DialogHeader className="p-10 pb-6 bg-white border-b text-left">
            <div className="flex items-center gap-4 text-left">
              <div className="text-left text-slate-900">
                <DialogTitle className="text-2xl font-black uppercase text-slate-900 tracking-tight text-left">Total Current Members</DialogTitle>
                <DialogDescription className="text-slate-500 font-bold uppercase text-[10px] tracking-widest mt-1 text-left">
                  OVERVIEW BY ALL BRANCHES
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="flex-1 flex flex-col overflow-hidden text-left text-slate-900">
            <div className="flex-1 overflow-y-auto custom-scrollbar p-0 text-left text-slate-900">
              {isCurrentListLoading ? (
                <div className="flex flex-col items-center justify-center h-full min-h-[400px] gap-4 text-center text-slate-900">
                  <Loader2 className="animate-spin h-10 w-10 text-primary" />
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Loading Members...</p>
                </div>
              ) : currentMembersList.length === 0 ? (
                <div className="flex items-center justify-center h-full min-h-[400px] text-center text-slate-300 font-bold uppercase tracking-widest opacity-30 text-center">No members found in this pipeline</div>
              ) : (
                <div className="border-b border-slate-50 text-left text-slate-900">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-white">
                      <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 border-b text-left text-slate-900">
                        <TableHead className="py-4 pl-8 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Customer</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Package</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Name (Telesales)</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Name (PT)</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-center">Purchased</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-center">Attended</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Remaining</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Latest Note</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Latest Task</TableHead>
                        <TableHead className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-center">Progress</TableHead>
                        <TableHead className="py-4 pr-8 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-center">End Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedMembers.map((member, i) => {
                        const targetId = member.resolvedContactId || member.id;
                        const oppId = member.docId || member.id; // ใช้สำหรับลิงก์
                        const contactName = member.resolvedContactName;
                        
                        const progress = progressMapGlobal.get(targetId);
                        const data = extraData[targetId];

                        let telesalesName = "-";
                        const telesalesVal = (progress as any)?.telesalesId || (progress as any)?.telesales;
                        if (telesalesVal && telesalesVal !== "-") {
                          telesalesName = usersMap.get(telesalesVal) || (progress as any)?.telesalesName || telesalesVal;
                        } else if ((member as any).computedTelesalesId) {
                          telesalesName = usersMap.get((member as any).computedTelesalesId) || "-";
                        }

                        let ptName = "UNASSIGNED";
                        const trainerVal = member.assignedTo || (progress as any)?.trainerId || (progress as any)?.trainer;
                        if (trainerVal && trainerVal !== "-") {
                          ptName = usersMap.get(trainerVal) || (progress as any)?.trainerName || trainerVal;
                        }

                        return (
                          <TableRow key={i} className="hover:bg-slate-50/30 transition-all border-b border-slate-50 last:border-none text-[13px] align-top text-left text-slate-900">
                            <TableCell className="py-5 pl-8">
                              <div className="flex flex-col text-left">
                                <Link href={`/member-progress/${oppId}?branchId=${member.branchId}`} className="font-bold text-blue-600 hover:underline">
                                  {contactName}
                                </Link>
                                <span className="text-[10px] font-mono text-slate-400">ID: {targetId}</span>
                                <span className="text-[10px] font-bold text-slate-500 mt-1 uppercase">{member.branchName}</span>
                              </div>
                            </TableCell>
                            <TableCell className="py-5 font-semibold text-slate-700">{progress?.course || '-'}</TableCell>
                            
                            <TableCell className="py-5 text-left font-bold text-slate-700 uppercase text-xs">{telesalesName}</TableCell>
                            <TableCell className="py-5 text-left font-bold text-slate-700 uppercase text-xs">{ptName}</TableCell>
                            
                            <TableCell className="py-5 text-center font-black text-slate-900">{progress?.purchased ?? '-'}</TableCell>
                            <TableCell className="py-5 text-center font-black text-slate-900">{progress?.attended ?? '-'}</TableCell>
                            <TableCell className="py-5 text-center font-black text-slate-900">{progress?.remaining ?? '-'}</TableCell>
                            
                            <TableCell className="py-5 max-w-[240px] text-slate-900">
                              {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <NoteCell body={data?.note?.body} date={data?.note?.date} />}
                            </TableCell>
                            <TableCell className="py-5 max-w-[200px] text-slate-900">
                              {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <TaskCell title={data?.task?.title} dueDate={data?.task?.dueDate} dateAdded={data?.task?.dateAdded} body={data?.task?.body} />}
                            </TableCell>
                            
                            <TableCell className="py-5 text-center text-slate-900">
                              <Badge className={cn(
                                "font-black text-[9px] uppercase px-2.5 py-1 rounded-full shadow-sm",
                                progress?.progress === 'good' ? 'bg-green-500 text-white' :
                                  progress?.progress === 'bad' ? 'bg-rose-500 text-white' :
                                    'bg-slate-200 text-slate-600'
                              )}>
                                {progress?.progress || 'N/A'}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-5 pr-8 text-center font-bold text-slate-700 whitespace-nowrap text-slate-900">
                              {progress?.membershipEndDate ? format(new Date(progress.membershipEndDate), 'dd/MM/yyyy') : '-'}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            {/* Pagination Controls */}
            {!isCurrentListLoading && currentMembersList.length > 0 && (
              <div className="flex items-center justify-between px-8 py-4 bg-white border-t border-slate-100 mt-auto">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                  Showing {(currentMembersPage - 1) * MEMBERS_PER_PAGE + 1} - {Math.min(currentMembersPage * MEMBERS_PER_PAGE, currentMembersList.length)} of {currentMembersList.length}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl h-8 px-4 text-[10px] font-bold uppercase tracking-widest text-slate-500"
                    onClick={() => setCurrentMembersPage(p => Math.max(1, p - 1))}
                    disabled={currentMembersPage === 1}
                  >
                    <ChevronLeft size={14} className="mr-1" /> Prev
                  </Button>
                  <div className="text-[11px] font-black text-slate-700 px-2">
                    PAGE {currentMembersPage} OF {totalMemberPages}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl h-8 px-4 text-[10px] font-bold uppercase tracking-widest text-slate-500"
                    onClick={() => setCurrentMembersPage(p => Math.min(totalMemberPages, p + 1))}
                    disabled={currentMembersPage === totalMemberPages}
                  >
                    Next <ChevronRight size={14} className="ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}