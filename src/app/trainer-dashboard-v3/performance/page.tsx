'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { useDoc, useUser as useUserHook, useFirestore, useMemoFirebase } from '@/firebase';
import { doc, collection, getDocs } from 'firebase/firestore';
import { LayoutDashboard, Users, TrendingUp, Loader2, Calendar as CalendarIcon, ChevronDown, LayoutGrid, Table as TableIcon } from 'lucide-react';
import Link from 'next/link';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLInvoice } from '@/lib/types';
import { startOfMonth, endOfMonth } from 'date-fns';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

// เพิ่ม Criteria สำหรับโชว์เกณฑ์จุดสี
const KPI_ROWS = [
  { 
    key: 'revenue',       
    label: 'Revenue',
    criteria: [
      { color: '#10b981', label: '≥ 1,000K' },
      { color: '#ef4444', label: '< 1,000K' }
    ]
  },
  { key: 'training',      label: 'Training' }, // 👈 เพิ่ม Training ตรงนี้
  { 
    key: 'wonShow',       
    label: '%Won/Show',
    criteria: [
      { color: '#10b981', label: '> 50%' },
      { color: '#ef4444', label: '≤ 50%' }
    ]
  },
  { 
    key: 'showAppt',      
    label: '%Show/Appt',
    criteria: [
      { color: '#10b981', label: '> 50%' },
      { color: '#ef4444', label: '≤ 50%' }
    ]
  },
  { key: 'renewupsale',         label: '%Renew & Upsale' },
  { key: 'lost',          label: '%Lost' },
  { key: 'memberProgress',label: '%Member Progress' },
];

type CellData   = { value: string; numValue: number; status: 'red' | 'yellow' | 'green' | null };
type MonthlyData = Record<string, Record<number, CellData>>;

const parseMoney = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const result  = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
};

