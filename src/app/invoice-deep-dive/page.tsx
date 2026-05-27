'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
  BarChart3, 
  Building, 
  Loader2, 
  Calendar as CalendarIcon,
  DollarSign,
  TrendingUp,
  CreditCard,
  Wallet,
  ArrowUpRight,
  TrendingDown,
  RefreshCw,
  Filter
} from 'lucide-react';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from '@/components/ui/button';
import { format, eachMonthOfInterval, startOfYear, endOfYear, getMonth, getYear, startOfDay, endOfDay } from 'date-fns';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import type { Branch, GHLInvoice } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PaymentMethodDrilldownDialog } from '@/components/invoices/payment-method-drilldown-dialog';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { DateRange } from 'react-day-picker';

interface MonthlyStats {
    month: number;
    monthName: string;
    revenue: number;
    methods: Record<string, number>;
}

const MONTHS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

const PAYMENT_METHODS = [
    { label: 'Paysolution', keywords: ['Paysolution', 'Pay Solution', 'Pay Solutions', 'PAY'] },
    { label: 'Cash', keywords: ['Cash', 'เงินสด'] },
    { label: 'BBL 5267', keywords: ['927-712-526-7', '5267', '526-7', 'BBL 5267', 'BBL5267'] },
    { label: 'BBL 6786', keywords: ['927-712-678-6', '6786', '678-6', 'BBL 6786', 'BBL6786'] },
    { label: 'KBank', keywords: ['KBank', 'K Bank', 'K-Bank', 'KB', 'กสิกร', '015-125-248-6', 'BT', 'BB K-BANK', 'BB KBANK'] },
    { label: 'SCB', keywords: ['SCB', 'ไทยพาณิชย์', '010-449-955-9'] },
    { label: 'KTC', keywords: ['KTC', 'กรุงไทย', '071-0-57201-3'] },
    { label: 'Bay', keywords: ['Bay', 'Krungsri', 'กรุงศรี', '769-130-815-7'] }
];

