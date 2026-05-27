'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { 
    X, 
    Loader2, 
    Clock, 
    User as UserIcon, 
    Mail, 
    Phone, 
    StickyNote, 
    ClipboardList, 
    Edit3, 
    CheckCircle, 
    XCircle, 
    Plus, 
    Save, 
    Trash2, 
    Edit2, 
    ExternalLink,
    BadgeCheck,
    CheckSquare,
    Search,
    Target,
    CalendarDays,
    UserCheck,
    ArrowLeft,
    Briefcase,
    History
} from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import dynamic from 'next/dynamic';
import type { GHLAppointment, GHLUser, Branch, GHLCalendar, GHLContact, Role, UserProfile, CustomerProgress, GhlOpportunity } from '@/lib/types';
import { doc, setDoc, collection, getDocs, query, orderBy, getDoc, deleteDoc } from 'firebase/firestore';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { EditContactDialog } from '@/components/contacts/edit-contact-dialog';
import { EditOpportunityDialog } from '@/components/opportunities/edit-opportunity-dialog';
import { TaskManagementDialog } from '@/components/shared/task-management-dialog';
import { ManageAppointmentDialog } from '@/components/shared/manage-appointment-dialog';
import { NoteManagementDialog } from '@/components/shared/note-management-dialog';
import { logAppointmentActivity } from '@/lib/activity-logger';
import {
    shouldBeCounted,
    syncAppointmentAttendance,
} from '@/lib/customer-progress-utils';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400 text-center">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

interface AppointmentDetailDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    appointment: GHLAppointment | null;
    branch: Branch | null | undefined;
    ghlUsersMap: Map<string, string>;
    ghlUsers: GHLUser[];
    ghlCalendars: GHLCalendar[];
    ghlContacts: GHLContact[];
    contactToOppMap: Map<string, string>;
    onUpdate?: (updatedApp: any) => void;
}