export default function TrainerDashboardPerformancePage() {
  const { user }    = useUserHook();
  const firestore   = useFirestore();
  const searchParams = useSearchParams();
  const branchId    = searchParams.get('branchId');

  const [isLoading,   setIsLoading]   = useState(true);
  const [monthlyData, setMonthlyData] = useState<MonthlyData>({});
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  
  const [availableYears, setAvailableYears] = useState<string[]>([new Date().getFullYear().toString()]);

  const branchQuery = useMemoFirebase(
    () => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null,
    [firestore, branchId]
  );
  const { data: branch } = useDoc<Branch>(branchQuery);

  const queryParams = searchParams.toString();

  const fetchAndCalculate = useCallback(async () => {
    if (!firestore || !branchId) return;
    setIsLoading(true);
    try {
      const yearInt   = parseInt(selectedYear);
      const branchPath = `branches/${branchId}`;

      const [oppsSnap, apptsSnap, calendarsSnap, invoicesSnap] = await Promise.all([
        getDocs(collection(firestore, branchPath, 'ghl_opportunities')),
        getDocs(collection(firestore, branchPath, 'ghl_appointments')),
        getDocs(collection(firestore, branchPath, 'ghl_calendars')),
        getDocs(collection(firestore, branchPath, 'who_open_invoices')),
      ]);

      const opps      = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
      const appts     = apptsSnap.docs.map(d => d.data() as GHLAppointment);
      const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
      const invoices  = invoicesSnap.docs.map(d => d.data() as GHLInvoice);

      const allDateStrings = [
        ...opps.map(o => o.createdAt || o.updatedAt || o.lastStatusChangeAt),
        ...appts.map(a => a.startTime || a.createdAt),
        ...invoices.map(i => i.createdAt)
      ].filter(Boolean);

      const uniqueYears = new Set<string>();
      allDateStrings.forEach(dateStr => {
        const year = new Date(dateStr as string).getFullYear();
        if (!isNaN(year) && year > 2000) {
          uniqueYears.add(year.toString());
        }
      });
      
      uniqueYears.add(selectedYear);
      uniqueYears.add(new Date().getFullYear().toString());

      const sortedYears = Array.from(uniqueYears).sort((a, b) => parseInt(a) - parseInt(b));
      setAvailableYears(sortedYears);

      const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
      // 👇 เพิ่มตัวแปรสำหรับปฏิทิน Training
      const trainingCalendar = calendars.find(c => c.name?.trim().toLowerCase() === 'regular training');

      const contactToLatestOppMap = new Map<string, GhlOpportunity>();
      opps.forEach(opp => {
        const cId     = opp.contact?.id || (opp as any).contactId;
        if (!cId) return;
        const current = contactToLatestOppMap.get(cId);
        const oppDate = new Date(opp.updatedAt || opp.createdAt).getTime();
        const curDate = current ? new Date(current.updatedAt || current.createdAt).getTime() : 0;
        if (!current || oppDate > curDate) contactToLatestOppMap.set(cId, opp);
      });

      // มีการกำหนด training ใน state เบื้องต้น
      const results: MonthlyData = {
        wonShow: {}, showAppt: {}, revenue: {}, training: {}, renewupsale: {}, lost: {}, memberProgress: {},
      }

      MONTHS.forEach(month => {
        const startDate = startOfMonth(new Date(yearInt, month - 1, 1));
        const endDate   = endOfMonth(new Date(yearInt, month - 1, 1));
        
        // --- 📌 1. คำนวณ Revenue ก่อนเสมอ (แสดงได้เลย ไม่ต้องรอให้จบเดือน) ---
        const monthRevenue = invoices
          .filter(inv => {
            if (!inv.createdAt || (inv.status !== 'paid' && inv.status !== 'partially_paid')) return false;
            const d = new Date(inv.createdAt);
            return d >= startDate && d <= endDate;
          })
          .reduce((sum, inv) => sum + (parseMoney(inv.total) || 0), 0);

        if (monthRevenue > 0) {
          const revenueInThousands = monthRevenue / 1000;
          results.revenue[month] = {
            value:    `${revenueInThousands.toLocaleString('en-US', { maximumFractionDigits: 0 })}`,
            numValue: monthRevenue,
            status:   monthRevenue >= 1000000 ? 'green' : 'red',
          };
        }

        // --- 📌 2. เช็คว่าเดือนนั้นจบไปแล้วหรือยัง สำหรับ KPI ที่เหลือ ---
        if (new Date().getTime() <= endDate.getTime()) {
          return; 
        }

        // --- 📌 3. คำนวณ KPI อื่นๆ (จะทำเฉพาะเดือนที่จบไปแล้ว) ---
        const monthAppt = appts.filter(a => {
          if (!ttCalendar || a.calendarId !== ttCalendar.id || !a.startTime) return false;
          const d = new Date(a.startTime);
          return d >= startDate && d <= endDate;
        }).length;

        const monthShow = appts.filter(a => {
          if (!ttCalendar || a.calendarId !== ttCalendar.id || !a.startTime) return false;
          const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
          const d = new Date(a.startTime);
          return ['confirmed', 'showed'].includes(s) && d >= startDate && d <= endDate;
        }).length;

        const monthWon = Array.from(contactToLatestOppMap.values()).filter(o => {
          if (o.status !== 'won') return false;
          const dStr = o.lastStatusChangeAt || o.updatedAt || o.createdAt;
          if (!dStr) return false;
          const d = new Date(dStr);
          return d >= startDate && d <= endDate;
        }).length;

        // 👇 คำนวณเดือนที่มีการ Training 
        const monthTrain = appts.filter(a => {
          if (!trainingCalendar || a.calendarId !== trainingCalendar.id || !a.startTime) return false;
          const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
          const d = new Date(a.startTime);
          return ['confirmed', 'showed'].includes(s) && d >= startDate && d <= endDate;
        }).length;

        if (monthTrain > 0) {
          results.training[month] = {
            value:    `${monthTrain}`,
            numValue: monthTrain,
            status:   null, // ไม่มีสีเขียว/แดง ปล่อยเป็น null
          };
        }

        if (monthShow > 0 || monthWon > 0) {
          const wonShowVal = monthShow > 0 ? (monthWon / monthShow) * 100 : 0;
          results.wonShow[month] = {
            value:    `${wonShowVal.toFixed(0)}%`,
            numValue: wonShowVal,
            status:   wonShowVal > 50 ? 'green' : 'red',
          };
        }

        if (monthAppt > 0) {
          const showApptVal = (monthShow / monthAppt) * 100;
          results.showAppt[month] = {
            value:    `${showApptVal.toFixed(0)}%`,
            numValue: showApptVal,
            status:   showApptVal > 50 ? 'green' : 'red',
          };
        }
      });

      setMonthlyData(results);
    } catch (e) {
      console.error('Performance calculation error:', e);
    } finally {
      setIsLoading(false);
    }
  }, [firestore, branchId, selectedYear]);

  useEffect(() => { fetchAndCalculate(); }, [fetchAndCalculate]);

  return (
    <div className="min-h-screen bg-slate-50 font-body text-left">
      {/* ── Header ─────────────────────────────────────── */}
      <header className="sticky top-0 z-50 bg-white border-b border-slate-100 shadow-sm px-4 md:px-8 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0e7c5b] to-[#00dc9f] flex items-center justify-center shadow-lg shadow-emerald-100">
            <LayoutDashboard size={22} color="white" strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-800 tracking-tight uppercase">
              Manager Trainer Dashboard
            </h1>
            {branch?.name && (
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mt-0.5">
                {branch.name}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center">
            <Link
              href={`/trainer-dashboard-v3/daily?${queryParams}`}
              className={cn(
                'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest',
                'text-slate-400 hover:text-slate-600'
              )}
            >
              DAILY
            </Link>

            <Link
              href={`/trainer-dashboard-v3/branch?${queryParams}`}
              className={cn(
                'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest flex items-center gap-1',
                'text-slate-400 hover:text-slate-600'
              )}
            >
              <Users size={12} />
              BRANCH
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className={cn(
                    'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest',
                    'flex items-center gap-1 outline-none',
                    'bg-white text-blue-600 shadow-sm'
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
                    className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 no-underline text-slate-700"
                  >
                    <LayoutGrid size={14} />
                    1. OVERVIEW
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    href={`/trainer-dashboard-v3/performance?${queryParams}`}
                    className="text-[10px] font-black uppercase tracking-widest py-3 px-4 cursor-pointer flex items-center gap-2 no-underline text-blue-600"
                  >
                    <TableIcon size={14} />
                    2. PERFORMANCE
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* ── Main ───────────────────────────────────────── */}
      <main className="p-6 md:p-10">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 uppercase">
            Trainer Dashboard Performance
          </h2>
          <div className="flex items-center gap-4">
            {isLoading && (
              <div className="flex items-center gap-2 text-slate-400 text-sm font-bold animate-pulse">
                <Loader2 className="animate-spin h-4 w-4" />
                CALCULATING...
              </div>
            )}
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-[140px] bg-white border-slate-200 font-bold text-slate-700 rounded-xl">
                <div className="flex items-center gap-2">
                  <CalendarIcon size={14} className="text-slate-400" />
                  <SelectValue placeholder="เลือกปี" />
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {availableYears.map(year => (
                  <SelectItem key={year} value={year}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* ── KPI Table ──────────────────────────────────── */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm bg-white">
          <table
            className="w-full border-collapse text-sm text-left"
            style={{ minWidth: 900 }}
          >
            <thead>
              <tr>
                <th
                  className="px-4 py-4 font-bold text-slate-700 bg-slate-50 border-b border-r border-slate-200 whitespace-nowrap text-left"
                  style={{ minWidth: 150 }}
                >
                  KPI\MONTHS
                </th>
                {MONTHS.map(m => (
                  <th
                    key={m}
                    className="text-center px-3 py-4 font-bold text-slate-700 bg-slate-50 border-b border-r border-slate-200 last:border-r-0"
                    style={{ minWidth: 60 }}
                  >
                    {m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {KPI_ROWS.map((row, rowIdx) => (
                <tr
                  key={row.key}
                  className={cn(
                    rowIdx !== KPI_ROWS.length - 1 ? 'border-b border-slate-200' : '',
                    'text-left'
                  )}
                >
                  <td className="px-4 py-4 border-r border-slate-200 bg-slate-50 text-left align-top">
                    <span className="font-bold text-slate-800 block text-[13px] mb-1.5">
                      {row.label}
                    </span>
                    {/* 📌 ส่วนแสดงเกณฑ์ (Legend) */}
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
                  {MONTHS.map(m => {
                    const cell  = monthlyData[row.key]?.[m];
                    // 👇 เปลี่ยนจาก 'transparent' เป็น '#334155' (สีเทาเข้ม) เพื่อให้เซลล์ที่ไม่มีสี (เช่น Training) แสดงตัวหนังสือได้
                    const color =
                      cell?.status === 'red'    ? '#ef4444' :
                      cell?.status === 'yellow' ? '#f59e0b' :
                      cell?.status === 'green'  ? '#10b981' :
                      '#334155';

                    return (
                      <td
                        key={m}
                        className="text-center px-3 py-4 border-r border-slate-200 last:border-r-0 align-middle"
                        style={{ height: 64 }}
                      >
                        {cell?.value ? (
                          <span className="font-bold text-[14px]" style={{ color }}>
                            {cell.value}
                          </span>
                        ) : (
                          isLoading
                            ? null
                            : <span className="text-slate-200">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}