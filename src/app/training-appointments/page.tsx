'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, doc, getDocs } from 'firebase/firestore';
import type { Branch, GHLAppointment, GHLCalendar, GHLContact, CustomerProgress, GhlOpportunity, GHLUser } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, ArrowLeft, Calendar } from 'lucide-react';
import { format, startOfDay, endOfDay } from 'date-fns';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';

const convertToInputDate = (value: string | number | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return value;
    }
    const numberValue = typeof value === 'string' ? parseInt(value, 10) : Number(value);
    if (isNaN(numberValue) || numberValue === 0) return '';
    try {
        const date = new Date(String(numberValue).length === 10 ? numberValue * 1000 : numberValue);
        if (isNaN(date.getTime())) return '';
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    } catch (e) {
        return '';
    }
};

export default function TrainingAppointmentsPage() {
    const firestore = useFirestore();
    const router = useRouter();
    const searchParams = useSearchParams();
    const pathname = usePathname();
    const dateParam = searchParams.get('date');
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    const branchIdParam = searchParams.get('branchId');
    const trainerIdParam = searchParams.get('trainerId');

    const [appointments, setAppointments] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [extraData, setExtraData] = useState<Record<string, { note?: { body: string; date?: string }; task?: { title: string; date?: string }; isLoading?: boolean; error?: string }>>({});
    const [branches, setBranches] = useState<Branch[]>([]);

    const customerProgressQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'customer_progress')) : null, [firestore]);
    const { data: customerProgressData } = useCollection<CustomerProgress>(customerProgressQuery);

    const progressMap = useMemo(() => {
        if (!customerProgressData) return new Map();
        return new Map(customerProgressData.map(item => [item.id, item]));
    }, [customerProgressData]);
    
    const fetchExtraData = useCallback(async (contactId: string, branchId: string) => {
        if (!branchId || !contactId || !branches || branches.length === 0) return;
    
        setExtraData(prev => ({ ...prev, [contactId]: { isLoading: true } }));
    
        const branch = branches.find(b => b.id === branchId);
        if (!branch) {
          setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: 'Branch not found.' } }));
          return;
        }
    
        const headersNote: HeadersInit = {};
        if (branch.notesV2ApiKey && branch.contactsLocationId) {
            headersNote['x-ghl-api-key'] = branch.notesV2ApiKey;
            headersNote['x-ghl-api-version'] = 'v2';
            headersNote['x-ghl-location-id'] = branch.contactsLocationId;
        } else if (branch.notesApiKey) {
            headersNote['x-ghl-api-key'] = branch.notesApiKey;
            headersNote['x-ghl-api-version'] = 'v1';
        }
    
        const headersTask: HeadersInit = {};
         if (branch.tasksV2ApiKey && branch.contactsLocationId) {
            headersTask['x-ghl-api-key'] = branch.tasksV2ApiKey;
            headersTask['x-ghl-api-version'] = 'v2';
            headersTask['x-ghl-location-id'] = branch.contactsLocationId;
        } else if (branch.tasksApiKey) {
            headersTask['x-ghl-api-key'] = branch.tasksApiKey;
            headersTask['x-ghl-api-version'] = 'v1';
        }
    
        try {
            const [noteRes, taskRes] = await Promise.all([
                Object.keys(headersNote).length > 0 ? fetch(`/api/ghl/notes?contactId=${contactId}`, { headers: headersNote }) : Promise.resolve(null),
                Object.keys(headersTask).length > 0 ? fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers: headersTask }) : Promise.resolve(null),
            ]);
    
            let noteResult: { body: string; date?: string } | undefined;
            if (noteRes) {
                if (noteRes.ok) {
                    const noteData = await noteRes.json();
                    const latestNoteObj = noteData.notes?.[0];
                    noteResult = { 
                        body: latestNoteObj?.body || 'No notes found.',
                        date: latestNoteObj?.dateAdded
                    };
                } else {
                    noteResult = { body: `Error: ${noteRes.statusText}` };
                }
            }
            
            let taskResult: { title: string; date?: string } | undefined;
            if (taskRes) {
                if (taskRes.ok) {
                    const taskData = await taskRes.json();
                    const latestTaskObj = taskData.tasks?.[0];
                    taskResult = {
                        title: latestTaskObj?.title || 'No tasks found.',
                        date: latestTaskObj?.dueDate,
                    };
                } else {
                    taskResult = { title: `Error: ${taskRes.statusText}` };
                }
            }
            
            setExtraData(prev => ({ ...prev, [contactId]: { note: noteResult, task: taskResult, isLoading: false } }));
        } catch (e: any) {
            setExtraData(prev => ({ ...prev, [contactId]: { isLoading: false, error: e.message } }));
        }
    }, [branches]);

    useEffect(() => {
        if (appointments.length > 0 && branches.length > 0) {
            appointments.forEach(app => {
                if (app.contactId && !extraData[app.contactId]) {
                    fetchExtraData(app.contactId, app.branchId);
                }
            });
        }
    }, [appointments, branches, extraData, fetchExtraData]);

    useEffect(() => {
        const fetchData = async () => {
            if (!firestore || (!fromParam && !dateParam)) {
                setIsLoading(false);
                return;
            }

            setIsLoading(true);
            const fromDate = startOfDay(new Date((fromParam || dateParam)!.replace(/-/g, '/')));
            const toDate = toParam ? endOfDay(new Date(toParam.replace(/-/g, '/'))) : endOfDay(fromDate);

            const branchesQuery = collection(firestore, 'branches');
            const branchesSnapshot = await getDocs(branchesQuery);
            const fetchedBranches = branchesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Branch));
            setBranches(fetchedBranches);
            
            let allAppointments: any[] = [];
            
            for (const branch of fetchedBranches) {
                if (branchIdParam && branch.id !== branchIdParam) continue;

                const [calendarsSnap, apptsSnap, contactsSnap, oppsSnap, usersSnap] = await Promise.all([
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_calendars')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_appointments')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_contacts')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_opportunities')),
                    getDocs(collection(firestore, 'branches', branch.id, 'ghl_users')),
                ]);

                const calendars = calendarsSnap.docs.map(d => d.data() as GHLCalendar);
                const trainingCalendar = calendars.find(c => c.name === 'Regular Training');
                if (!trainingCalendar) continue;

                const contactsMap = new Map(contactsSnap.docs.map(d => [d.id, d.data() as GHLContact]));
                const oppsMap = new Map(oppsSnap.docs.map(d => [d.data().contact?.id, d.data() as GhlOpportunity]).filter(([key]) => key));
                const usersMap = new Map(usersSnap.docs.map(d => [d.id, d.data() as GHLUser]));

                const branchAppointments = apptsSnap.docs
                    .map(doc => ({ id: doc.id, ...doc.data() } as GHLAppointment))
                    .filter(app => {
                        const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
                        const matchesTrainer = !trainerIdParam || ownerId === trainerIdParam;
                        return (
                            app.calendarId === trainingCalendar.id &&
                            (app.appointmentStatus === 'confirmed' || app.status === 'showed') &&
                            app.startTime && new Date(app.startTime) >= fromDate && new Date(app.startTime) <= toDate &&
                            matchesTrainer
                        );
                    })
                    .map(app => {
                        const contact = app.contactId ? contactsMap.get(app.contactId) : null;
                        const opp = app.contactId ? oppsMap.get(app.contactId) : undefined;
                        const assignedToUser = app.assignedUserId ? usersMap.get(app.assignedUserId) : null;
                        return {
                            ...app,
                            branchName: branch.name,
                            branchId: branch.id,
                            contactName: contact ? `${contact.firstName || ''} ${contact.lastName || ''}`.trim() : (app.contact?.name || 'Unknown'),
                            opportunityId: opp?.id,
                            assignedToName: assignedToUser?.name || 'Unassigned',
                        };
                    });
                
                allAppointments.push(...branchAppointments);
            }

            setAppointments(allAppointments.sort((a,b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()));
            setIsLoading(false);
        };

        fetchData();
    }, [firestore, dateParam, fromParam, toParam, branchIdParam, trainerIdParam]);

    const pageTitleDate = fromParam
    ? toParam && fromParam !== toParam
        ? `${format(new Date(fromParam.replace(/-/g, '/')), 'dd MMM yyyy')} - ${format(new Date(toParam.replace(/-/g, '/')), 'dd MMM yyyy')}`
        : `For ${format(new Date(fromParam.replace(/-/g, '/')), 'dd MMM yyyy')}`
    : (dateParam ? `For ${format(new Date(dateParam.replace(/-/g, '/')), 'dd MMM yyyy')}` : '');
    
    const currentPath = `${pathname}?${searchParams.toString()}`;

    if (isLoading) {
        return <div className="flex h-screen items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-muted-foreground" /></div>;
    }

    return (
        <div className="p-4 sm:p-8">
            <div className="flex items-center gap-4 mb-4">
                <Button variant="outline" onClick={() => router.back()}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    กลับ
                </Button>
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Training Appointments</h2>
                    <p className="text-muted-foreground">
                        {pageTitleDate}
                    </p>
                </div>
            </div>
            
            <Card>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Customer</TableHead>
                                    <TableHead>Date & Time</TableHead>
                                    <TableHead>Assigned To</TableHead>
                                    <TableHead>Purchased</TableHead>
                                    <TableHead>Attended</TableHead>
                                    <TableHead>Remaining</TableHead>
                                    <TableHead>Progress</TableHead>
                                    <TableHead>Course</TableHead>
                                    <TableHead>Start Date</TableHead>
                                    <TableHead>End Date</TableHead>
                                    <TableHead>Latest Note</TableHead>
                                    <TableHead>Latest Task</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {appointments.length === 0 ? (
                                    <TableRow><TableCell colSpan={13} className="h-24 text-center">No confirmed training sessions found for this day.</TableCell></TableRow>
                                ) : (
                                    appointments.map((app) => {
                                        const progress = app.contactId ? progressMap.get(app.contactId) : {};
                                        const contactData = extraData[app.contactId];
                                        return (
                                            <TableRow key={app.id}>
                                                <TableCell className="font-medium">{app.contactName}</TableCell>
                                                <TableCell>{app.startTime ? format(new Date(app.startTime), 'dd MMM, HH:mm') : '-'}</TableCell>
                                                <TableCell>{app.assignedToName}</TableCell>
                                                <TableCell>{progress?.purchased ?? '-'}</TableCell>
                                                <TableCell>{progress?.attended ?? '-'}</TableCell>
                                                <TableCell>{progress?.remaining ?? '-'}</TableCell>
                                                <TableCell>
                                                   <Badge variant={progress?.progress === 'good' ? 'default' : progress?.progress === 'bad' ? 'destructive' : 'outline'} className={progress?.progress === 'good' ? 'bg-green-100 text-green-800' : ''}>
                                                         {progress?.progress || 'N/A'}
                                                     </Badge>
                                                </TableCell>
                                                <TableCell>{progress?.course || '-'}</TableCell>
                                                <TableCell>{convertToInputDate(progress?.membershipStartDate)}</TableCell>
                                                <TableCell>{convertToInputDate(progress?.membershipEndDate)}</TableCell>
                                                <TableCell>
                                                    {contactData?.isLoading ? <Loader2 className="h-4 w-4 animate-spin" />
                                                    : contactData?.note?.body && !contactData.note.body.includes("Error") && contactData.note.body !== 'No notes found.' ? (
                                                        <div>
                                                            <div className="text-xs prose prose-sm max-w-[200px]" dangerouslySetInnerHTML={{ __html: contactData.note.body }} />
                                                            {contactData.note.date && (
                                                                <div className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                                                                    <Calendar size={12}/>
                                                                    {new Date(contactData.note.date).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )
                                                    : <span className="text-xs text-muted-foreground">{contactData?.note?.body || 'No data'}</span>}
                                                </TableCell>
                                                <TableCell>
                                                    {contactData?.isLoading ? <Loader2 className="h-4 w-4 animate-spin" />
                                                    : contactData?.task?.title && !contactData.task.title.includes("Error") && contactData.task.title !== 'No tasks found.' ? (
                                                        <div>
                                                            <div className="text-xs prose prose-sm max-w-[200px]" dangerouslySetInnerHTML={{ __html: contactData.task.title }} />
                                                            {contactData.task.date && (
                                                                <div className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                                                                    <Calendar size={12}/>
                                                                    {new Date(contactData.task.date).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )
                                                    : <span className="text-xs text-muted-foreground">{contactData?.task?.title || 'No data'}</span>}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex items-center justify-end gap-2">
                                                        {app.opportunityId ? (
                                                        <Button asChild variant="outline" size="sm">
                                                                <Link href={`/member-progress/${app.opportunityId}?branchId=${app.branchId}&ref=training-appointments&ref_from=${fromParam}&ref_to=${toParam}`}>
                                                                    View
                                                                </Link>
                                                            </Button>
                                                        ) : (
                                                            <Button variant="outline" size="sm" disabled>
                                                                No Opp
                                                            </Button>
                                                        )}
                                                         <Button asChild variant="outline" size="sm">
                                                            <Link href={`/ghl-appointments?branchId=${app.branchId}&contactId=${app.contactId}&ref=${encodeURIComponent(currentPath)}`}>
                                                                <Calendar className="mr-2 h-4 w-4" />
                                                                Appointments
                                                            </Link>
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
