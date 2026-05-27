"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  LayoutDashboard, Users, Calendar, CheckCircle, TrendingUp, Activity,
  CreditCard, UserMinus, UserPlus, ChevronDown, CalendarDays,
  ArrowUpRight, TrendingDown, Loader2, LayoutGrid, TableIcon,
  ArrowLeft, Building2 as Building, User as UserIcon, DollarSign,
  StickyNote as NoteIcon, CheckSquare, ChevronLeft, ChevronRight, Tag, X
} from "lucide-react";
import { collection, getDocs, doc, getDoc, updateDoc } from "firebase/firestore";
import { startOfDay, endOfDay, startOfMonth, endOfMonth, format } from "date-fns";
import { enUS } from "date-fns/locale";
import { useDoc, useUser as useUserHook, useFirestore, useMemoFirebase, useCollection } from "@/firebase";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import type {
  Branch, GhlOpportunity, GHLAppointment, GHLCalendar,
  GHLInvoice, CustomerProgress, UserProfile, Role, GHLContact
} from "@/lib/types";

import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from 'react-day-picker';

interface GHLUser {
  id: string;
  name: string;
  jobPosition?: string;
  salary?: any;
  others?: any;
}

const parseMoney = (val: any): number => {
  if (typeof val === "number") return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, "");
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
}

function formatNumber(num: number) {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
  if (num >= 1000) return num.toLocaleString();
  return num.toString();
}

function formatNumberWithCommas(num: number) {
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatDateEN(date: Date | null) {
  if (!date) return "";
  try {
    return format(date, "d MMM yyyy", { locale: enUS });
  } catch {
    return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
  }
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

const Months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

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
          <div className="flex items-start gap-1.5 text-left text-slate-900 w-full">
            <NoteIcon size={12} className="text-amber-400 mt-0.5 flex-shrink-0" />
            <span className={cn('text-[11px] leading-relaxed text-slate-600 text-left w-full', isLong && 'group-hover:text-blue-600 transition-colors')}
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
            <div className="flex flex-col gap-0.5 mb-0.5 text-[9px] text-slate-400 font-mono text-left">
              {formattedAdded && <span>➕ Added: {formattedAdded}</span>}
              {formattedDue && <span className="text-rose-400">⏰ Due: {formattedDue}</span>}
            </div>
          )}
          <div className="flex items-start gap-1.5 text-left w-full">
            <CheckSquare size={12} className="text-sky-400 mt-0.5 flex-shrink-0" />
            <span className={cn('text-[11px] leading-relaxed text-slate-600 text-left w-full', isClickable && 'group-hover:text-blue-600 transition-colors')}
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

// ── KPICard ───────────────────────────────────────────────────────
function KPICard({ title, value, description, isLarge, isRevenue, isPercent, accent, icon: Icon, useFullNumber, isLoading, onClick }: {
  title: string, value: number | null, description: string, isLarge?: boolean, isRevenue?: boolean,
  isPercent?: boolean, accent?: string, icon?: any, useFullNumber?: boolean, isLoading?: boolean, onClick?: () => void
}) {
  const [isHovered, setIsHovered] = useState(false);
  const borderColor = isRevenue ? "#0e7c5b30" : (accent || "#e8edf2");
  
  // เช็กว่าเป็น N/A หรือไม่
  const isNA = value === null;
  const formattedValue = !isNA ? (useFullNumber ? formatNumberWithCommas(value) : formatNumber(value)) : "N/A";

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
      <div className="flex justify-between items-start">
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", color: "#000000", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase" }}>
          {title}
        </div>
        {Icon && <Icon size={18} color="#000000" />}
      </div>
      
      {/* ปรับสีถ้าเป็น N/A */}
      <div style={{ fontSize: isLarge ? 42 : 30, fontWeight: 800, color: isNA ? "#cbd5e1" : "#000000", fontFamily: "'DM Sans',sans-serif", lineHeight: 1.1, letterSpacing: "-0.02em" }}>
        {isLoading ? (
          <Loader2 className="animate-spin h-8 w-8 text-black" />
        ) : isNA ? (
          "N/A"
        ) : (
          <>
            {isRevenue ? "฿" : ""}
            {isPercent ? Number(value || 0).toFixed(2) + "%" : formattedValue}
          </>
        )}
      </div>
      
      <div style={{ fontSize: 11, color: "#000000", fontFamily: "'Sarabun',sans-serif", lineHeight: 1.5, marginTop: 4 }}>
        {description}
      </div>
    </div>
  );
}

const EMPTY_MAIN = {
  totalRevenue: 0, totalLeads: 0, totalAppointment: 0, totalShow: 0,
  totalWon: 0, totalCurrent: 0, totalTraining: 0, totalEmployeeExpenses: 0,
  totalRenewUpsale: 0, totalLost: 0,
};

const EMPTY_BOTTOM = {
  avgRevenue: 0, 
  avgWonShow: null as number | null, 
  avgShowAppt: null as number | null, 
  avgRenewUpsale: null as number | null, 
  avgLost: null as number | null, 
  avgMemberProgress: null as number | null,
};

