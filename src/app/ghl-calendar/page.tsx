
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
    Search, RefreshCw, AlertCircle, Settings, Database, Loader2, Calendar as CalendarIcon, ChevronRight, ChevronLeft, Info, Clock, User as UserIcon, UserCheck, User, ArrowLeft, CheckCircle, XCircle, MapPin, Phone, Mail, X, ShieldCheck, FileJson, Save, Trash2, Video, Globe, CalendarDays, Building, Download, StickyNote, ClipboardList, Edit3, Plus, ExternalLink, CheckSquare, LayoutGrid, Table as TableIcon, Edit2, RotateCcw
} from 'lucide-react';
import { format } from 'date-fns';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy, writeBatch, setDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GHLCalendar, GHLUser, GHLAppointment, Role, UserProfile, GHLContact, GhlOpportunity } from '@/lib/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import dynamic from 'next/dynamic';

// ✅ Fixed: Import Dialogs
import { AppointmentDetailDialog } from '@/components/calendar/appointment-detail-dialog';
import { ManageAppointmentDialog } from '@/components/shared/manage-appointment-dialog';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

// Helper to generate 30-minute time slots from 06:00 to 22:00
const TIME_SLOTS = Array.from({ length: 32 }, (_, i) => {
    const startH = Math.floor(i / 2) + 6;
    const startM = (i % 2) * 30;
    const endH = Math.floor((i + 1) / 2) + 6;
    const endM = ((i + 1) % 2) * 30;
    
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(startH)}:${pad(startM)} - ${pad(endH)}:${pad(endM)}`;
});

const format12h = (timeStr: string) => {
    if (!timeStr) return '';
    const [h, m] = timeStr.split(':').map(Number);
    const ampm = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 || 12;
    return `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;
};

const toLocalISO = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
};

