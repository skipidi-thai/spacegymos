'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useUser as useUserHook, useFirestore, useMemoFirebase, useCollection, useDoc } from '@/firebase';
import { doc, collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { LayoutDashboard, Users, TrendingUp, Loader2, Calendar as CalendarIcon, ChevronDown, LayoutGrid, Table as TableIcon, Building, User as UserIcon, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { Branch, GhlOpportunity, GHLAppointment, GHLCalendar, GHLInvoice, GHLUser, UserProfile, Role } from '@/lib/types';
import { startOfMonth, endOfMonth, format, subDays, addDays } from 'date-fns'; 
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
import { Button } from '@/components/ui/button';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const KPI_OPTIONS = [
  { key: 'revenue', label: 'REVENUE' }, 
  { key: 'wonShow', label: '%WON/SHOW' },
  { key: 'showAppt', label: '%SHOW/APPT' },
  { key: 'renewUpsale', label: '%RENEW&UPSALE' },
  { key: 'lost', label: '%LOST' },
  { key: 'memberProgress', label: '%MEMBER PROGRESS' },
];

type CellData = { value: string; numValue: number; status: 'red' | 'yellow' | 'green' | null };
type MonthlyData = Record<string, Record<number, CellData>>; 

const parseMoney = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
};

const formatBaht = (amount: number) => {
  return `฿${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

export default function TrainerDashboardPerformancePage() {
  const { user } = useUserHook();
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const branchId = searchParams.get('branchId');

  const [isLoading, setIsLoading] = useState(true);
  const [entities, setEntities] = useState<{ id: string, name: string }[]>([]);
  const [monthlyData, setMonthlyData] = useState<MonthlyData>({});
  const [monthlyTotals, setMonthlyTotals] = useState<Record<number, CellData>>({}); 
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [selectedKpi, setSelectedKpi] = useState('revenue'); 

  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear(); 
    const years = [];
    const startYear = 2024; 

    for (let y = currentYear; y >= startYear; y--) {
      years.push(y.toString());
    }
    return years;
  }, []);

  const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
  const { data: allBranches } = useCollection<Branch>(branchesQuery);

  const userProfileQuery = useMemoFirebase(() => user ? doc(firestore!, 'employees', user.uid) : null, [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const userRole = useMemo(() => { if (!userProfile || !roles) return null; return roles.find(r => r.id === userProfile.roleId); }, [userProfile, roles]);
  const permissions = useMemo(() => { if (!userRole?.permissions) return {} as any; try { return JSON.parse(userRole.permissions); } catch { return {}; } }, [userRole]);
  const isSuperadmin = useMemo(() => { if (user?.email === 'admin@skipidi.com') return true; return userRole?.name?.toLowerCase() === 'superadmin'; }, [user, userRole]);

  const permittedBranches = useMemo(() => {
    if (!allBranches) return [];
    
    const filteredBranches = allBranches.filter(b => !b.name?.toLowerCase().includes('employee'));

    if (isSuperadmin) return filteredBranches;
    const ep = permissions.view_executive_dashboard;
    if (ep && typeof ep === 'object') {
      const pList = filteredBranches.filter(b => ep[b.id] === true);
      if (branchId && branchId !== 'all') return pList.filter(b => b.id === branchId);
      return pList;
    }
    return branchId && branchId !== 'all' ? filteredBranches.filter(b => b.id === branchId) : [];
  }, [allBranches, isSuperadmin, permissions, branchId]);

  const branchQuery = useMemoFirebase(
    () => (firestore && branchId && branchId !== 'all') ? doc(firestore, 'branches', branchId) : null,
    [firestore, branchId]
  );
  const { data: currentBranch } = useDoc<Branch>(branchQuery);

  const fetchAndCalculate = useCallback(async () => {
    if (!firestore || permittedBranches.length === 0) {
      setEntities([]);
      setMonthlyData({});
      setMonthlyTotals({});
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    
    try {
      const yearInt = parseInt(selectedYear);
      const targetBranchIds = branchId && branchId !== 'all' ? [branchId] : permittedBranches.map(b => b.id);

      const newEntities: { id: string, name: string }[] = [];
      const results: MonthlyData = {};
      
      const rawTotals: Record<number, { revenue: number, won: number, show: number, appt: number }> = {};
      MONTHS.forEach(m => rawTotals[m] = { revenue: 0, won: 0, show: 0, appt: 0 });

      if (branchId && branchId !== 'all') {
        const usersSnap = await getDocs(collection(firestore, 'branches', branchId, 'ghl_users'));
        const trainers = usersSnap.docs
          .map(d => ({ id: d.id, ...d.data() } as GHLUser))
          .filter(u => u.jobPosition?.toLowerCase() === 'trainer')
          .sort((a, b) => a.name.localeCompare(b.name));
        newEntities.push(...trainers.map(t => ({ id: t.id, name: t.name })));
      } else {
        newEntities.push(...permittedBranches.map(b => ({ id: b.id, name: b.name })));
      }

      setEntities(newEntities);

      newEntities.forEach(e => {
        results[e.id] = {};
      });

      const yearStart = new Date(yearInt, 0, 1);
      const yearEnd = new Date(yearInt, 11, 31, 23, 59, 59, 999);
      const queryFromStr = subDays(yearStart, 2).toISOString();
      const queryToStr = addDays(yearEnd, 2).toISOString();

      const needInvoices = ['revenue'].includes(selectedKpi); 
      const needOpps = ['won', 'wonShow'].includes(selectedKpi);
      const needAppts = ['wonShow', 'showAppt'].includes(selectedKpi);

      for (const bId of targetBranchIds) {
        const branchPath = `branches/${bId}`;
        const fetchPromises = [];
        
        let opps: GhlOpportunity[] = [];
        let appts: GHLAppointment[] = [];
        let calendars: GHLCalendar[] = [];
        let invoices: GHLInvoice[] = [];

        if (needOpps) {
          fetchPromises.push(getDocs(collection(firestore, branchPath, 'ghl_opportunities')).then(snap => {
            opps = snap.docs.map(d => d.data() as GhlOpportunity);
          }));
        }

        if (needAppts) {
          fetchPromises.push(getDocs(query(collection(firestore, branchPath, 'ghl_appointments'), where('startTime', '>=', queryFromStr), where('startTime', '<=', queryToStr))).then(snap => {
            appts = snap.docs.map(d => d.data() as GHLAppointment);
          }));
          fetchPromises.push(getDocs(collection(firestore, branchPath, 'ghl_calendars')).then(snap => {
            calendars = snap.docs.map(d => d.data() as GHLCalendar);
          }));
        }

        if (needInvoices) {
          fetchPromises.push(getDocs(query(collection(firestore, branchPath, 'who_open_invoices'), where('createdAt', '>=', queryFromStr), where('createdAt', '<=', queryToStr))).then(snap => {
            invoices = snap.docs.map(d => d.data() as GHLInvoice);
          }));
        }

        await Promise.all(fetchPromises);

        const ttCalendar = calendars.find(c => c.name?.trim().toUpperCase() === 'T-T');
        const contactToLatestOppMap = new Map<string, GhlOpportunity>();
        
        if (needOpps) {
          opps.forEach(opp => {
            const cId = opp.contact?.id || (opp as any).contactId;
            if (!cId) return;
            const current = contactToLatestOppMap.get(cId);
            const oppDate = new Date(opp.updatedAt || opp.createdAt).getTime();
            const curDate = current ? new Date(current.updatedAt || current.createdAt).getTime() : 0;
            if (!current || oppDate > curDate) contactToLatestOppMap.set(cId, opp);
          });
        }
        const latestOppsArray = Array.from(contactToLatestOppMap.values());

        const today = new Date();
        const currentYearNum = today.getFullYear();
        const currentMonthNum = today.getMonth() + 1;

        MONTHS.forEach(month => {
          const isFutureMonth = yearInt > currentYearNum || (yearInt === currentYearNum && month > currentMonthNum);
          const isMonthPassed = yearInt < currentYearNum || (yearInt === currentYearNum && month < currentMonthNum);

          if (selectedKpi === 'revenue') {
            if (isFutureMonth) return;
          } 
          else {
            if (!isMonthPassed) return;
          }

          const startDate = startOfMonth(new Date(yearInt, month - 1, 1));
          const endDate = endOfMonth(new Date(yearInt, month - 1, 1));

          if (branchId && branchId !== 'all') {
            newEntities.forEach(trainer => {
              let revenue = 0, trainerWon = 0, trainerShow = 0, trainerAppt = 0;

              if (needInvoices) {
                revenue = invoices.reduce((sum, inv) => {
                  const isPaid = inv.status === 'paid' || inv.status === 'partially_paid';
                  const isCorrectTrainer = inv.assignedTo === trainer.id;
                  if (!inv.createdAt || !isPaid || !isCorrectTrainer) return sum;
                  const d = new Date(inv.createdAt);
                  if (d >= startDate && d <= endDate) return sum + (parseMoney(inv.total) || 0);
                  return sum;
                }, 0);
              }

              if (needOpps) {
                trainerWon = latestOppsArray.filter(o => {
                  if (o.status !== 'won' || o.assignedTo !== trainer.id) return false;
                  const dStr = o.lastStatusChangeAt || o.updatedAt || o.createdAt;
                  if (!dStr) return false;
                  const d = new Date(dStr);
                  return d >= startDate && d <= endDate;
                }).length;
              }

              if (needAppts) {
                trainerShow = appts.filter(a => {
                  if (!ttCalendar || a.calendarId !== ttCalendar.id || !a.startTime) return false;
                  const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
                  const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
                  const d = new Date(a.startTime);
                  return oid === trainer.id && ['confirmed', 'showed'].includes(s) && d >= startDate && d <= endDate;
                }).length;

                trainerAppt = appts.filter(a => {
                  if (!ttCalendar || a.calendarId !== ttCalendar.id || !a.startTime) return false;
                  const oid = a.assignedUserId || a.user?.id || a.createdBy?.userId;
                  const d = new Date(a.startTime);
                  return oid === trainer.id && d >= startDate && d <= endDate;
                }).length;
              }

              rawTotals[month].revenue += revenue;
              rawTotals[month].won += trainerWon;
              rawTotals[month].show += trainerShow;
              rawTotals[month].appt += trainerAppt;

              if (selectedKpi === 'revenue') {
                const valInThousands = Math.round(revenue / 1000); 
                if (revenue > 0) {
                  results[trainer.id][month] = { 
                    value: valInThousands.toLocaleString('en-US'), 
                    numValue: valInThousands, 
                    status: revenue >= 1000000 ? 'green' : 'red' 
                  };
                }
              } else if (selectedKpi === 'wonShow') {
                if (trainerShow > 0 || trainerWon > 0) {
                  const val = trainerShow > 0 ? (trainerWon / trainerShow) * 100 : 0;
                  results[trainer.id][month] = { value: `${val.toFixed(0)}%`, numValue: val, status: val > 50 ? 'green' : 'red' };
                }
              } else if (selectedKpi === 'showAppt') {
                if (trainerAppt > 0) {
                  const val = (trainerShow / trainerAppt) * 100;
                  results[trainer.id][month] = { value: `${val.toFixed(0)}%`, numValue: val, status: val > 50 ? 'green' : 'red' };
                }
              }
            });
          } else {
            let revenue = 0, branchWon = 0, branchShow = 0, branchAppt = 0;

            if (needInvoices) {
              revenue = invoices.reduce((sum, inv) => {
                const isPaid = inv.status === 'paid' || inv.status === 'partially_paid';
                if (!inv.createdAt || !isPaid) return sum;
                const d = new Date(inv.createdAt);
                if (d >= startDate && d <= endDate) return sum + (parseMoney(inv.total) || 0);
                return sum;
              }, 0);
            }

            if (needOpps) {
              branchWon = latestOppsArray.filter(o => {
                if (o.status !== 'won') return false;
                const dStr = o.lastStatusChangeAt || o.updatedAt || o.createdAt;
                if (!dStr) return false;
                const d = new Date(dStr);
                return d >= startDate && d <= endDate;
              }).length;
            }

            if (needAppts) {
              branchShow = appts.filter(a => {
                if (!ttCalendar || a.calendarId !== ttCalendar.id || !a.startTime) return false;
                const s = (a.appointmentStatus || a.status || '').toLowerCase().trim();
                const d = new Date(a.startTime);
                return ['confirmed', 'showed'].includes(s) && d >= startDate && d <= endDate;
              }).length;

              branchAppt = appts.filter(a => {
                if (!ttCalendar || a.calendarId !== ttCalendar.id || !a.startTime) return false;
                const d = new Date(a.startTime);
                return d >= startDate && d <= endDate;
              }).length;
            }

            rawTotals[month].revenue += revenue;
            rawTotals[month].won += branchWon;
            rawTotals[month].show += branchShow;
            rawTotals[month].appt += branchAppt;

            if (selectedKpi === 'revenue') {
              const valInThousands = Math.round(revenue / 1000); 
              if (revenue > 0) {
                results[bId][month] = { 
                  value: valInThousands.toLocaleString('en-US'), 
                  numValue: valInThousands, 
                  status: revenue >= 1000000 ? 'green' : 'red' 
                };
              }
            } else if (selectedKpi === 'wonShow') {
              if (branchShow > 0 || branchWon > 0) {
                const val = branchShow > 0 ? (branchWon / branchShow) * 100 : 0;
                results[bId][month] = { value: `${val.toFixed(0)}%`, numValue: val, status: val > 50 ? 'green' : 'red' };
              }
            } else if (selectedKpi === 'showAppt') {
              if (branchAppt > 0) {
                const val = (branchShow / branchAppt) * 100;
                results[bId][month] = { value: `${val.toFixed(0)}%`, numValue: val, status: val > 50 ? 'green' : 'red' };
              }
            }
          }
        });
      }

      // ✅ ประมวลผล Total ให้ออกมาเป็นข้อมูลสำหรับแสดงในแถวสรุป
      const finalTotals: Record<number, CellData> = {};
      MONTHS.forEach(month => {
        const t = rawTotals[month];
        
        // 📌 นับจำนวนสาขา (หรือ Trainer) ที่มีข้อมูลในเดือนนั้นๆ
        let activeCount = 0;
        
        // ✅ แก้จาก entities.forEach เป็น newEntities.forEach เพื่อดึงค่า State ล่าสุดในรอบนี้
        newEntities.forEach(entity => {
          if (results[entity.id] && results[entity.id][month]) {
            activeCount++;
          }
        });

        if (selectedKpi === 'revenue') {
          const valInThousands = Math.round(t.revenue / 1000);
          if (t.revenue > 0) {
            // ✅ นำเกณฑ์ 1,000,000 คูณกับจำนวนสาขา (หรือ Trainer) ที่มีข้อมูล
            const targetRevenue = activeCount * 1000000;
            finalTotals[month] = { 
              value: valInThousands.toLocaleString('en-US'), 
              numValue: valInThousands, 
              status: t.revenue >= targetRevenue ? 'green' : 'red' 
            };
          }
        } else if (selectedKpi === 'wonShow') {
          if (t.show > 0 || t.won > 0) {
            const val = t.show > 0 ? (t.won / t.show) * 100 : 0;
            finalTotals[month] = { 
              value: `${val.toFixed(0)}%`, 
              numValue: val, 
              status: val > 50 ? 'green' : 'red' 
            };
          }
        } else if (selectedKpi === 'showAppt') {
          if (t.appt > 0) {
            const val = (t.show / t.appt) * 100;
            finalTotals[month] = { 
              value: `${val.toFixed(0)}%`, 
              numValue: val, 
              status: val > 50 ? 'green' : 'red' 
            };
          }
        }
      });

      setMonthlyData(results);
      setMonthlyTotals(finalTotals);

    } catch (e) {
      console.error('Performance calculation error:', e);
    } finally {
      setIsLoading(false);
    }
  }, [firestore, branchId, permittedBranches, selectedYear, selectedKpi]);

  useEffect(() => { fetchAndCalculate(); }, [fetchAndCalculate]);

  const renderKpiCriteria = () => {
    switch (selectedKpi) {
      case 'revenue':
        return (
          <>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span> <span>&ge; 1,000k</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]"></span> <span>&lt; 1,000k</span></div>
          </>
        );
      case 'wonShow':
      case 'showAppt':
        return (
          <>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span> <span>&gt; 50%</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]"></span> <span>&le; 50%</span></div>
          </>
        );
      default:
        return null;
    }
  };

  const kpiLabel = KPI_OPTIONS.find(o => o.key === selectedKpi)?.label || 'Performance';
  const fromParam = searchParams.get('from') || format(new Date(), 'yyyy-MM-dd');
  const toParam = searchParams.get('to') || format(new Date(), 'yyyy-MM-dd');
  const qStr = `from=${fromParam}&to=${toParam}${branchId ? `&branchId=${branchId}` : ''}`;

  return (
    <div className="min-h-screen bg-slate-50 font-body text-left">
      <header className="sticky top-0 z-50 bg-white border-b border-slate-100 shadow-sm px-4 md:px-8 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0e7c5b] to-[#00dc9f] flex items-center justify-center shadow-lg shadow-emerald-100">
            <LayoutDashboard size={22} color="white" strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-800 tracking-tight uppercase text-left">
              Manager Trainer Dashboard
            </h1>
            {currentBranch?.name && branchId !== 'all' && (
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mt-0.5 text-left text-slate-900">
                {currentBranch.name}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-fit h-fit items-center text-slate-900">
            <Link
              href={`/executive-dashboard/daily?${qStr}`}
              className={cn(
                'px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest',
                'text-slate-400 hover:text-slate-600'
              )}
            >
              DAILY
            </Link>

            <Link
              href={`/executive-dashboard/branches?${qStr}`}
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
        </div>
      </header>

      <main className="p-6 md:p-10 text-left text-slate-900">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 text-left gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 uppercase text-left">
              ALL BRANCHES Performance
            </h2>
            <div className="flex flex-wrap gap-4 items-center text-[11px] font-bold text-slate-400 mt-2 uppercase tracking-widest">
               {renderKpiCriteria()}
            </div>
          </div>
          
          <div className="flex flex-wrap items-center justify-end gap-3 w-full md:w-auto mt-4 md:mt-0">
            {isLoading && (
              <div className="flex items-center gap-2 text-slate-400 text-sm font-bold animate-pulse text-left">
                <Loader2 className="animate-spin h-4 w-4" />
                CALCULATING...
              </div>
            )}

            <Select value={selectedKpi} onValueChange={setSelectedKpi}>
              <SelectTrigger className="w-[200px] bg-white border-slate-200 font-bold text-slate-700 rounded-xl">
                <SelectValue placeholder="เลือก KPI" />
              </SelectTrigger>
              <SelectContent className="rounded-xl text-slate-900">
                <SelectItem value="revenue">REVENUE (พันบาท)</SelectItem>
                <SelectItem value="wonShow">%WON/SHOW</SelectItem>
                <SelectItem value="showAppt">%SHOW/APPT</SelectItem>
                <SelectItem value="renewUpsale">%RENEW&UPSALE</SelectItem>
                <SelectItem value="lost">%LOST</SelectItem>
                <SelectItem value="memberProgress">%MEMBER PROGRESS</SelectItem>
              </SelectContent>
            </Select>

            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-[180px] bg-white border-slate-200 font-bold text-slate-700 rounded-xl flex justify-center items-center">
                <div className="flex items-center gap-2 justify-center w-full">
                  <CalendarIcon size={14} className="text-slate-400" />
                  <SelectValue placeholder="เลือกปี" />
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {availableYears.map(year => (
                  <SelectItem key={year} value={year}>
                    {parseInt(year) + 543}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm bg-white text-slate-900 mt-4">
          <table
            className="w-full border-collapse text-sm text-left text-slate-900"
            style={{ minWidth: 900 }}
          >
            <thead>
              <tr className="text-left text-slate-900">
                <th
                  className="px-4 py-3 font-bold text-slate-700 bg-slate-50 border-b border-r border-slate-200 whitespace-nowrap text-left"
                  style={{ minWidth: 150 }}
                >
                  {branchId && branchId !== 'all' ? 'Trainer' : 'BRANCHES'}\MONTHS
                </th>
                {MONTHS.map(m => (
                  <th
                    key={m}
                    className="text-center px-3 py-3 font-bold text-slate-700 bg-slate-50 border-b border-r border-slate-200 last:border-r-0 text-slate-900"
                    style={{ minWidth: 60 }}
                  >
                    {m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading && entities.length === 0 ? (
                <tr>
                  <td colSpan={13} className="h-64 text-center py-20">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto text-slate-200" />
                  </td>
                </tr>
              ) : entities.length === 0 ? (
                <tr>
                  <td colSpan={13} className="h-64 text-center py-20 text-slate-400 uppercase font-bold tracking-widest">
                    No data available for this selection
                  </td>
                </tr>
              ) : (
                <>
                  {entities.map((entity, rowIdx) => (
                    <tr
                      key={entity.id}
                      className={cn(
                        'border-b border-slate-200 text-left text-slate-900'
                      )}
                    >
                      <td className="px-4 py-4 border-r border-slate-200 bg-slate-50 text-left text-slate-900">
                        <div className="flex items-center gap-2 text-left">
                          {branchId && branchId !== 'all' ? <UserIcon size={14} className="text-slate-400" /> : <Building size={14} className="text-slate-400" />}
                          <span className="font-bold text-slate-800 block text-[13px] text-left">
                            {entity.name}
                          </span>
                        </div>
                      </td>
                      {MONTHS.map(m => {
                        const cell = monthlyData[entity.id]?.[m];
                        const color =
                          cell?.status === 'red' ? '#ef4444' :
                            cell?.status === 'yellow' ? '#f59e0b' :
                              cell?.status === 'green' ? '#10b981' :
                                '#334155'; 
                        return (
                          <td
                            key={m}
                            className="text-center px-3 py-4 border-r border-slate-200 last:border-r-0 text-slate-900"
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
                  
                  {/* ✅ แถวสรุปผล Total ที่เพิ่มการนับจำนวนข้อมูลของสาขาเป็นตัวคูณ */}
                  <tr className="bg-slate-100 border-t-2 border-slate-300 text-left text-slate-900 font-extrabold shadow-sm">
                    <td className="px-4 py-4 border-r border-slate-200 bg-slate-200/50">
                      <div className="flex items-center gap-2 text-left">
                        <span className="text-[14px] uppercase tracking-wider text-slate-800 font-black">
                          TOTAL
                        </span>
                      </div>
                    </td>
                    {MONTHS.map(m => {
                      const cell = monthlyTotals[m];
                      
                      const totalColor =
                        cell?.status === 'red' ? '#ef4444' :
                          cell?.status === 'yellow' ? '#f59e0b' :
                            cell?.status === 'green' ? '#10b981' :
                              '#0f172a'; // ค่า default

                      return (
                        <td
                          key={`total-${m}`}
                          className="text-center px-3 py-4 border-r border-slate-200 last:border-r-0 bg-slate-50/50"
                        >
                          {cell?.value ? (
                            <span className="font-black text-[15px]" style={{ color: totalColor }}>
                              {cell.value}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-medium">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}