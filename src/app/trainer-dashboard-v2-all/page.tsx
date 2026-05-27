'use client';

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, getDocs } from 'firebase/firestore';
import type { Branch, GHLUser, GHLInvoice, GhlOpportunity, GHLAppointment, GHLCalendar } from '@/lib/types';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Building, Layers, Rows, Crown } from 'lucide-react';
import { BranchTrainerDashboardV2 } from '@/components/dashboard/trainer-dashboard-v2-branch';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { format } from 'date-fns';

const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 }).format(val || 0);
};

interface AggregatedTrainerStat {
    id: string;
    name: string;
    branchId: string;
    branchName: string;
    totalRevenue: number;
    show: number;
    won: number;
    training: number;
    wonPerShow: number;
    trainingConfirmedPerAll: number;
    trainingAll: number;
}

export default function TrainerDashboardV2AllPage() {
    const firestore = useFirestore();
    const searchParams = useSearchParams();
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
            } catch (e) {
                console.error("Error parsing date from URL", e);
            }
        }
        const today = new Date();
        const currentYear = today.getFullYear();
        const currentMonth = today.getMonth();
        return { from: new Date(currentYear, currentMonth - 1, 26), to: new Date(currentYear, currentMonth, 25) };
    });

    useEffect(() => {
        const fromParam = searchParams.get('from');
        const toParam = searchParams.get('to');
        if (fromParam && toParam) {
            try {
                const fromDate = new Date(fromParam.replace(/-/g, '/'));
                const toDate = new Date(toParam.replace(/-/g, '/'));
                 if (!isNaN(fromDate.getTime()) && !isNaN(toDate.getTime())) {
                    setDate({ from: fromDate, to: toDate });
                }
            } catch (e) {
                console.error("Error parsing date from URL", e);
            }
        }
    }, [searchParams]);

    const [viewMode, setViewMode] = useState<'byBranch' | 'allTrainers'>('byBranch');
    const [aggregatedStats, setAggregatedStats] = useState<AggregatedTrainerStat[]>([]);
    const [isAggregating, setIsAggregating] = useState(false);

    const branchesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
    }, [firestore]);

    const { data: branches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

    const calculateAndAggregateStats = useCallback(async () => {
        if (!branches || !date?.from || !firestore) return;

        setIsAggregating(true);
        const allStats: AggregatedTrainerStat[] = [];
        const fromDate = date.from;
        const toDate = date.to ? new Date(date.to) : new Date(date.from);
        if (date.to) toDate.setHours(23, 59, 59, 999);

        for (const branch of branches) {
            const [usersSnap, invoicesSnap, oppsSnap, apptsSnap, calendarsSnap] = await Promise.all([
                getDocs(query(collection(firestore, 'branches', branch.id, 'ghl_users'))),
                getDocs(query(collection(firestore, 'branches', branch.id, 'who_open_invoices'))),
                getDocs(query(collection(firestore, 'branches', branch.id, 'ghl_opportunities'))),
                getDocs(query(collection(firestore, 'branches', branch.id, 'ghl_appointments'))),
                getDocs(query(collection(firestore, 'branches', branch.id, 'ghl_calendars'))),
            ]);

            const ghlUsers = usersSnap.docs.map(d => d.data() as GHLUser);
            const whoOpenInvoices = invoicesSnap.docs.map(d => d.data() as GHLInvoice);
            const allOpportunities = oppsSnap.docs.map(d => d.data() as GhlOpportunity);
            const allAppointments = apptsSnap.docs.map(d => d.data() as GHLAppointment);
            const allCalendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);

            const trainers = ghlUsers.filter(user => user.jobPosition === 'Trainer');
            if (trainers.length === 0) continue;

            const ttCalendar = allCalendars.find(cal => cal.name === "T-T");
            const trainingCalendar = allCalendars.find(cal => cal.name === "Regular Training");

            trainers.forEach(trainer => {
                const totalRevenue = whoOpenInvoices
                    .filter(inv => inv.assignedTo === trainer.id && (inv.status === 'paid' || inv.status === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate)
                    .reduce((sum, inv) => sum + (inv.total || 0), 0);
                const showCount = allAppointments
                    .filter(app => {
                        const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                        return ttCalendar && app.calendarId === ttCalendar.id && ownerId === trainer.id && (app.appointmentStatus === 'confirmed' || app.status === 'showed') && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
                    }).length;
                const wonCount = allOpportunities
                    .filter(opp => {
                        const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
                        return opp.assignedTo === trainer.id && opp.status === 'won' && dateToUse && new Date(dateToUse) >= fromDate && new Date(dateToUse) <= toDate;
                    }).length;
                const trainingConfirmed = allAppointments
                    .filter(app => {
                        const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                        return trainingCalendar && app.calendarId === trainingCalendar.id && ownerId === trainer.id && (app.appointmentStatus === 'confirmed' || app.status === 'showed') && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
                    }).length;
                const trainingAll = allAppointments
                    .filter(app => {
                        const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                        return trainingCalendar && app.calendarId === trainingCalendar.id && ownerId === trainer.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
                    }).length;
                const wonPerShow = showCount > 0 ? (wonCount / showCount) * 100 : 0;
                const trainingConfirmedPerAll = trainingAll > 0 ? (trainingConfirmed / trainingAll) * 100 : 0;

                if (totalRevenue > 0 || showCount > 0 || wonCount > 0 || trainingConfirmed > 0) {
                    allStats.push({
                        id: trainer.id, name: trainer.name, branchId: branch.id, branchName: branch.name,
                        totalRevenue, show: showCount, won: wonCount, training: trainingConfirmed,
                        wonPerShow, trainingConfirmedPerAll, trainingAll,
                    });
                }
            });
        }
        setAggregatedStats(allStats.sort((a, b) => b.totalRevenue - a.totalRevenue));
        setIsAggregating(false);
    }, [branches, date, firestore]);

    useEffect(() => {
        if (viewMode === 'allTrainers') {
            calculateAndAggregateStats();
        }
    }, [viewMode, calculateAndAggregateStats, date]);

    return (
        <div className="p-4 sm:p-8">
            <Card>
                <CardHeader>
                    <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                        <div>
                            <CardTitle>Trainer Dashboard V2 All</CardTitle>
                            <CardDescription>
                                Trainer performance summary across all branches.
                            </CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                onClick={() => setViewMode(prev => prev === 'byBranch' ? 'allTrainers' : 'byBranch')}
                            >
                                {viewMode === 'byBranch' ? <Rows className="mr-2 h-4 w-4" /> : <Layers className="mr-2 h-4 w-4" />}
                                {viewMode === 'byBranch' ? 'View All Trainers' : 'Group by Branch'}
                            </Button>
                            <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="space-y-8">
                    {isLoadingBranches ? (
                         <div className="flex flex-col items-center justify-center min-h-[300px] text-muted-foreground">
                            <Loader2 className="h-8 w-8 animate-spin" />
                            <p className="mt-4">Loading branches...</p>
                        </div>
                    ) : viewMode === 'byBranch' ? (
                        branches && branches.length > 0 ? (
                            branches.map(branch => (
                                <BranchTrainerDashboardV2 key={branch.id} branch={branch} dateRange={date} sourcePage="all" />
                            ))
                        ) : (
                            <div className="flex flex-col items-center justify-center min-h-[300px] text-muted-foreground">
                                <Building className="h-8 w-8" />
                                <p className="mt-4">No branches found. Please add branches in the management section.</p>
                            </div>
                        )
                    ) : (
                        isAggregating ? (
                            <div className="flex flex-col items-center justify-center min-h-[300px] text-muted-foreground">
                                <Loader2 className="h-8 w-8 animate-spin" />
                                <p className="mt-4">Aggregating data from all branches...</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto border rounded-lg">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[50px] text-center uppercase text-xs text-muted-foreground">#</TableHead>
                                            <TableHead className="uppercase text-xs text-muted-foreground">Trainer</TableHead>
                                            <TableHead className="uppercase text-xs text-muted-foreground">Branch</TableHead>
                                            <TableHead className="text-right uppercase text-xs text-muted-foreground">Total Revenue</TableHead>
                                            <TableHead className="text-right uppercase text-xs text-muted-foreground">SHOW</TableHead>
                                            <TableHead className="text-right uppercase text-xs text-muted-foreground">WON</TableHead>
                                            <TableHead className="text-right uppercase text-xs text-muted-foreground">TRAINING</TableHead>
                                            <TableHead className="text-right uppercase text-xs text-muted-foreground">% WON/SHOW</TableHead>
                                            <TableHead className="text-right uppercase text-xs text-muted-foreground">% TRAINING</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {aggregatedStats.map((stat, index) => (
                                            <TableRow key={`${stat.branchId}-${stat.id}`}>
                                                <TableCell className="text-center font-medium">
                                                    {index === 0 ? (
                                                        <Crown className="mx-auto h-5 w-5 text-amber-500" />
                                                    ) : (
                                                        index + 1
                                                    )}
                                                </TableCell>
                                                <TableCell className="font-medium">
                                                    <Link
                                                        href={`/trainer-daily-stats?trainerId=${stat.id}&branchId=${stat.branchId}&from=${date?.from ? format(date.from, 'yyyy-MM-dd') : ''}&to=${date?.to ? format(date.to, 'yyyy-MM-dd') : ''}&ref=trainer-dashboard-v2-all`}
                                                        className="text-primary hover:underline"
                                                    >
                                                        {stat.name}
                                                    </Link>
                                                </TableCell>
                                                <TableCell>{stat.branchName}</TableCell>
                                                <TableCell className="text-right font-semibold text-blue-600">{formatCurrency(stat.totalRevenue)}</TableCell>
                                                <TableCell className="text-right">{stat.show}</TableCell>
                                                <TableCell className="text-right font-semibold text-green-600">{stat.won}</TableCell>
                                                <TableCell className="text-right">{stat.training}</TableCell>
                                                <TableCell className={cn("text-right font-semibold", stat.show === 0 ? '' : stat.wonPerShow >= 50 ? 'text-green-600' : 'text-red-600')}>
                                                    {stat.wonPerShow.toFixed(1)}% ({stat.won}/{stat.show})
                                                </TableCell>
                                                <TableCell className={cn("text-right font-semibold", stat.trainingAll === 0 ? '' : stat.trainingConfirmedPerAll >= 80 ? 'text-green-600' : 'text-red-600')}>
                                                    {stat.trainingConfirmedPerAll.toFixed(1)}% ({stat.training}/{stat.trainingAll})
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
