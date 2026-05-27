
'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query } from 'firebase/firestore';
import type { Branch, GHLUser, GHLInvoice, GhlOpportunity, GHLAppointment, GHLCalendar, GHLContact } from '@/lib/types';
import type { DateRange } from 'react-day-picker';
import { Loader2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { Button } from '../ui/button';

interface BranchTrainerDashboardV2Props {
  branch: Branch;
  dateRange: DateRange | undefined;
  sourcePage: 'single' | 'all';
}

export const BranchTrainerDashboardV2: React.FC<BranchTrainerDashboardV2Props> = ({ branch, dateRange, sourcePage }) => {
    const firestore = useFirestore();
    const branchId = branch.id;

    // --- Firebase Queries ---
    const usersQuery = useMemoFirebase(() => query(collection(firestore, 'branches', branchId, 'ghl_users')), [firestore, branchId]);
    const invoicesQuery = useMemoFirebase(() => query(collection(firestore, 'branches', branchId, 'who_open_invoices')), [firestore, branchId]);
    const opportunitiesQuery = useMemoFirebase(() => query(collection(firestore, 'branches', branchId, 'ghl_opportunities')), [firestore, branchId]);
    const appointmentsQuery = useMemoFirebase(() => query(collection(firestore, 'branches', branchId, 'ghl_appointments')), [firestore, branchId]);
    const calendarsQuery = useMemoFirebase(() => query(collection(firestore, 'branches', branchId, 'ghl_calendars')), [firestore, branchId]);
    const contactsQuery = useMemoFirebase(() => query(collection(firestore, 'branches', branchId, 'ghl_contacts')), [firestore, branchId]);

    const { data: ghlUsers, isLoading: isLoadingUsers } = useCollection<GHLUser>(usersQuery);
    const { data: whoOpenInvoices, isLoading: isLoadingInvoices } = useCollection<GHLInvoice>(invoicesQuery);
    const { data: allOpportunities, isLoading: isLoadingOpps } = useCollection<GhlOpportunity>(opportunitiesQuery);
    const { data: allAppointments, isLoading: isLoadingAppts } = useCollection<GHLAppointment>(appointmentsQuery);
    const { data: allCalendars, isLoading: isLoadingCalendars } = useCollection<GHLCalendar>(calendarsQuery);

    const formatCurrency = (val: number) => {
      return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 }).format(val || 0);
    };

    const trainerStats = useMemo(() => {
        if (!ghlUsers || !whoOpenInvoices || !allOpportunities || !allAppointments || !allCalendars || !dateRange?.from) return [];

        const trainers = ghlUsers.filter(user => user.jobPosition === 'Trainer');
        if (trainers.length === 0) return [];
        
        const fromDate = dateRange.from;
        const toDate = dateRange.to ? new Date(dateRange.to) : new Date(dateRange.from);
        if (dateRange.to) toDate.setHours(23, 59, 59, 999);

        const ttCalendar = allCalendars.find(cal => cal.name === "T-T");
        const trainingCalendar = allCalendars.find(cal => cal.name === "Regular Training");

        return trainers.map(trainer => {
            // Total Revenue
            const totalRevenue = whoOpenInvoices
                .filter(inv => inv.assignedTo === trainer.id && (inv.status === 'paid' || inv.status === 'partially_paid') && inv.createdAt && new Date(inv.createdAt) >= fromDate && new Date(inv.createdAt) <= toDate)
                .reduce((sum, inv) => sum + (inv.total || 0), 0);

            // Show
            const showCount = allAppointments
                .filter(app => {
                    const appointmentOwnerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                    return ttCalendar && app.calendarId === ttCalendar.id && appointmentOwnerId === trainer.id && (app.appointmentStatus === 'confirmed' || app.status === 'showed') && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
                }).length;
                
            // Won
            const wonCount = allOpportunities
                .filter(opp => {
                    const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
                    return opp.assignedTo === trainer.id && opp.status === 'won' && dateToUse && new Date(dateToUse) >= fromDate && new Date(dateToUse) <= toDate;
                }).length;

            // Training
            const trainingConfirmed = allAppointments
                 .filter(app => {
                    const appointmentOwnerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                    return trainingCalendar && app.calendarId === trainingCalendar.id && appointmentOwnerId === trainer.id && (app.appointmentStatus === 'confirmed' || app.status === 'showed') && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
                }).length;

            const trainingAll = allAppointments
                .filter(app => {
                    const appointmentOwnerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                    return trainingCalendar && app.calendarId === trainingCalendar.id && appointmentOwnerId === trainer.id && app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate;
                }).length;
            
            const wonPerShow = showCount > 0 ? (wonCount / showCount) * 100 : 0;
            const trainingConfirmedPerAll = trainingAll > 0 ? (trainingConfirmed / trainingAll) * 100 : 0;

            return {
                id: trainer.id,
                name: trainer.name,
                totalRevenue,
                show: showCount,
                won: wonCount,
                training: trainingConfirmed,
                wonPerShow,
                trainingConfirmedPerAll,
                trainingAll
            };
        }).filter(stat => stat.totalRevenue > 0 || stat.show > 0 || stat.won > 0 || stat.training > 0);

    }, [ghlUsers, whoOpenInvoices, allOpportunities, allAppointments, allCalendars, dateRange]);
    

    const isLoading = isLoadingUsers || isLoadingInvoices || isLoadingOpps || isLoadingAppts || isLoadingCalendars;

    if (isLoading) {
        return <div className="text-center p-4"><Loader2 className="animate-spin inline-block text-muted-foreground" /></div>;
    }

    if (!trainerStats || trainerStats.length === 0) {
        return <div className="text-sm p-4 text-center text-muted-foreground">No trainer activity for {branch.name} in this period.</div>;
    }

    return (
        <>
            <Card>
                <CardHeader>
                    <CardTitle>{branch.name}</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[250px] uppercase text-xs text-muted-foreground">Trainer</TableHead>
                                    <TableHead className="text-right uppercase text-xs text-muted-foreground">Total Revenue</TableHead>
                                    <TableHead className="text-right uppercase text-xs text-muted-foreground bg-pink-50/50">SHOW</TableHead>
                                    <TableHead className="text-right uppercase text-xs text-muted-foreground bg-green-50/50">WON</TableHead>
                                    <TableHead className="text-right uppercase text-xs text-muted-foreground bg-yellow-50/50">TRAINING</TableHead>
                                    <TableHead className="text-right uppercase text-xs text-muted-foreground bg-purple-50/50">% WON/SHOW</TableHead>
                                    <TableHead className="text-right uppercase text-xs text-muted-foreground bg-sky-50/50">% TRAINING CONFIRMED/ALL</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {trainerStats.map(stat => (
                                    (sourcePage === 'all' && stat.totalRevenue === 0 && stat.show === 0 && stat.won === 0 && stat.training === 0) ? null :
                                     <TableRow key={stat.id} className="[&:nth-child(even)]:bg-muted/30">
                                         <TableCell className="font-medium">
                                             <Link
                                                 href={`/trainer-daily-stats?trainerId=${stat.id}&branchId=${branch.id}&from=${dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : ''}&to=${dateRange?.to ? format(dateRange.to, 'yyyy-MM-dd') : ''}&ref=${sourcePage === 'all' ? 'trainer-dashboard-v2-all' : 'trainer-dashboard-v2'}`}
                                                 className="text-primary hover:underline"
                                             >
                                                 {stat.name}
                                             </Link>
                                         </TableCell>
                                         <TableCell className="text-right font-semibold text-blue-600">{formatCurrency(stat.totalRevenue)}</TableCell>
                                         <TableCell className="text-right bg-pink-50/50">{stat.show}</TableCell>
                                        <TableCell className="text-right font-semibold text-green-600 bg-green-50/50">{stat.won}</TableCell>
                                         <TableCell className="text-right bg-yellow-50/50">
                                            <Button variant="link" asChild className="font-semibold p-0 h-auto" disabled={stat.training === 0}>
                                                <Link href={`/training-appointments?branchId=${branch.id}&trainerId=${stat.id}&from=${dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : ''}&to=${dateRange?.to ? format(dateRange.to, 'yyyy-MM-dd') : ''}&ref=${sourcePage === 'all' ? 'trainer-dashboard-v2-all' : 'trainer-dashboard-v2'}&ref_from=${dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : ''}&ref_to=${dateRange?.to ? format(dateRange.to, 'yyyy-MM-dd') : ''}`}>
                                                 {stat.training}
                                                </Link>
                                            </Button>
                                         </TableCell>
                                         <TableCell className={cn("text-right font-semibold bg-purple-50/50", stat.show === 0 ? '' : stat.wonPerShow >= 50 ? 'text-green-600' : 'text-red-600')}>
                                             {stat.wonPerShow.toFixed(1)}% ({stat.won}/{stat.show})
                                         </TableCell>
                                         <TableCell className={cn("text-right font-semibold bg-sky-50/50", stat.trainingAll === 0 ? '' : stat.trainingConfirmedPerAll >= 80 ? 'text-green-600' : 'text-red-600')}>
                                             {stat.trainingConfirmedPerAll.toFixed(1)}% ({stat.training}/{stat.trainingAll})
                                         </TableCell>
                                     </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </>
    );
};
