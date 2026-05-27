
'use client';

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import type { Branch } from '@/lib/types';
import type { DateRange } from 'react-day-picker';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Building } from 'lucide-react';
import { BranchTrainerDashboardV2 } from '@/components/dashboard/trainer-dashboard-v2-branch';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';

export default function TrainerDashboardV2SingleBranchPage() {
    const firestore = useFirestore();
    const searchParams = useSearchParams();
    const branchId = searchParams.get('branchId');

    const [date, setDate] = useState<DateRange | undefined>(() => {
        const today = new Date();
        const currentYear = today.getFullYear();
        const currentMonth = today.getMonth();
        return { from: new Date(currentYear, currentMonth - 1, 26), to: new Date(currentYear, currentMonth, 25) };
    });
    
    const branchQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return doc(firestore, 'branches', branchId);
    }, [firestore, branchId]);

    const { data: branch, isLoading: isLoadingBranch } = useDoc<Branch>(branchQuery);

    if (!branchId) {
        return (
            <div className="p-4 sm:p-8">
                 <div className="flex flex-col items-center justify-center text-center min-h-[400px]">
                    <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                        <Building className="h-12 w-12 text-muted-foreground" />
                    </div>
                    <h3 className="mt-4 text-lg font-semibold">Please Select a Branch</h3>
                    <p className="text-muted-foreground">Choose a branch from the sidebar to view its Trainer Dashboard.</p>
                </div>
            </div>
        );
    }
    
    return (
        <div className="p-4 sm:p-8">
            <Card>
                <CardHeader>
                    <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                        <div>
                            <CardTitle>Trainer Dashboard V2</CardTitle>
                            <CardDescription>
                                {isLoadingBranch ? 'Loading...' : `Trainer performance summary for ${branch?.name}`}
                            </CardDescription>
                        </div>
                         <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
                    </div>
                </CardHeader>
                <CardContent className="space-y-8">
                    {isLoadingBranch ? (
                        <div className="flex items-center justify-center min-h-[300px] text-muted-foreground">
                            <Loader2 className="h-8 w-8 animate-spin mr-3" />
                            Loading branch data...
                        </div>
                    ) : branch ? (
                        <BranchTrainerDashboardV2 branch={branch} dateRange={date} sourcePage="single" />
                    ) : (
                        <div className="flex items-center justify-center min-h-[300px] text-muted-foreground">
                            <Building className="h-8 w-8 mr-3" />
                            Branch not found.
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