export default function InvoiceDeepDivePage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const searchParams = useSearchParams();
    
    const [selectedBranchId, setSelectedBranchId] = useState<string>(searchParams.get('branchId') || 'all');
    const [matchFilter, setMatchFilter] = useState<string>('all');
    const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('all'); // NEW: Payment Status Filter State
    const [dateRange, setDateRange] = useState<DateRange | undefined>({
        from: startOfYear(new Date()),
        to: endOfYear(new Date())
    });
    
    const [isLoading, setIsLoading] = useState(false);
    const [stats, setStats] = useState<MonthlyStats[]>([]);
    
    const [branchInvoicesMap, setBranchInvoicesMap] = useState<Record<string, any[]>>({});
    
    const [drillDownInvoices, setDrillDownInvoices] = useState<any[]>([]);
    const [drillDownTitle, setDrillDownTitle] = useState('');
    const [isDrillDownOpen, setIsDrillDownOpen] = useState(false);

    const [invoiceMatrix, setInvoiceMatrix] = useState<Record<number, Record<string, any[]>>>({});

    const branchesQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
    }, [firestore, user]);
    const { data: branches } = useCollection<Branch>(branchesQuery);

    const parseMoney = (val: any): number => {
        if (typeof val === 'number') return val;
        if (!val) return 0;
        const cleaned = String(val).replace(/[^0-9.-]+/g, "");
        const result = parseFloat(cleaned);
        return isNaN(result) ? 0 : result;
    };

    const getPaymentMethod = (termsNotes: string = '', invoiceName: string = ''): string => {
        const notes = termsNotes ? termsNotes.toUpperCase() : '';
        const name = invoiceName ? invoiceName.toUpperCase() : '';
        for (const method of PAYMENT_METHODS) {
            if (method.label === 'KBank' && (notes.match(/\bBT\b/i) || name.match(/\bBT\b/i))) return method.label;
            if (method.label === 'Paysolution' && (notes.match(/\bPAY\b/i) || name.match(/\bPAY\b/i))) return method.label;
            if (method.label === 'Cash' && (notes.match(/\bCASH\b/i) || name.match(/\bCASH\b/i))) return method.label;
            if (method.keywords.some(k => notes.includes(k.toUpperCase()) || name.includes(k.toUpperCase()))) return method.label;
        }
        return 'Others';
    };

    useEffect(() => {
        if (!firestore || !branches || branches.length === 0) return;
        const targetBranchIds = selectedBranchId === 'all' ? branches.map(b => b.id) : [selectedBranchId];
        setIsLoading(true);
        const unsubs = targetBranchIds.map(bId => {
            const q = collection(firestore, 'branches', bId, 'ghl_invoices');
            return onSnapshot(q, (snapshot) => {
                const invoices = snapshot.docs.map(docSnap => ({ ...docSnap.data(), id: docSnap.id, branchId: bId }));
                setBranchInvoicesMap(prev => ({ ...prev, [bId]: invoices }));
                setIsLoading(false);
            }, (err) => { console.error(err); setIsLoading(false); });
        });
        return () => { unsubs.forEach(unsub => unsub()); setBranchInvoicesMap({}); };
    }, [firestore, branches, selectedBranchId]);

    useEffect(() => {
        if (!dateRange?.from || !dateRange?.to) return;

        const results: MonthlyStats[] = MONTHS.map((name, i) => ({
            month: i + 1, monthName: name, revenue: 0,
            methods: PAYMENT_METHODS.reduce((acc, m) => ({ ...acc, [m.label]: 0 }), { Others: 0 } as Record<string, number>)
        }));

        const matrix: Record<number, Record<string, any[]>> = {};
        MONTHS.forEach((_, i) => {
            matrix[i] = { 'Total': [] };
            PAYMENT_METHODS.forEach(m => matrix[i][m.label] = []);
            matrix[i]['Others'] = [];
        });

        // Use startOfDay and endOfDay to ensure full coverage of the selected range
        const fromTime = startOfDay(dateRange.from).getTime();
        const toTime = endOfDay(dateRange.to).getTime();

        Object.values(branchInvoicesMap).forEach(invoices => {
            invoices.forEach(inv => {
                const d = inv.createdAt ? new Date(inv.createdAt) : null;
                if (!d) return;
                const dTime = d.getTime();

                if (dTime < fromTime || dTime > toTime) return;

                const isMatched = !!inv.isBankReconciled;
                if (matchFilter === 'matched' && !isMatched) return;
                if (matchFilter === 'unmatched' && isMatched) return;

                // NEW: Apply Payment Status Filter
                const status = inv.status?.toLowerCase();
                const matchesStatus = paymentStatusFilter === 'all' ||
                    (paymentStatusFilter === 'paid' && status === 'paid') ||
                    (paymentStatusFilter === 'partially_paid' && status === 'partially_paid') ||
                    (paymentStatusFilter === 'unpaid' && (status === 'sent' || status === 'overdue'));

                if (!matchesStatus) return;

                const monthIdx = d.getMonth();
                const amount = parseMoney(inv.total);
                const method = getPaymentMethod(inv.termsNotes || '', inv.name || '');

                results[monthIdx].revenue += amount;
                results[monthIdx].methods[method] += amount;
                matrix[monthIdx][method].push(inv);
                matrix[monthIdx]['Total'].push(inv);
            });
        });

        setStats(results);
        setInvoiceMatrix(matrix);
    }, [branchInvoicesMap, dateRange, matchFilter, paymentStatusFilter]);

    const visibleStats = useMemo(() => {
        if (!dateRange?.from || !dateRange?.to) return stats;
        const startM = dateRange.from.getMonth();
        const endM = dateRange.to.getMonth();
        const startY = dateRange.from.getFullYear();
        const endY = dateRange.to.getFullYear();
        return stats.filter(s => {
            const mIdx = s.month - 1;
            if (startY === endY) return mIdx >= startM && mIdx <= endM;
            return true; 
        });
    }, [stats, dateRange]);

    const chartData = useMemo(() => visibleStats.map(s => ({ name: s.monthName, revenue: s.revenue, ...s.methods })), [visibleStats]);

    const totals = useMemo(() => {
        const initial = { revenue: 0, methods: PAYMENT_METHODS.reduce((acc, m) => ({ ...acc, [m.label]: 0 }), { Others: 0 } as Record<string, number>) };
        return visibleStats.reduce((acc, curr) => {
            acc.revenue += curr.revenue;
            Object.keys(acc.methods).forEach(k => { acc.methods[k] += curr.methods[k]; });
            return acc;
        }, initial);
    }, [visibleStats]);

    const handleCellClick = (monthIdx: number, method: string) => {
        const list = invoiceMatrix[monthIdx]?.[method] || [];
        if (list.length === 0) return;
        setDrillDownTitle(`${method} Invoices - ${MONTHS[monthIdx]}`);
        setDrillDownInvoices(list);
        setIsDrillDownOpen(true);
    };

    const handleTotalMethodClick = (method: string) => {
        const allInvoices: any[] = [];
        visibleStats.forEach(s => {
            const mIdx = s.month - 1;
            if (invoiceMatrix[mIdx] && invoiceMatrix[mIdx][method]) allInvoices.push(...invoiceMatrix[mIdx][method]);
        });
        if (allInvoices.length === 0) return;
        setDrillDownTitle(`Total ${method} Invoices`);
        setDrillDownInvoices(allInvoices);
        setIsDrillDownOpen(true);
    };

    return (
        <div className="p-4 sm:p-8 space-y-8 bg-slate-50/30 min-h-screen font-body text-slate-900 text-left">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 text-left">
                <div className="flex items-center gap-3 text-left">
                    <div className="bg-primary p-2.5 rounded-xl text-white shadow-lg shadow-primary/20"><BarChart3 size={28} /></div>
                    <div className="text-left"><h1 className="text-3xl font-black tracking-tight uppercase text-left">Invoice Deep Dive</h1><p className="text-slate-500 text-sm font-medium text-left">Monthly behavior and payment method analysis</p></div>
                </div>
                
                <div className="flex flex-wrap items-center gap-3 text-left">
                    <Select value={selectedBranchId} onValueChange={setSelectedBranchId}><SelectTrigger className="w-[180px] h-11 rounded-xl bg-white border-slate-200 font-bold text-slate-900"><div className="flex items-center gap-2"><Building className="h-4 w-4 text-slate-400" /><SelectValue placeholder="เลือกสาขา" /></div></SelectTrigger><SelectContent className="rounded-xl border-none shadow-xl"><SelectItem value="all">ทุกสาขา (All Branches)</SelectItem>{branches?.map(b => (<SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>))}</SelectContent></Select>
                    <div className="w-[300px]"><CustomDateRangePicker date={dateRange} onDateChange={setDateRange} align="end" /></div>
                    
                    {/* NEW: Payment Status Filter */}
                    <Select value={paymentStatusFilter} onValueChange={setPaymentStatusFilter}>
                        <SelectTrigger className="w-[180px] h-11 rounded-xl bg-white border-slate-200 font-bold text-slate-900">
                            <div className="flex items-center gap-2">
                                <Filter className="h-4 w-4 text-slate-400" />
                                <SelectValue placeholder="Payment Status" />
                            </div>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-none shadow-xl">
                            <SelectItem value="all">All Payment Status</SelectItem>
                            <SelectItem value="paid">Paid</SelectItem>
                            <SelectItem value="partially_paid">Partially Paid</SelectItem>
                            <SelectItem value="unpaid">Unpaid</SelectItem>
                        </SelectContent>
                    </Select>

                    <Select value={matchFilter} onValueChange={setMatchFilter}><SelectTrigger className="w-[180px] h-11 rounded-xl bg-white border-slate-200 font-bold text-slate-900"><div className="flex items-center gap-2"><Filter className="h-4 w-4 text-slate-400" /><SelectValue placeholder="Match Status" /></div></SelectTrigger><SelectContent className="rounded-xl border-none shadow-xl"><SelectItem value="all">All Invoices</SelectItem><SelectItem value="matched">Matched Already</SelectItem><SelectItem value="unmatched">Not Matched</SelectItem></SelectContent></Select>
                    <Button variant="outline" size="icon" onClick={() => {}} disabled={isLoading} className="h-11 w-11 rounded-xl border-slate-200 text-slate-900 bg-white"><RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} /></Button>
                </div>
            </div>

            <div className="grid gap-8 lg:grid-cols-3">
                <Card className="lg:col-span-3 border-none shadow-sm rounded-[2rem] overflow-hidden bg-white text-left">
                    <CardHeader className="bg-slate-50/50 border-b p-8"><div className="flex items-center justify-between"><div className="text-left"><CardTitle className="text-xl font-black uppercase tracking-tight text-slate-800">Monthly Sales Behavior</CardTitle><CardDescription className="text-xs font-bold uppercase tracking-widest text-slate-400">Revenue trend for selected period</CardDescription></div><div className="text-right"><p className="text-3xl font-black text-blue-600 tracking-tighter">{`฿${totals.revenue.toLocaleString()}`}</p><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Selected Revenue</p></div></div></CardHeader>
                    <CardContent className="p-8">
                        <div className="h-[350px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={chartData} margin={{ top: 10, right: 10, left: 20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }} dy={10} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} tickFormatter={(val) => `฿${(val/1000).toFixed(0)}k`} />
                                    <Tooltip content={({ active, payload }) => active && payload?.length ? <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-2xl border border-white/10 text-left"><p className="text-[10px] font-black uppercase tracking-widest opacity-50 mb-2">{payload[0].payload.name}</p><p className="text-xl font-black text-primary tracking-tighter">{`฿${payload[0].value?.toLocaleString()}`}</p></div> : null} />
                                    <Line type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={4} dot={{ r: 4, fill: "white", strokeWidth: 3, stroke: "hsl(var(--primary))" }} activeDot={{ r: 6, strokeWidth: 0 }} />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </CardContent>
                </Card>

                <Card className="lg:col-span-3 border-none shadow-sm rounded-[2rem] overflow-hidden bg-white text-left">
                    <CardHeader className="bg-slate-50/50 border-b p-8"><div className="text-left"><CardTitle className="text-xl font-black uppercase tracking-tight text-slate-800">Payment Method Breakdown</CardTitle><CardDescription className="text-xs font-bold uppercase tracking-widest text-slate-400 text-left">Analysis extracted from invoice notes. Click values to view drill-down.</CardDescription></div></CardHeader>
                    <CardContent className="p-0 text-left">
                        <div className="overflow-x-auto text-left">
                            <Table className="text-left">
                                <TableHeader className="text-left"><TableRow className="bg-slate-50/30 hover:bg-slate-50/30 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b text-left"><TableHead className="py-6 pl-10 text-left">MONTH</TableHead><TableHead className="py-6 text-right text-slate-900 font-black">TOTAL REV</TableHead><TableHead className="py-6 text-right text-indigo-600">PAY解</TableHead><TableHead className="py-6 text-right text-slate-600">CASH</TableHead><TableHead className="py-6 text-right text-blue-600">BBL 5267</TableHead><TableHead className="py-6 text-right text-blue-500">BBL 6786</TableHead><TableHead className="py-6 text-right text-emerald-600">KBANK</TableHead><TableHead className="py-6 text-right text-purple-600">SCB</TableHead><TableHead className="py-6 text-right text-orange-600">KTC</TableHead><TableHead className="py-6 text-right text-amber-600">BAY</TableHead><TableHead className="py-6 pr-10 text-right">OTHERS</TableHead></TableRow></TableHeader>
                                <TableBody className="text-left">
                                    {visibleStats.map((row) => {
                                        const mIdx = row.month - 1;
                                        return (
                                        <TableRow key={row.month} className="hover:bg-slate-50 transition-colors border-b border-slate-50 last:border-none text-slate-900 even:bg-slate-50/50 odd:bg-white text-left"><TableCell className="py-5 pl-10 font-black uppercase text-[11px] text-slate-400 text-left">{row.monthName}</TableCell><TableCell className="py-5 text-right"><button onClick={() => handleCellClick(mIdx, 'Total')} className="font-black text-slate-900 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.revenue === 0}>{`฿${row.revenue.toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'Paysolution')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['Paysolution'] === 0}>{`฿${row.methods['Paysolution'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'Cash')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['Cash'] === 0}>{`฿${row.methods['Cash'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'BBL 5267')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['BBL 5267'] === 0}>{`฿${row.methods['BBL 5267'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'BBL 6786')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['BBL 6786'] === 0}>{`฿${row.methods['BBL 6786'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'KBank')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['KBank'] === 0}>{`฿${row.methods['KBank'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'SCB')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['SCB'] === 0}>{`฿${row.methods['SCB'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'KTC')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['KTC'] === 0}>{`฿${row.methods['KTC'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'Bay')} className="font-bold text-slate-700 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['Bay'] === 0}>{`฿${row.methods['Bay'].toLocaleString()}`}</button></TableCell><TableCell className="py-5 pr-10 text-right text-left"><button onClick={() => handleCellClick(mIdx, 'Others')} className="font-bold text-slate-400 hover:text-blue-600 hover:underline transition-colors text-right w-full" disabled={row.methods['Others'] === 0}>{`฿${row.methods['Others'].toLocaleString()}`}</button></TableCell></TableRow>
                                    )})}
                                </TableBody>
                                <TableFooter className="bg-slate-900 text-white font-black text-left"><TableRow className="hover:bg-slate-900 text-left"><TableCell className="py-8 pl-10 uppercase text-[11px] font-black tracking-widest text-slate-400 text-left">TOTAL SELECTED</TableCell><TableCell className="text-right py-8"><button onClick={() => handleTotalMethodClick('Total')} className="text-xl font-black text-primary hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.revenue === 0}>{`฿${totals.revenue.toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('Paysolution')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['Paysolution'] === 0}>{`฿${totals.methods['Paysolution'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('Cash')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['Cash'] === 0}>{`฿${totals.methods['Cash'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('BBL 5267')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['BBL 5267'] === 0}>{`฿${totals.methods['BBL 5267'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('BBL 6786')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['BBL 6786'] === 0}>{`฿${totals.methods['BBL 6786'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('KBank')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['KBank'] === 0}>{`฿${totals.methods['KBank'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('SCB')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['SCB'] === 0}>{`฿${totals.methods['SCB'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('KTC')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['KTC'] === 0}>{`฿${totals.methods['KTC'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 text-left"><button onClick={() => handleTotalMethodClick('Bay')} className="text-sm font-bold hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['Bay'] === 0}>{`฿${totals.methods['Bay'].toLocaleString()}`}</button></TableCell><TableCell className="text-right py-8 pr-10 text-left"><button onClick={() => handleTotalMethodClick('Others')} className="text-sm font-bold text-slate-500 hover:text-white hover:underline transition-colors text-right w-full" disabled={totals.methods['Others'] === 0}>{`฿${totals.methods['Others'].toLocaleString()}`}</button></TableCell></TableRow></TableFooter>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <PaymentMethodDrilldownDialog 
                isOpen={isDrillDownOpen}
                onOpenChange={setIsDrillDownOpen}
                title={drillDownTitle}
                invoices={drillDownInvoices}
                branchName={selectedBranchId === 'all' ? 'All Branches' : branches?.find(b => b.id === selectedBranchId)?.name}
            />
        </div>
    );
}
