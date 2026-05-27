
'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { format, startOfWeek, endOfWeek, subWeeks, startOfMonth, endOfMonth, startOfYear, endOfYear, subDays } from "date-fns"
import { 
  Loader2, 
  Target, 
  DollarSign, 
  Calendar as CalendarIcon, 
  Building,
  Sparkles,
  Settings,
  Key,
  ExternalLink,
} from 'lucide-react';
import { useFirestore, useDoc, useMemoFirebase, useCollection, useUser } from '@/firebase';
import { doc, collection, query, orderBy, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GhlOpportunity, GHLUser, GHLCalendar, GHLAppointment, GHLInvoice } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { 
    Dialog, 
    DialogContent, 
    DialogHeader, 
    DialogTitle, 
    DialogDescription,
    DialogFooter
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { DateRange } from 'react-day-picker';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';


const GhlOpportunitiesPage = () => {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { user } = useUser();
  const branchId = useSearchParams().get('branchId');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- State: Data & UI ---
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  // --- State: Date for Trainer Dashboard ---
  const [date, setDate] = useState<DateRange | undefined>(() => {
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth();
    const startDate = new Date(currentYear, currentMonth - 1, 26);
    const endDate = new Date(currentYear, currentMonth, 25);
    return { from: startDate, to: endDate };
  });
  
  // --- AI Summary State ---
  const [salesSummary, setSalesSummary] = useState<any[] | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  
  // --- Member Details Modal State ---
  const [selectedEmployeeForMB, setSelectedEmployeeForMB] = useState<any | null>(null);
  const [mbOpportunities, setMbOpportunities] = useState<GhlOpportunity[]>([]);
  const [isMbDialogOpen, setIsMbDialogOpen] = useState(false);

  // --- OpenRouter State ---
  const [openRouterApiKey, setOpenRouterApiKey] = useState('');
  const [openRouterModel, setOpenRouterModel] = useState('');


  const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const opportunitiesQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_opportunities'), orderBy('createdAt', 'desc'));
  }, [firestore, branchId]);

  const { data: allOpportunitiesFromFirestore, isLoading: isFirestoreLoading } = useCollection<GhlOpportunity>(opportunitiesQuery);

  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'));
  }, [firestore, branchId]);

  const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const ghlCalendarsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_calendars'));
  }, [firestore, branchId]);
  const { data: ghlCalendars, isLoading: isGhlCalendarsLoading } = useCollection<GHLCalendar>(ghlCalendarsQuery);

  const ghlAppointmentsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_appointments'));
  }, [firestore, branchId]);
  const { data: ghlAppointments, isLoading: isGhlAppointmentsLoading } = useCollection<GHLAppointment>(ghlAppointmentsQuery);

  const ghlInvoicesQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_invoices'));
  }, [firestore, branchId]);
  const { data: allInvoicesFromFirestore, isLoading: isLoadingGhlInvoices } = useCollection<GHLInvoice>(ghlInvoicesQuery);

  const settingsRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'settings', user.uid) : null, [firestore, user]);
  const { data: userSettings, isLoading: isLoadingSettings } = useDoc<any>(settingsRef);

  useEffect(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    if (!isLoadingSettings) {
      if (userSettings) {
        setOpenRouterApiKey(userSettings.openRouterApiKey || '');
        setOpenRouterModel(userSettings.openRouterModel || 'meta-llama/llama-3-8b-instruct:free');
      } else if (branchId) {
        toastTimerRef.current = setTimeout(() => {
          toast({
            title: 'ตั้งค่า OpenRouter',
            description: (
              <span>
                กรุณาไปที่หน้า{' '}
                <a href="/settings" className="font-bold underline">Settings</a>{' '}
                เพื่อใส่ API Key ของ OpenRouter และใช้งานฟีเจอร์สรุปยอดขาย
              </span>
            ),
            variant: 'destructive',
          });
        }, 10000); // 10 seconds delay
      }
    }
    
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [userSettings, isLoadingSettings, branchId, toast]);


  // --- AI Summary Effect using OpenRouter ---
  useEffect(() => {
    const generateSalesSummaryWithOpenRouter = async () => {
        if (!allInvoicesFromFirestore || !date?.from) {
            setSalesSummary(null);
            return;
        }
        if (!openRouterApiKey) {
            return; // Don't run if API key is not set
        }

        setIsSummarizing(true);

        const fromDate = date.from;
        const toDate = date.to ? new Date(date.to) : new Date();
        if (date.to) {
            toDate.setHours(23, 59, 59, 999);
        }

        const relevantInvoices = allInvoicesFromFirestore.filter(inv => {
            if (!inv.createdAt || inv.status !== 'paid') return false;
            const invoiceDate = new Date(inv.createdAt);
            return invoiceDate >= fromDate && invoiceDate <= toDate;
        });

        if (relevantInvoices.length === 0) {
            setSalesSummary([]);
            setIsSummarizing(false);
            return;
        }

        try {
            const invoicesForAI = relevantInvoices.map(inv => ({
                termsNotes: inv.termsNotes || '',
                total: typeof inv.total === 'number' ? inv.total : 0,
            }));
            
            const prompt = `You are an expert accounting assistant. Your task is to analyze a list of paid invoices and summarize sales by the name of the person mentioned in the 'termsNotes'. The 'termsNotes' field often contains transaction details like "CC BBL5267 K.Somchai" or "Paid via QR - Note: Alex". 'K.' is a title in Thai, similar to Mr./Ms. Instructions: 1. Go through each invoice provided in the input. 2. From the 'termsNotes' of each invoice, extract the person's name (e.g., 'Somchai', 'Alex'). 3. Group the invoices by the identified names. If you find similar names, treat them as the same person. 4. For each name, calculate the sum of all their invoice 'total' amounts. 5. Also, count how many invoices are associated with each name. 6. Return ONLY a valid JSON object with the following structure: { "summary": [{ "name": "string", "totalAmount": number, "invoiceCount": number }] }. Do not include any other text or markdown. 7. If you cannot identify a name in a note, you can group it under "Unidentified". Do not include entries with zero amount or count. Analyze the following invoices: ${"'''" + JSON.stringify(invoicesForAI) + "'''"}`;

            const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${openRouterApiKey}`,
                  "HTTP-Referer": window.location.href,
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  "model": openRouterModel,
                  "messages": [{ role: 'user', content: prompt }],
                  "response_format": { "type": "json_object" }
                })
              });
        
              if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อกับ OpenRouter');
              }
        
              const data = await response.json();
              const botResponseContent = data.choices[0].message.content;
              const result = JSON.parse(botResponseContent);

            setSalesSummary(result.summary || []);

        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'AI Sales Summary Failed',
                description: error.message || 'Could not generate sales summary via OpenRouter.',
            });
            setSalesSummary(null);
        } finally {
            setIsSummarizing(false);
        }
    };

    generateSalesSummaryWithOpenRouter();
  }, [allInvoicesFromFirestore, date, toast, openRouterApiKey, openRouterModel]);


  const fetchPipelines = useCallback(async () => {
    if (!branch) return;
    const accessToken = branch.opportunitiesV2ApiKey;
    const locationId = branch.opportunitiesLocationId;
    if (!accessToken || !locationId) return;

    try {
      const url = `https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${locationId.trim()}`;
      const response = await fetch(url, { method: 'GET', headers: {
          'Authorization': `Bearer ${accessToken.trim()}`,
          'Version': '2021-07-28',
          'Accept': 'application/json'
      }});
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `Error fetching pipelines: ${response.status}`);
      }
      const data = await response.json();
      setPipelines(data.pipelines || []);
    } catch (err: any) {
      console.warn("Could not fetch pipelines for member summary:", err.message);
      setError("Could not fetch pipelines. Member data might be incomplete.");
    }
  }, [branch]);

  useEffect(() => {
    if (branch) {
      fetchPipelines();
    }
  }, [branch, fetchPipelines]);

  const handleViewMB = (employee: any) => {
    if (!allOpportunitiesFromFirestore || !pipelines) return;

    const currentMembersPipeline = pipelines.find(p => p.name === "Current Members");
    if (!currentMembersPipeline) {
        toast({ variant: 'destructive', title: 'Pipeline not found', description: '"Current Members" pipeline is required to view members.' });
        return;
    }

    const members = allOpportunitiesFromFirestore.filter(
        opp => opp.pipelineId === currentMembersPipeline.id && opp.assignedTo === employee.id
    );

    setSelectedEmployeeForMB(employee);
    setMbOpportunities(members);
    setIsMbDialogOpen(true);
  };
  
  // --- Calculate Stats ---
  const trainerSummaryData = useMemo(() => {
    if (!ghlUsers || !allOpportunitiesFromFirestore || !ghlCalendars || !ghlAppointments || !date?.from) {
        return [];
    }

    const fromDate = date.from;
    const toDate = date.to ? new Date(date.to) : new Date();
    if (date.to) {
        toDate.setHours(23, 59, 59, 999);
    }

    const ttCalendar = ghlCalendars.find(cal => cal.name === "T-T");
    const trainingCalendar = ghlCalendars.find(cal => cal.name === "Regular Training");
    const currentMembersPipeline = pipelines.find(p => p.name === "Current Members");

    const activeUsers = ghlUsers.map(user => {
        const userWonOpps = allOpportunitiesFromFirestore.filter(opp => {
            if (opp.assignedTo !== user.id || opp.status !== 'won') return false;
            const dateToUse = opp.lastStatusChangeAt || opp.updatedAt || opp.createdAt;
            if (!dateToUse) return false;
            const wonDate = new Date(dateToUse);
            return wonDate >= fromDate && wonDate <= toDate;
        });

        const wonCount = userWonOpps.length;

        let ttCount = 0;
        if (ttCalendar) {
            ttCount = ghlAppointments.filter(app => {
                const appointmentOwnerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                if (app.calendarId !== ttCalendar.id) return false;
                if (appointmentOwnerId !== user.id) return false;
                if ((app.appointmentStatus || app.status)?.toLowerCase() !== 'confirmed') return false;
                if (!app.startTime) return false;
                const appDate = new Date(app.startTime);
                return appDate >= fromDate && appDate <= toDate;
            }).length;
        }

        let rtActionCount = 0;
        if (trainingCalendar) {
            rtActionCount = ghlAppointments.filter(app => {
                const appointmentOwnerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                if (app.calendarId !== trainingCalendar.id) return false;
                if (appointmentOwnerId !== user.id) return false;
                if ((app.appointmentStatus || app.status)?.toLowerCase() !== 'confirmed') return false;
                if (!app.startTime) return false;
                const appDate = new Date(app.startTime);
                return appDate >= fromDate && appDate <= toDate;
            }).length;
        }

        let mbCount = 0;
        if (currentMembersPipeline) {
            mbCount = allOpportunitiesFromFirestore.filter(opp => 
                opp.pipelineId === currentMembersPipeline.id && opp.assignedTo === user.id
            ).length;
        }
        
        const closingRate = ttCount > 0 ? (wonCount / ttCount) * 100 : 0;
        
        const rtTagetValue = mbCount * 4 * 0.7;
        const rtPercentValue = rtTagetValue > 0 ? (rtActionCount / rtTagetValue) * 100 : 0;

        let soldActionAmount = 0;
        if (salesSummary) {
          const userNameLower = user.name.toLowerCase();
          salesSummary.forEach(sale => {
              if (userNameLower.includes(sale.name.toLowerCase()) || sale.name.toLowerCase().includes(userNameLower)) {
                  soldActionAmount += sale.totalAmount;
              }
          });
        }

        return {
            id: user.id,
            name: user.name,
            mb: mbCount,
            soldTarget: '$350,000', // Static for now
            soldAction: soldActionAmount,
            tt: ttCount,
            won: wonCount,
            percent: closingRate,
            rtTaget: rtTagetValue,
            rtAction: rtActionCount,
            rtPercent: rtPercentValue,
            f2fTaget: 1, // Static
            f2fAction: 0, // Static
            renew: 0, // Static
            renewUp: 0, // Static
        };
    }).filter(Boolean) as any[];
    
    // Filter users based on actions
    const activeUsersWithData = activeUsers.filter(user => {
      // Must have RT Action
      if (user.rtAction <= 0) {
        return false;
      }
      // If sales summary is ready, must also have sold action
      if (salesSummary) { 
        return user.soldAction > 0;
      }
      // If sales summary is not ready yet, show if they have RT action
      return true;
    });

    return activeUsersWithData;
  }, [ghlUsers, allOpportunitiesFromFirestore, ghlCalendars, ghlAppointments, date, pipelines, salesSummary]);

  const isLoading = isBranchLoading || isFirestoreLoading || isLoadingGhlUsers || isGhlCalendarsLoading || isGhlAppointmentsLoading || isLoadingGhlInvoices || isLoadingSettings;
  const isDashboardLoading = isLoading || isSummarizing;

  const totalSoldAction = trainerSummaryData.reduce((acc, emp) => acc + (emp.soldAction || 0), 0);
  const totalMB = trainerSummaryData.reduce((acc, emp) => acc + emp.mb, 0);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 }).format(val || 0);
  };
  
  const formatDate = (isoString: string) => {
    if (!isoString) return '-';
    return new Date(isoString).toLocaleDateString('th-TH', { 
      day: 'numeric', month: 'short', year: '2-digit'
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 flex flex-col relative">
      <main className="max-w-7xl mx-auto px-4 py-6 w-full">
      {branchId ? (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3">
                <Building className="h-5 w-5 text-blue-600" />
                {isBranchLoading ? (
                <p className="text-sm text-blue-800">Loading branch info...</p>
                ) : branch ? (
                <p className="text-sm text-blue-800">
                    Viewing Trainer Dashboard for branch: <span className="font-semibold">{branch.name}</span>
                </p>
                ) : (
                <p className="text-sm text-red-800">Branch with ID "{branchId}" not found.</p>
                )}
            </div>
        ): (
             <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
                <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Building className="w-8 h-8 text-slate-400" />
                </div>
                <h3 className="text-slate-800 font-semibold text-lg">Please select a branch</h3>
                <p className="text-slate-500 text-sm mt-1">Select a branch to view opportunities.</p>
            </div>
        )}
        
        {branchId && (
            isDashboardLoading ? (
                <Card className="mb-6 flex items-center justify-center min-h-[400px]">
                    <div className="text-center text-muted-foreground">
                        <Loader2 className="h-10 w-10 animate-spin mx-auto" />
                        <p className="mt-4 font-semibold">Loading Trainer Dashboard...</p>
                        <p className="text-sm mt-1">
                            {isLoading ? 'Fetching data from database...' : 'Analyzing sales data with AI...'}
                        </p>
                    </div>
                </Card>
            ) : (
                <Card className="mb-6">
                    <CardHeader>
                        <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                            <div>
                            <CardTitle>Trainer Dashboard</CardTitle>
                            <CardDescription>
                                {`Data for ${branch?.name}`}
                            </CardDescription>
                            </div>
                            <div className="flex items-end gap-2">
                                <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Date Range</label>
                                <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
                                </div>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="overflow-x-auto">
                            <Table className="min-w-full divide-y divide-gray-200 border">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead rowSpan={2} className="text-center font-semibold text-black align-middle w-[150px]">Target</TableHead>
                                        <TableHead rowSpan={2} className="text-center font-semibold text-black align-middle">Employee</TableHead>
                                        <TableHead rowSpan={2} className="text-center font-semibold text-black align-middle">MB</TableHead>
                                        <TableHead colSpan={2} className="text-center font-semibold text-black bg-blue-50">Sold</TableHead>
                                        <TableHead colSpan={3} className="text-center font-semibold text-black bg-green-50">Closing late</TableHead>
                                        <TableHead colSpan={3} className="text-center font-semibold text-black bg-orange-50">RT</TableHead>
                                        <TableHead colSpan={2} className="text-center font-semibold text-black bg-purple-50">F2F</TableHead>
                                        <TableHead colSpan={2} className="text-center font-semibold text-black bg-pink-50">Renew</TableHead>
                                    </TableRow>
                                    <TableRow>
                                        <TableHead className="text-center font-semibold text-black bg-blue-50">Target</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-blue-50">Action</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-green-50">TT</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-green-50">Won</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-green-50">%</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-orange-50">Target</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-orange-50">Action</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-orange-50">%</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-purple-50">Target</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-purple-50">Action</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-pink-50">Renew</TableHead>
                                        <TableHead className="text-center font-semibold text-black bg-pink-50">Up</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {trainerSummaryData.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={15} className="text-center h-24">
                                                No trainer data to display. Select a date range to begin.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        <>
                                            {trainerSummaryData.map((employee, empIndex) => (
                                                <TableRow key={employee.id}>
                                                    {empIndex === 0 && (
                                                        <TableCell rowSpan={trainerSummaryData.length} className="font-bold align-top">
                                                            <div>{branch?.name}</div>
                                                            <div>$1,000,000.00</div>
                                                        </TableCell>
                                                    )}
                                                    <TableCell className="font-semibold">
                                                    <button onClick={() => handleViewMB(employee)} className="text-blue-600 hover:underline text-left">
                                                        {employee.name}
                                                    </button>
                                                    </TableCell>
                                                    <TableCell className="text-center">{employee.mb}</TableCell>
                                                    <TableCell className="text-center bg-blue-50">{employee.soldTarget}</TableCell>
                                                    <TableCell className={`${"text-center"} ${employee.soldAction >= 350000 ? 'text-green-500' : ''} bg-blue-50`}>
                                                        {isSummarizing ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : formatCurrency(employee.soldAction)}
                                                    </TableCell>
                                                    <TableCell className="text-center bg-green-50 font-bold text-lg">{employee.tt}</TableCell>
                                                    <TableCell className="text-center bg-green-50 font-bold text-lg">{employee.won}</TableCell>
                                                    <TableCell className="text-center bg-green-50">{employee.percent.toFixed(1)}%</TableCell>
                                                    <TableCell className="text-center bg-orange-50">{employee.rtTaget.toLocaleString(undefined, { maximumFractionDigits: 1 })}</TableCell>
                                                    <TableCell className="text-center bg-orange-50">{employee.rtAction}</TableCell>
                                                    <TableCell className="text-center bg-orange-50">{employee.rtPercent.toFixed(1)}%</TableCell>
                                                    <TableCell className="text-center bg-purple-50">{employee.f2fTaget}</TableCell>
                                                    <TableCell className="text-center bg-purple-50">{employee.f2fAction}</TableCell>
                                                    <TableCell className="text-center bg-pink-50">{employee.renew}</TableCell>
                                                    <TableCell className="text-center bg-pink-50">{employee.renewUp}</TableCell>
                                                </TableRow>
                                            ))}
                                            <TableRow className="bg-blue-100 font-bold">
                                                <TableCell colSpan={4} className="text-right">Total Sold</TableCell>
                                                <TableCell className="text-center">
                                                    {isSummarizing ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : formatCurrency(totalSoldAction)}
                                                </TableCell>
                                                <TableCell colSpan={10}></TableCell>
                                            </TableRow>
                                            <TableRow className="bg-red-50 font-bold">
                                                <TableCell colSpan={2} className="text-right font-bold">Total MB</TableCell>
                                                <TableCell className="text-center font-bold">{totalMB}</TableCell>
                                                <TableCell colSpan={12}></TableCell>
                                            </TableRow>
                                        </>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )
        )}
      </main>

      <Dialog open={isMbDialogOpen} onOpenChange={setIsMbDialogOpen}>
        <DialogContent className="max-w-4xl">
            <DialogHeader>
                <DialogTitle>Members for {selectedEmployeeForMB?.name}</DialogTitle>
                <DialogDescription>
                    List of opportunities in the "Current Members" pipeline assigned to {selectedEmployeeForMB?.name}.
                </DialogDescription>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Customer</TableHead>
                            <TableHead>Contact Info</TableHead>
                            <TableHead>Value</TableHead>
                            <TableHead>Date Added</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {mbOpportunities.length > 0 ? (
                            mbOpportunities.map(opp => (
                                <TableRow key={opp.id}>
                                    <TableCell className="font-medium">{opp.contact?.name || opp.name}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-col gap-1 text-xs">
                                            {opp.contact?.email && <span>{opp.contact.email}</span>}
                                            {opp.contact?.phone && <span>{opp.contact.phone}</span>}
                                        </div>
                                    </TableCell>
                                    <TableCell>{formatCurrency(opp.monetaryValue)}</TableCell>
                                    <TableCell>{formatDate(opp.createdAt)}</TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={4} className="text-center h-24">No members found.</TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </DialogContent>
    </Dialog>
    

    </div>
  );
};

export default GhlOpportunitiesPage;
