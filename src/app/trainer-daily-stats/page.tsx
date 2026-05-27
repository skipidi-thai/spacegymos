'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  format,
  startOfMonth, endOfMonth,
  startOfDay, endOfDay,
  eachDayOfInterval,
} from "date-fns";
import {
  Loader2, User,
  ChevronLeft, ChevronRight,
  ArrowLeft, Table as TableIcon,
  X, StickyNote as NoteIcon, CheckSquare, Tag,
} from 'lucide-react';
import { useFirestore, useDoc, useMemoFirebase, useCollection, useUser as useUserHook } from '@/firebase';
import { doc, collection, getDocs, collectionGroup, updateDoc, query, where, getDoc } from 'firebase/firestore';
import type {
  Branch, GHLUser, GHLInvoice, GhlOpportunity,
  GHLAppointment, GHLCalendar,
  CustomerProgress, UserProfile, Role,
} from '@/lib/types';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DateRange } from 'react-day-picker';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';

// ─────────────────────────────────────────────
// Constants & helpers
// ─────────────────────────────────────────────
const DETAIL_PAGE_SIZE = 50;

const formatBaht = (amount: number) => {
  const val = typeof amount === 'number' ? amount : 0;
  return `฿${val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

const parseMoney = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
};

const getAvailableYears = () => {
  const currentYear = new Date().getFullYear();
  const startYear = 2024;
  const years = [];
  for (let i = startYear; i <= currentYear; i++) {
    years.push(i);
  }
  return years;
};
const availableYears = getAvailableYears();

// ── Commission ──────────────────────────────
function calcTrainingCommission(trainCount: number): number {
  const base = trainCount * 60;
  if (trainCount <= 30) return 0;
  if (trainCount <= 99) return base;
  if (trainCount <= 199) return base + trainCount * 40;
  return base + trainCount * 140;
}

function calcSaleCommission(revenue: number, won: number, show: number): number {
  if (show === 0) return 0;
  const closingRate = (won / show) * 100;
  if (revenue <= 500000 && closingRate > 0.5) return revenue * 0.027;
  if (revenue <= 500000 && closingRate <= 0.5) return revenue * 0.027;
  if (revenue > 500000 && closingRate <= 0.5) return revenue * 0.03;
  return revenue * 0.05;
}

// ── Types ───────────────────────────────────
interface DailyStat {
  date: string;
  totalRevenue: number;
  commission: number;
  appointments: number;
  show: number;
  noShow: number;
  cancelled: number;
  won: number;
  train: number;
  renewUpsale: number;
  wonPerShow: number;
}

interface DetailItem {
  id: string;
  contact: string;
  contactId: string;
  branchId: string;
  branch: string;
  trainer: string;
  telesalesName?: string;
  wonBy1Value: string;
  wonBy1Date: string;
  wonBy2Value: string;
  wonBy2Date: string;
  startDate: string;
  endDate: string;
  dateTime: string;
  statusProgress?: string;
  amount?: number;
  adName?: string;
  stageName?: string;
  dateAddedAppt?: string;
  packageName?: string;
  purchasedCount?: number;
  attendedCount?: number;
  remainingCount?: number;
  appStatus?: string;
  invoiceNumber?: string;
}

// ─────────────────────────────────────────────
// NoteCell
// ─────────────────────────────────────────────
function NoteCell({ body, date }: { body?: string; date?: string }) {
  const [open, setOpen] = useState(false);
  if (!body || body === 'No notes found.') {
    return <span className="text-[11px] text-slate-300 italic">No Note</span>;
  }
  const plainText = body.replace(/<[^>]*>/g, '').trim();
  const isLong = plainText.length > 80;
  const formattedDate = date ? (() => { try { return format(new Date(date), 'dd/MM/yyyy HH:mm'); } catch { return date; } })() : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn('text-left w-full group flex flex-col gap-1', isLong ? 'cursor-pointer' : 'cursor-default')}
          onClick={() => isLong && setOpen(true)}
        >
          {formattedDate && <span className="text-[10px] text-slate-400 font-mono mb-0.5">📅 {formattedDate}</span>}
          <div className="flex items-start gap-1.5 text-left">
            <NoteIcon size={12} className="text-amber-400 mt-0.5 flex-shrink-0" />
            <span
              className={cn('text-[11px] leading-relaxed text-slate-600 text-left', isLong && 'group-hover:text-blue-600 transition-colors')}
              style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
              dangerouslySetInnerHTML={{ __html: body }}
            />
          </div>
          {isLong && <span className="text-[10px] text-blue-400 font-semibold mt-0.5 block group-hover:underline text-left">อ่านเพิ่มเติม →</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="start" className="w-[420px] max-h-[60vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border border-slate-100 bg-white">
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

// ─────────────────────────────────────────────
// TaskCell
// ─────────────────────────────────────────────
function TaskCell({ title, body, dueDate, dateAdded }: { title?: string; body?: string; dueDate?: string; dateAdded?: string }) {
  const [open, setOpen] = useState(false);
  if (!title || title === 'No tasks found.') {
    return <span className="text-[11px] text-slate-300 italic">No Task</span>;
  }
  const plainBody = body ? body.replace(/<[^>]*>/g, '').trim() : '';
  const hasBody = plainBody.length > 0;
  const isClickable = hasBody || !!dueDate || !!dateAdded;
  
  const formattedDue = dueDate ? (() => { try { return format(new Date(dueDate), 'dd/MM/yyyy HH:mm'); } catch { return dueDate; } })() : null;
  const formattedAdded = dateAdded ? (() => { try { return format(new Date(dateAdded), 'dd/MM/yyyy HH:mm'); } catch { return dateAdded; } })() : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn('text-left w-full group flex flex-col gap-1', isClickable ? 'cursor-pointer' : 'cursor-default')}
          onClick={() => isClickable && setOpen(true)}
        >
          {(formattedAdded || formattedDue) && (
            <div className="flex flex-col gap-0.5 mb-0.5 text-[9px] text-slate-400 font-mono">
              {formattedAdded && <span>➕ Added: {formattedAdded}</span>}
              {formattedDue && <span className="text-rose-400 font-bold">⏰ Due: {formattedDue}</span>}
            </div>
          )}
          <div className="flex items-start gap-1.5 text-left">
            <CheckSquare size={12} className="text-sky-400 mt-0.5 flex-shrink-0" />
            <span
              className={cn('text-[11px] leading-relaxed text-slate-600 text-left', isClickable && 'group-hover:text-blue-600 transition-colors')}
              style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
            >{title}</span>
          </div>
          {isClickable && <span className="text-[10px] text-blue-400 font-semibold mt-0.5 block group-hover:underline text-left">อ่านเพิ่มเติม →</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="start" className="w-[420px] max-h-[55vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border border-slate-100 bg-white">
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
          {hasBody && (
            <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-3">
              <div className="text-[12px] leading-relaxed text-slate-600 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: body! }} />
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ─────────────────────────────────────────────
// ADCell
// ─────────────────────────────────────────────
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
          <Input
            ref={inputRef}
            className="h-8 text-xs bg-white border-blue-300 focus:border-blue-500 font-bold flex-1"
            value={value}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleSave();
              if (e.key === 'Escape') { setEditing(false); setValue(adName || ''); }
            }}
            onBlur={handleSave}
          />
          <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400"
            onMouseDown={e => { e.preventDefault(); setEditing(false); setValue(adName || ''); }}>
            <X size={12} />
          </Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {PRESETS.map(p => (
            <button key={p}
              className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 hover:bg-blue-100 hover:text-blue-700 text-slate-500 font-semibold transition-colors"
              onMouseDown={e => { e.preventDefault(); setValue(p); onUpdate(contactId, p); setEditing(false); }}>
              {p}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <button className="group flex items-center gap-1.5 text-left w-full min-w-[140px]" onClick={() => setEditing(true)}>
      <Tag size={11} className={cn('flex-shrink-0', value ? 'text-violet-400' : 'text-slate-300')} />
      <span className={cn('text-xs font-bold uppercase group-hover:text-blue-600 transition-colors border-b border-dashed',
        value ? 'text-slate-700 border-slate-300' : 'text-slate-300 border-slate-200 italic font-normal normal-case')}>
        {value || 'คลิกเพื่อเพิ่ม'}
      </span>
    </button>
  );
}

// ─────────────────────────────────────────────
// Commission1CalcDialog
// ─────────────────────────────────────────────
function Commission1CalcDialog({ open, onClose, totalTrain, totalRevenue, totalWon, totalShow }: {
  open: boolean; onClose: () => void;
  totalTrain: number; totalRevenue: number; totalWon: number; totalShow: number;
}) {
  const base = totalTrain * 60;
  const closingRate = totalShow > 0 ? (totalWon / totalShow) * 100 : 0;
  
  let trainingTierLabel = ''; let trainingCommission = 0;
  if (totalTrain <= 30) { trainingTierLabel = '0–30 ครั้ง → ไม่จ่ายค่า Commission'; trainingCommission = 0; }
  else if (totalTrain <= 99) { trainingTierLabel = '31–99 ครั้ง → Commission = Base'; trainingCommission = base; }
  else if (totalTrain <= 199) { trainingTierLabel = '100–199 ครั้ง → Commission = Base + Train × 40'; trainingCommission = base + totalTrain * 40; }
  else { trainingTierLabel = '>200 ครั้ง → Commission = Base + Train × 140'; trainingCommission = base + totalTrain * 140; }
  
  let saleTierLabel = ''; let saleCommission = 0;
  if (totalShow === 0) { 
    saleTierLabel = 'Show = 0 → 0'; 
    saleCommission = 0; 
  }
  else if (totalRevenue <= 500000 && closingRate > 0.5) { 
    saleTierLabel = 'Revenue ≤ 500,000 & Closing Rate > 0.5% → 2.7% × Revenue'; 
    saleCommission = totalRevenue * 0.027; 
  }
  else if (totalRevenue <= 500000 && closingRate <= 0.5) { 
    saleTierLabel = 'Revenue ≤ 500,000 & Closing Rate ≤ 0.5% → 2.7% × Revenue'; 
    saleCommission = totalRevenue * 0.027; 
  }
  else if (totalRevenue > 500000 && closingRate <= 0.5) { 
    saleTierLabel = 'Revenue > 500,000 & Closing Rate ≤ 0.5% → 3% × Revenue'; 
    saleCommission = totalRevenue * 0.03; 
  }
  else { 
    saleTierLabel = 'Revenue > 500,000 & Closing Rate > 0.5% → 5% × Revenue'; 
    saleCommission = totalRevenue * 0.05; 
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-xl rounded-[2rem] border-none shadow-2xl bg-white p-0 overflow-hidden">
        <DialogHeader className="px-8 py-6 border-b border-slate-100">
          <DialogTitle className="text-lg font-black tracking-tight uppercase text-slate-900">Commission 1 — วิธีคำนวณ</DialogTitle>
        </DialogHeader>
        <div className="px-8 py-6 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500">Training Commission</p>
            <div className="bg-slate-50 rounded-2xl p-5 space-y-2 border border-slate-100">
              <div className="flex justify-between text-sm"><span className="text-slate-600 font-medium">จำนวน Train</span><span className="font-black text-slate-900">{totalTrain} ครั้ง</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-600 font-medium">Base (Train × 60)</span><span className="font-black text-slate-900">{formatBaht(base)}</span></div>
              <div className="h-px bg-slate-200 my-1" />
              <div className="text-xs font-semibold text-blue-600 bg-blue-50 rounded-xl px-3 py-2">{trainingTierLabel}</div>
              <div className="flex justify-between text-sm font-black"><span className="text-slate-900">Training Commission</span><span className="text-emerald-600">{formatBaht(trainingCommission)}</span></div>
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500">Sale Commission</p>
            <div className="bg-slate-50 rounded-2xl p-5 space-y-2 border border-slate-100">
              <div className="flex justify-between text-sm"><span className="text-slate-600 font-medium">Total Revenue</span><span className="font-black text-slate-900">{formatBaht(totalRevenue)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-600 font-medium">Closing Rate</span><span className="font-black text-slate-900">{closingRate.toFixed(1)}%</span></div>
              <div className="h-px bg-slate-200 my-1" />
              <div className="text-xs font-semibold text-blue-600 bg-blue-50 rounded-xl px-3 py-2">{saleTierLabel}</div>
              <div className="flex justify-between text-sm font-black"><span className="text-slate-900">Sale Commission</span><span className="text-emerald-600">{formatBaht(saleCommission)}</span></div>
            </div>
          </div>
          <div className="bg-slate-900 rounded-2xl px-6 py-4 flex justify-between items-center">
            <span className="text-sm font-black text-white">Commission 1 รวม</span>
            <span className="text-lg font-black text-emerald-400">{formatBaht(trainingCommission + saleCommission)}</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────
// CommissionDialog
// ─────────────────────────────────────────────
function CommissionDialog({ open, onClose, trainerName, totalRevenue, totalWon, totalShow, totalTrain }: {
  open: boolean; onClose: () => void; trainerName: string;
  totalRevenue: number; totalWon: number; totalShow: number; totalTrain: number;
}) {
  const [activeTab, setActiveTab] = useState<'c1' | 'c2'>('c1');
  const [showCalcDialog, setShowCalcDialog] = useState(false);
  const trainingCommission = calcTrainingCommission(totalTrain);
  const saleCommission = calcSaleCommission(totalRevenue, totalWon, totalShow);
  const totalCommission = trainingCommission + saleCommission;

  return (
    <>
      <Dialog open={open} onOpenChange={(val) => { if (!val) onClose(); }}>
        <DialogContent className="max-w-3xl bg-white p-0 shadow-2xl border-none sm:rounded-2xl [&>button.absolute]:!hidden">
          <DialogHeader className="px-8 pt-8 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-4 text-left">
              <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors outline-none">
                <ArrowLeft size={20} />
              </button>
              <div>
                <DialogTitle className="text-xl md:text-2xl font-black text-slate-900 uppercase tracking-tight">
                  TOTAL COMMISSION
                </DialogTitle>
                <DialogDescription className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mt-1">
                  STAFF NAME : {trainerName}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-8">
            <div className="flex gap-3 mb-10">
              <button
                onClick={() => setActiveTab('c1')}
                className={cn(
                  "px-6 py-2.5 rounded-full text-[11px] font-bold uppercase tracking-widest transition-all outline-none",
                  activeTab === 'c1' ? "bg-[#0f172a] text-white" : "bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                )}
              >
                COMMISSION 1
              </button>
              <button
                onClick={() => setActiveTab('c2')}
                className={cn(
                  "px-6 py-2.5 rounded-full text-[11px] font-bold uppercase tracking-widest transition-all outline-none",
                  activeTab === 'c2' ? "bg-[#0f172a] text-white" : "bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                )}
              >
                COMMISSION 2
              </button>
            </div>

            {activeTab === 'c1' && (
              <div className="space-y-8">
                <div className="flex items-center">
                  <div className="w-[35%]">
                    <span className="text-[13px] font-bold text-slate-700 uppercase tracking-wider">TRAINING COMMISSION</span>
                  </div>
                  <div className="w-[20%] text-center">
                    <span className="text-[13px] font-semibold text-slate-400">Training</span>
                  </div>
                  <div className="w-[25%] flex justify-center">
                    <button
                      onClick={() => setShowCalcDialog(true)}
                      className="text-[18px] font-black text-slate-900 border-b-2 border-slate-900 px-3 pb-0.5 hover:text-blue-600 hover:border-blue-600 transition-colors leading-none outline-none"
                    >
                      {totalTrain}
                    </button>
                  </div>
                  <div className="w-[20%] text-right">
                    <span className="text-[15px] font-black text-slate-900 bg-slate-50 px-5 py-2.5 rounded-xl inline-block min-w-[80px] text-center">
                      {formatBaht(trainingCommission)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center">
                  <div className="w-[35%]">
                    <span className="text-[13px] font-bold text-slate-700 uppercase tracking-wider">SALE COMMISSION</span>
                  </div>
                  <div className="w-[20%] text-center">
                    <span className="text-[13px] font-semibold text-slate-400">Revenue</span>
                  </div>
                  <div className="w-[25%] flex justify-center">
                    <span className="text-[18px] font-black text-slate-900 border-b-2 border-slate-900 px-3 pb-0.5 leading-none">
                      {totalRevenue.toLocaleString('en-US')}
                    </span>
                  </div>
                  <div className="w-[20%] text-right">
                    <span className="text-[15px] font-black text-slate-900 bg-slate-50 px-5 py-2.5 rounded-xl inline-block min-w-[80px] text-center">
                      {formatBaht(saleCommission)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'c2' && (
              <div className="py-12 flex justify-center text-[13px] text-slate-400 font-bold italic border-2 border-dashed border-slate-100 rounded-xl">
                Commission 2 — Under Construction
              </div>
            )}

            <div className="flex justify-between items-center mt-12 pt-6 border-t border-slate-100">
              <span className="text-[13px] font-bold text-slate-400 uppercase tracking-widest">TOTAL COMMISSION</span>
              <span className="text-[24px] font-black text-slate-900">{formatBaht(totalCommission)}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Commission1CalcDialog open={showCalcDialog} onClose={() => setShowCalcDialog(false)} totalTrain={totalTrain} totalRevenue={totalRevenue} totalWon={totalWon} totalShow={totalShow} />
    </>
  );
}

// ─────────────────────────────────────────────
// OthersDialog
// ─────────────────────────────────────────────
function OthersDialog({ open, onClose, trainerName }: { open: boolean; onClose: () => void; trainerName: string }) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md rounded-2xl bg-white p-8">
        <DialogHeader>
          <DialogTitle className="text-xl font-black uppercase text-slate-900 tracking-tight">Other Expenses</DialogTitle>
          <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1 text-left">MISCELLANEOUS EXPENSES FOR {trainerName?.toUpperCase()}</DialogDescription>
        </DialogHeader>
        <div className="py-10 flex items-center justify-center text-slate-300 font-bold italic border-2 border-dashed border-slate-100 rounded-2xl mt-4">Under Construction</div>
        <div className="mt-6 flex justify-end"><Button onClick={onClose} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-6">Close</Button></div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────
// EmployeeExpensesDialog
// ─────────────────────────────────────────────
function EmployeeExpensesDialog({ open, onClose, trainerName, totalRevenue, totalWon, totalShow, totalTrain }: {
  open: boolean; onClose: () => void; trainerName: string;
  totalRevenue: number; totalWon: number; totalShow: number; totalTrain: number;
}) {
  const [isCommissionOpen, setIsCommissionOpen] = useState(false);
  const [isOthersOpen, setIsOthersOpen] = useState(false);

  const salary = 0;
  const trainingAndSaleCommission = calcTrainingCommission(totalTrain) + calcSaleCommission(totalRevenue, totalWon, totalShow);
  const others = 0;
  const totalExpenses = salary + trainingAndSaleCommission + others;

  return (
    <>
      <Dialog open={open} onOpenChange={(val) => { if (!val) onClose(); }}>
        <DialogContent className="max-w-2xl bg-white p-0 shadow-2xl border-none sm:rounded-2xl text-slate-900 [&>button.absolute]:!hidden">
          <DialogHeader className="px-8 pt-8 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-4 text-left">
              <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors outline-none">
                <ArrowLeft size={20} />
              </button>
              <div>
                <DialogTitle className="text-xl md:text-2xl font-black text-slate-900 uppercase tracking-tight">
                  TOTAL EMPLOYEE EXPENSES
                </DialogTitle>
                <DialogDescription className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mt-1">
                  STAFF NAME: {trainerName}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="px-8 pb-10 pt-2 bg-transparent">
            <div className="flex justify-between items-center py-5 border-b border-slate-100">
              <span className="text-[14px] font-bold text-slate-700">Salary</span>
              <span className="text-[15px] font-black text-slate-900">{salary.toLocaleString('en-US')}</span>
            </div>
            <div className="flex justify-between items-center py-5 border-b border-slate-100">
              <button
                onClick={() => setIsCommissionOpen(true)}
                className="text-[14px] font-bold text-blue-600 hover:text-blue-800 transition-colors text-left outline-none bg-transparent"
              >
                Training and Sale Commission
              </button>
              <span className="text-[15px] font-black text-slate-900">{Math.round(trainingAndSaleCommission).toLocaleString('en-US')}</span>
            </div>
            <div className="flex justify-between items-center py-5 border-b border-slate-100">
              <button
                onClick={() => setIsOthersOpen(true)}
                className="text-[14px] font-bold text-blue-600 hover:text-blue-800 transition-colors text-left outline-none bg-transparent"
              >
                Others
              </button>
              <span className="text-[15px] font-black text-slate-900">{others.toLocaleString('en-US')}</span>
            </div>
            <div className="flex justify-between items-center pt-8 mt-2">
              <span className="text-[15px] font-bold text-slate-600">Total expenses</span>
              <span className="text-xl font-black text-slate-600">{Math.round(totalExpenses).toLocaleString('en-US')}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <CommissionDialog open={isCommissionOpen} onClose={() => setIsCommissionOpen(false)} trainerName={trainerName} totalRevenue={totalRevenue} totalWon={totalWon} totalShow={totalShow} totalTrain={totalTrain} />
      <OthersDialog open={isOthersOpen} onClose={() => setIsOthersOpen(false)} trainerName={trainerName} />
    </>
  );
}

// ─────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────
export default function TrainerDailyStatsPage() {
  const { user } = useUserHook();
  const firestore = useFirestore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const trainerId = searchParams.get('trainerId');
  const branchId = searchParams.get('branchId');

  // ── View mode ────────────────────────────────
  const [viewMode, setViewMode] = useState<string>('daily');

  // ── Unified Date Range State ─────────────────
  const [date, setDate] = useState<DateRange | undefined>(() => {
    const today = new Date();
    return { from: startOfMonth(today), to: endOfMonth(today) };
  });

  // ── Growth-table state ───────────────────────
  const [growthTableYear, setGrowthTableYear] = useState<number>(new Date().getFullYear());

  // 👇 เพิ่มและอัปเดต kpiRows ที่นี่
  const kpiRows = [
    { 
      key: 'revenue',       
      label: 'Revenue',
      format: 'currency',
      criteria: [
        { color: '#10b981', label: '≥ 1,000K' },
        { color: '#ef4444', label: '< 1,000K' }
      ]
    },
    { key: 'training',      label: 'Training', format: 'number' },
    { 
      key: 'wonShow',       
      label: '%Won/Show',
      format: 'percent',
      criteria: [
        { color: '#10b981', label: '> 50%' },
        { color: '#ef4444', label: '≤ 50%' }
      ]
    },
    { 
      key: 'showAppt',      
      label: '%Show/Appt',
      format: 'percent',
      criteria: [
        { color: '#10b981', label: '> 50%' },
        { color: '#ef4444', label: '≤ 50%' }
      ]
    },
    { key: 'renewUpsale',   label: '%Renew & Upsale', format: 'percent' },
    { key: 'lost',          label: '%Lost', format: 'percent' },
    { key: 'memberProgress',label: '%Member Progress', format: 'percent' },
  ];

  // ── Extra data (notes/tasks) ─────────────────
  const [extraData, setExtraData] = useState<Record<string, {
    note?: { body: string; date?: string; userId?: string };
    task?: { title: string; body?: string; dateAdded?: string; dueDate?: string };
    isLoading?: boolean; error?: string;
  }>>({});
  const pendingRequests = useRef<Set<string>>(new Set());

  // ── Dialogs ──────────────────────────────────
  const [isExpensesDialogOpen, setIsExpensesDialogOpen] = useState(false);

  // ── Auth / profile ───────────────────────────
  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const userRole = useMemo(() => {
    if (!userProfile || !roles) return null;
    return roles.find(r => r.id === userProfile.roleId);
  }, [userProfile, roles]);

  const permissions = useMemo(() => {
    if (!userRole?.permissions) return {};
    try { return JSON.parse(userRole.permissions); } catch { return {}; }
  }, [userRole]);

  const isSuperadmin = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    return userRole?.name?.toLowerCase() === 'superadmin';
  }, [user, userRole]);

  const hasAllBranchAccess = useMemo(() => {
    if (isSuperadmin) return true;
    return !!(permissions as any).view_all_branches;
  }, [isSuperadmin, permissions]);

  const isUnauthorized = useMemo(() => {
    if (isProfileLoading || isRolesLoading || !user) return false;
    if (isSuperadmin || hasAllBranchAccess) return false;
    if (userProfile?.ghlUserId === trainerId) return false;
    const isTrainerStaffAllowed = (permissions as any).trainer_staff?.[trainerId!] === true;
    if (isTrainerStaffAllowed) return false;
    return true;
  }, [isProfileLoading, isRolesLoading, user, isSuperadmin, hasAllBranchAccess, trainerId, permissions, userProfile]);

  const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const trainerQuery = useMemoFirebase(() => (firestore && branchId && trainerId) ? doc(firestore, 'branches', branchId, 'ghl_users', trainerId) : null, [firestore, branchId, trainerId]);
  const { data: trainer, isLoading: isLoadingTrainer } = useDoc<GHLUser>(trainerQuery);

  const allGhlUsersQuery = useMemoFirebase(() => firestore ? collectionGroup(firestore, 'ghl_users') : null, [firestore]);
  const { data: allGhlUsers } = useCollection<GHLUser>(allGhlUsersQuery);

  const allGhlUsersFiltered = useMemo(() => {
    if (!allGhlUsers) return [];
    const unique = new Map<string, GHLUser>();
    allGhlUsers.forEach(u => { if (!unique.has(u.id)) unique.set(u.id, u); });
    return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allGhlUsers]);

  const usersLookupMap = useMemo(() => {
    const map = new Map<string, string>();
    allGhlUsersFiltered.forEach(u => map.set(u.id, u.name));
    return map;
  }, [allGhlUsersFiltered]);

  // ── Central Data Cache ───────────────────────
  const [rawSharedData, setRawSharedData] = useState<{
    mainInvoices: GHLInvoice[];
    whoOpenInvoices: GHLInvoice[];
    opportunities: GhlOpportunity[];
    appointments: GHLAppointment[];
    calendars: GHLCalendar[];
    progressMap: Map<string, CustomerProgress>;
  } | null>(null);
  const [isSharedDataLoading, setIsSharedDataLoading] = useState(false);

  useEffect(() => {
    if (!trainerId || !branchId || !firestore || isUnauthorized) return;

    const fetchSharedData = async () => {
      setIsSharedDataLoading(true);
      try {
        const branchPath = `branches/${branchId}`;
        // ✅ เปลี่ยนเป็นดึงจาก collection ตรงๆ เพื่อให้ได้ข้อมูล Opp ทั้งหมดในสาขา
        const oppQuery = collection(firestore, branchPath, 'ghl_opportunities');

        const [mainInvoicesSnap, whoOpenSnap, oppsSnap, apptsSnap, calendarsSnap, progressSnap] = await Promise.all([
          getDocs(collection(firestore, branchPath, 'ghl_invoices')),
          getDocs(collection(firestore, branchPath, 'who_open_invoices')),
          getDocs(oppQuery),
          getDocs(collection(firestore, branchPath, 'ghl_appointments')),
          getDocs(collection(firestore, branchPath, 'ghl_calendars')),
          getDocs(collection(firestore, 'customer_progress')),
        ]);

        setRawSharedData({
          mainInvoices: mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice),
          whoOpenInvoices: whoOpenSnap.docs.map(d => d.data() as GHLInvoice),
          opportunities: oppsSnap.docs.map(d => d.data() as GhlOpportunity),
          appointments: apptsSnap.docs.map(d => d.data() as GHLAppointment),
          calendars: calendarsSnap.docs.map(d => d.data() as GHLCalendar),
          progressMap: new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]))
        });
      } catch (error) {
        console.error('Error fetching shared data:', error);
      } finally {
        setIsSharedDataLoading(false);
      }
    };

    fetchSharedData();
  }, [trainerId, branchId, firestore, isUnauthorized]);

  // ── Shared Derived Data ──
  const sharedDerivedData = useMemo(() => {
    if (!rawSharedData || !trainerId) return { contactToLatestOppMap: new Map<string, GhlOpportunity>(), myOpps: [] };
    
    const contactToLatestOppMap = new Map<string, GhlOpportunity>();
    rawSharedData.opportunities.forEach(opp => {
      const cId = opp.contact?.id || (opp as any).contactId;
      if (!cId) return;
      const current = contactToLatestOppMap.get(cId);
      if (!current || new Date(opp.updatedAt || opp.createdAt) > new Date(current.updatedAt || current.createdAt)) {
        contactToLatestOppMap.set(cId, opp);
      }
    });

    const myOpps = Array.from(contactToLatestOppMap.values()).filter(o => (o.assignedTo || '') === trainerId);
    return { contactToLatestOppMap, myOpps };
  }, [rawSharedData, trainerId]);

  // ── 1. Overview Totals (For Expenses Calculation) ──
  const overviewTotals = useMemo(() => {
    if (!rawSharedData || !date?.from || !trainerId) return { totalRevenue: 0, appointments: 0, show: 0, won: 0, train: 0, renewUpsale: 0 };
    
    const { mainInvoices, whoOpenInvoices, appointments: appts, calendars: cals, progressMap } = rawSharedData;
    const { myOpps } = sharedDerivedData;

    const from1 = startOfDay(date.from);
    const to1 = date.to ? endOfDay(date.to) : endOfDay(from1);

    const ttCal = cals.find(c => c.name?.trim().toUpperCase() === 'T-T');
    const trainingCal = cals.find(c => c.name?.trim().toLowerCase() === 'regular training');

    const invoiceTrainerMap = new Map<string, string>();
    whoOpenInvoices.forEach(inv => {
      if (inv.invoiceNumber && inv.assignedTo) {
        invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
      }
    });

    const totalRevenue = mainInvoices.filter(inv => {
      const s = (inv.status || '').toLowerCase();
      const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
      const finalTrainerId = mappedTrainerId || inv.assignedTo || '';
      
      return finalTrainerId === trainerId &&
             (s === 'paid' || s === 'partially_paid') &&
             inv.createdAt &&
             new Date(inv.createdAt) >= from1 &&
             new Date(inv.createdAt) <= to1;
    }).reduce((sum, inv) => sum + parseMoney(inv.amount || inv.total), 0);

    const myAppts1 = appts.filter(a => {
      const owner = a.assignedUserId || a.user?.id || a.createdBy?.userId || '';
      if (owner !== trainerId) return false;
      if (!ttCal || a.calendarId !== ttCal.id) return false;
      const d = new Date(a.startTime || '');
      return d >= from1 && d <= to1;
    });

    const apptCount1 = myAppts1.length;
    const showCount1 = myAppts1.filter(a => ['confirmed', 'showed'].includes((a.appointmentStatus || a.status || '').toLowerCase().trim())).length;

    const trainCount1 = trainingCal ? appts.filter(a => {
      const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
      const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId || '';
      return a.calendarId === trainingCal.id && oid === trainerId &&
             (s === 'confirmed' || s === 'showed') && a.startTime &&
             new Date(a.startTime) >= from1 && new Date(a.startTime) <= to1;
    }).length : 0;

    const wonInRange1 = myOpps.filter(o => {
      if (o.status !== 'won') return false;
      const dStr = o.lastStatusChangeAt || o.updatedAt || o.createdAt;
      if (!dStr) return false;
      return new Date(dStr) >= from1 && new Date(dStr) <= to1;
    }).length;

    const renewInRange1 = myOpps.filter(o => {
      const cId = o.contact?.id;
      const p = cId ? progressMap.get(cId) : null;
      if (!p?.wonBy2Date) return false;
      return new Date(p.wonBy2Date) >= from1 && new Date(p.wonBy2Date) <= to1;
    }).length;

    return {
      totalRevenue, appointments: apptCount1, show: showCount1,
      won: wonInRange1, train: trainCount1, renewUpsale: renewInRange1
    };
  }, [date, rawSharedData, sharedDerivedData, trainerId]);

  // ── 3. Growth Table (Performance Mode) ──
  // 👇 อัปเดตการคำนวณ KPI รายเดือนใหม่ทั้งหมดที่นี่
  const monthlyKpiData = useMemo(() => {
    if (!branchId || !trainerId || isUnauthorized || !rawSharedData) return {};
    
    const { mainInvoices, whoOpenInvoices, appointments: appts, calendars, progressMap } = rawSharedData;
    const { myOpps } = sharedDerivedData;
    const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
    const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

    const invoiceTrainerMap = new Map<string, string>();
    whoOpenInvoices.forEach(inv => {
      if (inv.invoiceNumber && inv.assignedTo) {
        invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
      }
    });

    const myAppts = appts.filter(a => {
      const owner = a.assignedUserId || a.user?.id || a.createdBy?.userId || '';
      return owner === trainerId && ttCalendar && a.calendarId === ttCalendar.id;
    });

    const results: Record<string, Record<number, number | null>> = { 
      revenue: {}, training: {}, wonShow: {}, showAppt: {}, renewUpsale: {}, lost: {}, memberProgress: {} 
    };
    const totalWonMembers = myOpps.filter(o => o.status === 'won').length;

    for (let month = 1; month <= 12; month++) {
      const startDate = startOfMonth(new Date(growthTableYear, month - 1, 1));
      const endDate = endOfMonth(new Date(growthTableYear, month - 1, 1));

      // 1. Revenue
      const monthRevenue = mainInvoices.filter(inv => {
        const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
        const finalTrainerId = mappedTrainerId || inv.assignedTo || '';
        const s = (inv.status || '').toLowerCase();
        return finalTrainerId === trainerId && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= startDate && new Date(inv.createdAt) <= endDate;
      }).reduce((sum, inv) => sum + parseMoney(inv.amount || inv.total), 0);
      results.revenue[month] = monthRevenue > 0 ? monthRevenue : null;

      // 2. Training
      const monthTrain = trainingCalendar ? appts.filter(a => {
        const owner = a.assignedUserId || a.user?.id || a.createdBy?.userId || '';
        const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
        return owner === trainerId && a.calendarId === trainingCalendar.id && (s === 'confirmed' || s === 'showed') && a.startTime && new Date(a.startTime) >= startDate && new Date(a.startTime) <= endDate;
      }).length : 0;
      results.training[month] = monthTrain > 0 ? monthTrain : null;

      // 3. Show/Appt & Won/Show
      const monthAppt = myAppts.filter(a => {
        const d = new Date(a.startTime || '');
        return d >= startDate && d <= endDate;
      }).length;

      const monthShow = myAppts.filter(a => {
        const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
        const d = new Date(a.startTime || '');
        return ['confirmed', 'showed'].includes(s) && d >= startDate && d <= endDate;
      }).length;

      const monthWon = myOpps.filter(o => {
        if (o.status !== 'won') return false;
        const dStr = o.lastStatusChangeAt || o.updatedAt || o.createdAt;
        if (!dStr) return false;
        const d = new Date(dStr);
        return d >= startDate && d <= endDate;
      }).length;

      results.wonShow[month] = (monthShow > 0 || monthWon > 0)
        ? parseFloat((monthShow > 0 ? (monthWon / monthShow) * 100 : 0).toFixed(1))
        : null;

      results.showAppt[month] = monthAppt > 0
        ? parseFloat(((monthShow / monthAppt) * 100).toFixed(1))
        : null;

      // ----------------------------------------------------
      // 4. Renew & Upsale (ปิดไว้ก่อน ให้แสดงเป็น —)
      // ----------------------------------------------------
      /* 
      const renewInMonth = myOpps.filter(o => {
        const cId = o.contact?.id;
        const p = cId ? progressMap.get(cId) : null;
        if (!p?.wonBy2Date) return false;
        const d = new Date(p.wonBy2Date);
        return d >= startDate && d <= endDate;
      }).length;

      results.renewUpsale[month] = totalWonMembers > 0
        ? parseFloat(((renewInMonth / totalWonMembers) * 100).toFixed(1))
        : null;
      */
      
      results.renewUpsale[month] = null;
        
      // 5. Lost & Member Progress (เว้นว่างไว้ก่อน)
      results.lost[month] = null;
      results.memberProgress[month] = null;
    }
    return results;
  }, [branchId, trainerId, growthTableYear, isUnauthorized, rawSharedData, sharedDerivedData]);

  // ── 4. Daily Table (Daily Mode) ──
  const dailyStats = useMemo(() => {
    if (!trainerId || !branchId || isUnauthorized || !rawSharedData) return [];
    
    const fromDate = date?.from ? startOfDay(date.from) : startOfDay(new Date());
    const toDate = date?.to ? endOfDay(date.to) : endOfDay(fromDate);

    const dailyMap = new Map<string, DailyStat>();
    eachDayOfInterval({ start: fromDate, end: toDate }).forEach(day => {
      const dStr = format(day, 'yyyy-MM-dd');
      dailyMap.set(dStr, {
        date: dStr, totalRevenue: 0, commission: 0, appointments: 0,
        show: 0, noShow: 0, cancelled: 0, won: 0, train: 0, renewUpsale: 0,
        wonPerShow: 0, 
      });
    });

    const { mainInvoices, whoOpenInvoices, appointments, calendars, progressMap } = rawSharedData;
    const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
    const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

    const invoiceTrainerMap = new Map<string, string>();
    whoOpenInvoices.forEach(inv => {
      if (inv.invoiceNumber && inv.assignedTo) {
        invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
      }
    });

    mainInvoices.forEach(inv => {
      const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
      const finalTrainerId = mappedTrainerId || inv.assignedTo || '';

      if (finalTrainerId !== trainerId) return;

      const s = (inv.status || '').toLowerCase();
      if ((s === 'paid' || s === 'partially_paid') && inv.createdAt) {
        const invDate = new Date(inv.createdAt);
        if (invDate >= fromDate && invDate <= toDate) {
          const dayStr = format(invDate, 'yyyy-MM-dd');
          const stat = dailyMap.get(dayStr);
          if (stat) stat.totalRevenue += parseMoney(inv.amount || inv.total);
        }
      }
    });

    appointments.forEach(app => {
      if (!app.startTime) return;
      const appDate = new Date(app.startTime);
      if (appDate < fromDate || appDate > toDate) return;
      const dayStr = format(appDate, 'yyyy-MM-dd');
      const stat = dailyMap.get(dayStr);
      if (!stat) return;
      const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
      const rawS = (app.appointmentStatus || app.status || '').toLowerCase().trim();

      if (ttCalendar && app.calendarId === ttCalendar.id && ownerId === trainerId) {
        stat.appointments++;
        if (rawS === 'confirmed' || rawS === 'showed') stat.show++;
        else if (rawS === 'noshow') stat.noShow++;
        else if (rawS === 'cancelled') stat.cancelled++;
      }
      if (trainingCalendar && app.calendarId === trainingCalendar.id && ownerId === trainerId && (rawS === 'confirmed' || rawS === 'showed')) {
        stat.train++;
      }
    });

    sharedDerivedData.myOpps.forEach(opp => {
      if (opp.status === 'won') {
        const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
        if (dStr) {
          const wonDate = new Date(dStr);
          if (wonDate >= fromDate && wonDate <= toDate) {
            const dayStr = format(wonDate, 'yyyy-MM-dd');
            const stat = dailyMap.get(dayStr);
            if (stat) stat.won++;
          }
        }
      }
      const contactId = opp.contact?.id;
      const p = contactId ? progressMap.get(contactId) : null;
      if (p?.wonBy2Date) {
        const won2Date = new Date(p.wonBy2Date);
        if (won2Date >= fromDate && won2Date <= toDate) {
          const dayStr = format(won2Date, 'yyyy-MM-dd');
          const stat = dailyMap.get(dayStr);
          if (stat) stat.renewUpsale++;
        }
      }
    });

    return Array.from(dailyMap.values()).map(stat => {
      return {
        ...stat,
        wonPerShow: stat.show > 0 ? (stat.won / stat.show) * 100 : 0,
      };
    }).sort((a, b) => a.date.localeCompare(b.date));
  }, [trainerId, branchId, isUnauthorized, date, rawSharedData, sharedDerivedData]);

  // ── fetchExtraData ────────────────────────────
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
      setExtraData(prev => ({
        ...prev,
        [contactId]: {
          note: noteData?.notes?.[0] ? { 
            body: noteData.notes[0].body, 
            date: noteData.notes[0].dateAdded, 
            userId: noteData.notes[0].userId 
          } : undefined,
          task: taskData?.tasks?.[0] ? { 
            title: taskData.tasks[0].title, 
            body: taskData.tasks[0].body ?? '', 
            dueDate: taskData.tasks[0].dueDate,
            dateAdded: taskData.tasks[0].dateAdded || taskData.tasks[0].createdAt
          } : undefined,
          isLoading: false,
        },
      }));
    } catch {
      setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Failed' } }));
    } finally {
      pendingRequests.current.delete(contactId);
    }
  }, [branch]);

  // ── buildStageIdToName ────────────────────────
  const buildStageIdToName = useCallback(async (): Promise<Map<string, string>> => {
    const map = new Map<string, string>();
    if (!branch?.opportunitiesV2ApiKey || !branch?.opportunitiesLocationId) return map;
    try {
      const res = await fetch(
        `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${branch.opportunitiesLocationId.trim()}`,
        { headers: { Authorization: `Bearer ${branch.opportunitiesV2ApiKey.trim()}`, Version: '2021-07-28', Accept: 'application/json' } },
      );
      if (res.ok) {
        const data = await res.json();
        data.pipelines?.forEach((p: any) => p.stages?.forEach((s: any) => map.set(s.id, s.name.trim())));
      }
    } catch {}
    return map;
  }, [branch]);

  // ── Totals for daily table footer ────────────
  const totals = useMemo(() => dailyStats.reduce((acc, day) => {
    acc.totalRevenue += day.totalRevenue;
    acc.commission += day.commission;
    acc.appointments += day.appointments;
    acc.show += day.show;
    acc.won += day.won;
    acc.train += day.train;
    acc.renewUpsale += day.renewUpsale;
    return acc;
  }, { totalRevenue: 0, commission: 0, appointments: 0, show: 0, won: 0, train: 0, renewUpsale: 0 }), [dailyStats]);

  // ── Detail dialog ─────────────────────────────
  const [detailList, setDetailList] = useState<DetailItem[]>([]);
  const [detailPageIndex, setDetailPageIndex] = useState(0);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailTitle, setDetailTitle] = useState('');
  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState(false);
  const [popupType, setPopupType] = useState<'revenue' | 'show' | 'won' | 'train' | 'renewUpsale' | 'appointments' | 'commission' | 'wonPerShow' | null>(null);

  const handleUpdateCampaign = async (contactId: string, newCampaign: string) => {
    if (!firestore || !branchId || !contactId) return;
    try {
      const contactRef = doc(firestore, 'branches', branchId, 'ghl_contacts', contactId);
      const snap = await getDoc(contactRef);
      if (snap.exists()) {
        const attributions = snap.data().attributions || [{}];
        attributions[0].utmCampaign = newCampaign;
        await updateDoc(contactRef, { attributions });
        setDetailList(prev => prev.map(item => item.contactId === contactId ? { ...item, adName: newCampaign } : item));
        toast({ title: 'Updated Successfully' });
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Update Failed', description: e.message });
    }
  };

  const handleKpiClick = (
    type: 'revenue' | 'show' | 'won' | 'train' | 'renewUpsale' | 'appointments' | 'commission' | 'wonPerShow',
    statDate?: string,
  ) => {
    setPopupType(type);
    const titles: Record<string, string> = {
      revenue: 'TOTAL REVENUE (ยอดรายได้รวม)',
      commission: 'COMMISSION (ค่าคอมมิชชั่น)',
      show: 'TOTAL SHOW (ที่มาตามนัด)',
      won: 'TOTAL WON (ปิดการขายรวม)',
      wonPerShow: '% WON/SHOW (อัตราการปิดการขาย)',
      train: 'TRAINING (ชั่วโมงเทรนที่สำเร็จ)',
      renewUpsale: 'RENEW / UPSALE (ต่ออายุ/ขายเพิ่ม)',
      appointments: 'TOTAL APPT (จำนวนนัดหมาย)',
    };
    setDetailTitle(titles[type] || type.toUpperCase());
    if (['revenue', 'show', 'won', 'train', 'renewUpsale', 'appointments'].includes(type)) {
      fetchDetailList(type as any, statDate);
      setIsDetailDialogOpen(true);
    }
  };

  const fetchDetailList = async (
    kpiType: 'revenue' | 'show' | 'won' | 'train' | 'renewUpsale' | 'appointments',
    statDate?: string,
  ) => {
    if (!firestore || !branchId || !branch || isUnauthorized) return;
    setIsDetailLoading(true);
    setDetailList([]);
    setDetailPageIndex(0);

    let fromDate: Date;
    let toDate: Date;

    if (statDate) {
      fromDate = startOfDay(new Date(statDate.replace(/-/g, '/')));
      toDate = endOfDay(new Date(statDate.replace(/-/g, '/')));
    } else {
      fromDate = date?.from ? startOfDay(date.from) : startOfDay(new Date());
      toDate = date?.to ? endOfDay(date.to) : endOfDay(fromDate);
    }

    try {
      const stageIdToName = await buildStageIdToName();
      const progressSnap = await getDocs(collection(firestore, 'customer_progress'));
      const progressMap = new Map(progressSnap.docs.map(d => [d.id, d.data() as CustomerProgress]));

      const branchPath = `branches/${branchId}`;
      // ✅ แก้ไข: ดึง Opportunity ของทั้งสาขามาทั้งหมด (เหมือนในไฟล์ที่ 2) 
      // เพื่อให้สามารถจับคู่ดู Opp Stage ได้แม้ว่า Opp นั้นจะยังอยู่ที่ Telesales
      const oppQuery = collection(firestore, branchPath, 'ghl_opportunities');

      const [contactsSnap, mainInvoicesSnap, whoOpenSnap, oppsSnap, apptsSnap, calendarsSnap, usersSnap] = await Promise.all([
        getDocs(collection(firestore, branchPath, 'ghl_contacts')),
        getDocs(collection(firestore, branchPath, 'ghl_invoices')),
        getDocs(collection(firestore, branchPath, 'who_open_invoices')),
        getDocs(oppQuery),
        getDocs(collection(firestore, branchPath, 'ghl_appointments')),
        getDocs(collection(firestore, branchPath, 'ghl_calendars')),
        getDocs(collection(firestore, branchPath, 'ghl_users')),
      ]);

      const contactsMap = new Map<string, any>();
      contactsSnap.docs.forEach(d => { contactsMap.set(d.id, { id: d.id, ...d.data() }); });

      const usersMap = new Map(usersSnap.docs.map(d => [d.id, (d.data() as GHLUser).name]));
      const usersList = usersSnap.docs.map(d => d.data() as GHLUser);
      const teleStaffIds = new Set(usersList.filter(u => { const job = (u.jobPosition || '').toLowerCase(); return job === 'telesales' || job === 'marketing'; }).map(u => u.id));

      const mainInvoices = mainInvoicesSnap.docs.map(d => d.data() as GHLInvoice);
      const whoOpenInvoices = whoOpenSnap.docs.map(d => d.data() as GHLInvoice);
      const allAppts = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
      const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

      const invoiceTrainerMap = new Map<string, string>();
      whoOpenInvoices.forEach(inv => {
        if (inv.invoiceNumber && inv.assignedTo) {
          invoiceTrainerMap.set(inv.invoiceNumber, inv.assignedTo);
        }
      });

      const contactToLatestOppMap = new Map<string, GhlOpportunity>();
      oppsSnap.docs.forEach(d => {
        const opp = d.data() as GhlOpportunity;
        const cId = opp.contact?.id || (opp as any).contactId;
        if (!cId) return;
        const current = contactToLatestOppMap.get(cId);
        if (!current || new Date(opp.updatedAt || opp.createdAt) > new Date(current.updatedAt || current.createdAt)) {
          contactToLatestOppMap.set(cId, opp);
        }
      });

      const contactToOppId = new Map<string, string>();
      oppsSnap.docs.forEach(d => { const opp = d.data() as GhlOpportunity; if (opp.contact?.id) contactToOppId.set(opp.contact.id, d.id); });

      const contactToAgentMap = new Map<string, string>();
      allAppts
        .filter(app => ttCalendar && app.calendarId === ttCalendar.id)
        .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
        .forEach(app => {
          const cId = app.contactId || app.contact?.id;
          const bookerId = app.createdBy?.userId || app.assignedUserId || app.user?.id || '';
          if (cId && bookerId && teleStaffIds.has(bookerId) && !contactToAgentMap.has(cId)) contactToAgentMap.set(cId, bookerId);
        });

      const safeFormatDate = (dateStr: string | undefined) => {
        if (!dateStr) return '-';
        try { const d = new Date(dateStr); if (isNaN(d.getTime())) return '-'; return format(d, 'dd/MM/yyyy HH:mm'); } catch { return '-'; }
      };
      const getContactName = (contactId: string, fallback: string) => {
        const c = contactsMap.get(contactId);
        return c ? (`${c.firstName || ''} ${c.lastName || ''}`.trim() || fallback) : fallback;
      };
      const getTelesalesName = (contactId: string, oppAssignedTo?: string) => {
        const teleId = contactToAgentMap.get(contactId) || (oppAssignedTo && teleStaffIds.has(oppAssignedTo) ? oppAssignedTo : null);
        return teleId ? (usersMap.get(teleId) || '-') : '-';
      };
      const resolveStageName = (opp: GhlOpportunity | undefined): string => {
        if (!opp) return '-';
        const stageId = (opp as any).pipelineStageId;
        if (stageId && stageIdToName.has(stageId)) return stageIdToName.get(stageId)!;
        return (opp as any).pipelineStageName || '-';
      };
      const getFromProgress = (cId: string | undefined) => {
        const p = cId ? progressMap.get(cId) : null;
        return {
          wonBy1Value: p?.wonBy || '-',
          wonBy1Date: safeFormatDate(p?.wonByDate),
          wonBy2Value: p?.wonBy2 || '-',
          wonBy2Date: safeFormatDate(p?.wonBy2Date),
          startDate: p?.membershipStartDate ? (() => { try { return format(new Date(p.membershipStartDate), 'dd/MM/yyyy'); } catch { return p.membershipStartDate; } })() : '-',
          endDate: p?.membershipEndDate ? (() => { try { return format(new Date(p.membershipEndDate), 'dd/MM/yyyy'); } catch { return p.membershipEndDate; } })() : '-',
          statusProgress: p?.progress || '-',
          packageName: p?.course || '-',
          purchasedCount: p?.purchased,
          attendedCount: (p as any)?.attended,
          remainingCount: (p as any)?.remaining,
        };
      };

      let allDetails: DetailItem[] = [];

      if (kpiType === 'revenue') {
        allDetails = mainInvoices.filter(inv => {
          const s = (inv.status || '').toLowerCase();
          const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
          const finalTrainerId = mappedTrainerId || inv.assignedTo || 'unassigned';

          return finalTrainerId === trainerId && (s === 'paid' || s === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate;
        }).map(inv => {
          const contactId = inv.contactDetails?.id || (inv as any).contactId || '';
          const opp = contactToLatestOppMap.get(contactId);
          const mappedTrainerId = inv.invoiceNumber ? invoiceTrainerMap.get(inv.invoiceNumber) : undefined;
          const itemTid = mappedTrainerId || inv.assignedTo || '';

          return { 
            id: contactToOppId.get(contactId) || inv.id || Math.random().toString(), 
            contact: getContactName(contactId, inv.contactDetails?.name || (inv as any).contactName || (inv as any).name || 'N/A'), 
            contactId, 
            branchId: branchId!, 
            branch: branch.name, 
            trainer: usersMap.get(itemTid) || 'Unassigned', 
            telesalesName: getTelesalesName(contactId, opp?.assignedTo), 
            amount: parseMoney(inv.amount || inv.total), 
            dateTime: inv.createdAt || '-',
            invoiceNumber: inv.invoiceNumber || 'N/A',
            ...getFromProgress(contactId) 
          };
        });

      } else if (kpiType === 'show' && ttCalendar) {
        allDetails = allAppts.filter(app => {
          const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
          const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
          return ownerId === trainerId && app.calendarId === ttCalendar.id && (s === 'confirmed' || s === 'showed') && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
        }).map(app => {
          const contactId = app.contactId || app.contact?.id || '';
          const opp = contactToLatestOppMap.get(contactId);
          const contact = contactsMap.get(contactId);
          return { id: contactToOppId.get(contactId) || app.id, contact: getContactName(contactId, app.contact?.name || 'Unknown'), contactId, branchId: branchId!, branch: branch.name, trainer: usersMap.get(app.assignedUserId || app.user?.id || app.createdBy?.userId || '') || 'Unassigned', telesalesName: getTelesalesName(contactId, opp?.assignedTo), adName: contact?.attributions?.[0]?.utmCampaign || '', stageName: resolveStageName(opp), dateAddedAppt: contact?.dateAdded ? (() => { try { return format(new Date(contact.dateAdded), 'dd/MM/yyyy'); } catch { return '-'; } })() : '-', dateTime: app.startTime,appStatus: app.appointmentStatus || app.status || '-', ...getFromProgress(contactId) };
        });

      } else if (kpiType === 'appointments' && ttCalendar) {
        allDetails = allAppts.filter(app => {
          const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
          return ownerId === trainerId && app.calendarId === ttCalendar.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
        }).map(app => {
          const contactId = app.contactId || app.contact?.id || '';
          const opp = contactToLatestOppMap.get(contactId);
          const contact = contactsMap.get(contactId);
          return { id: contactToOppId.get(contactId) || app.id, contact: getContactName(contactId, app.contact?.name || 'Unknown'), contactId, branchId: branchId!, branch: branch.name, trainer: usersMap.get(app.assignedUserId || app.user?.id || app.createdBy?.userId || '') || 'Unassigned', telesalesName: getTelesalesName(contactId, opp?.assignedTo), adName: contact?.attributions?.[0]?.utmCampaign || '', stageName: resolveStageName(opp), dateAddedAppt: contact?.dateAdded ? (() => { try { return format(new Date(contact.dateAdded), 'dd/MM/yyyy'); } catch { return '-'; } })() : '-', dateTime: app.startTime,appStatus: app.appointmentStatus || app.status || '-', ...getFromProgress(contactId) };
        });

      } else if (kpiType === 'train' && trainingCalendar) {
        allDetails = allAppts.filter(app => {
          const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId || 'unassigned';
          if (ownerId !== trainerId || app.calendarId !== trainingCalendar.id || !app.startTime) return false;
          const aDate = new Date(app.startTime);
          if (aDate < fromDate || aDate > toDate) return false;
          const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
          return s === 'confirmed' || s === 'showed';
        }).map(app => {
          const contactId = app.contactId || app.contact?.id || '';
          const opp = contactToLatestOppMap.get(contactId);
          const contact = contactsMap.get(contactId);
          return { id: contactToOppId.get(contactId) || app.id, contact: getContactName(contactId, app.contact?.name || 'Unknown'), contactId, branchId: branchId!, branch: branch.name, trainer: usersMap.get(app.assignedUserId || app.user?.id || app.createdBy?.userId || '') || 'Unassigned', telesalesName: getTelesalesName(contactId, opp?.assignedTo), dateAddedAppt: contact?.dateAdded ? (() => { try { return format(new Date(contact.dateAdded), 'dd/MM/yyyy'); } catch { return '-'; } })() : '-', dateTime: app.startTime, ...getFromProgress(contactId) };
        });

      } else if (kpiType === 'won') {
        allDetails = Array.from(contactToLatestOppMap.values()).filter(opp => {
          const ownerId = opp.assignedTo || 'unassigned';
          if (ownerId !== trainerId || opp.status !== 'won') return false;
          const dStr = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
          if (!dStr) return false;
          return new Date(dStr) >= fromDate && new Date(dStr) <= toDate;
        }).map(opp => {
          const contactId = opp.contact?.id || '';
          const inv = mainInvoices.find(i => { 
            const s = (i.status || '').toLowerCase(); 
            const cId = i.contactDetails?.id || (i as any).contactId;
            return cId === contactId && (s === 'paid' || s === 'partially_paid'); 
          });
          return { 
            id: opp.id, 
            contact: getContactName(contactId, opp.contact?.name || 'Unknown'), 
            contactId, 
            branchId: branchId!, 
            branch: branch.name, 
            trainer: usersLookupMap.get(opp.assignedTo || '') || 'Unassigned', 
            telesalesName: getTelesalesName(contactId, opp.assignedTo), 
            amount: parseMoney(inv?.amount ?? inv?.total ?? opp.monetaryValue), 
            dateTime: opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt || '', 
            ...getFromProgress(contactId) 
          };
        });

      } else if (kpiType === 'renewUpsale') {
        allDetails = Array.from(contactToLatestOppMap.values()).filter(opp => {
          const ownerId = opp.assignedTo || 'unassigned';
          const cId = opp.contact?.id;
          const p = cId ? progressMap.get(cId) : null;
          if (ownerId !== trainerId || !p?.wonBy2Date) return false;
          return new Date(p.wonBy2Date) >= fromDate && new Date(p.wonBy2Date) <= toDate;
        }).map(opp => {
          const contactId = opp.contact?.id || '';
          return { id: opp.id, contact: getContactName(contactId, opp.contact?.name || 'Unknown'), contactId, branchId: branchId!, branch: branch.name, trainer: usersLookupMap.get(opp.assignedTo || '') || 'Unassigned', telesalesName: getTelesalesName(contactId, opp.assignedTo), dateTime: progressMap.get(contactId)?.wonBy2Date || '', ...getFromProgress(contactId) };
        });
      }

      setDetailList(allDetails.sort((a, b) => {
        const dateA = a.dateTime ? new Date(a.dateTime).getTime() : 0;
        const dateB = b.dateTime ? new Date(b.dateTime).getTime() : 0;
        return dateB - dateA;
      }));
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsDetailLoading(false);
    }
  };

  const paginatedDetailList = useMemo(() => detailList.slice(detailPageIndex * DETAIL_PAGE_SIZE, (detailPageIndex + 1) * DETAIL_PAGE_SIZE), [detailList, detailPageIndex]);
  const detailPageCount = Math.ceil(detailList.length / DETAIL_PAGE_SIZE) || 1;

  useEffect(() => {
    if (isDetailDialogOpen && paginatedDetailList.length > 0) {
      paginatedDetailList.forEach(item => {
        if (item.contactId && !extraData[item.contactId]) fetchExtraData(item.contactId);
      });
    }
  }, [isDetailDialogOpen, detailPageIndex, detailList, fetchExtraData]);

  const isLoadingData = isProfileLoading || isRolesLoading || isBranchLoading || isLoadingTrainer || isSharedDataLoading;

  // ─────────────────────────────────────────────
  // TH helper
  // ─────────────────────────────────────────────
  const TH = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <th className={cn('py-6 px-4 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky top-0 z-20 shadow-[0_1px_0_0_#e2e8f0]', className)}>
      {children}
    </th>
  );

  // ─────────────────────────────────────────────
  // ContactCell
  // ─────────────────────────────────────────────
  const ContactCell = ({ item }: { item: DetailItem }) => (
    <div className="flex items-center gap-3">
      <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 flex-shrink-0">
        <User size={16} />
      </div>
      <div className="flex flex-col text-left">
        <Link href={`/member-progress/${item.id}?branchId=${item.branchId}`} className="text-sm font-bold text-blue-600 hover:underline whitespace-nowrap">{item.contact}</Link>
        <span className="text-[10px] font-mono text-slate-400">ID: {item.contactId || '-'}</span>
      </div>
    </div>
  );

  // ─────────────────────────────────────────────
  // NoteTaskCells
  // ─────────────────────────────────────────────
  const NoteTaskCells = ({ contactId }: { contactId: string }) => {
    const data = extraData[contactId];
    return (
      <>
        <td className="py-5 px-4 text-left max-w-[220px]">
          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <NoteCell body={data?.note?.body} date={data?.note?.date} />}
        </td>
        <td className="py-5 px-4 text-left max-w-[180px]">
          {data?.isLoading ? <Loader2 className="h-3 w-3 animate-spin text-primary" /> : <TaskCell title={data?.task?.title} dueDate={data?.task?.dueDate} dateAdded={data?.task?.dateAdded} body={data?.task?.body} />}
        </td>
      </>
    );
  };

  // ─────────────────────────────────────────────
  // renderGrowthTable (Growth > Performance)
  // ─────────────────────────────────────────────
  const renderGrowthTable = () => {
    // ดึงเวลาปัจจุบันเพื่อคำนวณเดือนที่จบไปแล้ว
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1; // 1-12

    return (
      <div className="animate-in fade-in slide-in-from-top-4 duration-500">
        <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm bg-white">
          <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 uppercase text-left">KPI รายเดือน</h2>
            </div>
            <div className="flex items-center gap-3">
              <Select value={String(growthTableYear)} onValueChange={v => setGrowthTableYear(Number(v))}>
                <SelectTrigger className="w-[110px] h-10 rounded-xl bg-white border-slate-200 text-sm font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {availableYears.map(y => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <table className="w-full border-collapse text-sm text-left" style={{ minWidth: 900 }}>
            <thead>
              <tr className="text-left border-b border-slate-200">
                <th className="text-left px-6 py-3 font-bold text-slate-700 bg-slate-50 border-r border-slate-200 whitespace-nowrap" style={{ minWidth: 160 }}>
                  KPI / เดือน
                </th>
                {Array.from({ length: 12 }, (_, i) => (
                  <th key={i + 1} className="text-center px-3 py-3 font-bold text-slate-700 bg-slate-50 border-r border-slate-200 last:border-r-0" style={{ minWidth: 60 }}>
                    {i + 1}
                  </th>
                ))}
              </tr>
            </thead>
            {/* 👇 อัปเดต tbody สำหรับแสดงเกณฑ์ต่างๆ และรูปแบบตัวเลข */}
            <tbody>
              {kpiRows.map(row => (
                <tr key={row.key} className="text-left border-b border-slate-200 last:border-b-0 hover:bg-slate-50/40 transition-colors">
                  <td className="px-6 py-5 border-r border-slate-200 bg-slate-50 align-top">
                    <span className="font-bold text-slate-800 block text-[13px] mb-1.5">{row.label}</span>
                    
                    {/* 📌 ส่วนแสดงเกณฑ์สี (Legend) */}
                    {row.criteria && (
                      <div className="flex flex-wrap items-center gap-3">
                        {row.criteria.map((c, i) => (
                          <div key={i} className="flex items-center gap-1.5 mt-0.5">
                            <div 
                              className="w-2.5 h-2.5 rounded-full shadow-sm" 
                              style={{ backgroundColor: c.color }} 
                            />
                            <span className="text-[11px] font-bold text-slate-500">
                              {c.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  {Array.from({ length: 12 }, (_, i) => {
                    const m = i + 1;
                    // Revenue ให้แสดงเสมอ ส่วนอันอื่นต้องรอจบเดือนก่อน
                    const isCompleted = growthTableYear < currentYear || (growthTableYear === currentYear && m < currentMonth);
                    let val = monthlyKpiData[row.key]?.[m];

                    if (!isCompleted && row.key !== 'revenue') {
                      val = null;
                    }

                    let displayVal: React.ReactNode = <span className="text-slate-200">—</span>;

                    if (val !== null && val !== undefined) {
                      let color = '#334155'; // สีเริ่มต้น (slate-700)
                      if (row.key === 'revenue') {
                        color = val >= 1000000 ? '#10b981' : '#ef4444';
                        displayVal = <span className="font-bold text-[14px]" style={{ color }}>{(val / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>;
                      } else if (row.format === 'percent') {
                        if (row.criteria) {
                          color = val > 50 ? '#10b981' : '#ef4444';
                        }
                        displayVal = <span className="font-bold text-[14px]" style={{ color }}>{val}%</span>;
                      } else {
                        displayVal = <span className="font-bold text-[14px]" style={{ color }}>{val.toLocaleString('en-US')}</span>;
                      }
                    }

                    return (
                      <td key={m} className="text-center px-3 py-5 border-r border-slate-200 last:border-r-0 align-middle" style={{ height: 64 }}>
                        {displayVal}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // ─────────────────────────────────────────────
  // renderDailyTable
  // ─────────────────────────────────────────────
  const renderDailyTable = () => (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-auto max-h-[calc(100vh-140px)] relative custom-scrollbar mt-8 animate-in fade-in duration-500">
      <table className="w-full text-sm border-collapse text-left relative">
        <thead className="sticky top-0 z-40 shadow-sm ring-1 ring-slate-100 bg-white">
          <tr className="border-b border-slate-100 text-left bg-white">
            <th className="py-4 px-4 text-left text-[11px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 whitespace-nowrap sticky top-0 left-0 z-40 shadow-[1px_1px_0_0_#f1f5f9]">DATE</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-purple-50 whitespace-nowrap sticky top-0 z-30">Revenue</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50 whitespace-nowrap sticky top-0 z-30">APPT</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-orange-50 whitespace-nowrap sticky top-0 z-30">SHOW</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-green-50 whitespace-nowrap sticky top-0 z-30">WON</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-green-50 whitespace-nowrap sticky top-0 z-30">% WON/SHOW</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-gray-50 whitespace-nowrap sticky top-0 z-30">RENEW&UPSALE</th>
            <th className="py-4 px-4 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest bg-blue-50 whitespace-nowrap sticky top-0 z-30">TRAINING</th>
          </tr>
        </thead>
        <tbody>
          {dailyStats.length === 0 ? (
            <tr><td colSpan={8} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No activity found for this period</td></tr>
          ) : (
            dailyStats.map((item, idx) => {
              const wonShowPct = item.show > 0 ? (item.won / item.show) * 100 : 0;
              const wonShowColor = wonShowPct > 50 ? 'text-emerald-600' : 'text-rose-500';
              return (
                <tr key={`${item.date}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
                  <td className="py-5 px-4 sticky left-0 z-20 bg-white font-bold text-blue-600 whitespace-nowrap shadow-[1px_0_0_0_#f1f5f9]">{format(new Date(item.date.replace(/-/g, '/')), 'dd MMM yyyy')}</td>
                  <td className="py-5 px-4 text-center bg-purple-50/10">
                    <button onClick={() => handleKpiClick('revenue', item.date)} className={cn('font-black whitespace-nowrap hover:underline cursor-pointer outline-none', item.totalRevenue > 0 ? 'text-blue-600' : 'text-slate-400')}>{formatBaht(item.totalRevenue)}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <button onClick={() => handleKpiClick('appointments', item.date)} className={cn('font-bold hover:underline cursor-pointer outline-none', item.appointments > 0 ? 'text-slate-700' : 'text-slate-400')}>{item.appointments}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-orange-50/20">
                    <button onClick={() => handleKpiClick('show', item.date)} className={cn('font-bold hover:underline cursor-pointer outline-none', item.show > 0 ? 'text-slate-700' : 'text-slate-400')}>{item.show}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-red-50/10">
                    <button onClick={() => handleKpiClick('won', item.date)} className={cn('font-bold hover:underline cursor-pointer outline-none', item.won > 0 ? 'text-emerald-600' : 'text-slate-400')}>{item.won}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-green-50/10">
                    <span className={cn('font-bold whitespace-nowrap', wonShowColor)}>
                      {item.show > 0 ? `${item.won}/${item.show} ${wonShowPct.toFixed(1)}%` : `${item.won}/0 0.0%`}
                    </span>
                  </td>
                  <td className="py-5 px-4 text-center bg-green-50/20">
                    <button onClick={() => handleKpiClick('renewUpsale', item.date)} className={cn('font-bold hover:underline cursor-pointer outline-none', item.renewUpsale > 0 ? 'text-slate-700' : 'text-slate-400')}>{item.renewUpsale}</button>
                  </td>
                  <td className="py-5 px-4 text-center bg-blue-50/20">
                    <button onClick={() => handleKpiClick('train', item.date)} className={cn('font-bold hover:underline cursor-pointer outline-none', item.train > 0 ? 'text-sky-600' : 'text-slate-400')}>{item.train}</button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
        {dailyStats.length > 0 && (
          <tfoot className="sticky bottom-0 z-40 shadow-[0_-1px_3px_rgba(0,0,0,0.05)] ring-1 ring-slate-200 bg-slate-50">
            <tr className="font-black text-left">
              <td className="py-5 px-4 text-xs font-black text-slate-500 uppercase tracking-widest sticky left-0 bottom-0 z-50 bg-slate-50 shadow-[1px_0_0_0_#e2e8f0]">TOTAL</td>
              <td className="py-5 px-4 text-center bg-purple-50 whitespace-nowrap">
                <button onClick={() => handleKpiClick('revenue')} className="text-blue-600 text-base font-black hover:underline cursor-pointer outline-none">{formatBaht(totals.totalRevenue)}</button>
              </td>
              <td className="py-5 px-4 text-center bg-orange-50">
                <button onClick={() => handleKpiClick('appointments')} className="text-slate-700 font-bold text-base hover:underline cursor-pointer outline-none">{totals.appointments.toLocaleString()}</button>
              </td>
              <td className="py-5 px-4 text-center bg-orange-50">
                <button onClick={() => handleKpiClick('show')} className="text-slate-700 font-bold text-base hover:underline cursor-pointer outline-none">{totals.show.toLocaleString()}</button>
              </td>
              <td className="py-5 px-4 text-center bg-green-50">
                <button onClick={() => handleKpiClick('won')} className="text-emerald-600 font-bold text-base hover:underline cursor-pointer outline-none">{totals.won.toLocaleString()}</button>
              </td>
              <td className={cn('py-5 px-4 text-center font-bold whitespace-nowrap bg-green-50', totals.show > 0 && (totals.won / totals.show) * 100 > 50 ? 'text-emerald-600' : 'text-rose-500')}>
                {totals.show > 0 ? `${totals.won}/${totals.show} ${((totals.won / totals.show) * 100).toFixed(1)}%` : `${totals.won}/0 0.0%`}
              </td>
              <td className="py-5 px-4 text-center bg-green-50">
                <button onClick={() => handleKpiClick('renewUpsale')} className="text-slate-700 font-bold text-base hover:underline cursor-pointer outline-none">{totals.renewUpsale.toLocaleString()}</button>
              </td>
              <td className="py-5 px-4 text-center bg-blue-50">
                <button onClick={() => handleKpiClick('train')} className="text-sky-600 font-bold text-base hover:underline cursor-pointer outline-none">{totals.train.toLocaleString()}</button>
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );

  // ─────────────────────────────────────────────
  // renderDetailTable
  // ─────────────────────────────────────────────
  const renderDetailTable = () => {
    if (isDetailLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <Loader2 className="h-12 w-12 animate-spin text-orange-500" />
          <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Loading Details...</p>
        </div>
      );
    }

    if (popupType === 'revenue') return (
      <table className="w-full text-sm border-collapse text-left relative">
        <thead>
          <tr className="border-b border-slate-200">
            <TH className="pl-10">Contact</TH>
            <TH>Branch</TH>
            <TH className="text-right">Amount</TH>
            <TH className="text-center">Date Add(Paid)</TH>
            <TH>Name (Telesales)</TH>
            <TH>Name (PT)</TH>
            <TH className="min-w-[220px]">Note</TH>
            <TH className="min-w-[180px] pr-10">Task</TH>
            <TH className="text-center pr-10">Invoice #</TH>
          </tr>
        </thead>
        <tbody>
          {paginatedDetailList.length === 0 ? (
            <tr><td colSpan={9} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
          ) : paginatedDetailList.map((item, idx) => (
            <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
              <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
              <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
              <td className="py-5 px-4 text-right font-black text-blue-600 whitespace-nowrap">{formatBaht(item.amount ?? 0)}</td>
              <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName || '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.trainer}</td>
              <NoteTaskCells contactId={item.contactId} />
              <td className="py-5 px-4 text-center font-mono text-[11px] text-slate-400 pr-10">{item.invoiceNumber}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );

    if (popupType === 'appointments') return (
      <table className="w-full text-sm border-collapse text-left relative">
        <thead>
          <tr className="border-b border-slate-200">
            <TH className="pl-10">Contact</TH>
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
              <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
              <td className="py-5 px-4"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={handleUpdateCampaign} /></td>
              <td className="py-5 px-4 text-center font-mono text-[11px] text-slate-500">{item.dateAddedAppt || '-'}</td>
              <td className="py-5 px-4"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName || '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.trainer}</td>
              <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
              <NoteTaskCells contactId={item.contactId} />
              <td className="py-5 px-4 pr-10 text-center">
                <Badge variant="outline" className={cn(
                  "uppercase text-[10px] font-bold whitespace-nowrap",
                  item.appStatus?.toLowerCase() === 'showed' && "bg-emerald-50 text-emerald-600 border-emerald-200",
                  item.appStatus?.toLowerCase() === 'confirmed' && "bg-blue-50 text-blue-600 border-blue-200",
                  item.appStatus?.toLowerCase() === 'cancelled' && "bg-rose-50 text-rose-600 border-rose-200",
                  item.appStatus?.toLowerCase() === 'noshow' && "bg-slate-100 text-slate-500 border-slate-200"
                )}>
                  {item.appStatus || '-'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );

    if (popupType === 'show') return (
      <table className="w-full text-sm border-collapse text-left relative">
        <thead>
          <tr className="border-b border-slate-200">
            <TH className="pl-10">Contact</TH>
            <TH>Branch</TH>
            <TH className="min-w-[200px]">AD (Campaign)</TH>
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
            <tr><td colSpan={10} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
          ) : paginatedDetailList.map((item, idx) => (
            <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
              <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
              <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
              <td className="py-5 px-4"><ADCell contactId={item.contactId} adName={item.adName} onUpdate={handleUpdateCampaign} /></td>
              <td className="py-5 px-4"><Badge variant="outline" className="text-[10px] font-semibold text-violet-600 border-violet-200 bg-violet-50 whitespace-nowrap">{item.stageName || '-'}</Badge></td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName || '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.trainer}</td>
              <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
              <NoteTaskCells contactId={item.contactId} />
              <td className="py-5 px-4 pr-10 text-center">
                <Badge variant="outline" className={cn(
                  "uppercase text-[10px] font-bold whitespace-nowrap",
                  item.appStatus?.toLowerCase() === 'showed' && "bg-emerald-50 text-emerald-600 border-emerald-200",
                  item.appStatus?.toLowerCase() === 'confirmed' && "bg-blue-50 text-blue-600 border-blue-200",
                  item.appStatus?.toLowerCase() === 'cancelled' && "bg-rose-50 text-rose-600 border-rose-200",
                  item.appStatus?.toLowerCase() === 'noshow' && "bg-slate-100 text-slate-500 border-slate-200"
                )}>
                  {item.appStatus || '-'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );

    if (popupType === 'won') return (
      <table className="w-full text-sm border-collapse text-left relative">
        <thead>
          <tr className="border-b border-slate-200">
            <TH className="pl-10">Contact</TH>
            <TH>Branch</TH>
            <TH className="min-w-[160px]">Package</TH>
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
              <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
              <td className="py-5 px-4 text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</td>
              <td className="py-5 px-4 text-right font-black text-emerald-600 whitespace-nowrap">{formatBaht(item.amount ?? 0)}</td>
              <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy') : '-'}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-700 whitespace-nowrap">{item.endDate}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName || '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.trainer}</td>
              <NoteTaskCells contactId={item.contactId} />
              <td className="py-5 px-4 pr-10 text-center">
                <Badge variant={item.statusProgress === 'good' ? 'default' : item.statusProgress === 'bad' ? 'destructive' : 'outline'} className={cn(item.statusProgress === 'good' && 'bg-green-100 text-green-800', 'uppercase text-[10px]')}>
                  {item.statusProgress || '-'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );

    if (popupType === 'renewUpsale') return (
      <table className="w-full text-sm border-collapse text-left relative">
        <thead>
          <tr className="border-b border-slate-200">
            <TH className="pl-10">Contact</TH>
            <TH>Branch</TH>
            <TH className="min-w-[160px]">Package</TH>
            <TH className="text-center">Purchased</TH>
            <TH>Won By 2</TH>
            <TH>Date Won By 2</TH>
            <TH className="text-center">End Date</TH>
            <TH>Name (Telesales)</TH>
            <TH>Name (PT)</TH>
            <TH className="min-w-[220px]">Note</TH>
            <TH className="min-w-[180px] pr-10">Task</TH>
          </tr>
        </thead>
        <tbody>
          {paginatedDetailList.length === 0 ? (
            <tr><td colSpan={11} className="h-40 text-center text-slate-300 font-black uppercase tracking-widest text-xs">No data found</td></tr>
          ) : paginatedDetailList.map((item, idx) => (
            <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50/40 transition-all border-b border-slate-50 last:border-none text-[13px] align-top bg-white">
              <td className="py-5 px-4 pl-10"><ContactCell item={item} /></td>
              <td className="py-5 px-4 font-medium text-slate-600 uppercase text-[11px]">{item.branch}</td>
              <td className="py-5 px-4 text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</td>
              <td className="py-5 px-4 font-medium text-slate-700 capitalize">{item.wonBy2Value}</td>
              <td className="py-5 px-4 font-medium text-slate-700 whitespace-nowrap">{item.wonBy2Date}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-700 whitespace-nowrap">{item.endDate}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName || '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.trainer}</td>
              <NoteTaskCells contactId={item.contactId} />
            </tr>
          ))}
        </tbody>
      </table>
    );

    if (popupType === 'train') return (
      <table className="w-full text-sm border-collapse text-left relative">
        <thead>
          <tr className="border-b border-slate-200">
            <TH className="pl-10">Contact</TH>
            <TH className="min-w-[160px]">Package</TH>
            <TH className="text-center">Purchased</TH>
            <TH className="text-center">Attended</TH>
            <TH className="text-center">Remaining</TH>
            <TH>Date & Time</TH>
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
              <td className="py-5 px-4 text-[12px] font-semibold text-slate-700">{item.packageName || '-'}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-900">{item.purchasedCount ?? '-'}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-900">{item.attendedCount ?? '-'}</td>
              <td className="py-5 px-4 text-center font-bold text-slate-900">{item.remainingCount ?? '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 whitespace-nowrap">{item.dateTime ? format(new Date(item.dateTime), 'dd/MM/yyyy HH:mm') : '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.telesalesName || '-'}</td>
              <td className="py-5 px-4 font-bold text-slate-700 uppercase text-xs">{item.trainer}</td>
              <NoteTaskCells contactId={item.contactId} />
              <td className="py-5 px-4 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{item.endDate || '-'}</td>
              <td className="py-5 px-4 pr-10 text-center">
                <Badge variant={item.statusProgress === 'good' ? 'default' : item.statusProgress === 'bad' ? 'destructive' : 'outline'} className={cn(item.statusProgress === 'good' && 'bg-green-100 text-green-800', 'uppercase text-[10px]')}>
                  {item.statusProgress || '-'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );

    return null;
  };

  // ─────────────────────────────────────────────
  // Main return
  // ─────────────────────────────────────────────
  return (
    <div className="p-4 sm:p-8 space-y-8 bg-[#F8FAFC] min-h-screen text-slate-900 font-body">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" onClick={() => router.back()} className="rounded-full h-10 w-10 border-slate-200 bg-white shadow-sm">
            <ArrowLeft size={18} />
          </Button>
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tight uppercase">
              {trainer?.name || 'Loading...'} ({branch?.name || 'Loading...'})
            </h1>
            <p className="text-slate-400 font-medium mt-1">Daily performance breakdown for this trainer.</p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Mode toggle pill */}
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center">
            <button
              onClick={() => setViewMode('daily')}
              className={cn('px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest', viewMode === 'daily' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600')}
            >DAILY</button>
            
            <button
              onClick={() => setViewMode('growth-table')}
              className={cn('px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest', viewMode === 'growth-table' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600')}
            >PERFORMANCE</button>
          </div>

          {viewMode === 'daily' && (
            <div className="z-50 animate-in fade-in slide-in-from-right-2">
              <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            </div>
          )}
        </div>
      </div>

      {isLoadingData ? (
        <div className="h-60 flex items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>
      ) : (
        <div className="animate-in fade-in-50 duration-500">
          {viewMode === 'daily' && renderDailyTable()}
          {viewMode === 'growth-table' && renderGrowthTable()}
        </div>
      )}

      {/* Employee Expenses Dialog — uses overviewTotals */}
      <EmployeeExpensesDialog
        open={isExpensesDialogOpen}
        onClose={() => setIsExpensesDialogOpen(false)}
        trainerName={trainer?.name || 'PT'}
        totalRevenue={overviewTotals.totalRevenue}
        totalWon={overviewTotals.won}
        totalShow={overviewTotals.show}
        totalTrain={overviewTotals.train}
      />

      {/* Detail Dialog */}
      <Dialog open={isDetailDialogOpen} onOpenChange={setIsDetailDialogOpen}>
        <DialogContent className="max-w-[98vw] w-[98vw] xl:max-w-[1600px] 2xl:max-w-[1800px] h-[90vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white">
          <DialogHeader className="p-10 pb-6 bg-white relative text-left border-b">
            <div className="flex items-center gap-4">
              <Button variant="ghost" size="icon" onClick={() => setIsDetailDialogOpen(false)} className="h-10 w-10 rounded-full hover:bg-slate-100"><ArrowLeft size={20} /></Button>
              <div>
                <DialogTitle className="text-2xl font-black tracking-tight uppercase text-slate-900">{detailTitle} — DETAILS</DialogTitle>
                <DialogDescription className="text-slate-400 font-bold text-sm uppercase tracking-widest">TRAINER: {trainer?.name || 'N/A'}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="px-10 pb-10 flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="overflow-auto custom-scrollbar mt-6 min-h-0 flex-1 relative border border-slate-50 rounded-[2rem]">
              {renderDetailTable()}
            </div>
            {!isDetailLoading && detailList.length > 0 && (
              <div className="flex items-center justify-between mt-8">
                <span className="text-xs font-black text-slate-400 uppercase tracking-widest">{detailList.length} records found</span>
                {detailList.length > DETAIL_PAGE_SIZE && (
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400" onClick={() => setDetailPageIndex(prev => Math.max(0, prev - 1))} disabled={detailPageIndex === 0}><ChevronLeft size={20} /></Button>
                    <span className="text-xs font-bold text-slate-400 px-4">Page {detailPageIndex + 1} / {detailPageCount}</span>
                    <Button variant="outline" size="icon" className="rounded-xl h-10 w-10 border-slate-100 text-slate-400" onClick={() => setDetailPageIndex(prev => Math.min(detailPageCount - 1, prev + 1))} disabled={detailPageIndex >= detailPageCount - 1}><ChevronRight size={20} /></Button>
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