export function AppointmentDetailDialog({
    isOpen,
    onOpenChange,
    appointment,
    branch,
    ghlUsersMap,
    ghlUsers,
    ghlCalendars,
    ghlContacts,
    contactToOppMap,
    onUpdate
}: AppointmentDetailDialogProps) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    const branchId = branch?.id;
    const contactId = useMemo(() => appointment?.contactId || appointment?.contact?.id, [appointment]);
    const memberOppId = useMemo(() => contactId ? contactToOppMap.get(contactId) : null, [contactId, contactToOppMap]);

    const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
    const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
    const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
    const { data: roles } = useCollection<Role>(rolesQuery);

    const activityLogsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !appointment?.id) return null;
        return query(
            collection(firestore, 'branches', branchId, 'ghl_appointments', appointment.id, 'activity_logs'),
            orderBy('timestamp', 'desc')
        );
    }, [firestore, branchId, appointment]);
    const { data: activityLogs } = useCollection<any>(activityLogsQuery);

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

    const currentPath = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '';

    const [detailedContact, setDetailedContact] = useState<any | null>(null);
    const [loadingContactDetails, setLoadingContactDetails] = useState(false);
    const [latestNote, setLatestNote] = useState<any | null>(null);
    const [latestTask, setLatestTask] = useState<any | null>(null);
    const [isLoadingExtra, setIsLoadingExtra] = useState(false);

    const [isEditContactOpen, setIsEditContactOpen] = useState(false);
    const [isNotesPopupOpen, setIsNotesPopupOpen] = useState(false);
    const [isTasksPopupOpen, setIsTasksPopupOpen] = useState(false);
    const [selectedNoteForEdit, setSelectedNoteForEdit] = useState<any | null>(null);

    const [isManageAppDialogOpen, setIsManageAppDialogOpen] = useState(false);
    const [manageAppToEdit, setManageAppToEdit] = useState<any | null>(null);

    const [isEditOppOpen, setIsEditOppOpen] = useState(false);
    const [oppPipelines, setOppPipelines] = useState<any[]>([]);
    const [isLoadingOppData, setIsLoadingOppData] = useState(false);
    const [selectedOppData, setSelectedOppData] = useState<GhlOpportunity | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const getContactNameLocal = useCallback((app: any) => {
        if (!app) return 'Unknown Contact';
        if (app.contact) {
            if (app.contact.name && app.contact.name.trim()) return app.contact.name.trim();
            const builtName = `${app.contact.firstName || ''} ${app.contact.lastName || ''}`.trim();
            if (builtName) return builtName;
        }
        if (app.name && app.name.trim()) return app.name.trim();
        if (app.contactName && app.contactName.trim()) return app.contactName.trim();
        if (app.title && app.title.trim()) return app.title.trim();
        return 'Unknown Contact';
    }, []);

    const contactNameForDisplay = useMemo(() => {
        if (!appointment) return 'Unknown Contact';
        const baseName = getContactNameLocal(appointment);
        if (!detailedContact) return baseName;
        const detailedName = detailedContact.name || `${detailedContact.firstName || ''} ${detailedContact.lastName || ''}`.trim();
        return detailedName || baseName;
    }, [appointment, detailedContact, getContactNameLocal]);

    const fullContactObject = useMemo(() => {
        if (!contactId || !ghlContacts) return null;
        return ghlContacts.find(c => c.id === contactId) || null;
    }, [contactId, ghlContacts]);

    const getGHLHeaders = useCallback(() => {
        if (!branch) return null;
        const v2Key = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey || branch.calendarsApiKey;
        const v1Key = branch.tasksApiKey || branch.contactsApiKey || branch.opportunitiesApiKey || branch.calendarsApiKey;
        const locationId = branch.contactsLocationId || branch.opportunitiesLocationId || branch.calendarsLocationId || '';
        
        const apiKey = v2Key || v1Key;
        const version = v2Key ? 'v2' : 'v1';

        if (!apiKey) return null;
        return {
            'x-ghl-api-key': apiKey,
            'x-ghl-api-version': version,
            'x-ghl-location-id': locationId,
            'Accept': 'application/json'
        };
    }, [branch]);

    const fetchLatestUpdates = useCallback(async () => {
        if (!appointment || !isOpen || !branch || !contactId) return;
        setIsLoadingExtra(true);
        try {
            const headers = getGHLHeaders();
            if (!headers) return;

            const [noteRes, taskRes] = await Promise.all([
                fetch(`/api/ghl/notes?contactId=${contactId}`, { headers }),
                fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers })
            ]);

            if (noteRes.ok) {
                const noteData = await noteRes.json();
                setLatestNote(noteData.notes?.[0] || null);
            }

            if (taskRes.ok) {
                const taskData = await taskRes.json();
                setLatestTask(taskData.tasks?.[0] || null);
            }
        } catch (err) {
            console.error("Fetch Updates Error:", err);
        } finally {
            setIsLoadingExtra(false);
        }
    }, [appointment, isOpen, branch, contactId, getGHLHeaders]);

    useEffect(() => {
        const fetchInitialDetails = async () => {
            if (!appointment || !isOpen || !branch || !contactId) return;
            setLoadingContactDetails(true);
            try {
                const headers = getGHLHeaders();
                if (!headers) return;

                const contactRes = await fetch(`/api/ghl/contacts?contactId=${contactId}`, { headers });
                if (contactRes.ok) {
                    const data = await contactRes.json();
                    setDetailedContact(data.contact || data);
                }
            } catch (err) {
                console.error("Fetch Contact Details Error:", err);
            } finally {
                setLoadingContactDetails(false);
            }
            fetchLatestUpdates();
        };

        if (isOpen) fetchInitialDetails();
    }, [isOpen, appointment, contactId, branch, getGHLHeaders, fetchLatestUpdates]);

    const formatTimeHelper = (iso: string) => {
        if (!iso) return '';
        try {
            const d = new Date(iso);
            return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        } catch { return ''; }
    };

    const getStatusStyles = (status: string | undefined) => {
        const s = String(status || '').toLowerCase().trim();
        if (['confirmed', 'showed'].includes(s)) return { dot: 'bg-green-500', badge: 'bg-green-50 text-green-700 border-green-200' };
        if (['cancelled', 'noshow'].includes(s)) return { dot: 'bg-red-500', badge: 'bg-red-50 text-red-700 border-red-200' };
        return { dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-700 border-blue-100' };
    };

    const handleOpenManageApp = () => {
        setManageAppToEdit(appointment);
        setIsManageAppDialogOpen(true);
    };

    const handleCreateNewApp = () => {
        setManageAppToEdit(null);
        setIsManageAppDialogOpen(true);
    };

    const handleOpenEditOpp = async () => {
        if (!memberOppId || !branchId || !firestore || !branch) return;
        
        setIsLoadingOppData(true);
        try {
            const apiKey = (branch.opportunitiesV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesApiKey || '').trim();
            const locationId = (branch.opportunitiesLocationId || branch.contactsLocationId || branch.calendarsLocationId || '').trim();
            
            if (apiKey && locationId) {
                const res = await fetch(`/api/ghl/opportunities?endpoint=pipelines`, {
                    headers: {
                        'x-ghl-api-key': apiKey,
                        'x-ghl-api-version': 'v2',
                        'x-ghl-location-id': locationId
                    }
                });
                if (res.ok) {
                    const data = await res.json();
                    setOppPipelines(data.pipelines || []);
                }
            }

            const oppRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', memberOppId);
            const oppSnap = await getDoc(oppRef);
            if (oppSnap.exists()) {
                setSelectedOppData({ id: oppSnap.id, ...oppSnap.data() } as GhlOpportunity);
                setIsEditOppOpen(true);
            } else {
                toast({ variant: 'destructive', title: 'Error', description: 'Could not find opportunity data in Firestore.' });
            }
        } catch (e: any) {
            console.error("Open Edit Opp Error:", e);
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsLoadingOppData(false);
        }
    };
    
    const handleDeleteAppointment = async () => {
        if (!appointment || !branchId || !firestore) return;
        if (!confirm("ยืนยันการลบนัดหมายนี้?")) return;
    
        setIsDeleting(true);
        try {
            // Log deletion before actual deletion (note: logs will be orphaned after delete)
            const actorName = (userProfile as any)?.name 
                || (userProfile as any)?.displayName 
                || user?.displayName 
                || user?.email 
                || 'Staff';
            await logAppointmentActivity({
                firestore,
                branchId,
                appointmentId: appointment.id,
                action: 'deleted',
                details: 'ลบนัดหมาย',
                userId: user?.uid || 'system',
                userName: actorName,
            });

            // ── Revert attendance counter before deleting ─────────────────
            // If this appointment was previously counted toward `attended`
            // (Regular Training + confirmed/showed), subtract it back so the
            // member's progress stays accurate after deletion.
            try {
                const wasCounted = !!(appointment as any)?.__attendedCounted;
                const targetContactId =
                    (appointment as any)?.contactId ||
                    (appointment as any)?.contact?.id;
                if (wasCounted && targetContactId) {
                    await syncAppointmentAttendance({
                        firestore,
                        branchId,
                        appointmentId: appointment.id,
                        contactId: targetContactId,
                        wasCounted: true,
                        shouldCount: false, // deletion means "no longer counted"
                    });
                }
            } catch (e) {
                console.error('[handleDeleteAppointment] attendance revert failed:', e);
                // Don't block deletion — surface a warning but proceed.
                toast({
                    variant: 'destructive',
                    title: 'ไม่สามารถคืนค่า Attended',
                    description: e instanceof Error ? e.message : 'Unknown error',
                });
            }

            const appointmentRef = doc(firestore, 'branches', branchId, 'ghl_appointments', appointment.id);
            await deleteDoc(appointmentRef);
            
            toast({
                title: "สำเร็จ",
                description: "ลบนัดหมายเรียบร้อยแล้ว",
            });
    
            onOpenChange(false);
            if (onUpdate) {
                onUpdate({ id: appointment.id, deleted: true });
            }
    
        } catch (error: any) {
            console.error("Delete Appointment Error:", error);
            toast({
                variant: "destructive",
                title: "เกิดข้อผิดพลาด",
                description: "ไม่สามารถลบนัดหมายได้",
            });
        } finally {
            setIsDeleting(false);
        }
    };

    const handleDeleteNote = async (noteId: string) => {
        if (!contactId || !branch) return;
        if (!confirm("ยืนยันการลบตัวบันทึกนี้?")) return;
        try {
            const headers = getGHLHeaders();
            const res = await fetch(`/api/ghl/notes?contactId=${contactId}&noteId=${noteId}`, { 
              method: 'DELETE', 
              headers: {
                'x-ghl-api-key': headers!['x-ghl-api-key'] as string,
                'x-ghl-api-version': headers!['x-ghl-api-version'] as string,
                'x-ghl-location-id': headers!['x-ghl-location-id'] as string,
                'Accept': 'application/json'
              } 
            });
            if (res.ok) {
                toast({ title: "ลบสำเร็จ" });
                fetchLatestUpdates();
            }
        } catch (err) { console.error(err); }
    };

    return (
        <React.Fragment>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="w-[95vw] max-w-4xl max-h-[95vh] flex flex-col p-0 overflow-hidden rounded-3xl border-none shadow-2xl bg-white text-slate-900 text-left">
                    <DialogHeader className="sr-only">
                        <DialogTitle>Appointment Details: {appointment?.title || 'นัดหมาย'}</DialogTitle>
                    </DialogHeader>
                    
                    {appointment && (() => {
                        const status = appointment.appointmentStatus || appointment.status;
                        const styles = getStatusStyles(status);
                        return (
                            <React.Fragment>
                                <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col">
                                    <DialogHeader className="p-5 md:p-8 pb-4 bg-slate-50/50 border-b flex flex-col md:flex-row justify-between items-start gap-6 text-left shrink-0">
                                        <div className="flex gap-4 md:gap-5 text-left text-slate-900">
                                            <div className={cn("mt-1 w-12 h-12 md:w-14 md:h-14 rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0", styles.dot)}>
                                                {['confirmed', 'showed'].includes(String(status).toLowerCase()) ? <CheckCircle className="w-7 h-7 md:w-8 md:h-8"/> : ['cancelled', 'noshow'].includes(String(status).toLowerCase()) ? <XCircle className="w-7 h-7 md:w-8 md:h-8"/> : <Clock className="w-7 h-7 md:w-8 md:h-8"/>}
                                            </div>
                                            <div className="text-left text-slate-900 overflow-hidden">
                                                <DialogTitle className="text-lg md:text-2xl font-black text-slate-900 tracking-tight text-left truncate">{appointment.title || 'นัดหมาย'}</DialogTitle>
                                                <div className="flex items-center gap-2 mt-1 text-slate-500 font-bold text-xs md:text-sm text-left">
                                                    <Clock size={14} className="text-primary" />{formatTimeHelper(appointment.startTime)} - {formatTimeHelper(appointment.endTime)}
                                                </div>
                                                <span className={cn("inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] md:text-[10px] font-black uppercase tracking-widest border mt-2 shadow-sm text-left", styles.badge)}>{status || 'Unknown'}</span>
                                            </div>
                                        </div>
                                        
                                        <div className="w-full md:w-auto flex flex-wrap gap-2 justify-start md:justify-end">
                                            <Button 
                                                variant="outline" 
                                                size="sm"
                                                className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-slate-900 bg-purple-50 border-purple-100 hover:bg-purple-100" 
                                                onClick={handleOpenEditOpp}
                                                disabled={!memberOppId || isLoadingOppData}
                                            >
                                                {isLoadingOppData ? <Loader2 className="w-3 h-3 animate-spin mr-1.5" /> : <Target size={12} className="mr-1.5 text-purple-600" />} 
                                                Opportunity
                                            </Button>
                                            {memberOppId && (
                                                <Button asChild variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-slate-900">
                                                    <Link href={`/member-progress/${memberOppId}?branchId=${branch?.id}&ref=${encodeURIComponent(currentPath)}`}>
                                                        <UserIcon size={12} className="mr-1.5" /> Profile
                                                    </Link>
                                                </Button>
                                            )}
                                            {contactId && (
                                                <Button 
                                                    variant="outline" 
                                                    size="sm"
                                                    className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-white bg-blue-600 hover:bg-blue-700 border-none"
                                                    onClick={handleCreateNewApp}
                                                >
                                                    <Plus size={12} className="mr-1.5" /> + NEW
                                                </Button>
                                            )}
                                            {contactId && (
                                                <Button 
                                                    variant="outline" 
                                                    size="sm"
                                                    className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-slate-900"
                                                    onClick={() => setIsEditContactOpen(true)}
                                                >
                                                    <UserIcon size={12} className="mr-1.5 text-indigo-500" /> Contact
                                                </Button>
                                            )}
                                            <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-slate-900" onClick={() => setIsNotesPopupOpen(true)}>
                                                <StickyNote size={12} className="mr-1.5 text-amber-500" /> Notes
                                            </Button>
                                            <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-slate-900" onClick={() => setIsTasksPopupOpen(true)}>
                                                <ClipboardList size={12} className="mr-1.5 text-blue-500" /> Tasks
                                            </Button>
                                            {canManage && (
                                                <>
                                                  <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm gap-1.5 text-slate-900" onClick={handleOpenManageApp}>
                                                      <Edit3 size={12} /> BOOKING
                                                  </Button>
                                                  <Button
                                                      variant="outline"
                                                      size="sm"
                                                      className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm gap-1.5 text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                                                      onClick={handleDeleteAppointment}
                                                      disabled={isDeleting}
                                                  >
                                                      {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 size={12} />}
                                                      ลบ
                                                  </Button>
                                                </>
                                            )}
                                        </div>
                                    </DialogHeader>

                                    <div className="p-5 md:p-8 bg-white text-left text-slate-900">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10">
                                            {/* LEFT COLUMN: Contact Info + Latest Note */}
                                            <div className="space-y-6 md:space-y-8">
                                                <div className="text-left text-slate-900">
                                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 border-b pb-2 text-left">ข้อมูลผู้ติดต่อ (Contact Info)</h4>
                                                    <div className="flex items-center gap-4 mb-4 text-left text-slate-900">
                                                        <div className="w-10 h-10 md:w-12 md:h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400 shadow-inner text-center shrink-0"><UserIcon size={20} /></div>
                                                        <div className="text-left overflow-hidden">
                                                            <p className="font-black text-slate-900 text-base md:text-lg uppercase tracking-tight leading-tight text-left truncate">
                                                                {loadingContactDetails ? <Loader2 className="w-4 h-4 animate-spin" /> : contactNameForDisplay}
                                                            </p>
                                                            <p className="text-[9px] md:text-[10px] text-slate-400 font-mono mt-1 text-left truncate">ID: {contactId || '-'}</p>
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2 text-left">
                                                        <div className="flex items-center gap-3 text-slate-600 bg-slate-50 p-3 md:p-4 rounded-2xl border border-slate-100/50 text-left overflow-hidden">
                                                            <Mail size={16} className="text-slate-300 shrink-0" />
                                                            <span className="text-xs md:text-sm font-bold text-slate-700 select-all text-left truncate">{detailedContact?.email || (appointment.contact as any)?.email || '-'}</span>
                                                        </div>
                                                        <div className="flex items-center gap-3 text-slate-600 bg-slate-50 p-3 md:p-4 rounded-2xl border border-slate-100/50 text-left overflow-hidden">
                                                            <Phone size={16} className="text-slate-300 shrink-0" />
                                                            <span className="text-xs md:text-sm font-bold text-slate-700 select-all text-left truncate">{detailedContact?.phone || (appointment.contact as any)?.phone || '-'}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="text-left">
                                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 border-b pb-2 flex items-center justify-between text-left text-slate-900">
                                                        <span className="flex items-center gap-2">
                                                          <StickyNote size={14} className="text-amber-500" /> บันทึกล่าสุด (Latest Note)
                                                        </span>
                                                        {latestNote && (
                                                          <div className="flex gap-1 items-center">
                                                            <Button variant="ghost" size="icon" className="h-6 w-6 rounded-full" onClick={() => setSelectedNoteForEdit(latestNote)}>
                                                              <Edit2 size={12} className="text-amber-600" />
                                                            </Button>
                                                            <Button variant="ghost" size="icon" className="h-6 w-6 rounded-full" onClick={() => handleDeleteNote(latestNote.id)}>
                                                              <Trash2 size={12} className="text-rose-500" />
                                                            </Button>
                                                          </div>
                                                        )}
                                                    </h4>
                                                    {isLoadingExtra ? (
                                                        <div className="flex items-center gap-2 py-4 text-slate-400 italic text-sm text-left"><Loader2 className="animate-spin h-4 w-4" /> Loading...</div>
                                                    ) : latestNote ? (
                                                        <div className="bg-amber-50/50 border border-amber-100 rounded-2xl p-4 md:p-5 space-y-3 text-left overflow-hidden">
                                                            <div className="text-xs md:text-sm text-slate-700 leading-relaxed font-medium prose prose-sm max-w-none text-left break-words" dangerouslySetInnerHTML={{ __html: latestNote.body }} />
                                                            <p className="text-[8px] md:text-[9px] font-black text-amber-600 uppercase tracking-widest pt-2 border-t border-amber-100 text-left text-slate-900">บันทึกเมื่อ: {latestNote.dateAdded ? format(new Date(latestNote.dateAdded), 'dd MMM yyyy, HH:mm') : '-'}</p>
                                                        </div>
                                                    ) : (
                                                        <div className="py-6 text-center border-2 border-dashed border-slate-50 rounded-2xl text-[10px] font-bold text-slate-300 uppercase tracking-widest text-center">ไม่มีบันทึกข้อมูล</div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* RIGHT COLUMN: Details + Latest Task + Activity Log */}
                                            <div className="space-y-6 md:space-y-8 text-left text-slate-900">
                                                <div className="text-left">
                                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 border-b pb-2 text-left">รายละเอียดนัดหมาย (Details)</h4>
                                                    <div className="space-y-3 md:space-y-4 text-left text-slate-900">
                                                        <div className="flex items-center justify-between p-3 md:p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left">
                                                            <div className="flex items-center gap-3 text-left">
                                                                <CalendarDays size={18} className="text-blue-500" />
                                                                <span className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Calendar</span>
                                                            </div>
                                                            <span className="text-xs md:text-sm font-black text-slate-800 uppercase text-right truncate ml-2">{ghlCalendars.find(c => c.id === appointment.calendarId)?.name || 'Default'}</span>
                                                        </div>
                                                        <div className="flex items-center justify-between p-3 md:p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left">
                                                            <div className="flex items-center gap-3 text-left">
                                                                <UserIcon size={18} className="text-purple-500" />
                                                                <span className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Staff</span>
                                                            </div>
                                                            <span className="text-xs md:text-sm font-black text-slate-800 uppercase text-right truncate ml-2">{ghlUsersMap.get(appointment.assignedUserId || appointment.user?.id || '') || 'ไม่ได้ระบุ'}</span>
                                                        </div>
                                                        <div className="flex items-center justify-between p-3 md:p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left">
                                                            <div className="flex items-center gap-3 text-left">
                                                                <UserCheck size={18} className="text-emerald-500" />
                                                                <span className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Booked By</span>
                                                            </div>
                                                            <span className="text-xs md:text-sm font-black text-slate-800 uppercase text-right truncate ml-2">
                                                                {ghlUsersMap.get(appointment.createdBy?.userId || '') || 'System / Auto'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="text-left">
                                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 border-b pb-2 flex items-center gap-2 text-left">
                                                        <CheckSquare size={14} className="text-blue-500" /> งานล่าสุด (Latest Task)
                                                    </h4>
                                                    {isLoadingExtra ? (
                                                        <div className="flex items-center gap-2 py-4 text-slate-400 italic text-sm text-left"><Loader2 className="animate-spin h-4 w-4" /> Loading...</div>
                                                    ) : latestTask ? (
                                                        <div className="bg-blue-50/50 border border-blue-100 rounded-2xl p-4 md:p-5 space-y-3 text-left overflow-hidden">
                                                            <div className="flex items-center gap-3 text-left">
                                                                <Badge className={cn("text-[8px] md:text-[9px] h-5 px-2 font-black uppercase tracking-tight text-white border-none text-center", latestTask.completed ? "bg-green-500" : "bg-blue-500")}>
                                                                    {latestTask.completed ? 'COMPLETED' : 'PENDING'}
                                                                </Badge>
                                                                <p className="font-bold text-xs md:text-sm text-slate-800 line-clamp-1 text-left">{latestTask.title}</p>
                                                            </div>
                                                            {latestTask.body && <p className="text-[11px] md:text-xs text-slate-500 line-clamp-2 leading-relaxed text-left text-slate-900 break-words" dangerouslySetInnerHTML={{ __html: latestTask.body }} />}
                                                            <p className="text-[8px] md:text-[9px] font-black text-blue-600 uppercase tracking-widest pt-2 border-t border-blue-100 text-left text-slate-900">กำหนดส่ง: {latestTask.dueDate ? format(new Date(latestTask.dueDate), 'dd MMM yyyy, HH:mm') : '-'}</p>
                                                        </div>
                                                    ) : (
                                                        <div className="py-6 text-center border-2 border-dashed border-slate-50 rounded-2xl text-[10px] font-bold text-slate-300 uppercase tracking-widest text-center text-slate-900">ไม่มีรายการงาน</div>
                                                    )}
                                                </div>

                                                <div className="text-left">
                                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 border-b pb-2 flex items-center gap-2 text-left">
                                                        <History size={14} className="text-slate-400" /> Activity Log
                                                    </h4>
                                                    <div className="max-h-60 overflow-y-auto pr-2 space-y-2 no-scrollbar">
                                                        {(!activityLogs || activityLogs.length === 0) ? (
                                                            <div className="py-6 text-center border-2 border-dashed border-slate-50 rounded-2xl text-[10px] font-bold text-slate-300 uppercase tracking-widest text-center text-slate-900">ไม่มีประวัติการทำรายการ</div>
                                                        ) : (
                                                            activityLogs.map((log: any) => {
                                                                const actionColor: Record<string, string> = {
                                                                    created: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                                                                    updated: 'bg-slate-50 text-slate-700 border-slate-200',
                                                                    moved: 'bg-blue-50 text-blue-700 border-blue-200',
                                                                    resized: 'bg-indigo-50 text-indigo-700 border-indigo-200',
                                                                    status_changed: 'bg-amber-50 text-amber-700 border-amber-200',
                                                                    deleted: 'bg-rose-50 text-rose-700 border-rose-200',
                                                                };
                                                                const statusColor = (s: string) => {
                                                                    const v = (s || '').toLowerCase();
                                                                    if (['confirmed', 'showed'].includes(v)) return 'bg-green-100 text-green-700 border-green-200';
                                                                    if (['cancelled', 'noshow'].includes(v)) return 'bg-rose-100 text-rose-700 border-rose-200';
                                                                    return 'bg-blue-100 text-blue-700 border-blue-200';
                                                                };
                                                                const displayName = log.userName 
                                                                    || (log.userId === 'system' ? 'System' : ghlUsersMap.get(log.userId) || 'Staff');
                                                                return (
                                                                    <div key={log.id} className="bg-slate-50/50 border border-slate-100 rounded-xl p-3 flex flex-col gap-1.5 text-left">
                                                                        <div className="flex justify-between items-start gap-2">
                                                                            <span className="text-[10px] md:text-xs font-bold text-slate-700">{log.details || log.action}</span>
                                                                            <Badge variant="outline" className={cn("text-[8px] uppercase font-black tracking-widest shrink-0", actionColor[log.action] || 'bg-slate-50 text-slate-600')}>{log.action}</Badge>
                                                                        </div>
                                                                        {log.action === 'status_changed' && (log.statusFrom || log.statusTo) && (
                                                                            <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest">
                                                                                {log.statusFrom && (
                                                                                    <Badge variant="outline" className={cn("text-[8px] uppercase line-through opacity-70", statusColor(log.statusFrom))}>{log.statusFrom}</Badge>
                                                                                )}
                                                                                <span className="text-slate-400">→</span>
                                                                                {log.statusTo && (
                                                                                    <Badge variant="outline" className={cn("text-[8px] uppercase", statusColor(log.statusTo))}>{log.statusTo}</Badge>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                        <div className="flex justify-between items-center text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                                                                            <span className="flex items-center gap-1 truncate"><UserIcon size={10} /> <span className="truncate">{displayName}</span></span>
                                                                            <span className="flex items-center gap-1 shrink-0"><Clock size={10} /> {log.timestamp ? format(log.timestamp?.toDate ? log.timestamp.toDate() : new Date(log.timestamp), 'dd MMM yyyy, HH:mm') : '-'}</span>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <DialogFooter className="p-4 md:p-6 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
                                    <Button onClick={() => onOpenChange(false)} className="w-full md:w-auto rounded-xl bg-white border border-slate-200 text-slate-700 font-bold uppercase text-[10px] tracking-widest h-11 px-8 hover:bg-white hover:shadow-md transition-all shadow-sm">ปิดหน้าต่าง</Button>
                                </DialogFooter>
                            </React.Fragment>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            <EditContactDialog
                isOpen={isEditContactOpen}
                onOpenChange={setIsEditContactOpen}
                contact={fullContactObject || detailedContact}
                branch={branch}
                apiKey={(branch?.contactsV2ApiKey || branch?.contactsApiKey || branch?.opportunitiesV2ApiKey || '') as string}
                apiType={branch?.contactsV2ApiKey ? 'v2' : 'v1'}
                locationId={(branch?.contactsLocationId || branch?.opportunitiesLocationId || branch?.calendarsLocationId || '') as string}
                ghlUsers={ghlUsers}
            />

            <EditOpportunityDialog
                isOpen={isEditOppOpen}
                onOpenChange={setIsEditOppOpen}
                opportunity={selectedOppData}
                branch={branch}
                accessToken={(branch?.opportunitiesV2ApiKey || '') as string}
                locationId={(branch?.opportunitiesLocationId || '') as string}
                pipelines={oppPipelines}
                ghlUsers={ghlUsers}
            />

            <TaskManagementDialog
                isOpen={isTasksPopupOpen}
                onOpenChange={(open) => {
                    if (!open) fetchLatestUpdates();
                    setIsTasksPopupOpen(open);
                }}
                contactId={contactId}
                contactName={contactNameForDisplay}
                branch={branch}
                ghlUsers={ghlUsers}
                ghlUsersMap={ghlUsersMap}
                onSuccess={fetchLatestUpdates}
            />

            <NoteManagementDialog
                isOpen={isNotesPopupOpen || !!selectedNoteForEdit}
                onOpenChange={(open) => {
                    if (!open) {
                      setIsNotesPopupOpen(false);
                      setSelectedNoteForEdit(null);
                      fetchLatestUpdates();
                    } else {
                      setIsNotesPopupOpen(true);
                    }
                }}
                contactId={contactId}
                contactName={contactNameForDisplay}
                contactPhone={fullContactObject?.phone || detailedContact?.phone}
                contactEmail={fullContactObject?.email || detailedContact?.email}
                branch={branch}
                ghlUsers={ghlUsers}
                ghlUsersMap={ghlUsersMap}
                initialNoteToEdit={selectedNoteForEdit}
                onSuccess={fetchLatestUpdates}
            />

            <ManageAppointmentDialog 
                isOpen={isManageAppDialogOpen}
                onOpenChange={setIsManageAppDialogOpen}
                appointment={manageAppToEdit}
                branch={branch}
                ghlUsers={ghlUsers}
                ghlCalendars={ghlCalendars}
                ghlContacts={ghlContacts}
                preSelectedContactId={contactId}
                preSelectedContactName={contactNameForDisplay}
                onSuccess={fetchLatestUpdates}
            />

        </React.Fragment>
    );
}
