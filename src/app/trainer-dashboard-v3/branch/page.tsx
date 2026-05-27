'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useDoc, useUser as useUserHook, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { collection, getDocs, doc, updateDoc, getDoc } from 'firebase/firestore';
import { startOfDay, endOfDay, format, startOfMonth, endOfMonth } from 'date-fns';
import {
  LayoutDashboard, Users, TrendingUp, ChevronDown, CalendarDays,
  Crown, Medal, Trophy, Loader2, X, StickyNote as NoteIcon, CheckSquare, Tag,
  LayoutGrid, TableIcon, ChevronLeft, ChevronRight, ArrowLeft
} from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import type {
  Branch, GhlOpportunity, GHLAppointment, GHLCalendar,
  GHLInvoice, CustomerProgress, UserProfile, Role,
} from '@/lib/types';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';

import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from 'react-day-picker';

// ── Constants ────────────────────────────────────────────────────
const DETAIL_PAGE_SIZE = 50;

// ── Types ────────────────────────────────────────────────────────
interface GHLUser { id: string; name: string; jobPosition?: string; }

interface TrainerRow {
  trainerId: string;
  trainerName: string;
  revenue: number;
  appointment: number;
  show: number;
  won: number;
  wonShowPct: number;
  renewUpsale: number;
  lost: number;
  training: number;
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
  endDate?: string;
  purchasedCount?: number;
  attendedCount?: number;
  remainingCount?: number;
}

// ── Helpers ──────────────────────────────────────────────────────
const parseMoney = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
};

