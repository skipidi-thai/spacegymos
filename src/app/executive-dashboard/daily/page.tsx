'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useDoc, useUser as useUserHook, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { collection, getDocs, doc, query, orderBy, updateDoc, getDoc, where, documentId } from 'firebase/firestore';
import { startOfDay, endOfDay, format, eachDayOfInterval, startOfMonth, endOfMonth } from 'date-fns';
import { Loader2, CalendarDays, Building, ArrowLeft, X, CheckSquare, Tag, Users, TrendingUp, LayoutGrid, Table as TableIcon, StickyNote as NoteIcon, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type {
  Branch, GhlOpportunity, GHLAppointment, GHLCalendar,
  GHLInvoice, CustomerProgress, UserProfile, Role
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
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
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

interface DailyRow {
  date: string;
  trainers: TrainerCell[];
  revenue: number;
  leads: number;
  appt: number;
  show: number;
  showAppt: number;
  won: number;
  wonShow: number;
  training: number;
  trainingConfirmed: number;
  trainingAll: number;
}

interface TrainerCell {
  id: string;
  name: string;
  branchId: string;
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

// ── ADCell ────────────────────────────────────────────────────────
function ADCell({ contactId, adName, onUpdate }: { contactId: string; adName?: string; onUpdate: (contactId: string, value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(adName || '');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setValue(adName || ''); }, [adName]);
  useEffect(() => { if (editing && inputRef.current) { inputRef.current.focus(); inputRef.current.select(); } }, [editing]);
  const handleSave = () => { setEditing(false); if (value !== (adName || '')) onUpdate(contactId, value); };
  const PRESETS = ['WalkIn', 'F2F', 'Facebook', 'Instagram', 'Line', 'Google', 'Referral'];
  if (editing) {
    return (
      <div className="flex flex-col gap-1 min-w-[180px]">
        <div className="flex items-center gap-1">
          <Input ref={inputRef} className="h-8 text-xs bg-white border-blue-300 focus:border-blue-500 font-bold flex-1" value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') { setEditing(false); setValue(adName || ''); } }}
            onBlur={handleSave} />
          <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400" onMouseDown={(e) => { e.preventDefault(); setEditing(false); setValue(adName || ''); }}><X size={12} /></Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {PRESETS.map(p => (
            <button key={p} className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 hover:bg-blue-100 hover:text-blue-700 text-slate-500 font-semibold"
              onMouseDown={(e) => { e.preventDefault(); setValue(p); onUpdate(contactId, p); setEditing(false); }}>{p}</button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <button className="group flex items-center gap-1.5 text-left w-full min-w-[140px]" onClick={() => setEditing(true)}>
      <Tag size={11} className={cn('flex-shrink-0', value ? 'text-violet-400' : 'text-slate-300')} />
      <span className={cn('text-xs font-bold uppercase group-hover:text-blue-600 transition-colors border-b border-dashed', value ? 'text-slate-700 border-slate-300' : 'text-slate-300 border-slate-200 italic font-normal normal-case')}>
        {value || 'คลิกเพื่อเพิ่ม'}
      </span>
    </button>
  );
}

// ── Color helpers ─────────────────────────────────────────────────
const pctColor = (val: number) => { if (val >= 75) return 'text-emerald-600'; if (val >= 40) return 'text-amber-500'; return 'text-rose-500'; };
const showApptColor = (val: number) => val > 50 ? 'text-emerald-600' : 'text-rose-500';
const wonShowColor = (val: number) => val > 50 ? 'text-emerald-600' : 'text-rose-500';

// ── Main Page ─────────────────────────────────────────────────────
export default function DailyDashboardPage() {
  const { user } = useUserHook();
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const branchId = searchParams.get('branchId');
  const isAllBranch = !branchId || branchId === 'all';

  const [date, setDate] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: startOfMonth(today), to: endOfMonth(today) };
  });

  const [isLoading, setIsLoading] = useState(false);
  const [rows, setRows] = useState<DailyRow[]>([]);
  const [totals, setTotals] = useState({ revenue: 0, leads: 0, appt: 0, show: 0, showAppt: 0, won: 0, wonShow: 0, training: 0, trainingConfirmed: 0, trainingAll: 0 });

  // ── Popup State ──────────────────────────────────────────────────
  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState(false);
  const [popupType, setPopupType] = useState<'revenue' | 'appointments' | 'show' | 'won' | 'training' | 'leads'>('revenue');
  const [popupDate, setPopupDate] = useState<string | null>(null);
  const [detailList, setDetailList] = useState<DetailItem[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailPageIndex, setDetailPageIndex] = useState(0);
  const [extraData, setExtraData] = useState<Record<string, any>>({});
  const pendingRequests = useRef<Set<string>>(new Set());

  // Permission checks
  const userProfileQuery = useMemoFirebase(() => user ? doc(firestore, 'employees', user.uid) : null, [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const userRole = useMemo(() => { if (!userProfile || !roles) return null; return roles.find(r => r.id === userProfile.roleId); }, [userProfile, roles]);
  const permissions = useMemo(() => { if (!userRole?.permissions) return {} as any; try { return JSON.parse(userRole.permissions); } catch { return {}; } }, [userRole]);
  const isSuperadmin = useMemo(() => { if (user?.email === 'admin@skipidi.com') return true; return userRole?.name?.toLowerCase() === 'superadmin'; }, [user, userRole]);
  const hasAllBranchAccess = useMemo(() => { if (isSuperadmin) return true; return !!permissions.view_all_branches; }, [isSuperadmin, permissions]);
  const isUnauthorized = useMemo(() => {
    if (isProfileLoading || isRolesLoading || !user) return false;
    if (isSuperadmin || hasAllBranchAccess) return false;
    if (!branchId) return false;
    const bp = permissions.branches?.[branchId];
    if (bp && typeof bp === 'object' && Object.values(bp).some(v => v === true)) return false;
    if (userProfile?.branchId === branchId) return false;
    return true;
  }, [isProfileLoading, isRolesLoading, user, isSuperadmin, hasAllBranchAccess, branchId, permissions, userProfile]);

  const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
  const { data: branches } = useCollection<Branch>(branchesQuery);

  // ── Permission Filtering Logic (Injecting allowedBranches & permittedBranches) ──
  const allowedBranches = useMemo(() => {
    if (!branches) return [];
    if (isSuperadmin) return branches;
    const ep = permissions.view_executive_dashboard;
    if (ep && typeof ep === 'object') {
      return branches.filter(b => ep[b.id] === true);
    }
    return [];
  }, [branches, isSuperadmin, permissions]);
    
  const permittedBranches = useMemo(() => {
    if (!branches) return [];
  
    if (isSuperadmin) {
      if (branchId && branchId !== 'all') {
        return branches.filter(b => b.id === branchId);
      }
      return branches;
    }
  
    const ep = permissions.view_executive_dashboard;
    if (ep && typeof ep === 'object') {
      const pList = branches.filter(b => ep[b.id] === true);
      if (branchId && branchId !== 'all') {
        return pList.filter(b => b.id === branchId);
      }
      return pList;
    }
  
    return branchId && branchId !== 'all'
      ? branches.filter(b => b.id === branchId)
      : [];
  }, [branches, isSuperadmin, permissions, branchId]);

  const branch = useMemo(() => branches?.find(b => b.id === branchId), [branches, branchId]);

  // ── fetchExtraData ───────────────────────────────────────────────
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
          note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded } : undefined,
          task: taskData?.tasks?.[0] ? { 
            title: taskData.tasks[0].title, 
            dueDate: taskData.tasks[0].dueDate, 
            dateAdded: taskData.tasks[0].dateAdded || taskData.tasks[0].createdAt,
            body: taskData.tasks[0].body 
          } : undefined,
          isLoading: false
        }
      }));
    } catch {
      setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Failed' } }));
    } finally { pendingRequests.current.delete(contactId); }
  }, [branches]);

  // ── buildStageIdToName ───────────────────────────────────────────
  const buildStageIdToName = useCallback(async (bId: string): Promise<Map<string, string>> => {
    const map = new Map<string, string>();
    const bObj = branches?.find(b => b.id === bId);
    if (!bObj?.opportunitiesV2ApiKey || !bObj?.opportunitiesLocationId) return map;
    try {
      const res = await fetch(
        `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${bObj.opportunitiesLocationId.trim()}`,
        { headers: { 'Authorization': `Bearer ${bObj.opportunitiesV2ApiKey.trim()}`, 'Version': '2021-07-28', 'Accept': 'application/json' } }
      );
      if (res.ok) { const data = await res.json(); data.pipelines?.forEach((p: any) => p.stages?.forEach((s: any) => map.set(s.id, s.name.trim()))); }
    } catch (e) { }
    return map;
  }, [branches]);

  // ── Shared data fetcher per branch ──────────────────────────────
  const fetchSharedData = useCallback(async (bId: string, dayStart: Date, dayEnd: Date) => {
    const branchPath = `branches/${bId}`;
    const fromStr = dayStart.toISOString();
    const toStr = dayEnd.toISOString();

    // 1. ดึง Calendar ออกมาก่อนเพื่อหา ID
    const calendarsSnap = await getDocs(collection(firestore!, branchPath, 'ghl_calendars'));
    const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
    const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
    const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

    // 2. ดึงข้อมูลอื่นๆ รวมถึงดึง Invoices หลัก
    const [mainInvoicesSnap, whoOpenSnap, usersSnap, oppsSnap, currentApptsSnap, ttApptsSnap, contactsSnap] = await Promise.all([
      getDocs(query(collection(firestore!, branchPath, 'ghl_invoices'), where('createdAt', '>=', fromStr), where('createdAt', '<=', toStr))),
      getDocs(query(collection(firestore!, branchPath, 'who_open_invoices'), where('createdAt', '>=', fromStr), where('createdAt', '<=', toStr))),
      getDocs(collection(firestore!, branchPath, 'ghl_users')),
      getDocs(collection(firestore!, branchPath, 'ghl_opportunities')),
      getDocs(query(collection(firestore!, branchPath, 'ghl_appointments'), where('startTime', '>=', fromStr), where('startTime', '<=', toStr))),
      ttCalendar ? getDocs(query(collection(firestore!, branchPath, 'ghl_appointments'), where('calendarId', '==', ttCalendar.id))) : Promise.resolve({ docs: [] }),
      getDocs(query(collection(firestore!, branchPath, 'ghl_contacts'), where('dateAdded', '>=', fromStr), where('dateAdded', '<=', toStr))).catch(() => ({ docs: [] })),
    ]);

    const usersList = usersSnap.docs.map(d => d.data() as GHLUser);
    const usersMap = new Map(usersList.map(u => [u.id, u.name]));
    const trainerSet = new Set(usersList.filter(u => u.jobPosition?.toLowerCase() === 'trainer').map(u => u.id));
    const teleStaffIds = new Set(usersList.filter(u => { const job = (u.jobPosition || '').toLowerCase(); return job === 'telesales' || job === 'marketing'; }).map(u => u.id));
    
    const opps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
    const allAppts = currentApptsSnap.docs.map(d => d.data() as GHLAppointment);
    const ttAppts = ttApptsSnap.docs.map(d => d.data() as GHLAppointment); // ประวัติ T-T
    
    // Invoices
    const mainInvoices = mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
    const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);

    const contactsMap = new Map<string, any>();
    (contactsSnap as any).docs.forEach((d: any) => contactsMap.set(d.id, { id: d.id, ...d.data() }));

    const missingContactIds = new Set<string>();
    
    // ตรวจสอบจาก mainInvoices
    mainInvoices.forEach(inv => {
      const cId = inv.contactDetails?.id || (inv as any).contactId;
      if (cId && !contactsMap.has(cId)) missingContactIds.add(cId);
    });
    
    allAppts.forEach(app => {
      const cId = app.contactId || app.contact?.id;
      if (cId && !contactsMap.has(cId)) missingContactIds.add(cId);
    });

    opps.forEach(opp => {
      const cId = opp.contact?.id || (opp as any).contactId;
      if (cId && !contactsMap.has(cId)) missingContactIds.add(cId);
    });

    const missingIdsArr = Array.from(missingContactIds);
    const chunkedIds = [];
    for (let i = 0; i < missingIdsArr.length; i += 30) {
      chunkedIds.push(missingIdsArr.slice(i, i + 30));
    }

    if (chunkedIds.length > 0) {
      await Promise.all(chunkedIds.map(async chunk => {
        try {
          const q = query(collection(firestore!, branchPath, 'ghl_contacts'), where(documentId(), 'in', chunk));
          const snap = await getDocs(q);
          snap.docs.forEach(d => {
            contactsMap.set(d.id, { id: d.id, ...d.data() });
          });
        } catch (e) {
          console.error("Failed to fetch missing contacts:", e);
        }
      }));
    }

    const contactToOppMap = new Map<string, GhlOpportunity>();
    opps.forEach(o => {
      const cId = o.contact?.id || (o as any).contactId;
      if (!cId) return;
      const cur = contactToOppMap.get(cId);
      if (!cur || new Date(o.updatedAt || o.createdAt).getTime() > new Date(cur.updatedAt || cur.createdAt).getTime()) contactToOppMap.set(cId, o);
    });

    // 3. สร้าง contactToAgentMap จากประวัติ ttAppts (ที่ไม่มีการจำกัดวันที่)
    const contactToAgentMap = new Map<string, string>();
    ttAppts
      // ✅ เปลี่ยนเป็น b - a เพื่อดึงนัดหมาย T-T ที่ startTime ใหม่ล่าสุดขึ้นมาก่อน
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
      .forEach(app => {
        const cId = app.contactId || app.contact?.id;
        const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || '';
        if (cId && bookerId && teleStaffIds.has(bookerId) && !contactToAgentMap.has(cId)) contactToAgentMap.set(cId, bookerId);
      });

    return { 
      usersList, usersMap, trainerSet, teleStaffIds, contactToOppMap, contactsMap, 
      ttCalendar, trainingCalendar, allAppts, contactToAgentMap, 
      mainInvoices, whoOpenInvoices 
    };
  }, [firestore]);

  // ── Aggregation (main table) ─────────────────────────────────────
  const aggregate = useCallback(async () => {
    if (!firestore || isUnauthorized || permittedBranches.length === 0) return;
    setIsLoading(true);
    const fromDate = date?.from ? startOfDay(date.from) : startOfDay(new Date());
    const toDate = date?.to ? endOfDay(date.to) : endOfDay(fromDate);
    
    const targetBranchIds = permittedBranches.map(b => b.id);
    const fromStr = fromDate.toISOString();
    const toStr = toDate.toISOString();

    try {
      const branchResults = await Promise.all(targetBranchIds.map(async (bId) => {
        const [mainInvoicesSnap, oppsSnap, apptsSnap, calendarsSnap, usersSnap, contactsSnap] = await Promise.all([
          getDocs(query(collection(firestore, 'branches', bId, 'ghl_invoices'), where('createdAt', '>=', fromStr), where('createdAt', '<=', toStr))),
          getDocs(collection(firestore, 'branches', bId, 'ghl_opportunities')),
          getDocs(query(collection(firestore, 'branches', bId, 'ghl_appointments'), where('startTime', '>=', fromStr), where('startTime', '<=', toStr))),
          getDocs(collection(firestore, 'branches', bId, 'ghl_calendars')),
          getDocs(collection(firestore, 'branches', bId, 'ghl_users')),
          getDocs(query(collection(firestore, 'branches', bId, 'ghl_contacts'), where('dateAdded', '>=', fromStr), where('dateAdded', '<=', toStr))).catch(() => ({ docs: [] })),
        ]);
        return {
          bId, name: branches?.find(b => b.id === bId)?.name || bId, order: branches?.find(b => b.id === bId)?.order || 0,
          mainInvoices: mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice),
          opportunities: oppsSnap.docs.map(d => d.data() as GhlOpportunity),
          appointments: apptsSnap.docs.map(d => d.data() as GHLAppointment),
          calendars: calendarsSnap.docs.map(d => d.data() as GHLCalendar),
          users: usersSnap.docs.map(d => d.data() as GHLUser),
          contacts: (contactsSnap as any).docs.map((d: any) => ({ id: d.id, ...d.data() })),
        };
      }));

      const dateInterval = eachDayOfInterval({ start: fromDate, end: toDate });
      const dailyRows: DailyRow[] = dateInterval.map(day => {
        const dayStart = startOfDay(day); const dayEnd = endOfDay(day);
        let totalRevenue = 0, totalLeads = 0, totalAppt = 0, totalShow = 0, totalWon = 0, totalTrainingAll = 0, totalTrainingConfirmed = 0;
        const entityMapToday = new Map<string, TrainerCell>();

        branchResults.forEach(br => {
          const ttCalendar = br.calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
          const trainingCalendar = br.calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');
          const validTrainerIds = new Set(br.users.filter(u => (u.jobPosition || '').trim().toLowerCase() === 'trainer').map(u => u.id));
          const usersMap = new Map(br.users.map(u => [u.id, u]));

          // คำนวณ Revenue จาก mainInvoices
          totalRevenue += br.mainInvoices.filter(inv => { 
            const s = (inv.status || '').toLowerCase(); 
            return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= dayStart && new Date(inv.createdAt) <= dayEnd; 
          }).reduce((sum, inv) => sum + parseMoney(inv.amount || inv.total), 0);
          
          totalLeads += br.contacts.filter((c: any) => { const created = c.dateAdded || c.createdAt; if (!created) return false; const d = new Date(created); return d >= dayStart && d <= dayEnd; }).length;

          const contactToLatestOppMap = new Map<string, GhlOpportunity>();
          br.opportunities.forEach(opp => { const cId = opp.contact?.id || (opp as any).contactId; if (!cId) return; const cur = contactToLatestOppMap.get(cId); if (!cur || new Date(opp.updatedAt || opp.createdAt).getTime() > new Date(cur.updatedAt || cur.createdAt).getTime()) contactToLatestOppMap.set(cId, opp); });
          totalWon += Array.from(contactToLatestOppMap.values()).filter(opp => { if (opp.status !== 'won') return false; const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt; if (!dStr) return false; const d = new Date(dStr); return d >= dayStart && d <= dayEnd; }).length;

          const todayAppts = br.appointments.filter(app => app.startTime && new Date(app.startTime) >= dayStart && new Date(app.startTime) <= dayEnd);

          todayAppts.forEach(app => {
            const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
            const isConfirmedOrShowed = ['confirmed', 'showed'].includes(s);

            if (ttCalendar && app.calendarId === ttCalendar.id) {
              totalAppt++;
              if (isConfirmedOrShowed) totalShow++;
            }

            if (trainingCalendar && app.calendarId === trainingCalendar.id) {
              totalTrainingAll++;
              if (isConfirmedOrShowed) totalTrainingConfirmed++;
            }

            const isTargetCalendar = (ttCalendar && app.calendarId === ttCalendar.id) ||
                                     (trainingCalendar && app.calendarId === trainingCalendar.id);
            if (isTargetCalendar) {
              const oid = app.assignedUserId || app.user?.id;
              if (oid && validTrainerIds.has(oid)) {
                entityMapToday.set(`${br.bId}_${oid}`, { id: oid, name: usersMap.get(oid)?.name || oid, branchId: br.bId });
              }
            }
          });
        });

        const sortedEntities = Array.from(entityMapToday.values()).sort((a, b) => {
          const bA = branches?.find(x => x.id === a.branchId); const bB = branches?.find(x => x.id === b.branchId);
          const orderDiff = (bA?.order || 0) - (bB?.order || 0);
          if (orderDiff !== 0) return orderDiff;
          return a.name.localeCompare(b.name);
        });

        return {
          date: format(day, 'yyyy-MM-dd'), trainers: sortedEntities,
          revenue: totalRevenue, leads: totalLeads, appt: totalAppt, show: totalShow,
          showAppt: totalAppt > 0 ? parseFloat(((totalShow / totalAppt) * 100).toFixed(1)) : 0,
          won: totalWon, wonShow: totalShow > 0 ? parseFloat(((totalWon / totalShow) * 100).toFixed(1)) : 0,
          training: totalTrainingConfirmed, trainingConfirmed: totalTrainingConfirmed, trainingAll: totalTrainingAll,
        };
      });

      const filtered = dailyRows.filter(r => r.revenue > 0 || r.leads > 0 || r.appt > 0 || r.show > 0 || r.won > 0 || r.training > 0 || r.trainingAll > 0);
      const tot = filtered.reduce((acc, r) => { acc.revenue += r.revenue; acc.leads += r.leads; acc.appt += r.appt; acc.show += r.show; acc.won += r.won; acc.training += r.training; acc.trainingConfirmed += r.trainingConfirmed; acc.trainingAll += r.trainingAll; return acc; }, { revenue: 0, leads: 0, appt: 0, show: 0, won: 0, training: 0, trainingConfirmed: 0, trainingAll: 0 });
      setTotals({ ...tot, showAppt: tot.appt > 0 ? parseFloat(((tot.show / tot.appt) * 100).toFixed(1)) : 0, wonShow: tot.show > 0 ? parseFloat(((tot.won / tot.show) * 100).toFixed(1)) : 0 });
      setRows(filtered.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));
    } catch (e) { console.error('Daily aggregation error:', e); }
    finally { setIsLoading(false); }
  }, [firestore, branches, branchId, date, isUnauthorized, permittedBranches]);

  useEffect(() => { if (!isUnauthorized && branches) aggregate(); }, [aggregate, isUnauthorized, branches]);

  // ── openPopup: ดึงข้อมูล ────────────
  const openPopup = async (type: typeof popupType, dateStr: string | null = null) => {
    setPopupType(type);
    setPopupDate(dateStr);
    setIsDetailDialogOpen(true);
    setIsDetailLoading(true);
    setDetailList([]);
    setDetailPageIndex(0);
    setExtraData({});

    if (!firestore || !branches) return;

    let dayStart: Date;
    let dayEnd: Date;

    if (dateStr) {
      const targetDate = new Date(dateStr.replace(/-/g, '/'));
      dayStart = startOfDay(targetDate);
      dayEnd = endOfDay(targetDate);
    } else {
      dayStart = date?.from ? startOfDay(date.from) : startOfDay(new Date());
      dayEnd = date?.to ? endOfDay(date.to) : endOfDay(dayStart);
    }
    
    // กรองใช้ permittedBranches จาก logic ที่ดึงมา
    const targetBranchIds = permittedBranches.map(b => b.id);

    try {
      const stageMaps = await Promise.all(targetBranchIds.map(bId => buildStageIdToName(bId)));
      const stageMapByBranch = new Map(targetBranchIds.map((bId, i) => [bId, stageMaps[i]]));

      const progressSnap = await getDocs(collection(firestore!, 'customer_progress'));
      const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

      const allBranchData = await Promise.all(targetBranchIds.map(bId => fetchSharedData(bId, dayStart, dayEnd)));

      const allItems: DetailItem[] = [];

      allBranchData.forEach(({ usersMap, trainerSet, teleStaffIds, contactToOppMap, contactsMap, ttCalendar, trainingCalendar, allAppts, contactToAgentMap, mainInvoices, whoOpenInvoices }, idx) => {
        const bId = targetBranchIds[idx];
        const branchName = branches.find(b => b.id === bId)?.name || bId;
        const stageIdToName = stageMapByBranch.get(bId) || new Map<string, string>();

        // สร้าง Map สำหรับหาชื่อ PT
        const invoiceTrainerMap = new Map<string, string>();
        whoOpenInvoices.forEach(inv => {
          if (inv.invoiceNumber && inv.assignedTo) {
            invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
          }
        });

        const getContactName = (contactId: string, fallback: string) => {
          if (!contactId) return fallback && fallback !== 'Unknown' ? fallback : 'Unknown';
          
          const c = contactsMap.get(contactId);
          if (c) {
            const name = `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.name || c.contactName;
            if (name) return name;
          }
          
          const opp = contactToOppMap.get(contactId);
          if (opp) {
            const oppName = opp.contact?.name || (opp as any).contactName || (opp as any).name;
            if (oppName) return oppName;
          }
          
          return fallback && fallback !== 'Unknown' ? fallback : 'Unknown';
        };

        const getTelesalesName = (contactId: string, oppAssignedTo?: string) => {
          const teleId = contactToAgentMap.get(contactId) || (oppAssignedTo && teleStaffIds.has(oppAssignedTo) ? oppAssignedTo : null);
          return teleId ? (usersMap.get(teleId) || '-') : '-';
        };
        const resolveTrainerId = (rawId: string | undefined | null): string => {
          const id = rawId || 'unassigned';
          if (id !== 'unassigned' && !trainerSet.has(id)) return 'unassigned';
          return id;
        };
        const getPtName = (tid: string) => tid === 'unassigned' ? 'Unassigned' : (usersMap.get(tid) || 'Unknown');
        const resolveStageName = (opp: GhlOpportunity | undefined): string => {
          if (!opp) return '-';
          const stageId = (opp as any).pipelineStageId;
          if (stageId && stageIdToName.has(stageId)) return stageIdToName.get(stageId)!;
          return (opp as any).pipelineStageName || '-';
        };

        if (type === 'revenue') {
          mainInvoices
            .filter(inv => { 
              const s = (inv.status || '').toLowerCase(); 
              return (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= dayStart && new Date(inv.createdAt) <= dayEnd; 
            })
            .forEach(inv => {
              const contactId = inv.contactDetails?.id || (inv as any).contactId || '';
              const opp = contactToOppMap.get(contactId);
              
              const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
              const trainerId = resolveTrainerId(mappedTrainerId || inv.assignedTo);
              
              const fallbackName = inv.contactDetails?.name || (inv as any).contactName || (inv as any).name || 'Unknown';
              
              allItems.push({
                id: opp?.id || inv.id, contact: getContactName(contactId, fallbackName), contactId,
                branchId: bId, branch: branchName, ptName: getPtName(trainerId),
                telesalesName: getTelesalesName(contactId, opp?.assignedTo),
                amount: parseMoney(inv.amount || inv.total), paidDate: inv.createdAt ? format(new Date(inv.createdAt), 'dd/MM/yyyy HH:mm') : '-',
                dateTime: inv.createdAt || '-', invoiceNumber: inv.invoiceNumber || 'N/A', status: inv.status || 'paid',
              });
            });

        } else if (type === 'leads') {
          Array.from(contactsMap.values())
            .filter((c: any) => {
              const created = c.dateAdded || c.createdAt;
              if (!created) return false;
              const d = new Date(created);
              return d >= dayStart && d <= dayEnd;
            })
            .forEach((c: any) => {
              const contactId = c.id;
              const opp = contactToOppMap.get(contactId);
              const fallbackName = c.name || c.contactName || `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unknown';
              
              allItems.push({
                id: opp?.id || contactId,
                contact: getContactName(contactId, fallbackName),
                contactId,
                branchId: bId,
                branch: branchName,
                ptName: '-',
                telesalesName: getTelesalesName(contactId, opp?.assignedTo),
                adName: c.attributions?.[0]?.utmCampaign || '',
                dateAddedAppt: c.dateAdded ? format(new Date(c.dateAdded), 'dd/MM/yyyy') : (c.createdAt ? format(new Date(c.createdAt), 'dd/MM/yyyy') : '-'),
                stageName: resolveStageName(opp),
                dateTime: c.dateAdded || c.createdAt || new Date().toISOString(),
              });
            });

        } else if (type === 'appointments' || type === 'show') {
          if (ttCalendar) {
            allAppts
              .filter(app => {
                if (app.calendarId !== ttCalendar.id || !app.startTime) return false;
                const aDate = new Date(app.startTime);
                if (aDate < dayStart || aDate > dayEnd) return false;
                if (type === 'appointments') return true;
                const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                return ['confirmed', 'showed'].includes(s);
              })
              .forEach(app => {
                const contactId = app.contactId || app.contact?.id || '';
                const opp = contactToOppMap.get(contactId);
                const contact = contactsMap.get(contactId);
                const trainerId = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId);
                
                const fallbackName = app.contact?.name || (app as any).contactName || 'Unknown';
                
                allItems.push({
                  id: opp?.id || app.id, contact: getContactName(contactId, fallbackName), contactId,
                  branchId: bId, branch: branchName, ptName: getPtName(trainerId),
                  telesalesName: getTelesalesName(contactId, opp?.assignedTo),
                  adName: contact?.attributions?.[0]?.utmCampaign || '',
                  stageName: resolveStageName(opp),
                  dateAddedAppt: app.createdAt ? format(new Date(app.createdAt), 'dd/MM/yyyy') : (contact?.dateAdded ? format(new Date(contact.dateAdded), 'dd/MM/yyyy') : '-'),
                  dateTime: app.startTime, status: app.appointmentStatus || app.status || 'Scheduled',
                });
              });
          }

        } else if (type === 'won') {
          Array.from(contactToOppMap.values())
            .filter(opp => {
              if (opp.status !== 'won') return false;
              const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
              if (!dStr) return false;
              return new Date(dStr) >= dayStart && new Date(dStr) <= dayEnd;
            })
            .forEach(opp => {
              const contactId = opp.contact?.id || (opp as any).contactId || '';
              const p = progressMap.get(contactId);
              const trainerId = resolveTrainerId(opp.assignedTo);
              const fallbackName = opp.contact?.name || (opp as any).contactName || (opp as any).name || 'Unknown';
              
              allItems.push({
                id: opp.id, contact: getContactName(contactId, fallbackName), contactId,
                branchId: bId, branch: branchName, ptName: getPtName(trainerId),
                telesalesName: getTelesalesName(contactId, opp.assignedTo),
                dateTime: opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt,
                amount: parseMoney(opp.monetaryValue),
                packageName: p?.course || '-', purchasedCount: p?.purchased,
                endDate: p?.membershipEndDate ? format(new Date(p.membershipEndDate), 'dd/MM/yyyy') : '-',
                status: opp.status,
              });
            });

        } else if (type === 'training') {
          if (trainingCalendar) {
            allAppts
              .filter(app => {
                const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                return app.calendarId === trainingCalendar.id && ['confirmed', 'showed'].includes(s) && app.startTime && new Date(app.startTime) >= dayStart && new Date(app.startTime) <= dayEnd;
              })
              .forEach(app => {
                const contactId = app.contactId || app.contact?.id || '';
                const opp = contactToOppMap.get(contactId);
                const p = progressMap.get(contactId);
                const trainerId = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId);
                
                const fallbackName = app.contact?.name || (app as any).contactName || 'Unknown';
                
                allItems.push({
                  id: opp?.id || app.id, contact: getContactName(contactId, fallbackName), contactId,
                  branchId: bId, branch: branchName, ptName: getPtName(trainerId),
                  telesalesName: getTelesalesName(contactId, opp?.assignedTo),
                  dateTime: app.startTime, status: app.appointmentStatus || app.status || 'Confirmed',
                  // Map ข้อมูล Progress สำหรับ Training Popup
                  packageName: p?.course || '-',
                  purchasedCount: p?.purchased,
                  attendedCount: p?.attended,
                  remainingCount: p?.remaining,
                  endDate: p?.membershipEndDate ? format(new Date(p.membershipEndDate), 'dd/MM/yyyy') : '-',
                });
              });
          }
        }
      });

      setDetailList(allItems.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()));
    } catch (e) { console.error(e); toast({ variant: 'destructive', title: 'Error', description: 'Failed to fetch detail list.' }); }
    finally { setIsDetailLoading(false); }
  };

  const handleUpdateCampaign = async (contactId: string, bId: string, newCampaign: string) => {
    if (!firestore || !bId || !contactId) return;
    try {
      const contactRef = doc(firestore, 'branches', bId, 'ghl_contacts', contactId);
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
  const totalPages = Math.ceil(detailList.length / DETAIL_PAGE_SIZE) || 1;

  useEffect(() => {
    if (isDetailDialogOpen && paginatedDetailList.length > 0) {
      paginatedDetailList.forEach(item => { if (item.contactId && !extraData[item.contactId]) fetchExtraData(item.contactId, item.branchId); });
    }
  }, [isDetailDialogOpen, detailPageIndex, paginatedDetailList, fetchExtraData]);

  const currentFrom = date?.from ? format(date.from, 'yyyy-MM-dd') : '';
  const currentTo = date?.to ? format(date.to, 'yyyy-MM-dd') : '';
  const qStr = `from=${currentFrom}&to=${currentTo}${branchId ? `&branchId=${branchId}` : ''}`;

  const popupTitle = { revenue: 'REVENUE DETAILS', appointments: 'APPOINTMENT DETAILS', show: 'SHOW DETAILS', won: 'WON DETAILS', training: 'TRAINING DETAILS', leads: 'LEADS DETAILS' }[popupType];

  // ── Sub-components (สำหรับ Popup Table) ───────────────────────────────────────────────
  const TH = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <th className={cn('py-6 px-4 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50', className)}>
      {children}
    </th>
  );

  const ContactCell = ({ item }: { item: DetailItem }) => (
    <div className="flex flex-col text-left">
      <Link href={`/member-progress/${item.id}?branchId=${item.branchId}`} className="font-bold text-blue-600 hover:underline">{item.contact}</Link>
      <span className="text-[10px] font-mono text-slate-400">ID: {item.contactId}</span>
    </div>
  );

  const NoteTaskCells = ({ contactId }: { contactId: string }) => {
    const data = extraData[contactId];
    return (
      <>
        <td className="py-5 px-4 text-left min-w-[220px] max-w-[220px]">
          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <NoteCell body={data?.note?.body} date={data?.note?.date} />}
        </td>
        <td className="py-5 px-4 text-left min-w-[180px] max-w-[180px]">
          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <TaskCell title={data?.task?.title} dueDate={data?.task?.dueDate} dateAdded={data?.task?.dateAdded} body={data?.task?.body} />}
        </td>
      </>
    );
  };

  const ProgressCell = ({ contactId }: { contactId: string }) => (
    <td className="py-5 pr-10 px-5 text-center min-w-[120px]"><span className="text-[11px] text-slate-300 italic">—</span></td>
  );

  // ── Render ────────────────────────────────────────────────────────
  return (
    <div className="p-4 sm:p-6 min-h-screen bg-slate-50 font-body text-slate-900">
      {/* Header */}
      <div className="flex flex-col gap-4 mb-10 text-left">
        <div className="flex justify-end items-start">
          <div className="flex gap-3 pt-2 text-left">
            <div className="flex p-1 bg-slate-100 rounded-[1rem] w-fit h-fit items-center gap-1 shadow-inner">
              <button className="px-5 py-2 text-[11px] font-black uppercase rounded-xl transition-all tracking-widest bg-white text-blue-600 shadow-sm">DAILY</button>
              <Link href={`/executive-dashboard/branches?${qStr}`} className="px-5 py-2 text-[11px] font-black uppercase rounded-xl transition-all tracking-widest flex items-center gap-1.5 text-slate-500 hover:text-slate-700 hover:bg-slate-200/50">
                <Users size={14} />BRANCH
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="px-5 py-2 text-[11px] font-black uppercase rounded-xl transition-all tracking-widest flex items-center gap-1.5 outline-none text-slate-500 hover:text-slate-700 hover:bg-slate-200/50">
                    <TrendingUp size={14} />OVERVIEW<ChevronDown className="h-3 w-3 ml-0.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="rounded-xl border border-slate-100 shadow-xl bg-white p-1">
                  <DropdownMenuItem asChild className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 text-slate-700">
                    <Link href={`/executive-dashboard?${qStr}`}><LayoutGrid size={14} />1. OVERVIEW</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 text-slate-700">
                    <Link href={`/executive-dashboard/performance?${qStr}`}><TableIcon size={14} />2. PERFORMANCE</Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            
            <div className="z-50">
              <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            </div>

          </div>
        </div>

        <div className="flex justify-between items-end mt-2">
          <h2 className="text-3xl font-black tracking-tight text-slate-900 uppercase">DAILY PERFORMANCE REPORT</h2>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-3 px-5 py-2.5 bg-white border-2 border-slate-200 hover:border-blue-500 hover:bg-blue-50 rounded-xl text-sm font-bold text-slate-700 transition-all shadow-sm outline-none">
                <div className="flex items-center gap-2"><Building size={16} className="text-blue-500" /><span>{branch ? branch.name : "ALL BRANCH"}</span></div>
                <ChevronDown className="h-4 w-4 text-slate-400 border-l border-slate-200 pl-2 ml-2" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[280px] rounded-xl border border-slate-100 shadow-xl bg-white p-2 max-h-[60vh] overflow-y-auto">
              <DropdownMenuItem onClick={() => { const params = new URLSearchParams(searchParams.toString()); params.delete('branchId'); router.push(`${pathname}?${params.toString()}`); }} className="text-[11px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer text-slate-700 hover:bg-slate-50 hover:text-blue-600 rounded-lg">
                <Users size={14} className="mr-2" />ALL BRANCH
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1 border-slate-100" />
              {/* ใช้ allowedBranches ในการแสดง Dropdown เพื่ออิงสิทธิ์ Permission */}
              {allowedBranches?.map(b => (
                <DropdownMenuItem key={b.id} onClick={() => { const params = new URLSearchParams(searchParams.toString()); params.set('branchId', b.id); router.push(`${pathname}?${params.toString()}`); }} className={cn("text-[11px] font-bold uppercase tracking-widest py-3 px-4 cursor-pointer text-slate-600 hover:bg-slate-50 hover:text-blue-600 rounded-lg", branchId === b.id && "bg-blue-50 text-blue-600")}>
                  <Building size={14} className="mr-2 flex-shrink-0" /><span className="truncate">{b.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-x-auto overflow-y-auto max-h-[calc(100vh-220px)] custom-scrollbar relative text-left text-slate-900">
        <table className="w-full text-sm border-collapse text-left text-slate-900 relative">
          
          <thead className="sticky top-0 z-20 shadow-sm ring-1 ring-slate-100">
            <tr className="border-b border-slate-100">
              <th className="py-4 px-4 text-left text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 whitespace-nowrap sticky left-0 z-30">วันที่</th>
              
              {branchId && (
                <th className="py-4 px-3 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-purple-50 whitespace-nowrap">PT</th>
              )}

              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-purple-50 whitespace-nowrap">Revenue</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 whitespace-nowrap">LEADS</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50 whitespace-nowrap">APPT</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50 whitespace-nowrap">SHOW</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50 whitespace-nowrap">% SHOW/APPT</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-green-50 whitespace-nowrap">WON</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-green-50 whitespace-nowrap">% WON/SHOW</th>
              <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-blue-50 whitespace-nowrap">TRAINING</th>
              <th className="py-4 px-5 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-blue-50 whitespace-nowrap">% TRAINING CONFIRMED/ALL TRAINING</th>
            </tr>
          </thead>
          
          <tbody>
            {isLoading ? (
              <tr><td colSpan={branchId ? 11 : 10} className="h-52 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-500" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={branchId ? 11 : 10} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">ไม่พบข้อมูลในช่วงเวลาที่เลือก</td></tr>
            ) : rows.map((row, idx) => {
              const trainingPct = row.trainingAll > 0 ? parseFloat(((row.trainingConfirmed / row.trainingAll) * 100).toFixed(1)) : 0;
              return (
                <tr key={row.date} className={cn('border-b border-slate-50 last:border-none hover:bg-slate-50/40 transition-colors', idx % 2 === 1 && 'bg-slate-50/20')}>
                  <td className="py-5 px-4 sticky left-0 bg-white z-10 font-bold text-blue-600 whitespace-nowrap ring-1 ring-slate-50/50">{format(new Date(row.date.replace(/-/g, '/')), 'dd MMM yyyy')}</td>
                  
                  {branchId && (
                    <td className="py-5 px-3 text-center align-top bg-purple-50/20">
                      <div className="flex flex-col items-start gap-0.5 min-w-[120px] text-left">
                        {row.trainers.length === 0 ? <span className="text-xs text-slate-300 italic">-</span> : row.trainers.map((t, i) => (
                          <span key={`${t.branchId}_${t.id}`} className="text-[11px] text-slate-500 font-medium whitespace-nowrap flex items-center gap-1">
                            <span className="text-slate-300 font-mono">{i + 1}</span>
                            <span className={cn("border-b border-dashed border-slate-300 min-w-[80px] pb-px text-left", !branchId && "text-blue-600 font-bold")}>{t.name}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                  )}

                  <td className="py-5 px-4 text-center bg-purple-50/10">
                    <button onClick={() => openPopup('revenue', row.date)} className={cn('font-black whitespace-nowrap hover:underline cursor-pointer', row.revenue > 0 ? 'text-blue-600' : 'text-slate-400')}>{formatBaht(row.revenue)}</button>
                  </td>
                  <td className="py-5 px-4 text-center font-bold text-slate-700 bg-slate-50/10">
                    <button onClick={() => openPopup('leads', row.date)} className={cn('font-bold hover:underline cursor-pointer', row.leads > 0 ? 'text-slate-700' : 'text-slate-400')}>{row.leads}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <button onClick={() => openPopup('appointments', row.date)} className={cn('font-bold hover:underline cursor-pointer', row.appt > 0 ? 'text-slate-700' : 'text-slate-400')}>{row.appt}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <button onClick={() => openPopup('show', row.date)} className={cn('font-bold hover:underline cursor-pointer', row.show > 0 ? 'text-slate-700' : 'text-slate-400')}>{row.show}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <span className={cn('font-bold whitespace-nowrap', showApptColor(row.showAppt))}>{row.appt > 0 ? `${row.show}/${row.appt} ${row.showAppt}%` : `0/${row.appt} 0.0%`}</span>
                  </td>
                  <td className="py-5 px-4 text-center bg-green-50/20">
                    <button onClick={() => openPopup('won', row.date)} className={cn('font-bold hover:underline cursor-pointer', row.won > 0 ? 'text-emerald-600' : 'text-slate-400')}>{row.won}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-green-50/10">
                    <span className={cn('font-bold whitespace-nowrap', row.show > 0 ? wonShowColor(row.wonShow) : 'text-slate-400')}>{row.show > 0 ? `${row.won}/${row.show} ${row.wonShow}%` : '0/0 0.0%'}</span>
                  </td>
                  <td className="py-5 px-4 text-center bg-blue-50/20">
                    <button onClick={() => openPopup('training', row.date)} className={cn('font-bold hover:underline cursor-pointer', row.training > 0 ? 'text-sky-600' : 'text-slate-400')}>{row.training}</button>
                  </td>
                  <td className="py-5 px-5 text-center bg-blue-50/10">
                    <span className={cn('font-bold whitespace-nowrap', row.trainingAll > 0 ? pctColor(trainingPct) : 'text-slate-400')}>{row.trainingAll > 0 ? `${row.trainingConfirmed}/${row.trainingAll} ${trainingPct}%` : '0/0 0.0%'}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          
          {!isLoading && rows.length > 0 && (
            <tfoot className="sticky bottom-0 z-20 shadow-[0_-1px_3px_rgba(0,0,0,0.05)] ring-1 ring-slate-200 bg-slate-50">
              <tr className="font-black">
                <td className="py-5 px-4 text-xs font-black text-slate-500 uppercase tracking-widest sticky left-0 bg-slate-50 z-30 ring-1 ring-slate-200">TOTAL</td>
                
                {branchId && <td className="py-5 px-3 bg-purple-50" />}
                
                <td className="py-5 px-4 text-center bg-purple-50 whitespace-nowrap">
                  <button onClick={() => openPopup('revenue', null)} className={cn('text-base font-black hover:underline cursor-pointer', totals.revenue > 0 ? 'text-blue-600' : 'text-slate-400')}>{formatBaht(totals.revenue)}</button>
                </td>
                <td className="py-5 px-4 text-center bg-slate-50">
                  <button onClick={() => openPopup('leads', null)} className={cn('font-bold hover:underline cursor-pointer', totals.leads > 0 ? 'text-slate-700' : 'text-slate-400')}>{totals.leads}</button>
                </td>
                <td className="py-5 px-4 text-center bg-orange-50">
                  <button onClick={() => openPopup('appointments', null)} className={cn('font-bold hover:underline cursor-pointer', totals.appt > 0 ? 'text-slate-700' : 'text-slate-400')}>{totals.appt}</button>
                </td>
                <td className="py-5 px-4 text-center bg-orange-50">
                  <button onClick={() => openPopup('show', null)} className={cn('font-bold hover:underline cursor-pointer', totals.show > 0 ? 'text-slate-700' : 'text-slate-400')}>{totals.show}</button>
                </td>
                <td className={cn('py-5 px-4 text-center font-bold whitespace-nowrap bg-orange-50', showApptColor(totals.showAppt))}>
                  {totals.appt > 0 ? `${totals.show}/${totals.appt} ${totals.showAppt}%` : '0/0 0.0%'}
                </td>
                <td className="py-5 px-4 text-center bg-green-50">
                  <button onClick={() => openPopup('won', null)} className={cn('font-bold hover:underline cursor-pointer', totals.won > 0 ? 'text-emerald-600' : 'text-slate-400')}>{totals.won}</button>
                </td>
                <td className={cn('py-5 px-4 text-center font-bold whitespace-nowrap bg-green-50', wonShowColor(totals.wonShow))}>
                  {totals.show > 0 ? `${totals.won}/${totals.show} ${totals.wonShow}%` : '0/0 0.0%'}
                </td>
                <td className="py-5 px-4 text-center bg-blue-50">
                  <button onClick={() => openPopup('training', null)} className={cn('font-bold hover:underline cursor-pointer', totals.training > 0 ? 'text-sky-600' : 'text-slate-400')}>{totals.training}</button>
                </td>
                <td className={cn('py-5 px-5 text-center font-bold whitespace-nowrap bg-blue-50', pctColor(totals.trainingAll > 0 ? parseFloat(((totals.trainingConfirmed / totals.trainingAll) * 100).toFixed(1)) : 0))}>
                  {totals.trainingAll > 0 ? `${totals.trainingConfirmed}/${totals.trainingAll} ${((totals.trainingConfirmed / totals.trainingAll) * 100).toFixed(1)}%` : '0/0 0.0%'}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      
      {/* ── Detail Dialog ── */}
      <Dialog open={isDetailDialogOpen} onOpenChange={(open) => !open && setIsDetailDialogOpen(false)}>
        <DialogContent className="max-w-[99vw] w-[99vw] h-[95vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
          <DialogHeader className="p-10 pb-6 bg-white border-b text-left">
            <div className="text-left text-slate-900">
              <DialogTitle className="text-2xl font-black tracking-tight uppercase text-slate-900">
                {popupTitle} — {popupDate ? format(new Date(popupDate.replace(/-/g, '/')), 'dd MMM yyyy') : (date?.from ? `${format(date.from, 'dd MMM yyyy')} - ${date?.to ? format(date.to, 'dd MMM yyyy') : format(date.from, 'dd MMM yyyy')}` : 'ALL TIME')}
              </DialogTitle>
              <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest">
                {branchId ? `BRANCH: ${branch?.name || 'N/A'}` : 'ALL BRANCHES'} — ALL TRAINERS
              </DialogDescription>
            </div>
          </DialogHeader>

          <div className="px-10 pb-10 flex flex-col flex-1 min-h-0 overflow-hidden text-slate-900 text-left">
            
            <div className="mt-6 flex-1 min-h-0 border border-slate-100 rounded-[2rem] shadow-sm bg-white overflow-auto custom-scrollbar relative">

              {isDetailLoading ? (
                <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-4">
                  <Loader2 className="h-12 w-12 animate-spin text-blue-500" />
                  <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Loading Data...</p>
                </div>

              ) : popupType === 'revenue' ? (
                  <table className="w-full text-sm border-collapse text-left relative">
                    <thead className="sticky top-0 z-30 ring-1 ring-slate-100">
                      <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                        {/* Sticky Header Column สำหรับ Popup */}
                        <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky left-0 z-30 shadow-[1px_0_0_0_#f1f5f9]">Contact</th>
                        <TH>Branch</TH>
                        <TH className="text-right">Amount</TH>
                        <TH className="text-center">Date Added (Paid)</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="pr-10 text-center">Invoice #</TH>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedDetailList.length === 0 ? (
                        <tr><td colSpan={9} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                      ) : paginatedDetailList.map((item, idx) => (
                        <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                          {/* Sticky Body Column สำหรับ Popup */}
                          <td className="py-5 px-4 pl-10 sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40"><ContactCell item={item} /></td>
                          <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
                          <td className="py-5 px-4 text-right font-black text-blue-600">{formatBaht(item.amount ?? 0)}</td>
                          <td className="py-5 px-4 text-center text-slate-500">{item.paidDate}</td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName}</td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.ptName}</td>
                          <NoteTaskCells contactId={item.contactId} />
                          <td className="py-5 pr-10 px-4 text-center font-mono text-[11px] text-slate-400">{item.invoiceNumber}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

              ) : popupType === 'leads' ? (
                  <table className="w-full text-sm border-collapse text-left relative">
                    <thead className="sticky top-0 z-30 ring-1 ring-slate-100">
                      <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                        <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky left-0 z-30 shadow-[1px_0_0_0_#f1f5f9]">Contact</th>
                        <TH>Branch</TH>
                        <TH className="min-w-[200px]">AD (Campaign)</TH>
                        <TH className="text-center">Date Added (AD)</TH>
                        <TH>Opp Stage</TH>
                        <TH>Name (Telesales)</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedDetailList.length === 0 ? (
                        <tr><td colSpan={8} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                      ) : paginatedDetailList.map((item, idx) => (
                        <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                          <td className="py-5 px-4 pl-10 sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40"><ContactCell item={item} /></td>
                          <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
                          <td className="py-5 px-4"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={(cId, val) => handleUpdateCampaign(cId, item.branchId, val)} /></td>
                          <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px]">{item.dateAddedAppt || '-'}</td>
                          <td className="py-5 px-4"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName}</td>
                          <NoteTaskCells contactId={item.contactId} />
                        </tr>
                      ))}
                    </tbody>
                  </table>

              ) : popupType === 'appointments' || popupType === 'show' ? (
                  <table className="w-full text-sm border-collapse text-left relative">
                    <thead className="sticky top-0 z-30 ring-1 ring-slate-100">
                      <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                        <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky left-0 z-30 shadow-[1px_0_0_0_#f1f5f9]">Contact</th>
                        <TH>Branch</TH>
                        <TH className="min-w-[200px]">AD (Campaign)</TH>
                        {popupType !== 'show' && <TH className="text-center">Date Added</TH>}
                        <TH>Opp Stage</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH>Date &amp; Time</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="pr-10 text-center">Status</TH>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedDetailList.length === 0 ? (
                        <tr><td colSpan={popupType === 'show' ? 10 : 11} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                      ) : paginatedDetailList.map((item, idx) => (
                        <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                          <td className="py-5 px-4 pl-10 sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40"><ContactCell item={item} /></td>
                          <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
                          <td className="py-5 px-4"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={(cId, val) => handleUpdateCampaign(cId, item.branchId, val)} /></td>
                          {popupType !== 'show' && <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px]">{item.dateAddedAppt || '-'}</td>}
                          <td className="py-5 px-4"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName}</td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.ptName}</td>
                          <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
                          <NoteTaskCells contactId={item.contactId} />
                          <td className="py-5 pr-10 px-4 text-center"><Badge variant="outline" className="capitalize text-[10px] h-5 px-2 font-black">{item.status || 'Active'}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

              ) : popupType === 'won' ? (
                  <table className="w-full text-sm border-collapse text-left relative">
                    <thead className="sticky top-0 z-30 ring-1 ring-slate-100">
                      <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                        <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky left-0 z-30 shadow-[1px_0_0_0_#f1f5f9]">Contact</th>
                        <TH>Branch</TH>
                        <TH className="min-w-[180px]">Package</TH>
                        <TH className="text-center">Purchased</TH>
                        <TH className="text-right">Amount</TH>
                        <TH className="text-center">Date Added (Paid)</TH>
                        <TH className="text-center">End Date</TH>
                        <TH>Name (Telesales)</TH>
                        <TH>Name (PT)</TH>
                        <TH className="min-w-[220px]">Note</TH>
                        <TH className="min-w-[180px]">Task</TH>
                        <TH className="pr-10 text-center">Progress</TH>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedDetailList.length === 0 ? (
                        <tr><td colSpan={12} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                      ) : paginatedDetailList.map((item, idx) => (
                        <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                          <td className="py-5 px-4 pl-10 sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40"><ContactCell item={item} /></td>
                          <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
                          <td className="py-5 px-4"><span className="text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</span></td>
                          <td className="py-5 px-4 text-center font-bold">{item.purchasedCount ?? '-'}</td>
                          <td className="py-5 px-4 text-right font-black text-emerald-600">{formatBaht(item.amount ?? 0)}</td>
                          <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{item.paidDate || '-'}</td>
                          <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{item.endDate || '-'}</td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName}</td>
                          <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.ptName}</td>
                          <NoteTaskCells contactId={item.contactId} />
                          <ProgressCell contactId={item.contactId} />
                        </tr>
                      ))}
                    </tbody>
                  </table>

              ) : popupType === 'training' ? (
                <table className="w-full text-sm border-collapse text-left relative">
                  <thead className="sticky top-0 z-30 ring-1 ring-slate-100">
                    <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                      <th className="py-6 px-4 pl-8 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky left-0 z-30 shadow-[1px_0_0_0_#f1f5f9] min-w-[180px]">Contact</th>
                      {/* เช็คเงื่อนไขแสดงคอลัมน์ Branch เฉพาะตอน All Branch */}
                      {isAllBranch && <TH className="min-w-[120px]">Branch</TH>}
                      <TH className="min-w-[100px]">Package</TH>
                      <TH className="min-w-[90px] text-center">Purchased</TH>
                      <TH className="min-w-[90px] text-center">Attended</TH>
                      <TH className="min-w-[90px] text-center">Remaining</TH>
                      <TH className="min-w-[140px]">Date &amp; Time</TH>
                      <TH className="min-w-[130px]">Name (Telesales)</TH>
                      <TH className="min-w-[130px]">Name (PT)</TH>
                      <TH className="min-w-[220px]">Note</TH>
                      <TH className="min-w-[180px]">Task</TH>
                      <TH className="min-w-[100px] text-center">End Date</TH>
                      <TH className="pr-8 min-w-[100px] text-center">Progress</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedDetailList.length === 0 ? (
                      <tr><td colSpan={isAllBranch ? 13 : 12} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                    ) : paginatedDetailList.map((item, idx) => (
                      <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                        <td className="py-5 px-5 pl-10 sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40"><ContactCell item={item} /></td>
                        {/* เช็คเงื่อนไขแสดงข้อมูล Branch เฉพาะตอน All Branch */}
                        {isAllBranch && <td className="py-5 px-5 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>}
                        <td className="py-5 px-5"><span className="text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</span></td>
                        <td className="py-5 px-5 text-center font-bold">{item.purchasedCount ?? '-'}</td>
                        <td className="py-5 px-5 text-center font-bold">{item.attendedCount ?? '-'}</td>
                        <td className="py-5 px-5 text-center font-bold">{item.remainingCount ?? '-'}</td>
                        <td className="py-5 px-5 font-bold text-slate-700 whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
                        <td className="py-5 px-5 font-bold text-slate-700 uppercase text-xs">{item.telesalesName}</td>
                        <td className="py-5 px-5 font-bold text-slate-700 uppercase text-xs">{item.ptName}</td>
                        <NoteTaskCells contactId={item.contactId} />
                        <td className="py-5 px-5 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{item.endDate || '-'}</td>
                        <ProgressCell contactId={item.contactId} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>

            {/* Pagination */}
            {!isDetailLoading && detailList.length > DETAIL_PAGE_SIZE && (
              <div className="flex items-center justify-between mt-8">
                <span className="text-xs font-black text-slate-400 uppercase tracking-widest">{detailList.length} total records</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400" onClick={() => setDetailPageIndex(prev => Math.max(0, prev - 1))} disabled={detailPageIndex === 0}><ChevronLeft size={20} /></Button>
                  <span className="text-xs font-bold text-slate-400 px-4">Page {detailPageIndex + 1} / {totalPages}</span>
                  <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400" onClick={() => setDetailPageIndex(prev => Math.min(totalPages - 1, prev + 1))} disabled={detailPageIndex >= totalPages - 1}><ChevronRight size={20} /></Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}