// ── App ───────────────────────────────────────────────────────────
export default function ExecutiveDashboardPage() {
  const { user } = useUserHook();
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const branchId = searchParams.get("branchId");

  const branchQuery = useMemoFirebase(
    () => (firestore && branchId ? doc(firestore, "branches", branchId) : null),
    [firestore, branchId]
  );
  const { data: branch } = useDoc<Branch>(branchQuery);

  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: startOfMonth(today), to: endOfMonth(today) };
  });

  const [dateRangeBottom, setDateRangeBottom] = useState({
    start: startOfDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1)),
    end: endOfDay(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)),
  });

  const [viewModeBottom, setViewModeBottom] = useState<"month" | "quarter" | "year">("month");
  const [selectedMonthBottom, setSelectedMonthBottom] = useState(new Date().getMonth());
  const [selectedQuarterBottom, setSelectedQuarterBottom] = useState(Math.floor(new Date().getMonth() / 3));
  const [selectedYearBottom, setSelectedYearBottom] = useState(new Date().getFullYear());
  const [availableYearsBottom, setAvailableYearsBottom] = useState<number[]>([new Date().getFullYear()]);

  const [isMainLoading, setIsMainLoading] = useState(false);
  const [isBottomLoading, setIsBottomLoading] = useState(false);
  const [mainKpiData, setMainKpiData] = useState(EMPTY_MAIN);
  const [bottomKpiData, setBottomKpiData] = useState(EMPTY_BOTTOM);

  // ── Employee Expenses dialog state ──
  const [isExpensesOpen, setIsExpensesOpen] = useState(false);
  const [isCommissionOpen, setIsCommissionOpen] = useState(false);
  const [isOthersOpen, setIsOthersOpen] = useState(false);
  const [selectedTrainer, setSelectedTrainer] = useState<any | null>(null);
  const [trainerList, setTrainerList] = useState<any[]>([]);
  const [isLoadingTrainers, setIsLoadingTrainers] = useState(false);
  const [activeTab, setActiveTab] = useState("c1");

  // ── Current Members dialog state ──
  const [isCurrentOpen, setIsCurrentOpen] = useState(false);
  const [currentMembersList, setCurrentMembersList] = useState<any[]>([]);
  const [isCurrentListLoading, setIsCurrentListLoading] = useState(false);
  const [progressMap, setProgressMap] = useState<Map<string, CustomerProgress>>(new Map());
  const [extraData, setExtraData] = useState<Record<string, any>>({});
  const pendingRequests = useRef<Set<string>>(new Set());
  
  const [usersMap, setUsersMap] = useState<Map<string, string>>(new Map());

  // ── Pagination State for Current Members ──
  const [memberPageIndex, setMemberPageIndex] = useState(0);
  const MEMBER_PAGE_SIZE = 50;

  const paginatedMembers = useMemo(() => {
    return currentMembersList.slice(
      memberPageIndex * MEMBER_PAGE_SIZE,
      (memberPageIndex + 1) * MEMBER_PAGE_SIZE
    );
  }, [currentMembersList, memberPageIndex]);

  const totalMemberPages = Math.ceil(currentMembersList.length / MEMBER_PAGE_SIZE) || 1;

  // ── Permission checks ──
  const userProfileQuery = useMemoFirebase(
    () => (user ? doc(firestore, "employees", user.uid) : null), [firestore, user]
  );
  const rolesQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, "roles") : null), [firestore]
  );
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const userRole = useMemo(() => {
    if (!userProfile || !roles) return null;
    return roles.find(r => r.id === userProfile.roleId);
  }, [userProfile, roles]);

  const isSuperadmin = useMemo(() => {
    if (user?.email === "admin@skipidi.com") return true;
    return userRole?.name?.toLowerCase() === "superadmin";
  }, [user, userRole]);

  // ── Sync bottom date range ──
  useEffect(() => {
    const year = selectedYearBottom;
    let start: Date, end: Date;
    if (viewModeBottom === "month") {
      start = startOfMonth(new Date(year, selectedMonthBottom));
      end = endOfMonth(new Date(year, selectedMonthBottom));
    } else if (viewModeBottom === "quarter") {
      const qStartMonth = selectedQuarterBottom * 3;
      start = startOfMonth(new Date(year, qStartMonth));
      end = endOfMonth(new Date(year, qStartMonth + 2));
    } else {
      start = new Date(year, 0, 1);
      end = new Date(year, 11, 31, 23, 59, 59, 999);
    }
    setDateRangeBottom({ start: startOfDay(start), end: endOfDay(end) });
  }, [viewModeBottom, selectedMonthBottom, selectedQuarterBottom, selectedYearBottom]);

  // ── Main KPI aggregation ──
  const aggregateMain = useCallback(async () => {
    if (!firestore || !branchId) return;
    setIsMainLoading(true);

    const fromDate = startOfDay(dateRange?.from || new Date());
    const toDate = endOfDay(dateRange?.to || dateRange?.from || new Date());

    try {
      const [whoOpenSnap, oppsSnap, apptsSnap, calendarsSnap, usersSnap, progressSnap] = await Promise.all([
        getDocs(collection(firestore, "branches", branchId, "who_open_invoices")),
        getDocs(collection(firestore, "branches", branchId, "ghl_opportunities")),
        getDocs(collection(firestore, "branches", branchId, "ghl_appointments")),
        getDocs(collection(firestore, "branches", branchId, "ghl_calendars")),
        getDocs(collection(firestore, "branches", branchId, "ghl_users")),
        getDocs(collection(firestore, "customer_progress")),
      ]);

      const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
      const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
      const appointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const users = usersSnap.docs.map(d => ({ id: d.id, ...(d.data() as GHLUser) }));
      const pMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));
      setProgressMap(pMap);

      const newUsersMap = new Map<string, string>();
      users.forEach(u => {
        if (u.name) newUsersMap.set(u.id, u.name);
      });
      setUsersMap(newUsersMap);

      const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === "T-T");
      const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === "regular training");

      const totalRevenue = whoOpenInvoices
        .filter(inv => {
          const s = (inv.status || "").toLowerCase();
          return (s === "paid" || s === "partially_paid") && inv.createdAt
            && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
        })
        .reduce((sum, inv) => sum + parseMoney(inv.total), 0);

      const totalAppointment = ttCalendar
        ? appointments.filter(a => a.calendarId === ttCalendar.id && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate).length : 0;

      const totalShow = ttCalendar
        ? appointments.filter(a => {
          const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
          return a.calendarId === ttCalendar.id && ["confirmed", "showed"].includes(s)
            && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
        }).length : 0;

      const contactToLatestOppMap = new Map<string, GhlOpportunity>();
      opportunities.forEach(opp => {
        const cId = opp.contact?.id || (opp as any).contactId;
        if (!cId) return;
        const cur = contactToLatestOppMap.get(cId);
        if (!cur || new Date(opp.updatedAt || opp.createdAt).getTime() > new Date(cur.updatedAt || cur.createdAt).getTime())
          contactToLatestOppMap.set(cId, opp);
      });

      let totalWon = 0, totalRenewUpsale = 0;
      contactToLatestOppMap.forEach(opp => {
        if (opp.status === "won") {
          const d = new Date(opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt);
          if (d >= fromDate && d <= toDate) totalWon++;
        }
        const p = pMap.get(opp.contact?.id || "");
        if (p?.wonBy2Date) {
          const d = new Date(p.wonBy2Date);
          if (d >= fromDate && d <= toDate) totalRenewUpsale++;
        }
      });

      const totalTraining = trainingCalendar
        ? appointments.filter(a => {
          const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
          return a.calendarId === trainingCalendar.id && ["confirmed", "showed"].includes(s)
            && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
        }).length : 0;

      const currentPipelineName = "Current Members";
      let currentPipelineId = "";

      if (branch?.opportunitiesV2ApiKey && branch?.opportunitiesLocationId) {
        try {
          const pipeUrl = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
          const pipeRes = await fetch(pipeUrl, {
            headers: {
              "Authorization": `Bearer ${branch.opportunitiesV2ApiKey.trim()}`,
              "Version": "2021-07-28",
              "Accept": "application/json",
            },
          });
          if (pipeRes.ok) {
            const pipeData = await pipeRes.json();
            const pipe = pipeData.pipelines?.find((p: any) => p.name === currentPipelineName);
            if (pipe) currentPipelineId = pipe.id;
          }
        } catch (_) {}
      }

      const totalCurrent = opportunities.filter(opp =>
        (opp as any).pipelineName === currentPipelineName ||
        (currentPipelineId && opp.pipelineId === currentPipelineId)
      ).length;

      let totalLeads = 0;
      try {
        const contactsSnap = await getDocs(collection(firestore, "branches", branchId, "ghl_contacts"));
        totalLeads = contactsSnap.docs.filter(d => {
          const data = d.data();
          const created = data.dateAdded || data.createdAt;
          if (!created) return false;
          return new Date(created) >= fromDate && new Date(created) <= toDate;
        }).length;
      } catch (_) {}

      let totalEmployeeExpenses = 0;
      users.forEach(userData => {
        if ((userData.jobPosition || "").toLowerCase() !== "trainer") return;
        const trainerId = userData.id;

        const trainerRev = whoOpenInvoices
          .filter(inv => {
            const s = (inv.status || "").toLowerCase();
            return inv.assignedTo === trainerId && (s === "paid" || s === "partially_paid")
              && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
          })
          .reduce((sum, inv) => sum + parseMoney(inv.total), 0);

        const trainCount = trainingCalendar
          ? appointments.filter(a => {
            const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
            const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
            return a.calendarId === trainingCalendar.id && oid === trainerId && ["confirmed", "showed"].includes(s)
              && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
          }).length : 0;

        const showCount = ttCalendar
          ? appointments.filter(a => {
            const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
            const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
            return a.calendarId === ttCalendar.id && oid === trainerId && ["confirmed", "showed"].includes(s)
              && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
          }).length : 0;

        const wonCount = opportunities.filter(opp => {
          if (opp.assignedTo !== trainerId || opp.status !== "won") return false;
          const d = new Date(opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt);
          return d >= fromDate && d <= toDate;
        }).length;

        const tComm = calcTrainingCommission(trainCount);
        const sComm = calcSaleCommission(trainerRev, wonCount, showCount);
        const salary = parseMoney((userData as any).salary) || 0;
        const others = parseMoney((userData as any).others) || 0;
        totalEmployeeExpenses += salary + tComm + sComm + others;
      });

      setMainKpiData({
        totalRevenue, totalLeads, totalAppointment, totalShow, totalWon,
        totalCurrent, totalTraining, totalEmployeeExpenses, totalRenewUpsale, totalLost: 0,
      });

    } catch (e) {
      console.error("Main aggregation error:", e);
    } finally {
      setIsMainLoading(false);
    }
  }, [firestore, branchId, dateRange, branch]);

  // ── Bottom KPI aggregation ──
  const aggregateBottom = useCallback(async () => {
    if (!firestore || !branchId) return;
    setIsBottomLoading(true);
    
    const now = new Date();
    const periodStart = startOfDay(dateRangeBottom.start);
    const periodEnd = endOfDay(dateRangeBottom.end);

    // เช็กว่าเลือกเดือนที่ยังไม่จบหรือเปล่า (ถ้า end date ของช่วงที่เลือกยังมาไม่ถึง ถือว่าไม่เต็มเดือน)
    const isFullMonth = periodEnd < now;

    try {
      const [oppsSnap, apptsSnap, calendarsSnap, progressSnap] = await Promise.all([
        getDocs(collection(firestore, "branches", branchId, "ghl_opportunities")),
        getDocs(collection(firestore, "branches", branchId, "ghl_appointments")),
        getDocs(collection(firestore, "branches", branchId, "ghl_calendars")),
        getDocs(collection(firestore, "customer_progress")),
      ]);

      const opportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
      const appointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const progressDocs = progressSnap.docs.map(d => d.data() as CustomerProgress);

      const allDateStrings = [
        ...opportunities.map(o => o.createdAt || o.updatedAt || o.lastStatusChangeAt),
        ...appointments.map(a => a.startTime || a.createdAt),
      ].filter(Boolean);

      const uniqueYears = new Set<number>();
      allDateStrings.forEach(ds => {
        const y = new Date(ds as string).getFullYear();
        if (!isNaN(y) && y > 2000) uniqueYears.add(y);
      });

      uniqueYears.add(selectedYearBottom);
      uniqueYears.add(new Date().getFullYear());
      setAvailableYearsBottom(Array.from(uniqueYears).sort((a, b) => a - b));

      const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === "T-T");

      const totalAppointment = ttCalendar
        ? appointments.filter(a => a.calendarId === ttCalendar.id && a.startTime && new Date(a.startTime) >= periodStart && new Date(a.startTime) <= periodEnd).length : 0;

      const totalShow = ttCalendar
        ? appointments.filter(a => {
          const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
          return a.calendarId === ttCalendar.id && ["confirmed", "showed"].includes(s)
            && a.startTime && new Date(a.startTime) >= periodStart && new Date(a.startTime) <= periodEnd;
        }).length : 0;

      const contactToLatestOppMap = new Map<string, GhlOpportunity>();
      opportunities.forEach(opp => {
        const cId = opp.contact?.id || (opp as any).contactId;
        if (!cId) return;
        const cur = contactToLatestOppMap.get(cId);
        if (!cur || new Date(opp.updatedAt || opp.createdAt).getTime() > new Date(cur.updatedAt || cur.createdAt).getTime())
          contactToLatestOppMap.set(cId, opp);
      });

      let totalWon = 0, totalRenewUpsale = 0;
      contactToLatestOppMap.forEach(opp => {
        if (opp.status === "won") {
          const d = new Date(opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt);
          if (d >= periodStart && d <= periodEnd) totalWon++;
        }
      });

      const currentPipelineName = "Current Members";
      let currentPipelineId = "";
      if (branch?.opportunitiesV2ApiKey && branch?.opportunitiesLocationId) {
        try {
          const pipeUrl = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
          const pipeRes = await fetch(pipeUrl, {
            headers: {
              "Authorization": `Bearer ${branch.opportunitiesV2ApiKey.trim()}`,
              "Version": "2021-07-28",
              "Accept": "application/json",
            },
          });
          if (pipeRes.ok) {
            const pipeData = await pipeRes.json();
            const pipe = pipeData.pipelines?.find((p: any) => p.name === currentPipelineName);
            if (pipe) currentPipelineId = pipe.id;
          }
        } catch (_) {}
      }

      const totalCurrent = opportunities.filter(opp =>
        (opp as any).pipelineName === currentPipelineName ||
        (currentPipelineId && opp.pipelineId === currentPipelineId)
      ).length;

      let totalLost = 0;
      progressDocs.forEach(p => {
        if (p.membershipEndDate) {
          const endDate = new Date(p.membershipEndDate);
          if (endDate >= periodStart && endDate <= periodEnd) totalLost++;
        }
        if (p.wonBy2Date) {
          const d = new Date(p.wonBy2Date);
          if (d >= periodStart && d <= periodEnd) totalRenewUpsale++;
        }
      });

      let periodRevenue = 0;
      try {
        const invSnap = await getDocs(collection(firestore, "branches", branchId, "who_open_invoices"));
        periodRevenue = invSnap.docs.map(d => d.data() as GHLInvoice)
          .filter(inv => {
            const s = (inv.status || "").toLowerCase();
            return (s === "paid" || s === "partially_paid") && inv.createdAt
              && new Date(inv.createdAt) >= periodStart && new Date(inv.createdAt) <= periodEnd;
          })
          .reduce((sum, inv) => sum + parseMoney(inv.total), 0);
      } catch (_) {}

      const goodCount = progressDocs.filter(p => (p as any).progress === "good").length;
      const totalOutcome = totalRenewUpsale + totalLost;

      setBottomKpiData({
        avgRevenue: periodRevenue, 
        avgWonShow: isFullMonth ? (totalShow > 0 ? parseFloat(((totalWon / totalShow) * 100).toFixed(2)) : 0) : null,
        avgShowAppt: isFullMonth ? (totalAppointment > 0 ? parseFloat(((totalShow / totalAppointment) * 100).toFixed(2)) : 0) : null,
        avgRenewUpsale: isFullMonth ? (totalOutcome > 0 ? parseFloat(((totalRenewUpsale / totalOutcome) * 100).toFixed(2)) : 0) : null,
        avgLost: isFullMonth ? (totalOutcome > 0 ? parseFloat(((totalLost / totalOutcome) * 100).toFixed(2)) : 0) : null,
        avgMemberProgress: isFullMonth ? (totalCurrent > 0 ? parseFloat(((goodCount / totalCurrent) * 100).toFixed(2)) : 0) : null,
      });

    } catch (e) {
      console.error("Bottom aggregation error:", e);
    } finally {
      setIsBottomLoading(false);
    }
  }, [firestore, branchId, dateRangeBottom, viewModeBottom, selectedYearBottom, branch]);

  useEffect(() => { aggregateMain(); }, [aggregateMain]);
  useEffect(() => { aggregateBottom(); }, [aggregateBottom]);

  // ── Load trainers for Expenses dialog ──
  useEffect(() => {
    const fetchTrainers = async () => {
      if (!isExpensesOpen || !firestore || !branchId) return;
      setIsLoadingTrainers(true);

      const fromDate = startOfDay(dateRange?.from || new Date());
      const toDate = endOfDay(dateRange?.to || dateRange?.from || new Date());

      try {
        const [usersSnap, whoOpenSnap, oppsSnap, apptsSnap, calendarsSnap] = await Promise.all([
          getDocs(collection(firestore, "branches", branchId, "ghl_users")),
          getDocs(collection(firestore, "branches", branchId, "who_open_invoices")),
          getDocs(collection(firestore, "branches", branchId, "ghl_opportunities")),
          getDocs(collection(firestore, "branches", branchId, "ghl_appointments")),
          getDocs(collection(firestore, "branches", branchId, "ghl_calendars")),
        ]);

        const allInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
        const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
        const allOpps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
        const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);

        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === "T-T");
        const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === "regular training");

        const trainers = usersSnap.docs.map(d => {
          const userData = d.data() as GHLUser;
          if ((userData.jobPosition || "").toLowerCase() !== "trainer") return null;
          const trainerId = d.id;

          const rev = allInvoices
            .filter(inv => {
              const s = (inv.status || "").toLowerCase();
              return inv.assignedTo === trainerId && (s === "paid" || s === "partially_paid")
                && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
            })
            .reduce((sum, inv) => sum + parseMoney(inv.total), 0);

          const trainCount = trainingCalendar
            ? allAppts.filter(a => {
              const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
              const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
              return a.calendarId === trainingCalendar.id && oid === trainerId && ["confirmed", "showed"].includes(s)
                && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
            }).length : 0;

          const showCount = ttCalendar
            ? allAppts.filter(a => {
              const s = (a.appointmentStatus || a.status || "").toLowerCase().trim();
              const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
              return a.calendarId === ttCalendar.id && oid === trainerId && ["confirmed", "showed"].includes(s)
                && a.startTime && new Date(a.startTime) >= fromDate && new Date(a.startTime) <= toDate;
            }).length : 0;

          const wonCount = allOpps.filter(opp => {
            if (opp.assignedTo !== trainerId || opp.status !== "won") return false;
            const d = new Date(opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt);
            return d >= fromDate && d <= toDate;
          }).length;

          const tComm = calcTrainingCommission(trainCount);
          const sComm = calcSaleCommission(rev, wonCount, showCount);
          const salary = parseMoney((userData as any).salary) || 0;
          const others = parseMoney((userData as any).others) || 0;

          return {
            ...userData, id: trainerId,
            revenue: rev, trainCount, wonCount, showCount,
            trainingCommission: tComm, saleCommission: sComm,
            salary, others,
            totalExpenses: salary + tComm + sComm + others,
          };
        }).filter(Boolean);

        trainers.sort((a: any, b: any) => a.name.localeCompare(b.name));
        setTrainerList(trainers);
      } catch (e) {
        console.error("Error fetching trainers:", e);
      } finally {
        setIsLoadingTrainers(false);
      }
    };
    fetchTrainers();
  }, [isExpensesOpen, firestore, branchId, dateRange]);

  // ── Load current members (Fixed Contact ID Resolution & Telesales Logic) ──
  const loadCurrentMembers = useCallback(async () => {
    if (!firestore || !branchId) return;
    setIsCurrentListLoading(true);
    try {
      const currentPipelineName = "Current Members";
      let currentPipelineId = "";

      if (branch?.opportunitiesV2ApiKey && branch?.opportunitiesLocationId) {
        try {
          const pipeUrl = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`;
          const pipeRes = await fetch(pipeUrl, {
            headers: {
              "Authorization": `Bearer ${branch.opportunitiesV2ApiKey.trim()}`,
              "Version": "2021-07-28",
              "Accept": "application/json",
            },
          });
          if (pipeRes.ok) {
            const pipeData = await pipeRes.json();
            const pipe = pipeData.pipelines?.find((p: any) => p.name === currentPipelineName);
            if (pipe) currentPipelineId = pipe.id;
          }
        } catch (_) {}
      }

      const [oppsSnap, contactsSnap, apptsSnap, calendarsSnap, usersSnap] = await Promise.all([
        getDocs(collection(firestore, "branches", branchId, "ghl_opportunities")),
        getDocs(collection(firestore, "branches", branchId, "ghl_contacts")).catch(() => ({ docs: [] })),
        getDocs(collection(firestore, "branches", branchId, "ghl_appointments")),
        getDocs(collection(firestore, "branches", branchId, "ghl_calendars")),
        getDocs(collection(firestore, "branches", branchId, "ghl_users"))
      ]);

      const usersList = usersSnap.docs.map(d => ({ id: d.id, ...(d.data() as GHLUser) }));
      
      const teleStaffIds = new Set(usersList.filter(u => {
        const job = (u.jobPosition || "").toLowerCase();
        return job === "telesales" || job === "marketing";
      }).map(u => u.id));

      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === "T-T");

      const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const contactToAgentMap = new Map<string, string>();

      allAppts
        .filter(app => ttCalendar && app.calendarId === ttCalendar.id)
        // ✅ เปลี่ยนการ sort ให้เป็น b - a (ใหม่ไปเก่า) 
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
          (opp as any).pipelineName === currentPipelineName ||
          (currentPipelineId && (opp as any).pipelineId === currentPipelineId)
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
            computedTelesalesId: computedTeleId || null
          };
        });

      setCurrentMembersList(members);
    } catch (e) {
      console.error("Error loading current members:", e);
    } finally {
      setIsCurrentListLoading(false);
    }
  }, [firestore, branchId, branch]);

  useEffect(() => {
    if (isCurrentOpen) loadCurrentMembers();
  }, [isCurrentOpen, loadCurrentMembers]);

  // ── Fetch extra data (notes/tasks) for current members ──
  const fetchExtraData = useCallback(async (contactId: string) => {
    if (!branch || !contactId || pendingRequests.current.has(contactId)) return;
    pendingRequests.current.add(contactId);
    setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));

    let version = "v1", key = "", locId = "";
    if (branch.contactsV2ApiKey) { version = "v2"; key = branch.contactsV2ApiKey; locId = branch.contactsLocationId || ""; }
    else { key = branch.contactsApiKey || ""; }

    try {
      const headers: HeadersInit = { "Accept": "application/json", "x-ghl-api-key": key, "x-ghl-api-version": version, "x-ghl-location-id": locId };
      const [noteRes, taskRes] = await Promise.all([
        fetch(`/api/ghl/notes?contactId=${contactId}`, { headers }),
        fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers }),
      ]);
      const noteData = noteRes.ok ? await noteRes.json() : null;
      const taskData = taskRes.ok ? await taskRes.json() : null;
      
      setExtraData(prev => ({
        ...prev, [contactId]: {
          note: noteData?.notes?.[0] ? { 
            body: noteData.notes[0].body,
            date: noteData.notes[0].createdAt || noteData.notes[0].dateAdded
          } : undefined,
          task: taskData?.tasks?.[0] ? { 
            title: taskData.tasks[0].title, 
            body: taskData.tasks[0].body ?? '', 
            dueDate: taskData.tasks[0].dueDate,
            dateAdded: taskData.tasks[0].dateAdded || taskData.tasks[0].createdAt
          } : undefined,
          isLoading: false,
        }
      }));
    } catch {
      setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false } }));
    } finally {
      pendingRequests.current.delete(contactId);
    }
  }, [branch]);

  useEffect(() => {
    if (isCurrentOpen && paginatedMembers.length > 0) {
      paginatedMembers.forEach(m => {
        const cId = m.resolvedContactId || m.id;
        if (cId && !extraData[cId]) fetchExtraData(cId);
      });
    }
  }, [isCurrentOpen, paginatedMembers, fetchExtraData]);

  const queryParams = searchParams.toString();

  return (
    <div className="min-h-screen bg-[#f8fafc] pb-20 font-sans text-slate-900 text-left">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Sarabun:wght@300;400;500;600&display=swap');
      `}</style>

      {/* Header */}
      <header className="sticky top-0 z-50 bg-white border-b border-slate-100 shadow-sm px-4 md:px-8 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" onClick={() => useRouter().back()} className="rounded-full h-10 w-10 border-slate-200 bg-white shadow-sm flex md:hidden">
            <ArrowLeft size={18} />
          </Button>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: "linear-gradient(135deg, #0e7c5b, #00dc9f)", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center", boxShadow: "0 4px 12px rgba(14,124,91,0.2)" }}>
            <LayoutDashboard size={20} color="white" strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight uppercase">Manager Trainer Dashboard</h1>
            {branch?.name && <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-1">{branch.name}</p>}
          </div>
        </div>
  
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center">
            <Link href={`/trainer-dashboard-v3/daily?${queryParams}`} className={cn("px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest", "text-slate-400 hover:text-slate-600")}>DAILY</Link>
            <Link href={`/trainer-dashboard-v3/branch?${queryParams}`} className={cn("px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1", "text-slate-400 hover:text-slate-600")}><Users size={12} />BRANCH</Link>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className={cn("px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest", "flex items-center gap-1 outline-none", "bg-white text-blue-600 shadow-sm")}>
                  <TrendingUp size={12} />OVERVIEW<ChevronDown className="h-3 w-3" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl border border-slate-100 shadow-xl bg-white">
                <DropdownMenuItem asChild>
                  <Link href={`/trainer-dashboard-v3?${queryParams}`} className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 no-underline text-blue-600 bg-slate-50">
                    <LayoutGrid size={14} />1. OVERVIEW
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={`/trainer-dashboard-v3/performance?${queryParams}`} className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 no-underline text-slate-700 hover:text-blue-600 hover:bg-slate-50">
                    <TableIcon size={14} />2. PERFORMANCE
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          
          <CustomDateRangePicker date={dateRange} onDateChange={setDateRange} align="end" />
        </div>
      </header>

      {/* Main */}
      <main className="max-w-[1440px] mx-auto p-4 md:p-8 text-left space-y-6">
        
        {/* Band 1: Light Purple */}
        <section style={{ backgroundColor: "#f3e8ff" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5">
              <KPICard title="TOTAL REVENUE" value={mainKpiData.totalRevenue} description="รายได้รวมที่คำนวณจากใบแจ้งหนี้ที่ชำระเงินแล้วในช่วงเวลาที่เลือก" isRevenue isLarge icon={TrendingUp} useFullNumber isLoading={isMainLoading} />
            </div>
          </div>
        </section>

        {/* Band 2: Light Blue */}
        <section style={{ backgroundColor: "#e0f2fe" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <KPICard title="TOTAL LEADS" value={mainKpiData.totalLeads} description="จำนวนผู้ติดต่อทั้งหมดที่เพิ่มเข้ามาใหม่ในช่วงเวลาที่เลือก" accent="#29b6f620" icon={Users} isLoading={isMainLoading} />
            <KPICard title="TOTAL APPOINTMENT" value={mainKpiData.totalAppointment} description="จำนวนนัดหมายทั้งหมดในช่วงเวลาที่เลือก" accent="#29b6f620" icon={Calendar} isLoading={isMainLoading} />
            <KPICard title="TOTAL SHOW" value={mainKpiData.totalShow} description="จำนวน Leads ที่มาปรากฏตัวทั้งหมดในช่วงเวลาที่เลือก" accent="#29b6f620" icon={CheckCircle} isLoading={isMainLoading} />
            <KPICard title="TOTAL WON" value={mainKpiData.totalWon} description="จำนวนการปิดการขายทั้งหมดในช่วงเวลาที่เลือก" accent="#29b6f620" icon={TrendingUp} isLoading={isMainLoading} />
          </div>
        </section>

       {/* Band 3: Light Green */}
       <section style={{ backgroundColor: "#dcfce3" }} className="p-6 rounded-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-5">
            <KPICard
              title="TOTAL CURRENT MEMBERS"
              value={mainKpiData.totalCurrent}
              description="จำนวนลูกค้า ณ ปัจจุบัน ทั้งหมดในช่วงเวลาที่เลือก"
              accent="#ffb30020" icon={Users} isLoading={isMainLoading}
              onClick={() => setIsCurrentOpen(true)}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-5">
            <KPICard title="TOTAL RENEW AND UPSALE" value={mainKpiData.totalRenewUpsale} description="จำนวนรวมของลูกค้าที่ต่อ package และอัพ package ในช่วงเวลาที่เลือก" accent="#ff572220" icon={UserPlus} isLoading={isMainLoading} />
            <KPICard title="TOTAL LOST" value={mainKpiData.totalLost} description="จำนวนลูกค้าที่ไม่ต่อ package และ package หมดอายุในช่วงเวลาที่เลือก" accent="#ff572220" icon={UserMinus} isLoading={isMainLoading} />
          </div>
        </section>

        {/* Band 5: Light Orange */}
        <section style={{ backgroundColor: "#ffedd5" }} className="p-6 rounded-2xl space-y-6">
          <div className="flex justify-end">
            <div className="flex items-center gap-3">
              <Select value={viewModeBottom} onValueChange={(v: any) => setViewModeBottom(v)}>
                <SelectTrigger className="w-[120px] bg-white border-gray-200 text-slate-700 font-semibold text-sm"><SelectValue placeholder="Period" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="month">Month</SelectItem>
                  <SelectItem value="quarter">Quarter</SelectItem>
                  <SelectItem value="year">Year</SelectItem>
                </SelectContent>
              </Select>
              {viewModeBottom === "month" && (
                <Select value={selectedMonthBottom.toString()} onValueChange={(v) => setSelectedMonthBottom(Number(v))}>
                  <SelectTrigger className="w-[140px] bg-white border border-gray-200 shadow-none text-slate-700 font-semibold text-sm"><SelectValue placeholder="Month" /></SelectTrigger>
                  <SelectContent>{Months.map((m, i) => <SelectItem key={i} value={i.toString()}>{m}</SelectItem>)}</SelectContent>
                </Select>
              )}
      
              {viewModeBottom === "quarter" && (
                <Select value={selectedQuarterBottom.toString()} onValueChange={(v) => setSelectedQuarterBottom(Number(v))}>
                  <SelectTrigger className="w-[200px] text-slate-700 font-semibold text-sm"><SelectValue placeholder="Quarter" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Q1 (Jan-Mar)</SelectItem>
                    <SelectItem value="1">Q2 (Apr-Jun)</SelectItem>
                    <SelectItem value="2">Q3 (Jul-Sep)</SelectItem>
                    <SelectItem value="3">Q4 (Oct-Dec)</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <Select value={selectedYearBottom.toString()} onValueChange={(v) => setSelectedYearBottom(Number(v))}>
                <SelectTrigger className="w-[100px] bg-white border border-gray-200 text-slate-700 font-semibold text-sm"><SelectValue placeholder="Year" /></SelectTrigger>
                <SelectContent className="rounded-xl custom-scrollbar">{availableYearsBottom.map(y => <SelectItem key={y} value={y.toString()}>{y}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <KPICard title="AVG REVENUE" value={bottomKpiData.avgRevenue} isLoading={isBottomLoading} description="รายได้เฉลี่ยต่อสาขา" accent="#dd191d20" isRevenue useFullNumber icon={ArrowUpRight} />
            <KPICard title="AVG %WON/SHOW" value={bottomKpiData.avgWonShow} isLoading={isBottomLoading} description="ค่าเฉลี่ยการปิดการขายรวมของทุกสาขา" accent="#dd191d20" isPercent icon={CheckCircle} />
            <KPICard title="AVG %SHOW/APPT" value={bottomKpiData.avgShowAppt} isLoading={isBottomLoading} description="ค่าเฉลี่ยการปรากฏตัวรวมของทุกสาขา" accent="#dd191d20" isPercent icon={Users} />
            <KPICard title="AVG %RENEW&UPSALE" value={bottomKpiData.avgRenewUpsale} isLoading={isBottomLoading} description="ค่าเฉลี่ยการต่อ package รวมของทุกสาขา" accent="#dd191d20" isPercent icon={TrendingUp} />
            <KPICard title="AVG %LOST" value={bottomKpiData.avgLost} isLoading={isBottomLoading} description="ค่าเฉลี่ยการสูญเสียรวมของทุกสาขา" accent="#dd191d20" isPercent icon={TrendingDown} />
            <KPICard title="AVG %MEMBER PROGRESS" value={bottomKpiData.avgMemberProgress} isLoading={isBottomLoading} description="ค่าเฉลี่ยการเติบโตของลูกค้ารวมของทุกสาขา" accent="#dd191d20" isPercent icon={Activity} />
          </div>
        </section>

      </main>

      {/* EMPLOYEE EXPENSES DIALOG */}
      <Dialog open={isExpensesOpen} onOpenChange={(open) => {
        setIsExpensesOpen(open);
        if (!open) { setSelectedTrainer(null); }
      }}>
        <DialogContent style={{
          maxWidth: 900, width: "95vw", borderRadius: 12, background: "white",
          border: "1px solid #e2e8f0", boxShadow: "0 8px 40px rgba(0,0,0,0.10)",
          padding: 0, overflow: "hidden",
        }} className="text-left">
          <div style={{ padding: "28px 32px 20px", borderBottom: "1px solid #e8edf2" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {selectedTrainer && (
                <button onClick={() => setSelectedTrainer(null)}
                  style={{ width: 30, height: 30, borderRadius: 8, background: "none", border: "none", display: "flex", alignItems: "center", cursor: "pointer" }}>
                  <ArrowLeft size={18} color="#64748b" />
                </button>
              )}
              <div>
                <DialogTitle style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", letterSpacing: "-0.01em", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase", margin: 0, lineHeight: 1.2 }}>
                  Total Employee Expenses
                </DialogTitle>
                <DialogDescription style={{ fontSize: 11, fontWeight: 700, color: "#64748b", letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", marginTop: 4 }}>
                  {selectedTrainer ? `STAFF NAME: ${selectedTrainer.name.toUpperCase()}` : `BRANCH: ${branch?.name?.toUpperCase() || ""}`}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div style={{ maxHeight: "62vh", overflowY: "auto" }} className="custom-scrollbar">
            {!selectedTrainer ? (
              /* Trainer list */
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={{ padding: "12px 32px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.1em", textTransform: "uppercase" }}>TRAINER NAME</th>
                    <th style={{ padding: "12px 32px", textAlign: "right", fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.1em", textTransform: "uppercase" }}>VALUE</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoadingTrainers ? (
                    <tr><td colSpan={2} className="py-10 text-center"><Loader2 className="animate-spin mx-auto h-6 w-6 text-slate-300" /></td></tr>
                  ) : trainerList.length === 0 ? (
                    <tr><td colSpan={2} className="py-10 text-center text-slate-400 italic">No trainers found.</td></tr>
                  ) : (
                    trainerList.map((trainer: any) => (
                      <tr key={trainer.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "16px 32px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <UserIcon size={15} color="#94a3b8" />
                            <button onClick={() => setSelectedTrainer(trainer)} className="text-blue-600 hover:underline font-semibold text-sm">{trainer.name}</button>
                          </div>
                        </td>
                        <td style={{ padding: "16px 32px", textAlign: "right", fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                          {formatNumberWithCommas(Math.round(trainer.totalExpenses))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#f0f4ff", borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "16px 32px", fontSize: 13, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em" }}>TOTAL</td>
                    <td style={{ padding: "16px 32px", textAlign: "right", fontSize: 16, fontWeight: 900, color: "#2563eb" }}>
                      {formatNumberWithCommas(Math.round(mainKpiData.totalEmployeeExpenses))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              /* Trainer detail */
              <div style={{ padding: "24px 32px 32px" }} className="text-left">
                {[
                  { label: "Salary", value: formatNumberWithCommas(Math.round(selectedTrainer.salary || 0)), clickable: false, onClick: undefined },
                  { label: "Training and Sale Commission", value: formatNumberWithCommas(Math.round((selectedTrainer.trainingCommission || 0) + (selectedTrainer.saleCommission || 0))), clickable: true, onClick: () => setIsCommissionOpen(true) },
                  { label: "Others", value: formatNumberWithCommas(Math.round(selectedTrainer.others || 0)), clickable: true, onClick: () => setIsOthersOpen(true) },
                ].map(({ label, value, clickable, onClick }, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 0", borderBottom: "1px solid #f1f5f9" }} className="text-left">
                    <button disabled={!clickable} onClick={onClick}
                      style={{ background: "transparent", border: "none", padding: 0, fontSize: 14, fontWeight: 600, color: clickable ? "#2563eb" : "#334155", cursor: clickable ? "pointer" : "default" }}>
                      {label}
                    </button>
                    <span style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>{value}</span>
                  </div>
                ))}
                <div style={{ height: 32 }} />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#64748b" }}>Total expenses</span>
                  <span style={{ fontSize: 18, fontWeight: 900, color: "#64748b" }}>{formatNumberWithCommas(Math.round(selectedTrainer.totalExpenses))}</span>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Commission detail dialog */}
      <Dialog open={isCommissionOpen} onOpenChange={setIsCommissionOpen}>
        <DialogContent className="max-w-4xl rounded-[2.5rem] bg-white p-0 overflow-hidden border-none shadow-2xl text-slate-900 text-left">
          <DialogHeader className="p-10 pb-6 border-b border-slate-50 bg-white">
            <div className="flex items-start gap-4">
              <button onClick={() => setIsCommissionOpen(false)} className="mt-1 text-slate-500 hover:text-slate-900 transition"><ArrowLeft size={20} /></button>
              <div>
                <DialogTitle className="text-3xl font-black uppercase text-slate-900 tracking-tight">TOTAL COMMISSION</DialogTitle>
                <DialogDescription className="text-slate-500 font-bold text-sm mt-1 uppercase tracking-widest">STAFF NAME : {selectedTrainer?.name}</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="p-10 space-y-10">
            <div className="flex gap-2">
              {["c1", "c2"].map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)}
                  className={`px-6 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${activeTab === tab ? "bg-slate-900 text-white shadow" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>
                  COMMISSION {tab === "c1" ? "1" : "2"}
                </button>
              ))}
            </div>
            <div className="space-y-6">
              <div className="flex items-center gap-6">
                <div className="min-w-[240px]"><span className="text-sm font-black text-slate-700 uppercase tracking-tight">Training Commission</span></div>
                <div className="flex-1 flex items-center justify-center"><span className="text-sm font-bold text-slate-400">Training</span></div>
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-lg font-black text-slate-900 border-b-2 border-slate-900 px-4 min-w-[60px] text-center">{selectedTrainer?.trainCount || 0}</span>
                </div>
                <div className="min-w-[180px] text-right">
                  <div className="text-lg font-black text-slate-900 bg-slate-50 px-6 py-2 rounded-xl">฿{(selectedTrainer?.trainingCommission || 0).toLocaleString()}</div>
                </div>
              </div>
         
              <div className="flex items-center gap-6">
                <div className="min-w-[240px]"><span className="text-sm font-black text-slate-700 uppercase tracking-tight">Sale Commission</span></div>
                <div className="flex-1 flex items-center justify-center"><span className="text-sm font-bold text-slate-400">Revenue</span></div>
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-lg font-black text-slate-900 border-b-2 border-slate-900 px-4 min-w-[60px] text-center">{(selectedTrainer?.revenue || 0).toLocaleString()}</span>
                </div>
                <div className="min-w-[180px] text-right">
                  <span className="text-lg font-black text-slate-900 bg-slate-50 px-6 py-2 rounded-xl">฿{(selectedTrainer?.saleCommission || 0).toLocaleString()}</span>
                </div>
              </div>
            </div>
            <div className="flex justify-between items-center mt-8 pt-6 border-t border-slate-200">
              <span className="text-sm font-bold text-slate-500 uppercase tracking-widest">Total commission</span>
              <span className="text-2xl font-black text-slate-900">฿{((selectedTrainer?.trainingCommission || 0) + (selectedTrainer?.saleCommission || 0)).toLocaleString()}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Others dialog */}
      <Dialog open={isOthersOpen} onOpenChange={setIsOthersOpen}>
        <DialogContent className="max-w-md rounded-2xl bg-white p-8 text-slate-900 text-left">
          <DialogHeader>
            <DialogTitle className="text-xl font-black uppercase text-slate-900 tracking-tight">Other Expenses</DialogTitle>
            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">
              MISCELLANEOUS EXPENSES FOR {selectedTrainer?.name?.toUpperCase()}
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

      {/* CURRENT MEMBERS DIALOG */}
      <Dialog open={isCurrentOpen} onOpenChange={(open) => {
        setIsCurrentOpen(open);
        if (!open) { 
          setCurrentMembersList([]); 
          setExtraData({}); 
          setMemberPageIndex(0);
        }
      }}>
        <DialogContent className="max-w-[98vw] w-[98vw] xl:max-w-[1800px] xl:w-[95vw] h-[95vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 text-left">
          <DialogHeader className="p-10 pb-6 bg-white border-b">
            <div className="flex items-center gap-4">
              <div>
                <DialogTitle className="text-2xl font-black uppercase text-slate-900 tracking-tight">Total Current Members</DialogTitle>
                <DialogDescription className="text-slate-500 font-bold uppercase text-[10px] tracking-widest mt-1">
                  BRANCH: {branch?.name?.toUpperCase() || ""}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto custom-scrollbar relative">
            {isCurrentListLoading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <Loader2 className="animate-spin h-10 w-10 text-primary" />
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Loading Members...</p>
              </div>
            ) : currentMembersList.length === 0 ? (
              <div className="py-20 text-center text-slate-300 font-bold uppercase tracking-widest opacity-30">No members found in this pipeline</div>
            ) : (
              <table className="w-full text-sm border-collapse text-left relative">
                <thead className="sticky top-0 z-30 shadow-sm ring-1 ring-slate-100 bg-slate-50">
                  <tr className="bg-slate-50 border-b border-slate-200 text-left">
                    <th className="py-4 px-4 pl-8 text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">Customer</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">Package</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left whitespace-nowrap">Name (Telesales)</th>
                    {/* ซ่อนคอลัมน์ PT เมื่อเป็น All Branch */}
                    {(!branchId || branchId === "all") ? null : (
                      <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left whitespace-nowrap">Name (PT)</th>
                    )}
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center whitespace-nowrap">Purchased</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center whitespace-nowrap">Attended</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center whitespace-nowrap">Remaining</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">Latest Note</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">Latest Task</th>
                    <th className="py-4 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center whitespace-nowrap">Progress</th>
                    <th className="py-4 px-4 pr-8 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center whitespace-nowrap">End Date</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedMembers.map((member, i) => {
                    const targetId = member.resolvedContactId || member.id;
                    const contactName = member.resolvedContactName;
                    
                    const progress = progressMap.get(targetId);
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
                      <tr key={i} className="hover:bg-slate-50/50 transition-all border-b border-slate-100 last:border-none text-[13px] align-top bg-white">
                        <td className="py-5 px-4 pl-8">
                          <div className="flex flex-col text-left">
                            <Link href={`/member-progress/${member.docId || member.id}?branchId=${branchId}`} className="font-bold text-blue-600 hover:underline">
                              {contactName}
                            </Link>
                            <span className="text-[10px] font-mono text-slate-400">ID: {targetId}</span>
                          </div>
                        </td>
                        <td className="py-5 px-4 font-semibold text-slate-700">{progress?.course || "-"}</td>
                        
                        <td className="py-5 px-4 text-left font-bold text-slate-700 uppercase text-xs">{telesalesName}</td>
                        
                        {/* ซ่อนข้อมูล PT เมื่อเป็น All Branch */}
                        {(!branchId || branchId === "all") ? null : (
                          <td className="py-5 px-4 text-left font-bold text-slate-700 uppercase text-xs">{ptName}</td>
                        )}

                        <td className="py-5 px-4 text-center font-black text-slate-900">{progress?.purchased ?? "-"}</td>
                        <td className="py-5 px-4 text-center font-black text-slate-900">{progress?.attended ?? "-"}</td>
                        <td className="py-5 px-4 text-center font-black text-slate-900">{progress?.remaining ?? "-"}</td>
                        <td className="py-5 px-4 max-w-[240px]">
                          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <NoteCell body={data?.note?.body} date={data?.note?.date} />}
                        </td>
                        <td className="py-5 px-4 max-w-[200px]">
                          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <TaskCell title={data?.task?.title} dueDate={data?.task?.dueDate} dateAdded={data?.task?.dateAdded} body={data?.task?.body} />}
                        </td>
                        <td className="py-5 px-4 text-center">
                          <Badge className={cn(
                            "font-black text-[9px] uppercase px-2.5 py-1 rounded-full shadow-sm",
                            progress?.progress === "good" ? "bg-green-500 text-white" :
                              progress?.progress === "bad" ? "bg-rose-500 text-white" :
                                "bg-slate-200 text-slate-600"
                          )}>
                            {progress?.progress || "N/A"}
                          </Badge>
                        </td>
                        <td className="py-5 px-4 pr-8 text-center font-bold text-slate-700 whitespace-nowrap">
                          {progress?.membershipEndDate ? format(new Date(progress.membershipEndDate), "dd/MM/yyyy") : "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <DialogFooter className="p-6 bg-slate-50 border-t flex justify-between items-center w-full">
            <div className="flex items-center gap-4">
              <span className="text-sm font-bold text-slate-500">{currentMembersList.length} members</span>
              {currentMembersList.length > MEMBER_PAGE_SIZE && (
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg" onClick={() => setMemberPageIndex(p => Math.max(0, p - 1))} disabled={memberPageIndex === 0}>
                    <ChevronLeft size={16} />
                  </Button>
                  <span className="text-xs font-bold text-slate-400">Page {memberPageIndex + 1} / {totalMemberPages}</span>
                  <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg" onClick={() => setMemberPageIndex(p => Math.min(totalMemberPages - 1, p + 1))} disabled={memberPageIndex >= totalMemberPages - 1}>
                    <ChevronRight size={16} />
                  </Button>
                </div>
              )}
            </div>
            <Button variant="ghost" onClick={() => setIsCurrentOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-6">Close Window</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}