const formatBaht = (amount: number) =>
  `฿${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

const pctColor = (val: number) => {
  if (val > 50) return 'text-emerald-600';
  return 'text-rose-500';
};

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
function ADCell({ contactId, adName, onUpdate }: { contactId: string; adName?: string; onUpdate: (cId: string, val: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(adName || '');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setValue(adName || ''); }, [adName]);
  useEffect(() => { if (editing && inputRef.current) { inputRef.current.focus(); inputRef.current.select(); } }, [editing]);
  const handleSave = () => { setEditing(false); if (value !== (adName || '')) onUpdate(contactId, value); };
  const PRESETS = ['WalkIn', 'F2F', 'Facebook', 'Instagram', 'Line', 'Google', 'Referral'];
  if (editing) return (
    <div className="flex flex-col gap-1 min-w-[180px]">
      <div className="flex items-center gap-1">
        <Input ref={inputRef} className="h-8 text-xs bg-white border-blue-300 focus:border-blue-500 font-bold flex-1" value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') { setEditing(false); setValue(adName || ''); } }}
          onBlur={handleSave} />
        <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400" onMouseDown={e => { e.preventDefault(); setEditing(false); setValue(adName || ''); }}><X size={12} /></Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {PRESETS.map(p => <button key={p} className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 hover:bg-blue-100 hover:text-blue-700 text-slate-500 font-semibold transition-colors"
          onMouseDown={e => { e.preventDefault(); setValue(p); onUpdate(contactId, p); setEditing(false); }}>{p}</button>)}
      </div>
    </div>
  );
  return (
    <button className="group flex items-center gap-1.5 text-left w-full min-w-[140px]" onClick={() => setEditing(true)}>
      <Tag size={11} className={cn('flex-shrink-0', value ? 'text-violet-400' : 'text-slate-300')} />
      <span className={cn('text-xs font-bold uppercase group-hover:text-blue-600 transition-colors border-b border-dashed', value ? 'text-slate-700 border-slate-300' : 'text-slate-300 border-slate-200 italic font-normal normal-case')}>
        {value || 'คลิกเพื่อเพิ่ม'}
      </span>
    </button>
  );
}

// ── RankBadge ─────────────────────────────────────────────────────
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-amber-500 shadow-lg shadow-amber-500/30"><Crown size={14} color="white" strokeWidth={2.5} /></div>;
  if (rank === 2) return <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-slate-400 to-slate-500 shadow-lg shadow-slate-500/30"><Medal size={14} color="white" strokeWidth={2.5} /></div>;
  if (rank === 3) return <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-orange-400 to-orange-500 shadow-lg shadow-orange-500/30"><Trophy size={14} color="white" strokeWidth={2.5} /></div>;
  return <div className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-100"><span className="text-xs font-bold text-slate-500">#{rank}</span></div>;
}

// ── Main Component ────────────────────────────────────────────────
export default function TrainerDashboardBranchPage() {
  const { user } = useUserHook();
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const branchId = searchParams.get('branchId');

  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: startOfMonth(today), to: endOfMonth(today) };
  });

  const [isLoading, setIsLoading] = useState(false);
  const [rows, setRows] = useState<TrainerRow[]>([]);

  // Dialog
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [popupType, setPopupType] = useState<'revenue' | 'appointments' | 'show' | 'won' | 'training'>('revenue');
  const [popupTrainerName, setPopupTrainerName] = useState('');
  const [detailList, setDetailList] = useState<DetailItem[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailPageIndex, setDetailPageIndex] = useState(0);
  const [extraData, setExtraData] = useState<Record<string, any>>({});
  const pendingRequests = useRef<Set<string>>(new Set());

  const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
  const { data: branch } = useDoc<Branch>(branchQuery);
  const queryParams = searchParams.toString();

  // ── fetchExtraData ───────────────────────────────────────────
  const fetchExtraData = useCallback(async (contactId: string) => {
    if (!branch || !contactId || pendingRequests.current.has(contactId)) return;
    pendingRequests.current.add(contactId);
    setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));
    const headers: HeadersInit = { 'Accept': 'application/json' };
    let version = 'v1'; let key = ''; let locId = '';
    if (branch.contactsV2ApiKey) { version = 'v2'; key = branch.contactsV2ApiKey; locId = branch.contactsLocationId || ''; }
    else { key = branch.contactsApiKey || ''; }
    try {
      const [noteRes, taskRes] = await Promise.all([
        fetch(`/api/ghl/notes?contactId=${contactId}`, { headers: { ...headers, 'x-ghl-api-key': key, 'x-ghl-api-version': version, 'x-ghl-location-id': locId } }),
        fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers: { ...headers, 'x-ghl-api-key': key, 'x-ghl-api-version': version, 'x-ghl-location-id': locId } }),
      ]);
      const noteData = noteRes.ok ? await noteRes.json() : null;
      const taskData = taskRes.ok ? await taskRes.json() : null;
      setExtraData(prev => ({ ...prev, [contactId]: { note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded } : undefined, task: taskData?.tasks?.[0] ? { title: taskData.tasks[0].title, body: taskData.tasks[0].body ?? '', dueDate: taskData.tasks[0].dueDate, dateAdded: taskData.tasks[0].dateAdded || taskData.tasks[0].createdAt } : undefined, isLoading: false } }));
    } catch { setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false } })); }
    finally { pendingRequests.current.delete(contactId); }
  }, [branch]);

  // ── buildStageIdToName ───────────────────────────────────────
  const buildStageIdToName = useCallback(async (): Promise<Map<string, string>> => {
    const map = new Map<string, string>();
    if (!branch?.opportunitiesV2ApiKey || !branch?.opportunitiesLocationId) return map;
    try {
      const res = await fetch(`https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`, { headers: { 'Authorization': `Bearer ${branch.opportunitiesV2ApiKey.trim()}`, 'Version': '2021-07-28', 'Accept': 'application/json' } });
      if (res.ok) { const data = await res.json(); data.pipelines?.forEach((p: any) => p.stages?.forEach((s: any) => map.set(s.id, s.name.trim()))); }
    } catch {}
    return map;
  }, [branch]);

  // ── fetchSharedData ──────────────────────────────────────────
  const fetchSharedData = useCallback(async () => {
    const [mainInvoicesSnap, whoOpenSnap, usersSnap, oppsSnap, apptsSnap, calendarsSnap, contactsSnap] = await Promise.all([
      getDocs(collection(firestore!, 'branches', branchId!, 'ghl_invoices')),
      getDocs(collection(firestore!, 'branches', branchId!, 'who_open_invoices')),
      getDocs(collection(firestore!, 'branches', branchId!, 'ghl_users')),
      getDocs(collection(firestore!, 'branches', branchId!, 'ghl_opportunities')),
      getDocs(collection(firestore!, 'branches', branchId!, 'ghl_appointments')),
      getDocs(collection(firestore!, 'branches', branchId!, 'ghl_calendars')),
      getDocs(collection(firestore!, 'branches', branchId!, 'ghl_contacts')).catch(() => ({ docs: [] })),
    ]);
    const usersList = usersSnap.docs.map(d => d.data() as GHLUser);
    const usersMap = new Map(usersList.map(u => [u.id, u.name]));
    const trainerSet = new Set(usersList.filter(u => u.jobPosition?.toLowerCase() === 'trainer').map(u => u.id));
    const teleStaffIds = new Set(usersList.filter(u => { const j = (u.jobPosition || '').toLowerCase(); return j === 'telesales' || j === 'marketing'; }).map(u => u.id));
    const opps = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
    const contactToOppMap = new Map<string, GhlOpportunity>();
    opps.forEach(o => { const cId = o.contact?.id || (o as any).contactId; if (!cId) return; const cur = contactToOppMap.get(cId); if (!cur || new Date(o.updatedAt || o.createdAt) > new Date(cur.updatedAt || cur.createdAt)) contactToOppMap.set(cId, o); });
    const contactsMap = new Map<string, any>();
    (contactsSnap as any).docs.forEach((d: any) => contactsMap.set(d.id, { id: d.id, ...d.data() }));
    const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
    const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
    const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');
    const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
    
    const mainInvoices = mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
    const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
    
    const contactToAgentMap = new Map<string, string>();
    allAppts.filter(app => ttCalendar && app.calendarId === ttCalendar.id)
      // ✅ เปลี่ยนเป็น b - a เพื่อดึงนัดหมาย T-T ที่ startTime ใหม่ล่าสุดขึ้นมาก่อน
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
      .forEach(app => { const cId = app.contactId || app.contact?.id; const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || ''; if (cId && bookerId && teleStaffIds.has(bookerId) && !contactToAgentMap.has(cId)) contactToAgentMap.set(cId, bookerId); });
      
    return { usersList, usersMap, trainerSet, teleStaffIds, contactToOppMap, contactsMap, ttCalendar, trainingCalendar, allAppts, contactToAgentMap, mainInvoices, whoOpenInvoices };
  }, [firestore, branchId]);

  // ── Main Aggregation ─────────────────────────────────────────
  const aggregate = useCallback(async () => {
    if (!firestore || !branchId) return;
    setIsLoading(true);
    
    const fromDate = startOfDay(dateRange?.from || new Date());
    const toDate = endOfDay(dateRange?.to || dateRange?.from || new Date());

    try {
      const { usersMap, trainerSet, contactToOppMap, ttCalendar, trainingCalendar, allAppts, mainInvoices, whoOpenInvoices } = await fetchSharedData();

      const trainerData = new Map<string, TrainerRow>();
      const resolveKey = (id?: string) => (id && trainerSet.has(id)) ? id : 'unassigned';
      const ensureTrainer = (id: string) => {
        const key = resolveKey(id);
        if (!trainerData.has(key)) trainerData.set(key, { trainerId: key, trainerName: key === 'unassigned' ? 'Unassigned' : (usersMap.get(key) || key), revenue: 0, appointment: 0, show: 0, won: 0, wonShowPct: 0, renewUpsale: 0, lost: 0, training: 0 });
        return trainerData.get(key)!;
      };

      // สร้าง Map จับคู่ Invoice Number กับ ID ของ Trainer (assignedTo) จาก who_open_invoices
      const invoiceTrainerMap = new Map<string, string>();
      whoOpenInvoices.forEach(inv => {
        if (inv.invoiceNumber && inv.assignedTo) {
          invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
        }
      });

      // Revenue จาก mainInvoices
      (mainInvoices as any[]).forEach(inv => {
        const s = (inv.status || '').toLowerCase();
        if ((s === 'paid' || s === 'partially_paid') && inv.createdAt) {
          const d = new Date(inv.createdAt);
          if (d >= fromDate && d <= toDate) {
            const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
            const finalTrainerId = mappedTrainerId || inv.assignedTo || '';
            ensureTrainer(finalTrainerId).revenue += parseMoney(inv.amount || inv.total);
          }
        }
      });

      // Appointments, Show, Training
      allAppts.forEach(app => {
        if (!app.startTime) return;
        const d = new Date(app.startTime);
        if (d < fromDate || d > toDate) return;
        const tid = app.assignedUserId || app.user?.id || app.createdBy?.userId || '';
        const status = (app.appointmentStatus || app.status || '').toLowerCase().trim();
        if (ttCalendar && app.calendarId === ttCalendar.id) {
          ensureTrainer(tid).appointment++;
          if (['confirmed', 'showed'].includes(status)) ensureTrainer(tid).show++;
        }
        if (trainingCalendar && app.calendarId === trainingCalendar.id) {
          if (['confirmed', 'showed'].includes(status)) ensureTrainer(tid).training++;
        }
      });

      // Won
      contactToOppMap.forEach(opp => {
        if (opp.status !== 'won') return;
        const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
        if (!dStr) return;
        const d = new Date(dStr);
        if (d >= fromDate && d <= toDate) ensureTrainer(opp.assignedTo || '').won++;
      });

      trainerData.forEach(row => { row.wonShowPct = row.show > 0 ? parseFloat(((row.won / row.show) * 100).toFixed(1)) : 0; });
      setRows(Array.from(trainerData.values()).sort((a, b) => b.revenue - a.revenue));
    } catch (e) { console.error('Branch aggregation error:', e); }
    finally { setIsLoading(false); }
  }, [firestore, branchId, dateRange, fetchSharedData]);

  useEffect(() => { aggregate(); }, [aggregate]);

// ── Detail drill-down ────────────────────────────────────────
const openDetail = async (type: typeof popupType, trainerId: string, trainerName: string) => {
  setPopupType(type);
  setPopupTrainerName(trainerName);
  setIsDialogOpen(true);
  setIsDetailLoading(true);
  setDetailList([]);
  setDetailPageIndex(0);

  const fromDate = startOfDay(dateRange?.from || new Date());
  const toDate = endOfDay(dateRange?.to || dateRange?.from || new Date());

  try {
    const stageIdToName = await buildStageIdToName();
    const { usersMap, trainerSet, teleStaffIds, contactToOppMap, contactsMap, ttCalendar, trainingCalendar, allAppts, contactToAgentMap, mainInvoices, whoOpenInvoices } = await fetchSharedData();
    const resolveTrainerId = (rawId?: string) => (rawId && trainerSet.has(rawId)) ? rawId : 'unassigned';
    const getContactName = (contactId: string, fallback: string) => { const c = contactsMap.get(contactId); return c ? (`${c.firstName || ''} ${c.lastName || ''}`.trim() || fallback) : fallback; };
    const getTelesalesName = (contactId: string, oppAssignedTo?: string) => { const teleId = contactToAgentMap.get(contactId) || (oppAssignedTo && teleStaffIds.has(oppAssignedTo) ? oppAssignedTo : null); return teleId ? (usersMap.get(teleId) || '-') : '-'; };
    const getPtName = (tid: string) => tid === 'unassigned' ? 'Unassigned' : (usersMap.get(tid) || 'Unknown');
    const resolveStageName = (opp?: GhlOpportunity): string => { if (!opp) return '-'; const stageId = (opp as any).pipelineStageId; if (stageId && stageIdToName.has(stageId)) return stageIdToName.get(stageId)!; return (opp as any).pipelineStageName || '-'; };

    // Fetch customer_progress in advance for 'won' and 'training' details
    let progressMap = new Map<string, CustomerProgress>();
    if (type === 'won' || type === 'training') {
      const progressSnap = await getDocs(collection(firestore!, 'customer_progress'));
      progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));
    }
    
    // สร้าง Map จับคู่ Invoice Number กับ ID ของ Trainer
    const invoiceTrainerMap = new Map<string, string>();
    whoOpenInvoices.forEach(inv => {
      if (inv.invoiceNumber && inv.assignedTo) {
        invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
      }
    });

    let details: DetailItem[] = [];

    if (type === 'revenue') {
      details = (mainInvoices as any[])
        .filter(inv => { 
          const s = (inv.status || '').toLowerCase(); 
          const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
          const finalTrainerId = mappedTrainerId || inv.assignedTo || '';
          const tid = resolveTrainerId(finalTrainerId); 
          return (trainerId === 'all' || tid === trainerId) && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate; 
        })
        .map(inv => { 
          const contactId = inv.contactDetails?.id || (inv as any).contactId || ''; 
          const opp = contactToOppMap.get(contactId); 
          const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
          const itemTid = resolveTrainerId(mappedTrainerId || inv.assignedTo);
          const fallbackName = inv.contactDetails?.name || (inv as any).contactName || (inv as any).name || 'Unknown';
          
          return { 
            id: opp?.id || inv.id || Math.random().toString(), 
            contact: getContactName(contactId, fallbackName), 
            contactId, 
            branchId: branchId!, 
            branch: branch?.name || '-', 
            ptName: getPtName(itemTid), 
            telesalesName: getTelesalesName(contactId, opp?.assignedTo), 
            amount: parseMoney(inv.amount || inv.total), 
            paidDate: inv.createdAt ? format(new Date(inv.createdAt), 'dd/MM/yyyy HH:mm') : '-', 
            dateTime: inv.createdAt || '-', 
            invoiceNumber: inv.invoiceNumber || 'N/A', 
            status: inv.status || 'paid' 
          }; 
        });

    } else if (type === 'appointments') {
      if (ttCalendar) details = allAppts
        .filter(app => { const tid = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId); return (trainerId === 'all' || tid === trainerId) && app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate; })
        .map(app => { 
          const contactId = app.contactId || app.contact?.id || ''; 
          const opp = contactToOppMap.get(contactId); 
          const contact = contactsMap.get(contactId); 
          const itemTid = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId);
          const fallbackName = app.contact?.name || (app as any).contactName || 'Unknown';
          
          return { id: opp?.id || app.id, contact: getContactName(contactId, fallbackName), contactId, branchId: branchId!, branch: branch?.name || '-', ptName: getPtName(itemTid), telesalesName: getTelesalesName(contactId, opp?.assignedTo), adName: contact?.attributions?.[0]?.utmCampaign || '', stageName: resolveStageName(opp), dateAddedAppt: app.createdAt ? format(new Date(app.createdAt), 'dd/MM/yyyy') : (contact?.dateAdded ? format(new Date(contact.dateAdded), 'dd/MM/yyyy') : '-'), dateTime: app.startTime, status: app.appointmentStatus || app.status || 'Scheduled' }; 
        });

    } else if (type === 'show') {
      if (ttCalendar) details = allAppts
        .filter(app => { const tid = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId); const s = (app.appointmentStatus || app.status || '').toLowerCase().trim(); return (trainerId === 'all' || tid === trainerId) && app.calendarId === ttCalendar.id && ['confirmed', 'showed'].includes(s) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate; })
        .map(app => { 
          const contactId = app.contactId || app.contact?.id || ''; 
          const opp = contactToOppMap.get(contactId); 
          const contact = contactsMap.get(contactId); 
          const itemTid = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId);
          const fallbackName = app.contact?.name || (app as any).contactName || 'Unknown';
          
          return { id: opp?.id || app.id, contact: getContactName(contactId, fallbackName), contactId, branchId: branchId!, branch: branch?.name || '-', ptName: getPtName(itemTid), telesalesName: getTelesalesName(contactId, opp?.assignedTo), adName: contact?.attributions?.[0]?.utmCampaign || '', stageName: resolveStageName(opp), dateTime: app.startTime, status: app.appointmentStatus || app.status || 'Showed' }; 
        });

    } else if (type === 'won') {
      details = Array.from(contactToOppMap.values())
        .filter(opp => { const tid = resolveTrainerId(opp.assignedTo); if (trainerId !== 'all' && tid !== trainerId) return false; if (opp.status !== 'won') return false; const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt; return dStr && new Date(dStr) >= fromDate && new Date(dStr) <= toDate; })
        .map(opp => { 
          const contactId = opp.contact?.id || (opp as any).contactId || ''; 
          const inv = (mainInvoices as any[]).find(i => { 
            const s = (i.status || '').toLowerCase(); 
            const cId = i.contactDetails?.id || (i as any).contactId;
            return cId === contactId && (s === 'paid' || s === 'partially_paid'); 
          }); 
          const paidDateStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt; 
          const p = progressMap.get(contactId); 
          const itemTid = resolveTrainerId(opp.assignedTo);
          const fallbackName = opp.contact?.name || (opp as any).contactName || (opp as any).name || 'Unknown';
          
          return { id: opp.id, contact: getContactName(contactId, fallbackName), contactId, branchId: branchId!, branch: branch?.name || '-', ptName: getPtName(itemTid), telesalesName: getTelesalesName(contactId, opp.assignedTo), packageName: p?.course || '-', amount: parseMoney(inv?.amount ?? inv?.total ?? opp.monetaryValue), paidDate: paidDateStr ? format(new Date(paidDateStr), 'dd/MM/yyyy') : '-', endDate: p?.membershipEndDate ? format(new Date(p.membershipEndDate), 'dd/MM/yyyy') : '-', dateTime: paidDateStr || '', status: opp.status, purchasedCount: p?.purchased }; 
        });

    } else if (type === 'training') {
      if (trainingCalendar) details = allAppts
        .filter(app => { const tid = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId); const s = (app.appointmentStatus || app.status || '').toLowerCase().trim(); return (trainerId === 'all' || tid === trainerId) && app.calendarId === trainingCalendar.id && ['confirmed', 'showed'].includes(s) && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate; })
        .map(app => { 
          const contactId = app.contactId || app.contact?.id || ''; 
          const opp = contactToOppMap.get(contactId); 
          const contact = contactsMap.get(contactId); 
          const itemTid = resolveTrainerId(app.assignedUserId || app.user?.id || app.createdBy?.userId);
          const p = progressMap.get(contactId);
          const fallbackName = app.contact?.name || (app as any).contactName || 'Unknown';
          
          const purchased = p?.purchased;
          const attended = p?.attended;
          const remaining = (p as any)?.remaining !== undefined 
                              ? (p as any).remaining 
                              : (purchased && attended !== undefined ? purchased - attended : undefined);

          return { 
            id: opp?.id || app.id, 
            contact: getContactName(contactId, fallbackName), 
            contactId, 
            branchId: branchId!, 
            branch: branch?.name || '-', 
            ptName: getPtName(itemTid), 
            telesalesName: getTelesalesName(contactId, opp?.assignedTo), 
            dateTime: app.startTime, 
            status: app.appointmentStatus || app.status || 'Confirmed',
            packageName: p?.course || '-',
            purchasedCount: purchased,
            attendedCount: attended,
            remainingCount: remaining,
            endDate: p?.membershipEndDate ? format(new Date(p.membershipEndDate), 'dd/MM/yyyy') : '-'
          }; 
        });
    }

    setDetailList(details.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()));
  } catch (e) { console.error(e); }
  finally { setIsDetailLoading(false); }
};

  const handleUpdateCampaign = async (contactId: string, newCampaign: string) => {
    if (!firestore || !branchId || !contactId) return;
    try {
      const contactRef = doc(firestore, 'branches', branchId, 'ghl_contacts', contactId);
      const snap = await getDoc(contactRef);
      if (snap.exists()) { const attributions = snap.data().attributions || [{}]; attributions[0].utmCampaign = newCampaign; await updateDoc(contactRef, { attributions }); setDetailList(prev => prev.map(item => item.contactId === contactId ? { ...item, adName: newCampaign } : item)); toast({ title: 'Updated Successfully' }); }
    } catch (e: any) { toast({ variant: 'destructive', title: 'Update Failed', description: e.message }); }
  };

  const paginatedDetailList = useMemo(() => detailList.slice(detailPageIndex * DETAIL_PAGE_SIZE, (detailPageIndex + 1) * DETAIL_PAGE_SIZE), [detailList, detailPageIndex]);
  const totalPages = Math.ceil(detailList.length / DETAIL_PAGE_SIZE) || 1;

  useEffect(() => {
    if (isDialogOpen && paginatedDetailList.length > 0) {
      paginatedDetailList.forEach(item => { if (item.contactId && !extraData[item.contactId]) fetchExtraData(item.contactId); });
    }
  }, [isDialogOpen, detailPageIndex, paginatedDetailList, fetchExtraData]);

  const totals = rows.reduce((acc, r) => ({ revenue: acc.revenue + r.revenue, appointment: acc.appointment + r.appointment, show: acc.show + r.show, won: acc.won + r.won, renewUpsale: acc.renewUpsale + r.renewUpsale, lost: acc.lost + r.lost, training: acc.training + r.training }), { revenue: 0, appointment: 0, show: 0, won: 0, renewUpsale: 0, lost: 0, training: 0 });
  const totalWonShowPct = totals.show > 0 ? parseFloat(((totals.won / totals.show) * 100).toFixed(1)) : 0;

  const TH = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <th className={cn('py-6 px-4 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky top-0 z-20', className)}>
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
        <td className="py-5 px-4 text-left max-w-[240px]">
          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <NoteCell body={data?.note?.body} date={data?.note?.date} />}
        </td>
        <td className="py-5 px-4 text-left max-w-[200px]">
          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <TaskCell title={data?.task?.title} dueDate={data?.task?.dueDate} dateAdded={data?.task?.dateAdded} body={data?.task?.body} />}
        </td>
      </>
    );
  };

  const ProgressCell = ({ contactId }: { contactId: string }) => {
    return (
      <td className="py-5 pr-10 px-4 text-center">
        <span className="text-[11px] text-slate-300 italic">—</span>
      </td>
    );
  };
  
  const popupTitle = { revenue: 'REVENUE DETAILS', appointments: 'APPOINTMENT DETAILS', show: 'SHOW DETAILS', won: 'WON DETAILS', training: 'TRAINING DETAILS' }[popupType];

  return (
    <div className="min-h-screen bg-slate-50 font-body pb-20">

      {/* ── Sticky Header with Nav Buttons ── */}
      <header className="sticky top-0 z-50 bg-white border-b border-slate-100 shadow-sm px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        
        {/* Left: Logo + Title */}
        <div className="flex items-center gap-3 text-left">
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #2563eb, #3b82f6)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(37,99,235,0.2)' }}>
            <LayoutDashboard size={20} color="white" strokeWidth={2.5} />
          </div>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 uppercase leading-tight">Trainer Dashboard Branch</h2>
            {branch?.name && <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">{branch.name}</p>}
          </div>
        </div>

        {/* Right: Nav buttons + DateRangePicker */}
        <div className="flex flex-wrap items-center gap-3">
          
          {/* Tab toggle pill */}
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center">
            
            {/* DAILY button */}
            <Link
              href={`/trainer-dashboard-v3/daily?${queryParams}`}
              className={cn(
                'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1',
                'text-slate-400 hover:text-slate-600'
              )}
            >
              DAILY
            </Link>

            {/* BRANCH button */}
            <Link
              href={`/trainer-dashboard-v3/branch?${queryParams}`}
              className={cn(
                'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1',
                'bg-white text-blue-600 shadow-sm'
              )}
            >
              <Users size={12} />
              BRANCH
            </Link>

            {/* GROWTH dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className={cn(
                    'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest',
                    'flex items-center gap-1 outline-none',
                    'text-slate-400 hover:text-slate-600'
                  )}
                >
                  <TrendingUp size={12} />
                  GROWTH
                  <ChevronDown className="h-3 w-3" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl border border-slate-100 shadow-xl bg-white">
                <DropdownMenuItem asChild>
                  <Link
                    href={`/trainer-dashboard-v3?${queryParams}`}
                    className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 no-underline text-slate-700 hover:text-blue-600 hover:bg-slate-50"
                  >
                    <LayoutGrid size={14} />
                    1. OVERVIEW
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    href={`/trainer-dashboard-v3/performance?${queryParams}`}
                    className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 no-underline text-slate-700 hover:text-blue-600 hover:bg-slate-50"
                  >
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

      {/* Main Table */}
      <main className="p-4 sm:p-6 text-left">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-auto max-h-[calc(100vh-140px)] text-left custom-scrollbar relative">
          <table className="w-full text-sm border-collapse text-left relative">
            <thead className="sticky top-0 z-40 shadow-sm ring-1 ring-slate-100 bg-white">
              <tr className="border-b border-slate-100 text-left bg-white">
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 whitespace-nowrap sticky top-0 left-0 z-50 shadow-[1px_1px_0_0_#f1f5f9]">Ranking</th>
                <th className="py-4 px-3 text-left text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 whitespace-nowrap sticky top-0 left-[60px] z-50 shadow-[1px_1px_0_0_#f1f5f9]">Trainer</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-purple-50/40 whitespace-nowrap sticky top-0 z-30">Revenue</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50/60 whitespace-nowrap sticky top-0 z-30">APPT</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50/60 whitespace-nowrap sticky top-0 z-30">SHOW</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-green-50/60 whitespace-nowrap sticky top-0 z-30">WON</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-green-50/60 whitespace-nowrap sticky top-0 z-30">% WON/SHOW</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/60 whitespace-nowrap sticky top-0 z-30">Renew & Upsale</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/60 whitespace-nowrap sticky top-0 z-30">Lost</th>
                <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-blue-50/60 whitespace-nowrap sticky top-0 z-30">Training</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={10} className="h-52 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-500" /></td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={10} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">ไม่พบข้อมูลในช่วงเวลาที่เลือก</td></tr>
              ) : rows.map((row, idx) => {
                return (
                  <tr key={row.trainerId} className={cn('border-b border-slate-50 last:border-none hover:bg-slate-50/40 transition-colors bg-white', idx % 2 === 1 && 'bg-slate-50/20')}>
                    <td className="py-5 px-4 sticky left-0 z-20 bg-white text-center whitespace-nowrap shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40">
                      <div className="flex justify-center"><RankBadge rank={idx + 1} /></div>
                    </td>
                    <td className="py-5 px-3 text-left sticky left-[60px] z-20 bg-white whitespace-nowrap shadow-[1px_0_0_0_#f1f5f9] group-hover:bg-slate-50/40">
                      <Link 
                        href={`/trainer-daily-stats?trainerId=${row.trainerId}&branchId=${branchId}&from=${format(dateRange?.from || new Date(), 'yyyy-MM-dd')}&to=${format(dateRange?.to || dateRange?.from || new Date(), 'yyyy-MM-dd')}&ref=trainer-dashboard-v3-all`}
                        className="text-sm font-bold text-blue-600 hover:underline"
                      >
                        {row.trainerName}
                      </Link>
                    </td>
                    <td className="py-5 px-4 text-center bg-purple-50/10">
                      <button onClick={() => openDetail('revenue', row.trainerId, row.trainerName)} className={cn('font-black whitespace-nowrap hover:underline cursor-pointer', row.revenue > 0 ? 'text-blue-600' : 'text-slate-400')}>
                        {formatBaht(row.revenue)}
                      </button>
                    </td>
                    <td className="py-5 px-4 text-center bg-orange-50/20">
                      <button onClick={() => openDetail('appointments', row.trainerId, row.trainerName)} className={cn('font-bold hover:underline cursor-pointer', row.appointment > 0 ? 'text-slate-700' : 'text-slate-400')}>
                        {row.appointment}
                      </button>
                    </td>
                    <td className="py-5 px-4 text-center bg-orange-50/20">
                      <button onClick={() => openDetail('show', row.trainerId, row.trainerName)} className={cn('font-bold hover:underline cursor-pointer', row.show > 0 ? 'text-slate-700' : 'text-slate-400')}>
                        {row.show}
                      </button>
                    </td>
                    <td className="py-5 px-4 text-center bg-green-50/20">
                      <button onClick={() => openDetail('won', row.trainerId, row.trainerName)} className={cn('font-bold hover:underline cursor-pointer', row.won > 0 ? 'text-emerald-600' : 'text-slate-400')}>
                        {row.won}
                      </button>
                    </td>
                    <td className="py-5 px-4 text-center bg-red-50/10">
                      <span className={cn('font-bold whitespace-nowrap', row.show > 0 ? pctColor(row.wonShowPct) : 'text-slate-400')}>
                        {row.show > 0 ? `${row.won}/${row.show} ${row.wonShowPct}%` : '0/0 0.0%'}
                      </span>
                    </td>
                    <td className="py-5 px-4 text-center text-slate-700 font-bold">{row.renewUpsale}</td>
                    <td className={cn("py-5 px-4 text-center font-bold", row.lost > 0 ? "text-red-500" : "text-slate-700")}>{row.lost}</td>
                    <td className="py-5 px-4 text-center bg-blue-50/20">
                      <button onClick={() => openDetail('training', row.trainerId, row.trainerName)} className={cn('font-bold hover:underline cursor-pointer', row.training > 0 ? 'text-sky-600' : 'text-slate-400')}>
                        {row.training}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {!isLoading && rows.length > 0 && (
              <tfoot className="sticky bottom-0 z-40 shadow-[0_-1px_3px_rgba(0,0,0,0.05)] ring-1 ring-slate-200 bg-slate-50">
                <tr className="font-black text-left">
                  <td className="py-5 px-4 text-xs font-black text-slate-500 uppercase tracking-widest sticky left-0 bottom-0 bg-slate-50 z-50 shadow-[1px_0_0_0_#e2e8f0] text-center">TOTAL</td>
                  <td className="py-5 px-3 sticky left-[60px] bottom-0 z-50 bg-slate-50 shadow-[1px_0_0_0_#e2e8f0]" />
                  <td className="py-5 px-4 text-center bg-purple-50/10 whitespace-nowrap">
                    <button onClick={() => openDetail('revenue', 'all', 'All Trainers')} className={cn('text-base font-black hover:underline cursor-pointer', totals.revenue > 0 ? 'text-blue-600' : 'text-slate-400')}>
                      {formatBaht(totals.revenue)}
                    </button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <button onClick={() => openDetail('appointments', 'all', 'All Trainers')} className={cn('font-bold hover:underline cursor-pointer', totals.appointment > 0 ? 'text-slate-700' : 'text-slate-400')}>
                      {totals.appointment}
                    </button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <button onClick={() => openDetail('show', 'all', 'All Trainers')} className={cn('font-bold hover:underline cursor-pointer', totals.show > 0 ? 'text-slate-700' : 'text-slate-400')}>
                      {totals.show}
                    </button>
                  </td>
                  <td className="py-5 px-4 text-center bg-green-50/20">
                    <button onClick={() => openDetail('won', 'all', 'All Trainers')} className={cn('font-bold hover:underline cursor-pointer', totals.won > 0 ? 'text-emerald-600' : 'text-slate-400')}>
                      {totals.won}
                    </button>
                  </td>
                  <td className={cn('py-5 px-4 text-center font-bold whitespace-nowrap bg-red-50/10', pctColor(totalWonShowPct))}>
                    {totals.show > 0 ? `${totals.won}/${totals.show} ${totalWonShowPct}%` : '0/0 0.0%'}
                  </td>
                  <td className="py-5 px-4 text-center text-slate-700 font-bold">{totals.renewUpsale}</td>
                  <td className={cn("py-5 px-4 text-center font-bold", totals.lost > 0 ? "text-red-500" : "text-slate-700")}>{totals.lost}</td>
                  <td className="py-5 px-4 text-center bg-blue-50/20">
                    <button onClick={() => openDetail('training', 'all', 'All Trainers')} className={cn('font-bold hover:underline cursor-pointer', totals.training > 0 ? 'text-sky-600' : 'text-slate-400')}>
                      {totals.training}
                    </button>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </main>

      {/* Detail Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-[98vw] w-[98vw] xl:max-w-[1800px] xl:w-[95vw] h-[90vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
          <DialogHeader className="p-10 pb-6 bg-white border-b text-left">
            <DialogTitle className="text-2xl font-black tracking-tight uppercase text-slate-900">{popupTitle}</DialogTitle>
            <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest text-left mt-1">TRAINER: {popupTrainerName}</DialogDescription>
          </DialogHeader>

          <div className="px-10 pb-10 flex flex-col flex-1 min-h-0 overflow-hidden text-slate-900 text-left">
            <div className="mt-6 flex-1 min-h-0 border border-slate-100 rounded-[2rem] shadow-sm bg-white overflow-auto custom-scrollbar relative">
              {isDetailLoading ? (
                <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-4">
                  <Loader2 className="h-12 w-12 animate-spin text-blue-500" />
                  <p className="text-sm font-bold text-slate-400 uppercase tracking-widest text-center">Loading Data...</p>
                </div>
              ) : popupType === 'revenue' ? (
                <table className="w-full text-sm border-collapse text-left relative">
                  <thead className="sticky top-0 z-40 ring-1 ring-slate-100 bg-slate-50">
                    <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                      <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50">Contact</th>
                      <TH>Branch</TH>
                      <TH className="text-right">Amount</TH>
                      <TH className="text-center">Date Paid</TH>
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
                        <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
                        <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</td>
                        <td className="py-5 px-4 text-right font-black text-blue-600">{formatBaht(item.amount ?? 0)}</td>
                        <td className="py-5 px-4 text-center text-slate-500">{item.paidDate}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</td>
                        <NoteTaskCells contactId={item.contactId} />
                        <td className="py-5 pr-10 px-4 text-center font-mono text-[11px] text-slate-400">{item.invoiceNumber}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : popupType === 'appointments' ? (
                <table className="w-full text-sm border-collapse text-left relative">
                  <thead className="sticky top-0 z-40 ring-1 ring-slate-100 bg-slate-50">
                    <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                      <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50">Contact</th>
                      <TH>Branch</TH>
                      <TH className="min-w-[200px]">AD (Campaign)</TH>
                      <TH className="text-center">Date Added</TH>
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
                      <tr><td colSpan={11} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                    ) : paginatedDetailList.map((item, idx) => (
                      <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                        <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
                        <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</td>
                        <td className="py-5 px-4 text-left"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={handleUpdateCampaign} /></td>
                        <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px]">{item.dateAddedAppt || '-'}</td>
                        <td className="py-5 px-4 text-left"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap text-left">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
                        <NoteTaskCells contactId={item.contactId} />
                        <td className="py-5 pr-10 px-4 text-center"><Badge variant="outline" className="capitalize text-[10px] h-5 px-2 font-black">{item.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : popupType === 'show' ? (
                <table className="w-full text-sm border-collapse text-left relative">
                  <thead className="sticky top-0 z-40 ring-1 ring-slate-100 bg-slate-50">
                    <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                      <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50">Contact</th>
                      <TH>Branch</TH>
                      <TH className="min-w-[200px]">AD (Campaign)</TH>
                      <TH>Opp Stage</TH>
                      <TH>Name (Telesales)</TH>
                      <TH>Name (PT)</TH>
                      <TH>Date &amp; Time</TH>
                      <TH className="min-w-[220px]">Note</TH>
                      <TH className="pr-10 min-w-[180px]">Task</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedDetailList.length === 0 ? (
                      <tr><td colSpan={9} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                    ) : paginatedDetailList.map((item, idx) => (
                      <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                        <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
                        <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</td>
                        <td className="py-5 px-4 text-left"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={handleUpdateCampaign} /></td>
                        <td className="py-5 px-4 text-left"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap text-left">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
                        <NoteTaskCells contactId={item.contactId} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : popupType === 'won' ? (
                <table className="w-full text-sm border-collapse text-left relative">
                  <thead className="sticky top-0 z-40 ring-1 ring-slate-100 bg-slate-50">
                    <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                      <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50">Contact</th>
                      <TH>Branch</TH>
                      <TH className="min-w-[180px]">Package</TH>
                      <TH className="text-center">Purchased</TH>
                      <TH className="text-right">Amount</TH>
                      <TH className="text-center">Date Paid</TH>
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
                        <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
                        <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px] text-left">{item.branch}</td>
                        <td className="py-5 px-4 text-left"><span className="text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</span></td>
                        <td className="py-5 px-4 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</td>
                        <td className="py-5 px-4 text-right font-black text-emerald-600">{formatBaht(item.amount ?? 0)}</td>
                        <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px]">{item.paidDate || '-'}</td>
                        <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px]">{item.endDate || '-'}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</td>
                        <NoteTaskCells contactId={item.contactId} />
                        <ProgressCell contactId={item.contactId} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : popupType === 'training' ? (
                <table className="w-full text-sm border-collapse text-left relative">
                  <thead className="sticky top-0 z-40 ring-1 ring-slate-100 bg-slate-50">
                    <tr className="bg-slate-50 hover:bg-slate-50 border-b border-slate-200">
                      <th className="py-6 px-4 pl-10 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50">Contact</th>
                      {/* Removed Branch and Date Added */}
                      <TH className="min-w-[180px]">Package</TH>
                      <TH className="text-center">Purchased</TH>
                      <TH className="text-center">Attended</TH>
                      <TH className="text-center">Remaining</TH>
                      <TH>Date &amp; Time</TH>
                      <TH>Name (Telesales)</TH>
                      <TH>Name (PT)</TH>
                      <TH className="min-w-[220px]">Note</TH>
                      <TH className="min-w-[180px]">Task</TH>
                      <TH className="text-center">End Date</TH>
                      <TH className="pr-10 text-center">Progress</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedDetailList.length === 0 ? (
                      <tr><td colSpan={12} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
                    ) : paginatedDetailList.map((item, idx) => (
                      <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                        <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
                        <td className="py-5 px-4 text-left"><span className="text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</span></td>
                        <td className="py-5 px-4 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</td>
                        <td className="py-5 px-4 text-center font-bold text-slate-900">{item.attendedCount ?? '-'}</td>
                        <td className="py-5 px-4 text-center font-bold text-slate-900">{item.remainingCount ?? '-'}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap text-left">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.telesalesName}</td>
                        <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs text-left">{item.ptName}</td>
                        <NoteTaskCells contactId={item.contactId} />
                        <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px]">{item.endDate || '-'}</td>
                        <ProgressCell contactId={item.contactId} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>

            {!isDetailLoading && detailList.length > DETAIL_PAGE_SIZE && (
              <div className="flex items-center justify-between mt-8 text-slate-900">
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