const GHLCalendarPage = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const branchId = searchParams.get('branchId');
  const currentPath = `${pathname}?${searchParams.toString()}`;

  // Config States
  const [calendarsApiKey, setCalendarsApiKey] = useState('');
  const [calendarsLocationId, setCalendarsLocationId] = useState('');
  
  // Data States
  const [fetchedGhlCalendars, setFetchedGhlCalendars] = useState<GHLCalendar[]>([]);
  const [selectedCalendar, setSelectedCalendar] = useState<any | null>(null);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [selectedAppointment, setSelectedAppointment] = useState<any | null>(null);
  
  // Management States
  const [isManageAppDialogOpen, setIsManageAppDialogOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<any | null>(null);
  const [timeMode, setTimeMode] = useState<'default' | 'custom'>('default');
  const [isSavingApp, setIsSavingApp] = useState(false);
  const [contactSearchTerm, setContactSearchTerm] = useState('');

  // Calendar View States
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [appLoading, setAppLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showConfig, setShowConfig] = useState(!branchId);

  const branchQuery = useMemoFirebase(() => (
    (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null
  ), [firestore, branchId, user]);

  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const calendarsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_calendars'), orderBy('name', 'asc'));
  }, [firestore, branchId, user]);

  const { data: allCalendarsFromFirestore, isLoading: isFirestoreLoading } = useCollection<GHLCalendar>(calendarsQuery);
  
  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'));
  }, [firestore, branchId, user]);

  const { data: ghlUsers, isLoading: isLoadingGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const ghlContactsQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_contacts'));
  }, [firestore, branchId, user]);

  const { data: ghlContacts, isLoading: isLoadingGhlContacts } = useCollection<GHLContact>(ghlContactsQuery);

  const ghlOpportunitiesQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_opportunities'));
  }, [firestore, branchId, user]);

  const { data: ghlOpportunities } = useCollection<GhlOpportunity>(ghlOpportunitiesQuery);

  const contactToOppMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!ghlOpportunities) return map;
    ghlOpportunities.forEach(opp => {
      const cId = opp.contact?.id || (opp as any).contactId;
      if (cId) {
        map.set(cId, opp.id);
      }
    });
    return map;
  }, [ghlOpportunities]);

  const ghlContactsMap = useMemo(() => {
    const map = new Map<string, string>();
    ghlContacts?.forEach(c => {
      const name = `${c.firstName || ''} ${c.lastName || ''}`.trim();
      if (name) map.set(c.id, name);
    });
    return map;
  }, [ghlContacts]);

  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
  const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const canManage = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
        const permissions = JSON.parse(userRole.permissions);
        return !!permissions.manage_ghl_calendar_data || !!permissions.manage_ghl_appointments_data;
    } catch (e) {
        return false;
    }
  }, [user, userProfile, roles]);

  const ghlUsersMap = useMemo(() => {
    if (!ghlUsers) return new Map<string, string>();
    const newMap = new Map<string, string>();
    ghlUsers.forEach(u => {
      newMap.set(u.id, u.name);
    });
    return newMap;
  }, [ghlUsers]);

  const getContactName = (app: any) => {
    if (!app) return 'Unknown Contact';
    
    // Prioritize Appointment Title over Contact Name
    if (app.title && app.title.trim().length > 0) {
        const trimmed = app.title.trim();
        const lower = trimmed.toLowerCase();
        const generic = ['appointment', 'booked', 'n/a', 'unknown', 'นัดหมาย', 'นัดหมายใหม่', 'busy', 'meeting'];
        if (!generic.includes(lower)) return trimmed;
    }

    const cId = app.contactId || app.contact?.id;
    if (cId && ghlContactsMap.has(cId)) return ghlContactsMap.get(cId)!;
    
    if (app.contact?.name && app.contact.name.trim()) return app.contact.name.trim();
    const contactName = `${app.contact?.firstName || ''} ${app.contact?.lastName || ''}`.trim();
    if (contactName) return contactName;
    return app.title || 'Unknown Contact';
  };

  useEffect(() => {
    if (branch) {
      setCalendarsApiKey(branch.calendarsApiKey || '');
      setCalendarsLocationId(branch.calendarsLocationId || '');
      setShowConfig(!branch.calendarsApiKey || !branch.calendarsLocationId);
    } else {
      setShowConfig(!branchId);
    }
    setFetchedGhlCalendars([]);
  }, [branch, branchId]);

  const handleSaveKeys = async () => {
    if (!branchId || !firestore || !calendarsApiKey || !calendarsLocationId) return;
    setSaving(true);
    try {
        const branchDocRef = doc(firestore, 'branches', branchId);
        await updateDoc(branchDocRef, {
            calendarsApiKey: calendarsApiKey.trim(),
            calendarsLocationId: calendarsLocationId.trim(),
        });
        toast({ title: "บันทึกสำเร็จ", description: "ตั้งค่า API เรียบร้อยแล้ว" });
        setShowConfig(false);
    } catch(e: any) {
        toast({ variant: 'destructive', title: "เกิดข้อผิดพลาด", description: e.message });
    } finally {
        setSaving(false);
    }
  };

  const fetchAllFromGhl = async () => {
    if (!calendarsApiKey || !calendarsLocationId) return;
    setLoading(true);
    try {
        const response = await fetch(`/api/ghl/calendars`, {
            method: 'GET',
            headers: { 
                'x-ghl-api-key': calendarsApiKey,
                'x-ghl-api-version': 'v2',
                'x-ghl-location-id': calendarsLocationId,
                'Accept': 'application/json' 
            }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Failed to fetch");
        setFetchedGhlCalendars(data.calendars || []);
        setShowConfig(false);
    } catch (err: any) {
        setError(err.message);
    } finally {
        setLoading(false);
    }
  };

  const handleUpdateMissingCalendars = useCallback(async () => {
    if (!calendarsApiKey || !calendarsLocationId) return;
    setSyncing(true);
    toast({ title: "Checking for updates..." });
    try {
        const response = await fetch(`/api/ghl/calendars`, {
            method: 'GET',
            headers: { 
                'x-ghl-api-key': calendarsApiKey,
                'x-ghl-api-version': 'v2',
                'x-ghl-location-id': calendarsLocationId,
                'Accept': 'application/json' 
            }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Failed to fetch");
        const ghlCals: GHLCalendar[] = data.calendars || [];
        
        const firestoreIds = new Set((allCalendarsFromFirestore || []).map(c => c.id));
        const newCals = ghlCals.filter(c => !firestoreIds.has(c.id));

        if (newCals.length > 0 && firestore && branchId) {
            const batch = writeBatch(firestore);
            newCals.forEach(c => {
                const docRef = doc(firestore, 'branches', branchId, 'ghl_calendars', c.id);
                batch.set(docRef, c, { merge: true });
            });
            await batch.commit();
            toast({ title: "Sync Successful", description: `Added ${newCals.length} new calendars.` });
        } else {
            toast({ title: "No updates", description: "Calendars are already up to date." });
        }
    } catch (err: any) {
        toast({ variant: 'destructive', title: "Sync Failed", description: err.message });
    } finally {
        setSyncing(false);
    }
  }, [calendarsApiKey, calendarsLocationId, allCalendarsFromFirestore, firestore, branchId, toast]);

  const handleSyncToFirestore = async () => {
    if (!firestore || !branchId || fetchedGhlCalendars.length === 0) return;
    setSyncing(true);
    try {
      const batch = writeBatch(firestore);
      fetchedGhlCalendars.forEach(cal => {
        const docRef = doc(firestore, 'branches', branchId, 'ghl_calendars', cal.id);
        batch.set(docRef, cal, { merge: true });
      });
      await batch.commit();
      toast({ title: 'Sync Successful' });
      setFetchedGhlCalendars([]);
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Sync Failed', description: error.message });
    } finally {
      setSyncing(false);
    }
  };

  const fetchAppointments = async (calendar: any) => {
      setSelectedCalendar(calendar);
      setAppLoading(true);
      setAppointments([]);
      try {
          const start = new Date(); start.setDate(start.getDate() - 90);
          const end = new Date(); end.setDate(end.getDate() + 90);
          const url = `/api/ghl/calendars?calendarId=${calendar.id}&startTime=${start.getTime()}&endTime=${end.getTime()}`;
          const response = await fetch(url, {
              method: 'GET',
              headers: { 
                  'x-ghl-api-key': calendarsApiKey,
                  'x-ghl-api-version': 'v2',
                  'x-ghl-location-id': calendarsLocationId,
                  'Accept': 'application/json' 
              }
          });
          const data = await response.json();
          setAppointments(data.events || data.appointments || []);
      } catch (err: any) {
          setError(err.message);
      } finally {
          setAppLoading(false);
      }
  };

  const handleOpenManageApp = (app: any = null) => {
    setContactSearchTerm('');
    setTimeMode('default');
    if (app) {
        setEditingApp({
            ...app,
            startTime: app.startTime.substring(0, 16),
            endTime: app.endTime ? app.endTime.substring(0, 16) : app.startTime.substring(0, 16),
            status: app.appointmentStatus || app.status || 'new',
            assignedTo: app.assignedUserId || app.user?.id || '',
            contactId: app.contactId || app.contact?.id || ''
        });
    } else {
        const now = new Date();
        const start = new Date(selectedDate);
        start.setHours(now.getHours(), now.getMinutes());
        const end = new Date(start);
        end.setMinutes(end.getMinutes() + 30);

        setEditingApp({
            id: `new_${Date.now()}`,
            title: 'นัดหมายใหม่',
            startTime: toLocalISO(start),
            endTime: toLocalISO(end),
            status: 'new',
            assignedTo: '',
            contactId: '',
            contact: { name: 'Customer' }
        });
    }
    setIsManageAppDialogOpen(true);
  };

  const getDaysInMonth = (date: Date) => {
      const year = date.getFullYear();
      const month = date.getMonth();
      const days = new Date(year, month + 1, 0).getDate();
      const firstDay = new Date(year, month, 1).getDay();
      return { days, firstDay };
  };

  const changeMonth = (offset: number) => {
      const newDate = new Date(currentMonth);
      newDate.setMonth(newDate.getMonth() + offset);
      setCurrentMonth(newDate);
  };

  const isSameDay = (d1: Date, d2: Date) => d1.toDateString() === d2.toDateString();

  const selectedDateAppointments = appointments.filter(app => 
      app.startTime && isSameDay(new Date(app.startTime), selectedDate)
  ).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  const formatTime = (isoString: string) => new Date(isoString).toLocaleString('th-TH', { hour: '2-digit', minute: '2-digit' });
  
  const getStatusStyles = (status: string) => {
    const s = (status || '').toLowerCase().trim();
    if (s === 'confirmed') return { dot: 'bg-green-500', badge: 'bg-green-50 text-green-700 border-green-200' };
    if (s === 'showed') return { dot: 'bg-green-600', badge: 'bg-green-100 text-green-800 border-green-300' };
    if (s === 'cancelled') return { dot: 'bg-red-500', badge: 'bg-red-50 text-red-700 border-red-200' };
    if (s === 'noshow') return { dot: 'bg-red-600', badge: 'bg-red-100 text-red-800 border-red-300' };
    if (s === 'new') return { dot: 'bg-blue-400', badge: 'bg-blue-50 text-blue-600 border-blue-100' };
    if (s === 'scheduled') return { dot: 'bg-blue-600', badge: 'bg-blue-100 text-blue-800 border-blue-300' };
    return { dot: 'bg-slate-300', badge: 'bg-slate-100 text-slate-600 border-slate-200' };
  };

  const displayedCalendars = useMemo(() => fetchedGhlCalendars.length > 0 ? fetchedGhlCalendars : (allCalendarsFromFirestore || []), [fetchedGhlCalendars, allCalendarsFromFirestore]);
  const filteredCalendars = displayedCalendars.filter(cal => (cal.name || '').toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 flex flex-col relative text-left">
      
      <header className="bg-white shadow-sm sticky top-0 z-20 border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-4 text-left">
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-left">
                <div className="flex items-center gap-3 text-left">
                    <div className="bg-gradient-to-br from-blue-600 to-indigo-600 p-2.5 rounded-xl text-white shadow-lg shadow-blue-200">
                        <CalendarIcon size={24} />
                    </div>
                    <div className="text-left">
                        <h1 className="text-xl font-bold text-slate-900 tracking-tight text-left">GHL Calendars</h1>
                        <div className="flex items-center gap-1.5 mt-0.5 text-left text-slate-900"><ShieldCheck size={14} className="text-green-600" /><p className="text-xs text-slate-500 font-medium uppercase tracking-tighter text-left">API v2.0 (Mutation Sync)</p></div>
                    </div>
                </div>

                <div className="flex w-full md:w-auto gap-3 text-left">
                    {!selectedCalendar && (
                        <div className="flex p-1 bg-slate-100 rounded-xl w-fit h-fit items-center gap-1 shadow-inner text-left">
                            <Button 
                                variant="ghost" 
                                size="sm" 
                                className={cn(
                                    "px-3 py-1.5 h-8 rounded-lg transition-all",
                                    viewMode === 'grid' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                                )}
                                onClick={() => setViewMode('grid')}
                            >
                                <LayoutGrid size={16} />
                            </Button>
                            <Button 
                                variant="ghost" 
                                size="sm" 
                                className={cn(
                                    "px-3 py-1.5 h-8 rounded-lg transition-all",
                                    viewMode === 'table' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                                )}
                                onClick={() => setViewMode('table')}
                            >
                                <TableIcon size={16} />
                            </Button>
                        </div>
                    )}
                    {!selectedCalendar && (
                        <div className="relative flex-grow md:flex-grow-0 group text-left">
                            <input type="text" placeholder="ค้นหาปฏิทิน..." className="w-full md:w-64 pl-10 pr-4 py-2.5 bg-slate-100 border-none rounded-xl focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-sm font-medium" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                            <Search className="absolute left-3 top-3 text-slate-400" size={18} />
                        </div>
                    )}
                    {canManage && (
                        <button onClick={() => { setShowConfig(!showConfig); setSelectedCalendar(null); }} className={cn("p-2.5 rounded-xl border transition-all duration-200", showConfig ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300')} title="ตั้งค่าการเชื่อมต่อ"><Settings size={20} /></button>
                    )}
                </div>
            </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 w-full flex-grow text-left">
        
        {branchId && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3 text-left">
                <div className="flex items-center gap-3 text-left">
                    <Building className="h-5 w-5 text-blue-600" />
                    {isBranchLoading ? <p className="text-sm text-blue-800">Loading branch info...</p> : branch ? <p className="text-sm text-blue-800 text-left">Viewing calendars for branch: <span className="font-semibold">{branch.name}</span></p> : <p className="text-sm text-red-800">Branch not found.</p>}
                </div>
            </div>
        )}

        {!branchId ? (
            <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200 text-left">
                <Building className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <h3 className="text-slate-800 font-semibold text-lg text-center">กรุณาเลือกสาขา</h3>
                <p className="text-slate-500 text-sm mt-1 text-center">เลือกสาขาจากเมนูด้านข้างเพื่อดูและจัดการปฏิทิน</p>
            </div>
        ) : showConfig && canManage && !selectedCalendar ? (
          <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/50 p-8 mb-8 border border-slate-100 animate-in fade-in slide-in-from-top-4 duration-500 text-left">
            <h2 className="text-lg font-bold flex items-center gap-2 text-slate-800 mb-6 text-left text-slate-900 uppercase tracking-tight">
                <div className="p-1.5 bg-blue-100 rounded-lg text-blue-600"><Settings size={20} /></div>
                ตั้งค่าการเชื่อมต่อ (API V2) สำหรับสาขา {branch?.name}
            </h2>
            <div className="space-y-6 text-left text-slate-900">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                  <div className='text-left'>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Access Token (OAuth)</label>
                    <input type="password" value={calendarsApiKey} onChange={(e) => setCalendarsApiKey(e.target.value)} placeholder="pit-xxxxxxxx..." className="w-full p-3.5 border border-blue-200 rounded-xl focus:ring-2 outline-none font-mono text-sm transition-all border-blue-200 focus:ring-blue-500 bg-blue-50/30 text-slate-900" />
                  </div>
                  <div className='text-left'>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Location ID <span className="text-red-500">*</span></label>
                    <input type="text" value={calendarsLocationId} onChange={(e) => setCalendarsLocationId(e.target.value)} placeholder="ระบุ Location ID..." className="w-full p-3.5 border border-blue-200 rounded-xl focus:ring-2 focus:ring-blue-500 bg-blue-50/30 outline-none font-mono text-sm transition-all text-slate-900" />
                  </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-2 justify-between items-center text-left">
                <div className="flex gap-3 flex-wrap text-left text-slate-900">
                    <Button onClick={handleSaveKeys} disabled={saving || isBranchLoading}>{saving ? <Loader2 className="animate-spin mr-2" size={16}/> : <Save className="mr-2" size={16}/>} Save Keys</Button>
                    <Button onClick={fetchAllFromGhl} disabled={loading || saving} variant="secondary">{loading ? <Loader2 className="animate-spin mr-2" size={16}/> : <Download className="mr-2" size={16}/>} Fetch All</Button>
                    <Button onClick={handleUpdateMissingCalendars} disabled={loading || syncing || isFirestoreLoading} variant="secondary"><RefreshCw className="mr-2 h-4 w-4" /> Update Missing</Button>
                    <Button onClick={handleSyncToFirestore} disabled={syncing || fetchedGhlCalendars.length === 0} variant="secondary"><Save className="mr-2 h-4 w-4" /> Sync to Firestore</Button>
                </div>
              </div>
              {error && <div className="mt-4 p-4 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
            </div>
          </div>
        ) : (
        <>
        {selectedCalendar ? (
            <div className="animate-in fade-in slide-in-from-right-8 duration-500 text-left text-slate-900">
                <button onClick={() => setSelectedCalendar(null)} className="flex items-center gap-2 text-slate-500 hover:text-blue-600 mb-6 font-bold text-[10px] uppercase tracking-widest transition-colors bg-white px-4 py-2 rounded-xl border border-slate-200 hover:border-blue-200 shadow-sm text-left"><ArrowLeft size={18} /> กลับไปหน้ารายการปฏิทิน</button>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 text-left text-slate-900">
                    <div className="lg:col-span-2 bg-white rounded-[2.5rem] shadow-xl shadow-slate-200/50 border border-slate-100 overflow-hidden text-left text-slate-900">
                        <div className="p-8 border-b border-slate-100 bg-slate-50/50 text-left text-slate-900">
                            <div className="flex justify-between items-center mb-6 text-left">
                                <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight text-left text-slate-900">{currentMonth.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}</h2>
                                <div className="flex gap-2 bg-white p-1 rounded-xl shadow-sm border border-slate-100 text-left text-slate-900">
                                    <button onClick={() => changeMonth(-1)} className="p-2 hover:bg-slate-50 rounded-lg text-slate-500 transition-colors"><ChevronLeft size={20} /></button>
                                    <button onClick={() => setCurrentMonth(new Date())} className="px-4 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-blue-600 transition-colors">วันนี้</button>
                                    <button onClick={() => changeMonth(1)} className="p-2 hover:bg-slate-50 rounded-lg text-slate-500 transition-colors"><ChevronRight size={20} /></button>
                                </div>
                            </div>
                            
                            <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100/50 text-left text-slate-900">
                                <h3 className="font-black text-blue-600 uppercase text-xs tracking-widest mb-1 text-left">{selectedCalendar.name}</h3>
                                <div className="text-slate-500 text-sm leading-relaxed text-left text-slate-900" dangerouslySetInnerHTML={{ __html: selectedCalendar.description || 'ไม่มีรายละเอียดเพิ่มเติมสำหรับปฏิทินนี้' }} />
                            </div>
                        </div>
                        <div className="p-8 text-left text-slate-900">
                            <div className="grid grid-cols-7 mb-6 text-center">{['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'].map(day => <div key={day} className="text-[10px] font-black uppercase tracking-widest text-slate-300 py-2">{day}</div>)}</div>
                            <div className="grid grid-cols-7 gap-2 text-left">
                                {Array.from({ length: getDaysInMonth(currentMonth).firstDay }).map((_, i) => <div key={`empty-${i}`} className="h-24 bg-slate-50/30 rounded-2xl border border-transparent"></div>)}
                                {Array.from({ length: getDaysInMonth(currentMonth).days }).map((_, i) => {
                                    const day = i + 1;
                                    const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
                                    const isSelected = isSameDay(date, selectedDate);
                                    const isToday = isSameDay(date, new Date());
                                    const dayApps = appointments.filter(a => a.startTime && isSameDay(new Date(a.startTime), date));
                                    
                                    const statusCounts = dayApps.reduce((acc, app) => {
                                        const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                                        if (['confirmed', 'showed'].includes(s)) acc.confirmed++;
                                        else if (['cancelled', 'noshow'].includes(s)) acc.cancelled++;
                                        else acc.others++;
                                        return acc;
                                    }, { confirmed: 0, cancelled: 0, others: 0 });

                                    return (
                                        <div key={day} onClick={() => setSelectedDate(date)} className={cn("h-24 p-2 rounded-2xl border cursor-pointer transition-all relative flex flex-col justify-between group text-left", isSelected ? 'bg-blue-50 border-blue-500 shadow-md ring-2 ring-blue-500/20' : 'bg-white border-slate-100 hover:border-blue-200 hover:shadow-sm', isToday && !isSelected ? 'bg-amber-50 border-amber-200' : '')}>
                                            <span className={cn("text-xs font-black w-7 h-7 flex items-center justify-center rounded-lg transition-colors", isSelected ? 'bg-blue-600 text-white shadow-lg shadow-blue-200' : isToday ? 'bg-amber-100 text-amber-700 font-black' : 'text-slate-400')}>{day}</span>
                                            
                                            <div className="flex gap-1 flex-wrap content-end pb-1 px-1 text-left">
                                                {statusCounts.confirmed > 0 && <div className="bg-green-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-sm" title="Confirmed">{statusCounts.confirmed}</div>}
                                                {statusCounts.cancelled > 0 && <div className="bg-red-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-sm" title="Cancelled/No-show">{statusCounts.cancelled}</div>}
                                                {statusCounts.others > 0 && <div className="bg-slate-300 text-slate-700 text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-sm" title="Others">{statusCounts.others}</div>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                    
                    <div className="bg-white rounded-[2.5rem] shadow-xl shadow-slate-200/50 border border-slate-100 overflow-hidden flex flex-col h-[650px] text-left animate-in slide-in-from-bottom-4 duration-500 text-slate-900">
                        <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center text-left text-slate-900">
                            <div className='text-left text-slate-900'>
                                <h3 className="font-black text-slate-900 uppercase tracking-tight text-lg leading-none mb-2 text-left">นัดหมายวันที่ {selectedDate.toLocaleDateString('th-TH', { day: 'numeric', month: 'long' })}</h3>
                                <Badge variant="secondary" className="bg-white text-slate-400 font-black uppercase text-[9px] tracking-widest shadow-sm border-slate-100 h-6 px-3">{selectedDateAppointments.length} รายการ</Badge>
                            </div>
                            {canManage && (
                                <Button size="sm" className="rounded-xl font-bold uppercase text-[10px] tracking-widest gap-2 bg-primary hover:bg-primary/90 shadow-lg shadow-primary/10 h-10 px-4 text-white" onClick={() => handleOpenManageApp()}>
                                    <Plus size={16} /> เพิ่มนัดหมาย
                                </Button>
                            )}
                        </div>
                        <div className="p-6 overflow-y-auto flex-grow custom-scrollbar text-left text-slate-900">
                            {appLoading ? <div className="py-20 text-center flex flex-col gap-3 text-left"><Loader2 className="animate-spin mx-auto text-primary" /><span className="text-[10px] font-black uppercase tracking-widest text-slate-300 text-center">Synchronizing...</span></div> : selectedDateAppointments.length === 0 ? <div className="py-20 text-center text-slate-300 border-2 border-dashed border-slate-50 rounded-[2rem] flex flex-col items-center justify-center gap-4 text-center"><div className="bg-slate-50 p-4 rounded-full"><Clock size={32} strokeWidth={2.5} /></div><p className="font-black uppercase text-[10px] tracking-widest text-center text-slate-900">ไม่มีนัดหมายในวันนี้</p></div> : (
                                <div className="space-y-4 text-left text-slate-900">
                                    {selectedDateAppointments.map((app, idx) => {
                                        const status = app.appointmentStatus || app.status;
                                        const styles = getStatusStyles(status);
                                        const contactName = getContactName(app);
                                        const contactId = app.contactId || app.contact?.id;
                                        const memberOppId = contactId ? contactToOppMap.get(contactId) : null;
                                        const showCustomerSection = contactName !== 'Unknown Contact' && contactName.toLowerCase() !== (app.title || '').toLowerCase();

                                        return (
                                            <div key={idx} onClick={() => setSelectedAppointment(app)} className="p-5 bg-white border border-slate-100 rounded-2xl hover:shadow-xl hover:shadow-blue-100/50 hover:border-blue-200 transition-all group cursor-pointer text-left relative overflow-hidden text-slate-900">
                                                <div className={cn("absolute left-0 top-0 bottom-0 w-1", styles.dot)} />
                                                <div className="flex justify-between items-start mb-4 text-left text-slate-900">
                                                    <div className="flex items-center gap-2 text-blue-600 font-black bg-blue-50 px-3 py-1.5 rounded-xl text-[11px] uppercase tracking-tight text-left text-slate-900"><Clock size={12} />{formatTime(app.startTime)}</div>
                                                    <div className="flex items-center gap-2 text-left text-slate-900">
                                                        {canManage && (
                                                            <Button variant="outline" size="sm" className="rounded-xl font-bold gap-2 text-slate-900" onClick={(e) => { e.stopPropagation(); handleOpenManageApp(app); }}>
                                                                <Edit3 size={14} /> จัดการ
                                                            </Button>
                                                        )}
                                                        <Badge variant="outline" className={cn("uppercase text-[9px] font-black tracking-widest h-6 px-3 rounded-lg border", styles.badge)}>{status || 'Unknown'}</Badge>
                                                    </div>
                                                </div>
                                                
                                                <div className="mb-3 px-1 text-left text-slate-900">
                                                    <h4 className="font-black text-slate-800 text-sm group-hover:text-blue-700 transition-colors line-clamp-1 uppercase text-left text-slate-900">
                                                        {app.title || 'นัดหมาย'}
                                                    </h4>
                                                </div>

                                                {showCustomerSection && (
                                                    <div className="flex items-center gap-3 mb-3 text-left bg-slate-50/50 p-2.5 rounded-xl border border-slate-100/50 group-hover:bg-blue-50/50 transition-colors text-slate-900">
                                                        <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-slate-400 group-hover:bg-blue-100 group-hover:text-blue-600 transition-colors shadow-sm text-slate-900"><User size={16} /></div>
                                                        <div className="flex flex-col text-left text-slate-900">
                                                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1 text-left">Customer</span>
                                                            <div className="flex items-center gap-1 text-left text-slate-900">
                                                              {memberOppId ? (
                                                                <Link 
                                                                  href={`/member-progress/${memberOppId}?branchId=${branchId}&ref=${encodeURIComponent(currentPath)}`}
                                                                  className="font-bold text-blue-600 hover:underline text-xs truncate uppercase text-left"
                                                                  onClick={(e) => e.stopPropagation()}
                                                                >
                                                                  {contactName}
                                                                </Link>
                                                              ) : (
                                                                <span className="font-bold text-slate-700 text-xs truncate uppercase text-left">{contactName}</span>
                                                              )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                                
                                                <div className="flex justify-between items-center text-left text-slate-900 px-1">
                                                    {app.contact?.phone ? (
                                                        <div className="text-[10px] font-bold text-slate-400 flex items-center gap-2 text-left text-slate-900">
                                                            <Phone size={12} className="text-slate-300" />
                                                            {app.contact.phone}
                                                        </div>
                                                    ) : (
                                                        <div />
                                                    )}
                                                    <div className="flex items-center gap-1.5 opacity-0 -translate-x-4 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[10px] font-black text-primary uppercase tracking-widest text-left text-slate-900">
                                                        View <ChevronRight size={12} strokeWidth={3} />
                                                    </div>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        ) : (
            <div className="animate-in fade-in duration-500 text-left text-slate-900">
                {(isFirestoreLoading || loading) && displayedCalendars.length === 0 && (
                    <div className="col-span-full p-20 text-center flex flex-col items-center gap-4 bg-white rounded-[3rem] border-2 border-dashed border-slate-100 text-slate-900">
                        <Loader2 size={48} className="mx-auto text-primary animate-spin" />
                        <p className="font-black uppercase text-xs tracking-widest text-slate-400 text-center">Loading Cloud Calendars...</p>
                    </div>
                )}

                {!isFirestoreLoading && !loading && displayedCalendars.length === 0 && !showConfig && (
                    <div className="col-span-full p-20 text-center flex flex-col items-center gap-6 bg-white rounded-[3rem] border-2 border-dashed border-slate-50 text-slate-900">
                        <CalendarIcon size={64} strokeWidth={2.5} />
                        <div className="space-y-1 text-center text-slate-900">
                            <p className="font-black text-xl uppercase italic tracking-tighter text-slate-800 text-center">No calendars found</p>
                            <p className="text-sm font-medium text-slate-400 max-w-xs mx-auto text-center">Please configure API keys and synchronize with GoHighLevel to get started.</p>
                        </div>
                    </div>
                )}
                
                {displayedCalendars.length > 0 && viewMode === 'grid' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-left text-slate-900">
                    {filteredCalendars.map((cal) => (
                        <div key={cal.id} onClick={() => calendarsApiKey ? fetchAppointments(cal) : null} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-2xl hover:shadow-blue-100/50 hover:-translate-y-1.5 transition-all duration-500 cursor-pointer group relative overflow-hidden text-left text-slate-900">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-blue-50 to-transparent rounded-bl-full opacity-0 group-hover:opacity-100 transition-opacity duration-500 text-slate-900"></div>
                            <div className="relative z-10 text-left text-slate-900">
                                <div className="flex justify-between items-start mb-6 text-left text-slate-900">
                                    <div className="w-14 h-14 bg-slate-50 text-slate-400 rounded-2xl flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white group-hover:rotate-6 transition-all duration-500 shadow-sm group-hover:shadow-lg group-hover:shadow-blue-200 text-slate-900"><CalendarIcon size={28} strokeWidth={2.5} /></div>
                                    {cal.isActive !== undefined && <Badge className={cn("px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest shadow-sm border", cal.isActive ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-400 border-slate-100')}>{cal.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge>}
                                </div>
                                <h3 className="font-black text-xl text-slate-900 mb-2 group-hover:text-blue-600 transition-colors line-clamp-1 text-left uppercase tracking-tight text-slate-900">{cal.name}</h3>
                                <div className="text-sm font-medium text-slate-400 mb-6 line-clamp-2 min-h-[2.5em] overflow-hidden text-left leading-relaxed text-slate-900" dangerouslySetInnerHTML={{ __html: cal.description || 'ไม่มีรายละเอียดเพิ่มเติมสำหรับปฏิทินนี้' }} />
                                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-slate-300 pt-6 border-t border-slate-50 text-left text-slate-900">
                                    <span className="bg-slate-50 px-2.5 py-1 rounded-lg text-slate-900 text-left">ID: {cal.id.substring(0,8)}</span>
                                    <div className="flex items-center gap-1.5 text-blue-600 font-black opacity-0 -translate-x-4 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-500 text-left text-slate-900">VIEW <ChevronRight size={14} strokeWidth={3} /></div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
                )}

                {displayedCalendars.length > 0 && viewMode === 'table' && (
                    <Card className="rounded-[2.5rem] border-none shadow-sm overflow-hidden bg-white text-slate-900 text-left">
                        <Table className='text-left text-slate-900'>
                            <TableHeader className='text-left text-slate-900'>
                                <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-slate-900 text-left">
                                    <TableHead className="py-6 pl-10 text-[11px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Calendar Name</TableHead>
                                    <TableHead className="py-6 text-[11px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Description</TableHead>
                                    <TableHead className="py-6 text-center text-[11px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-left">Status</TableHead>
                                    <TableHead className="py-6 pr-10 text-right text-[11px] font-black text-slate-400 uppercase tracking-widest text-slate-900 text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className='text-left text-slate-900'>
                                {filteredCalendars.length === 0 ? (
                                    <TableRow className="text-slate-900 text-left">
                                        <TableCell colSpan={4} className="h-40 text-center text-slate-300 font-bold uppercase tracking-widest opacity-30 text-center text-slate-900">
                                            No calendars match your search
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredCalendars.map((cal) => (
                                        <TableRow key={cal.id} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none cursor-pointer text-slate-900 text-left" onClick={() => calendarsApiKey ? fetchAppointments(cal) : null}>
                                            <TableCell className="py-5 pl-10 font-bold text-slate-800 text-slate-900 text-left">{cal.name}</TableCell>
                                            <TableCell className="py-5 text-slate-500 text-sm max-w-xs truncate text-slate-900 text-left" dangerouslySetInnerHTML={{ __html: cal.description || '-' }} />
                                            <TableCell className="py-5 text-center text-slate-900 text-left">
                                                <Badge className={cn("px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest shadow-sm border", cal.isActive ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-400 border-slate-100')}>
                                                    {cal.isActive ? 'ACTIVE' : 'INACTIVE'}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="py-5 pr-10 text-right text-slate-900 text-right">
                                                <Button variant="ghost" size="sm" className="text-blue-600 font-bold uppercase text-[10px] tracking-widest text-right text-slate-900">
                                                    View Appointments <ChevronRight size={14} className="ml-1" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </Card>
                )}
            </div>
        )}
        </>
        )}
      </main>

      {/* Appointment Detail Dialog */}
      <AppointmentDetailDialog
          isOpen={!!selectedAppointment}
          onOpenChange={(open) => !open && setSelectedAppointment(null)}
          appointment={selectedAppointment}
          branch={branch}
          ghlUsersMap={ghlUsersMap}
          ghlUsers={ghlUsers || []}
          ghlCalendars={allCalendarsFromFirestore || []}
          ghlContacts={ghlContacts || []}
          contactToOppMap={contactToOppMap}
      />

      <ManageAppointmentDialog 
          isOpen={isManageAppDialogOpen}
          onOpenChange={setIsManageAppDialogOpen}
          appointment={editingApp}
          branch={branch}
          ghlUsers={ghlUsers || []}
          ghlCalendars={displayedCalendars}
          ghlContacts={ghlContacts || []}
      />
    </div>
  );
};

export default GHLCalendarPage;
