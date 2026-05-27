'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
    Calendar, Building, Settings, Loader2, Save, AlertCircle, Users, Clock, Search, X, CheckCircle, Info, MoreHorizontal, MoreVertical, RefreshCw, FileJson, Copy, Trash2, Zap, ArrowLeft
} from 'lucide-react';
import { format } from "date-fns";
import type { DateRange } from 'react-day-picker';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy, writeBatch, setDoc, getDocs, deleteDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GHLCalendar, GHLAppointment, GHLUser, GHLContact, Role, UserProfile } from '@/lib/types';

import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type GHLAppointmentWithCalendar = GHLAppointment & {
    calendar?: {
        id: string;
        name: string;
    }
};

const GHLAppointmentsPage = () => {
    const searchParams = useSearchParams();
    const router = useRouter();
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const branchId = searchParams.get('branchId');
    const contactIdParam = searchParams.get('contactId');
    const refParam = searchParams.get('ref');

    // Config State
    const [calendarsApiKey, setCalendarsApiKey] = useState('');
    const [calendarsLocationId, setCalendarsLocationId] = useState('');
    const [showConfig, setShowConfig] = useState(!branchId);
    const [saving, setSaving] = useState(false);

    // Data State
    const [fetchedGhlAppointments, setFetchedGhlAppointments] = useState<GHLAppointmentWithCalendar[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fetchProgress, setFetchProgress] = useState({ processed: 0, total: 0 });
    const [syncing, setSyncing] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    // Filter & Pagination State
    const [searchTerm, setSearchTerm] = useState(contactIdParam || '');
    const [statusFilter, setStatusFilter] = useState('all');
    const [calendarFilter, setCalendarFilter] = useState('all');
    const [ownerFilter, setOwnerFilter] = useState('all');
    const [date, setDate] = useState<DateRange | undefined>(undefined);
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
    const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);
    const [selectedAppointmentForJson, setSelectedAppointmentForJson] = useState<GHLAppointmentWithCalendar | null>(null);
    const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
    
    // Firebase Hooks
    const branchQuery = useMemoFirebase(() => (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId, user]);
    const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

    const appointmentsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_appointments'), orderBy('startTime', 'desc'));
    }, [firestore, branchId, user]);
    const { data: allAppointmentsFromFirestore, isLoading: isFirestoreLoading } = useCollection<GHLAppointmentWithCalendar>(appointmentsQuery);

    const ghlUsersQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_users'));
    }, [firestore, branchId, user]);
    const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

    const ghlCalendarsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_calendars'), orderBy('name', 'asc'));
    }, [firestore, branchId, user]);
    const { data: ghlCalendars, isLoading: isLoadingGhlCalendars } = useCollection<GHLCalendar>(ghlCalendarsQuery);

    const ghlContactsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_contacts'));
    }, [firestore, branchId, user]);
    const { data: ghlContacts, isLoading: isLoadingGhlContacts } = useCollection<GHLContact>(ghlContactsQuery);

    const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
    const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
    const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
    const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

    const canManage = useMemo(() => {
        if (user?.email === 'admin@skipidi.com') return true;
        if (!userProfile || !roles) return false;
        const userRole = roles.find(r => r.id === userProfile.roleId);
        if (!userRole || !userRole.permissions) return false;
        try {
            const permissions = JSON.parse(userRole.permissions);
            return !!permissions.manage_ghl_appointments_data;
        } catch (e) {
            console.error("Error parsing permissions", e);
            return false;
        }
    }, [user, userProfile, roles]);

    const calendarsMap = useMemo(() => {
        if (!ghlCalendars) return new Map<string, string>();
        const map = new Map<string, string>();
        ghlCalendars.forEach(cal => map.set(cal.id, cal.name));
        return map;
    }, [ghlCalendars]);

    const ghlUsersMap = useMemo(() => {
        if (!ghlUsers) return new Map<string, string>();
        const newMap = new Map<string, string>();
        ghlUsers.forEach(user => {
            newMap.set(user.id, user.name);
        });
        return newMap;
    }, [ghlUsers]);

    const ghlContactsMap = useMemo(() => {
        if (!ghlContacts) return new Map<string, GHLContact>();
        const newMap = new Map<string, GHLContact>();
        ghlContacts.forEach(contact => {
            newMap.set(contact.id, contact);
        });
        return newMap;
    }, [ghlContacts]);
    
    useEffect(() => {
        if (contactIdParam) {
            setSearchTerm(contactIdParam);
        }
    }, [contactIdParam]);

    useEffect(() => {
        setFetchedGhlAppointments([]);
        setShowConfig(!branchId);
        if (branch) {
          setCalendarsApiKey(branch.calendarsApiKey || '');
          setCalendarsLocationId(branch.calendarsLocationId || '');
          if (!branch.calendarsApiKey || !branch.calendarsLocationId) {
            setShowConfig(true);
          } else {
            setShowConfig(false);
          }
        } else if (!isBranchLoading) {
            setCalendarsApiKey('');
            setCalendarsLocationId('');
            setShowConfig(true);
        }
      }, [branch, isBranchLoading, branchId]);
      
    const handleCopy = (id: string) => {
        navigator.clipboard.writeText(id);
        toast({
          title: 'Copied to clipboard!',
          description: `Contact ID: ${id}`,
        });
    };

    const handleBack = () => {
        if (refParam) {
            router.push(refParam);
        } else {
            router.back();
        }
    };

    const handleSaveKeys = async () => {
        if (!branchId || !firestore) return toast({ variant: "destructive", title: "Branch not selected." });
        if (!calendarsApiKey.trim() || !calendarsLocationId.trim()) {
            return toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key and Location ID are required.' });
        }
        setSaving(true);
        try {
            const branchDocRef = doc(firestore, 'branches', branchId);
            await updateDoc(branchDocRef, { calendarsApiKey: calendarsApiKey.trim(), calendarsLocationId: calendarsLocationId.trim() });
            toast({ title: "API Settings Saved!", description: `Settings for "${branch?.name}" have been saved.` });
            setShowConfig(false);
        } catch (e: any) {
            toast({ variant: "destructive", title: "Error saving keys", description: e.message });
        } finally {
            setSaving(false);
        }
    };

    const fetchAllAppointments = async () => {
        if (!calendarsApiKey || !calendarsLocationId) {
            return setError('Please set API credentials and select a date range.');
        }

        setLoading(true);
        setError(null);
        setFetchedGhlAppointments([]);
        setFetchProgress({ processed: 0, total: 0 });

        const headers = { 
            'x-ghl-api-key': calendarsApiKey,
            'x-ghl-api-version': 'v2',
            'x-ghl-location-id': calendarsLocationId,
            'Accept': 'application/json' 
        };

        try {
            const calendarsUrl = `/api/ghl/calendars`;
            const calendarsResponse = await fetch(calendarsUrl, { headers });
            const calendarsData = await calendarsResponse.json();
            if (!calendarsResponse.ok) throw new Error(calendarsData.message || 'Failed to fetch calendars');
            
            const calendarList: GHLCalendar[] = calendarsData.calendars || [];
            if (calendarList.length === 0) {
                toast({ title: "No calendars found for this branch." });
                setLoading(false);
                return;
            }

            setFetchProgress({ processed: 0, total: calendarList.length });
            toast({ title: `Found ${calendarList.length} calendars.`, description: "Fetching appointments for each..." });

            const aLongTimeAgo = new Date(0);

            const thirtyDaysFromNow = new Date();
            thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

            const appointmentPromises = calendarList.map(calendar => {
                const startTime = date?.from?.getTime() || aLongTimeAgo.getTime();
                const endTime = date?.to?.getTime() || thirtyDaysFromNow.getTime();
                const url = `/api/ghl/calendars?calendarId=${calendar.id}&startTime=${startTime}&endTime=${endTime}`;
                
                return fetch(url, { headers })
                    .then(res => {
                        if (!res.ok) return res.json().then(err => Promise.reject({ calendarName: calendar.name, ...err }));
                        return res.json();
                    })
                    .then(data => {
                        setFetchProgress(p => ({ ...p, processed: p.processed + 1 }));
                        const events = data.events || data.appointments || [];
                        return events.map((evt: GHLAppointment) => ({ ...evt, calendar: { id: calendar.id, name: calendar.name } }));
                    });
            });

            const results = await Promise.allSettled(appointmentPromises);
            
            const allAppointments: GHLAppointmentWithCalendar[] = [];
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    allAppointments.push(...result.value);
                } else {
                    const reason = result.reason || {};
                    console.error(`Failed to fetch appointments for calendar "${calendarList[index].name}":`, reason);
                    toast({
                        variant: 'destructive',
                        title: `Error fetching from calendar: ${calendarList[index].name}`,
                        description: reason.message || 'An unknown error occurred.'
                    });
                }
            });

            allAppointments.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
            
            setFetchedGhlAppointments(allAppointments);
            setShowConfig(false);
            toast({ title: "Fetch Complete!", description: `Found ${allAppointments.length} appointments across ${calendarList.length} calendars.` });

        } catch (err: any) {
            setError(err.message || "An unexpected error occurred.");
        } finally {
            setLoading(false);
        }
    };

    const handleSyncToFirestore = async () => {
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }
        if (fetchedGhlAppointments.length === 0) {
            toast({ variant: 'destructive', title: 'No Invoices to Sync', description: 'Please fetch invoices from GHL first.' });
            return;
        }
        setSyncing(true);
        const appointmentsCollectionRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
        try {
            const BATCH_SIZE = 400;
            const totalAppointments = fetchedGhlAppointments.length;
            
            for (let i = 0; i < totalAppointments; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = fetchedGhlAppointments.slice(i, i + BATCH_SIZE);
                
                chunk.forEach(app => {
                    const docRef = doc(appointmentsCollectionRef, app.id);
                    batch.set(docRef, app, { merge: true });
                });
    
                await batch.commit();
                toast({
                    title: 'Syncing in progress...',
                    description: `${i + chunk.length} of ${totalAppointments} appointments synced.`,
                });
            }
    
            toast({ 
                title: 'Sync Successful', 
                description: `${totalAppointments} appointments synced for ${branch?.name}.`
            });
            setFetchedGhlAppointments([]);
        } catch (error: any) {
            toast({ 
                variant: 'destructive', 
                title: 'Sync Failed', 
                description: error.message,
            });
        } finally {
            setSyncing(false);
        }
    };

    const handleDelete = async (appId: string) => {
        if (!firestore || !branchId) return;
        setDeletingId(appId);
        try {
            const docRef = doc(firestore, 'branches', branchId, 'ghl_appointments', appId);
            await deleteDoc(docRef);
            toast({
                title: 'Deleted from Storage',
                description: 'The appointment has been removed from Firestore only.',
            });
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Delete Failed',
                description: error.message,
            });
        } finally {
            setDeletingId(null);
        }
    };

    const handleUpdateMissingAppointments = useCallback(async () => {
        if (!calendarsApiKey || !calendarsLocationId) {
            return setError('Please set API credentials.');
        }
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }
        if (isFirestoreLoading) {
            toast({ variant: 'destructive', title: 'Still loading data from storage.' });
            return;
        }
    
        setLoading(true);
        setError(null);
        setSyncing(true);
        toast({ title: "Checking for new appointments..." });
    
        const headers = { 
            'x-ghl-api-key': calendarsApiKey, 'x-ghl-api-version': 'v2', 'x-ghl-location-id': calendarsLocationId, 'Accept': 'application/json' 
        };
    
        try {
            const calendarsUrl = `/api/ghl/calendars`;
            const calendarsResponse = await fetch(calendarsUrl, { headers });
            const calendarsData = await calendarsResponse.json();
            if (!calendarsResponse.ok) throw new Error(calendarsData.message || 'Failed to fetch calendars');
            
            const calendarList: GHLCalendar[] = calendarsData.calendars || [];
            if (calendarList.length === 0) {
                toast({ title: "No calendars found for this branch." });
                setLoading(false);
                setSyncing(false);
                return;
            }
    
            const pastDate = new Date();
            pastDate.setDate(pastDate.getDate() - 90);
            const futureDate = new Date();
            futureDate.setDate(futureDate.getDate() + 30);
    
            const appointmentPromises = calendarList.map(calendar => {
                const url = `/api/ghl/calendars?calendarId=${calendar.id}&startTime=${pastDate.getTime()}&endTime=${futureDate.getTime()}`;
                return fetch(url, { headers })
                    .then(res => res.ok ? res.json() : Promise.reject(new Error(`Failed for calendar ${calendar.name}`)))
                    .then(data => (data.events || data.appointments || []).map((evt: GHLAppointment) => ({ ...evt, calendar: { id: calendar.id, name: calendar.name } })));
            });
    
            const results = await Promise.allSettled(appointmentPromises);
            
            const allFetchedAppointments: GHLAppointmentWithCalendar[] = [];
            results.forEach(result => {
                if (result.status === 'fulfilled') {
                    allFetchedAppointments.push(...result.value);
                }
            });
    
            const firestoreOppIds = new Set((allAppointmentsFromFirestore || []).map(a => a.id));
            const newAppointments = allFetchedAppointments.filter(app => !firestoreOppIds.has(app.id));
    
            if (newAppointments.length === 0) {
                toast({ title: "Appointments are up to date." });
                setLoading(false);
                setSyncing(false);
                return;
            }
            
            toast({ title: `Found ${newAppointments.length} new appointments.`, description: "Syncing to storage..." });
            const appointmentsCollectionRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
            const BATCH_SIZE = 400;
            for (let i = 0; i < newAppointments.length; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = newAppointments.slice(i, i + BATCH_SIZE);
                chunk.forEach(app => {
                    const docRef = doc(appointmentsCollectionRef, app.id);
                    batch.set(docRef, app, { merge: true });
                });
                await batch.commit();
            }
    
            toast({ title: "Sync complete!", description: `${newAppointments.length} new appointments added.` });
    
        } catch (err: any) {
            setError(err.message || "An unexpected error occurred.");
        } finally {
            setLoading(false);
            setSyncing(false);
        }
    }, [calendarsApiKey, calendarsLocationId, firestore, branchId, isFirestoreLoading, allAppointmentsFromFirestore, toast]);

    const handleDeleteAllAppointments = async () => {
        if (!firestore || !branchId) {
          toast({
            variant: 'destructive',
            title: 'Error',
            description: 'Cannot delete appointments. Branch not selected.',
          });
          return;
        }
    
        setSyncing(true);
        toast({
          title: 'Deleting all appointments...',
          description: `Preparing to delete appointments for ${branch?.name}. This may take a moment.`,
        });
    
        try {
          const collectionRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
          const querySnapshot = await getDocs(collectionRef);
          const totalAppointments = querySnapshot.docs.length;
    
          if (totalAppointments === 0) {
            toast({ title: 'No appointments to delete.' });
            setIsDeleteAlertOpen(false);
            setSyncing(false);
            return;
          }
    
          const BATCH_SIZE = 400;
          for (let i = 0; i < totalAppointments; i += BATCH_SIZE) {
            const batch = writeBatch(firestore);
            const chunk = querySnapshot.docs.slice(i, i + BATCH_SIZE);
            chunk.forEach(doc => {
              batch.delete(doc.ref);
            });
            await batch.commit();
            toast({
              description: `Deleted ${i + chunk.length} of ${totalAppointments} appointments.`,
            });
          }
          
          toast({
            title: 'Deletion Complete',
            description: `Successfully deleted all appointments for ${branch?.name}.`,
          });
    
        } catch (error: any) {
          toast({
            variant: 'destructive',
            title: 'Deletion Failed',
            description: error.message,
          });
        } finally {
          setIsDeleteAlertOpen(false);
          setSyncing(false);
        }
      };

    const handleFullProcess = async () => {
        if (!calendarsApiKey || !calendarsLocationId) {
            toast({ variant: 'destructive', title: 'Missing Credentials', description: 'Please set API credentials first.' });
            return;
        }
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }

        setIsProcessing(true);
        setError(null);

        try {
            // STEP 1: DELETE
            toast({ title: 'Step 1/3: Deleting existing appointments...' });
            const collectionRef = collection(firestore, 'branches', branchId, 'ghl_appointments');
            const querySnapshot = await getDocs(collectionRef);
            const totalAppointments = querySnapshot.docs.length;

            if (totalAppointments > 0) {
                const BATCH_SIZE = 400;
                for (let i = 0; i < totalAppointments; i += BATCH_SIZE) {
                    const batch = writeBatch(firestore);
                    const chunk = querySnapshot.docs.slice(i, i + BATCH_SIZE);
                    chunk.forEach(doc => batch.delete(doc.ref));
                    await batch.commit();
                    toast({ description: `Deleted ${i + chunk.length} of ${totalAppointments} old appointments.` });
                }
            }
            toast({ description: 'Deletion complete. Moving to next step.' });

            // STEP 2: FETCH
            toast({ title: 'Step 2/3: Fetching new appointments from GHL...' });
            const headers = { 
                'x-ghl-api-key': calendarsApiKey,
                'x-ghl-api-version': 'v2',
                'x-ghl-location-id': calendarsLocationId,
                'Accept': 'application/json' 
            };
            const calendarsUrl = `/api/ghl/calendars`;
            const calendarsResponse = await fetch(calendarsUrl, { headers });
            const calendarsData = await calendarsResponse.json();
            if (!calendarsResponse.ok) throw new Error(calendarsData.message || 'Failed to fetch calendars');
            
            const calendarList: GHLCalendar[] = calendarsData.calendars || [];
            if (calendarList.length === 0) {
                toast({ title: 'No calendars found for this branch.' });
                setIsProcessing(false);
                return;
            }

            const aLongTimeAgo = new Date(0);
            const thirtyDaysFromNow = new Date();
            thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

            const appointmentPromises = calendarList.map(calendar => {
                const startTime = date?.from?.getTime() || aLongTimeAgo.getTime();
                const endTime = date?.to?.getTime() || thirtyDaysFromNow.getTime();
                const url = `/api/ghl/calendars?calendarId=${calendar.id}&startTime=${startTime}&endTime=${endTime}`;
                
                return fetch(url, { headers })
                    .then(res => res.ok ? res.json() : res.json().then(err => Promise.reject({ calendarName: calendar.name, ...err })))
                    .then(data => (data.events || data.appointments || []).map((evt: GHLAppointment) => ({ ...evt, calendar: { id: calendar.id, name: calendar.name } })));
            });

            const results = await Promise.allSettled(appointmentPromises);
            const allFetchedAppointments: GHLAppointmentWithCalendar[] = [];
            results.forEach(result => {
                if (result.status === 'fulfilled') allFetchedAppointments.push(...result.value);
            });

            toast({ description: `Fetched ${allFetchedAppointments.length} total appointments.` });

            // STEP 3: SYNC
            if (allFetchedAppointments.length === 0) {
                toast({ title: 'Full Process Complete', description: 'No new appointments were found to sync.' });
                setIsProcessing(false);
                return;
            }
            
            toast({ title: 'Step 3/3: Syncing new appointments to Firestore...' });
            const BATCH_SIZE = 400;
            for (let i = 0; i < allFetchedAppointments.length; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = allFetchedAppointments.slice(i, i + BATCH_SIZE);
                
                chunk.forEach(app => {
                    if (app && app.id) {
                        const docRef = doc(collectionRef, app.id);
                        batch.set(docRef, app, { merge: true });
                    }
                });

                await batch.commit();
                toast({ description: `Synced ${i + chunk.length} of ${allFetchedAppointments.length} appointments.` });
            }

            toast({ title: 'Full Process Complete!', description: `${allFetchedAppointments.length} appointments have been processed and synced.` });
            setFetchedGhlAppointments([]); // Clear temporary fetched state

        } catch (err: any) {
            setError(err.message || "An unexpected error occurred during processing.");
            toast({ variant: 'destructive', title: 'Processing Failed', description: err.message });
        } finally {
            setIsProcessing(false);
        }
    };

    const getContactName = (app: any) => {
        if (app.contact?.name && app.contact.name.trim()) return app.contact.name.trim();
        const contactName = `${app.contact?.firstName || ''} ${app.contact?.lastName || ''}`.trim();
        if (contactName) return contactName;
        if (app.title && app.title.trim()) return app.title;
        return 'Unknown Contact';
    };

    const getOwnerName = useCallback((app: GHLAppointment) => {
        let ownerName = '';
        if (app.assignedUserId) {
            ownerName = ghlUsersMap.get(app.assignedUserId) || '';
        } else if (app.user?.id) {
            ownerName = ghlUsersMap.get(app.user.id) || app.user.name || '';
        } else if (app.createdBy?.userId) {
            ownerName = ghlUsersMap.get(app.createdBy.userId) || '';
        }
        return ownerName;
    }, [ghlUsersMap]);

    const getStatusBadge = (status: string) => {
        const s = status?.toLowerCase();
        switch (s) {
            case 'confirmed':
            case 'showed':
                return <Badge variant="secondary" className="bg-green-100 text-green-700 border-green-200">{s}</Badge>;
            case 'new':
            case 'scheduled':
                return <Badge variant="secondary" className="bg-blue-100 text-blue-700 border-blue-200">{s}</Badge>;
            case 'cancelled':
            case 'invalid':
            case 'noshow':
                return <Badge variant="destructive" className="bg-red-100 text-red-700 border-red-200">{s}</Badge>;
            default:
                return <Badge variant="outline">{s || 'Unknown'}</Badge>;
        }
    };
    
    const displayedAppointments = useMemo(() => 
        fetchedGhlAppointments.length > 0 ? fetchedGhlAppointments : (allAppointmentsFromFirestore || [])
    , [fetchedGhlAppointments, allAppointmentsFromFirestore]);

    const filteredAppointments = useMemo(() => {
        return displayedAppointments.filter(app => {
            // Search term filter
            const searchLower = searchTerm.toLowerCase();
            const contactName = getContactName(app).toLowerCase();
            const title = (app.title || '').toLowerCase();
            const ownerName = getOwnerName(app).toLowerCase();
            const calendarName = (app.calendar?.name || calendarsMap.get(app.calendarId) || '').toLowerCase();
            const contactId = app.contactId || app.contact?.id;
            const matchesSearch = !searchTerm.trim() ||
                contactName.includes(searchLower) ||
                title.includes(searchLower) ||
                ownerName.includes(searchLower) ||
                calendarName.includes(searchLower) ||
                (contactId && contactId.toLowerCase().includes(searchLower));

    
            // Status filter
            const status = (app.appointmentStatus || app.status || '').toLowerCase();
            const matchesStatus = statusFilter === 'all' || status === statusFilter;
    
            // Calendar filter
            const calendarId = app.calendar?.id || app.calendarId;
            const matchesCalendar = calendarFilter === 'all' || calendarId === calendarFilter;
            
            // Owner filter
            const ownerId = app.assignedUserId || app.user?.id || app.createdBy?.userId;
            const matchesOwner = ownerFilter === 'all' || ownerId === ownerFilter;
    
            // Date filter
            let matchesDate = true;
            if (date?.from) {
                if (!app.startTime) {
                    matchesDate = false;
                } else {
                    const appDate = new Date(app.startTime);
                    
                    const fromDate = new Date(date.from);
                    fromDate.setHours(0, 0, 0, 0);
    
                    const toDate = date.to ? new Date(date.to) : new Date(date.from);
                    toDate.setHours(23, 59, 59, 999);
                    
                    matchesDate = appDate >= fromDate && appDate <= toDate;
                }
            }
    
            return matchesSearch && matchesStatus && matchesCalendar && matchesOwner && matchesDate;
        });
    }, [displayedAppointments, searchTerm, date, statusFilter, calendarFilter, ownerFilter, getOwnerName, calendarsMap]);

    const pageCount = Math.ceil(filteredAppointments.length / pagination.pageSize) || 1;

    const paginatedAppointments = useMemo(() => filteredAppointments.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
    ), [filteredAppointments, pagination]);

    const isLoadingData = isProfileLoading || isRolesLoading || isFirestoreLoading || isLoadingGhlUsers || isLoadingGhlContacts || isLoadingGhlCalendars;
    const isActionDisabled = isProcessing || loading || syncing;

    return (
        <div className="min-h-screen bg-slate-50 font-sans text-slate-800">
            <header className="bg-white/80 backdrop-blur-md shadow-sm sticky top-0 z-20 border-b border-slate-200">
                <div className="max-w-7xl mx-auto px-4 py-4">
                    <div className="flex flex-col md:flex-row justify-between items-center gap-4">
                        <div className="flex items-center gap-3">
                            <Button variant="outline" onClick={handleBack} className="h-9 w-auto px-3">
                                <ArrowLeft className="w-4 h-4 mr-2" />
                                กลับ
                            </Button>
                            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Appointments</h1>
                        </div>
                        {canManage && (
                          <div className="flex items-center gap-2 flex-wrap justify-end">
                              <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => {
                                      setSelectedAppointmentForJson(null);
                                      setIsJsonViewerOpen(true);
                                  }}
                                  disabled={!branchId || displayedAppointments.length === 0 || isActionDisabled}
                                  title="View Raw JSON for All"
                              >
                                  <FileJson className="w-5 h-5" />
                              </Button>
                              
                                      <>
                                          <Button onClick={handleFullProcess} disabled>
                                              {isProcessing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Zap className="mr-2 h-4 w-4" />}
                                              <span>Process All</span>
                                          </Button>
                                          <Button variant="outline" size="sm" onClick={handleUpdateMissingAppointments} disabled>
                                              {loading && !isProcessing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                              <span>Update Missing</span>
                                          </Button>
                                          <Button variant="outline" size="sm" onClick={handleSyncToFirestore} disabled={isActionDisabled || fetchedGhlAppointments.length === 0}>
                                              {syncing && !isProcessing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                              <span>Sync to Firestore</span>
                                          </Button>
                                          <Button
                                              variant="destructive"
                                              size="sm"
                                              onClick={() => setIsDeleteAlertOpen(true)}
                                              disabled
                                          >
                                              <Trash2 className="mr-2 h-4 w-4" />
                                              <span>Delete All</span>
                                          </Button>
                                      </>
                                  
                                  <Button variant="ghost" size="icon" onClick={() => setShowConfig(!showConfig)} disabled>
                                      <Settings className="w-5 h-5" />
                                  </Button>
                              
                              <Button disabled={!branchId || isActionDisabled}>+ New Appointment</Button>
                          </div>
                        )}
                    </div>
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-4 py-6 w-full">
                {!branchId ? (
                    <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
                        <Building className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                        <h3 className="text-slate-800 font-semibold text-lg">Please Select a Branch</h3>
                        <p className="text-slate-500 text-sm mt-1">Select a branch from the sidebar to view appointments.</p>
                    </div>
                ) : showConfig && canManage ? (
                    <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/50 p-8 mb-8 border border-slate-100 animate-in fade-in slide-in-from-top-4 duration-500">
                        <h2 className="text-lg font-bold flex items-center gap-2 text-slate-800 mb-6">
                            <Settings size={20} />
                            Connection Settings for Branch: {branch?.name}
                        </h2>
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-2">Access Token (Calendars API)</label>
                                    <input type="password" value={calendarsApiKey} onChange={(e) => setCalendarsApiKey(e.target.value)} placeholder="OAuth or PIT Key" className="w-full p-3.5 border border-blue-200 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-mono text-sm" />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-2">Location ID</label>
                                    <input type="text" value={calendarsLocationId} onChange={(e) => setCalendarsLocationId(e.target.value)} placeholder="Location ID for this branch" className="w-full p-3.5 border border-blue-200 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-mono text-sm" />
                                </div>
                            </div>
                            <div className="pt-4 border-t border-slate-100">
                                <Button onClick={handleSaveKeys} disabled={saving || isBranchLoading}>
                                    {saving ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2" />}
                                    Save for Branch
                                </Button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="bg-white rounded-lg shadow-sm p-4 border mb-6 flex flex-wrap items-center gap-2">
                            <div className="relative flex-grow min-w-[200px]">
                                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input type="text" placeholder="Search by title, contact, owner, or calendar..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-9 pr-3 py-2 border rounded-md text-sm" />
                            </div>
                            <Select value={statusFilter} onValueChange={setStatusFilter} disabled={!branchId}>
                                <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Status" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Statuses</SelectItem>
                                    <SelectItem value="confirmed">Confirmed</SelectItem>
                                    <SelectItem value="scheduled">Scheduled</SelectItem>
                                    <SelectItem value="new">New</SelectItem>
                                    <SelectItem value="showed">Showed</SelectItem>
                                    <SelectItem value="noshow">No Show</SelectItem>
                                    <SelectItem value="cancelled">Cancelled</SelectItem>
                                    <SelectItem value="invalid">Invalid</SelectItem>
                                </SelectContent>
                            </Select>
                            <Select value={calendarFilter} onValueChange={setCalendarFilter} disabled={!branchId || isLoadingGhlCalendars}>
                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Calendar" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Calendars</SelectItem>
                                    {ghlCalendars?.map(cal => (<SelectItem key={cal.id} value={cal.id}>{cal.name}</SelectItem>))}
                                </SelectContent>
                            </Select>
                             <Select value={ownerFilter} onValueChange={setOwnerFilter} disabled={!branchId || isLoadingGhlUsers}>
                                <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Owner" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Owners</SelectItem>
                                    {ghlUsers?.map(user => (<SelectItem key={user.id} value={user.id}>{user.name}</SelectItem>))}
                                </SelectContent>
                            </Select>
                            <div className="flex items-center gap-2">
                                <CustomDateRangePicker date={date} onDateChange={setDate} disabled={!branchId} align="end" />
                            </div>
                            {canManage && (
                              <Button onClick={fetchAllAppointments} disabled>
                                  {loading ? <Loader2 className="animate-spin mr-2" /> : <Search className="mr-2" />}
                                  Fetch from GHL
                              </Button>
                            )}
                        </div>
                        
                        {error && <div className="mb-4 p-4 bg-red-50 text-red-700 rounded-xl flex items-center gap-3"><AlertCircle />{error}</div>}

                        {loading && (
                            <div className="space-y-2">
                                <Progress value={(fetchProgress.processed / fetchProgress.total) * 100} />
                                <p className="text-sm text-center text-slate-500">
                                    Fetching calendar {fetchProgress.processed} of {fetchProgress.total}...
                                </p>
                            </div>
                        )}

                        <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-12">#</TableHead>
                                            <TableHead>Title</TableHead>
                                            <TableHead>Contact</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Appointment Time</TableHead>
                                            <TableHead>Updated At</TableHead>
                                            <TableHead>Calendar</TableHead>
                                            <TableHead>Appointment Owner</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(isLoadingData) && paginatedAppointments.length === 0 ? (
                                            <TableRow><TableCell colSpan={9} className="h-48 text-center"><Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" /></TableCell></TableRow>
                                        ) : paginatedAppointments.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={9} className="h-48 text-center text-slate-500">
                                                    <div className="flex flex-col items-center justify-center gap-2">
                                                        <Calendar className="w-10 h-10 text-slate-300" />
                                                        <p className="font-medium">No appointments found.</p>
                                                        <p className="text-xs">Try fetching data or adjusting your filters.</p>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            paginatedAppointments.map((app, index) => {
                                                const ownerName = getOwnerName(app);
                                                const calendarName = app.calendar?.name || calendarsMap.get(app.calendarId);
                                                
                                                return (
                                                    <TableRow key={app.id}>
                                                        <TableCell className="text-slate-500">{pagination.pageIndex * pagination.pageSize + index + 1}</TableCell>
                                                        <TableCell className="font-medium text-slate-800">
                                                            <div className="flex items-center gap-2">
                                                                <Calendar className="w-4 h-4 text-slate-400" />
                                                                {app.title}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell>
                                                            {(() => {
                                                                const contactId = app.contactId || app.contact?.id;
                                                                const contactDetails = contactId ? ghlContactsMap.get(contactId) : null;

                                                                if (contactDetails) {
                                                                    return (
                                                                        <div className="flex flex-col gap-0.5">
                                                                            <span className="font-medium text-slate-800">{`${contactDetails.firstName || ''} ${contactDetails.lastName || ''}`.trim() || contactDetails.email || contactDetails.phone}</span>
                                                                            {contactId && (
                                                                                <div className="flex items-center gap-1 text-xs text-gray-500 font-mono">
                                                                                    <span>ID: {contactId}</span>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="icon"
                                                                                        className="h-5 w-5"
                                                                                        onClick={(e) => { e.stopPropagation(); handleCopy(contactId); }}
                                                                                    >
                                                                                        <Copy size={12} />
                                                                                    </Button>
                                                                                </div>
                                                                            )}
                                                                            {contactDetails.email && <span className="text-xs text-slate-500">{contactDetails.email}</span>}
                                                                            {contactDetails.phone && <span className="text-xs text-slate-500">{contactDetails.phone}</span>}
                                                                        </div>
                                                                    )
                                                                } else {
                                                                    return (
                                                                        <div className="flex flex-col gap-0.5 text-slate-500">
                                                                            <div className="flex items-center gap-2">
                                                                              <Info className="w-4 h-4 text-amber-500" title="Contact details not found in local sync" />
                                                                              <span>{getContactName(app)}</span>
                                                                            </div>
                                                                            {contactId && (
                                                                                 <div className="flex items-center gap-1 text-xs text-gray-500 font-mono pl-6">
                                                                                    <span>ID: {contactId}</span>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="icon"
                                                                                        className="h-5 w-5"
                                                                                        onClick={(e) => { e.stopPropagation(); handleCopy(contactId); }}
                                                                                    >
                                                                                        <Copy size={12} />
                                                                                    </Button>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    )
                                                                }
                                                            })()}
                                                        </TableCell>
                                                        <TableCell>{getStatusBadge(app.appointmentStatus || app.status || '')}</TableCell>
                                                        <TableCell className="text-slate-600 text-sm">{format(new Date(app.startTime), "MMM d, yyyy, h:mm a")}</TableCell>
                                                        <TableCell className="text-slate-600 text-sm">{app.updatedAt ? format(new Date(app.updatedAt), "MMM d, yyyy, h:mm a") : '-'}</TableCell>
                                                        <TableCell className="text-slate-600">{calendarName}</TableCell>
                                                        <TableCell className="text-slate-600">{ownerName}</TableCell>
                                                        <TableCell className="text-right">
                                                            <div className="flex justify-end gap-2">
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => {
                                                                        setSelectedAppointmentForJson(app);
                                                                        setIsJsonViewerOpen(true);
                                                                    }}
                                                                >
                                                                    <FileJson className="mr-2 h-4 w-4" />
                                                                    View JSON
                                                                </Button>
                                                                <Button
                                                                    variant="destructive"
                                                                    size="icon"
                                                                    className="h-8 w-8"
                                                                    onClick={() => handleDelete(app.id)}
                                                                    disabled={deletingId === app.id}
                                                                >
                                                                    {deletingId === app.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                        
                        {paginatedAppointments.length > 0 && (
                            <div className="flex items-center justify-between p-2 mt-4">
                                <div className="text-sm text-muted-foreground">
                                    {filteredAppointments.length} total appointments
                                </div>
                                <div className="flex items-center gap-4">
                                    <div className="flex items-center gap-2">
                                        <p className="text-sm font-medium">Rows per page</p>
                                        <Select value={`${pagination.pageSize}`} onValueChange={(value) => setPagination(prev => ({...prev, pageSize: Number(value), pageIndex: 0}))}>
                                            <SelectTrigger className="h-8 w-[70px]"><SelectValue placeholder={pagination.pageSize} /></SelectTrigger>
                                            <SelectContent side="top">
                                                {[10, 20, 50, 100].map((pageSize) => (<SelectItem key={pageSize} value={`${pageSize}`}>{pageSize}</SelectItem>))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="text-sm font-medium">Page {pagination.pageIndex + 1} of {pageCount}</div>

                                    <div className="flex items-center gap-1">
                                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeft className="h-4 w-4" /></Button>
                                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex + 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight className="h-4 w-4" /></Button>
                                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </main>

            <Dialog open={isJsonViewerOpen} onOpenChange={(isOpen) => {
                setIsJsonViewerOpen(isOpen);
                if (!isOpen) {
                    setSelectedAppointmentForJson(null);
                }
            }}>
                <DialogContent className="max-w-3xl">
                <DialogHeader>
                    <DialogTitle>Raw JSON Data</DialogTitle>
                    <DialogDescription>
                    {selectedAppointmentForJson
                        ? `Raw JSON data for appointment: "${selectedAppointmentForJson.title}"`
                        : "Raw JSON data for all currently displayed appointments."
                    }
                    </DialogDescription>
                </DialogHeader>
                {(selectedAppointmentForJson || displayedAppointments.length > 0) ? (
                    <div className="mt-4 bg-slate-900 text-white rounded-lg p-4 max-h-[70vh] overflow-auto">
                    <pre className="text-sm font-mono whitespace-pre-wrap">
                        {JSON.stringify(selectedAppointmentForJson || displayedAppointments, null, 2)}
                    </pre>
                    </div>
                ) : (
                    <p className="py-8 text-center text-slate-500">No appointment data to display.</p>
                )}
                </DialogContent>
            </Dialog>

            <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
                <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete ALL
                    ({allAppointmentsFromFirestore?.length || 0}) appointments from the Firestore database for the branch{' '}
                    <span className="font-bold">{branch?.name}</span>. This does not affect your GHL data.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={syncing}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                    onClick={handleDeleteAllAppointments}
                    disabled={syncing}
                    className="bg-destructive hover:bg-destructive/90"
                    >
                    {syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                    Yes, delete all
                    </AlertDialogAction>
                </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

        </div>
    );
};

export default GHLAppointmentsPage;
