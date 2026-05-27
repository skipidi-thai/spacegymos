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
    Briefcase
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
import type { GhlOpportunity, GHLUser, Branch, GHLCalendar, GHLContact, Role, UserProfile, CustomerProgress } from '@/lib/types';
import { doc, setDoc, collection, getDocs, query, orderBy, getDoc, deleteDoc } from 'firebase/firestore';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { EditContactDialog } from '@/components/contacts/edit-contact-dialog';
import { EditOpportunityDialog } from '@/components/opportunities/edit-opportunity-dialog';
import { TaskManagementDialog } from '@/components/shared/task-management-dialog';
import { ManageAppointmentDialog } from '@/components/shared/manage-appointment-dialog';
import { NoteManagementDialog } from '@/components/shared/note-management-dialog';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400 text-center">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

interface OpportunityDetailDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    opportunity: GhlOpportunity | null;
    branch: Branch | null | undefined;
    ghlUsersMap: Map<string, string>;
    ghlUsers: GHLUser[];
    ghlCalendars: GHLCalendar[];
    ghlContacts: GHLContact[];
    onEditClick?: (opp: GhlOpportunity) => void;
}

export function OpportunityDetailDialog({
    isOpen,
    onOpenChange,
    opportunity,
    branch,
    ghlUsersMap,
    ghlUsers,
    ghlCalendars,
    ghlContacts,
    onEditClick
}: OpportunityDetailDialogProps) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    const branchId = branch?.id;
    const contactId = useMemo(() => opportunity?.contact?.id || (opportunity as any)?.contactId, [opportunity]);
    
    // Check local progress for linked social user
    const progressQuery = useMemoFirebase(() => {
        if (!firestore || !contactId) return null;
        return doc(firestore, 'customer_progress', contactId);
    }, [firestore, contactId]);
    const { data: progressData } = useDoc<CustomerProgress>(progressQuery);

    const contactToOppMap = useMemo(() => {
        const map = new Map<string, string>();
        if (opportunity?.id && contactId) {
            map.set(contactId, opportunity.id);
        }
        return map;
    }, [opportunity, contactId]);

    const memberOppId = opportunity?.id;

    const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
    const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
    const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
    const { data: roles } = useCollection<Role>(rolesQuery);

    const canManage = useMemo(() => {
        if (user?.email === 'admin@skipidi.com') return true;
        if (!userProfile || !roles) return false;
        const userRole = roles.find(r => r.id === userProfile.roleId);
        if (!userRole || !userRole.permissions) return false;
        try {
            const permissions = JSON.parse(userRole.permissions);
            return !!permissions.manage_ghl_calendar_data || !!permissions.manage_ghl_appointments_data || !!permissions.manage_ghl_opportunities_data;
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

    const [isManageDialogOpen, setIsManageDialogOpen] = useState(false);
    const [manageAppToEdit, setManageAppToEdit] = useState<any | null>(null);

    const [isEditOppOpen, setIsEditOppOpen] = useState(false);
    const [oppPipelines, setOppPipelines] = useState<any[]>([]);
    const [isLoadingOppData, setIsLoadingOppData] = useState(false);
    const [selectedOppData, setSelectedOppData] = useState<GhlOpportunity | null>(null);

    const [isDeletingOpp, setIsDeletingOpp] = useState(false);

    // ─── Contact Name Logic ───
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
        if (!opportunity) return 'Unknown Contact';
        const baseName = getContactNameLocal(opportunity);
        if (!detailedContact) return baseName;
        const detailedName = detailedContact.name || `${detailedContact.firstName || ''} ${detailedContact.lastName || ''}`.trim();
        return detailedName || baseName;
    }, [opportunity, detailedContact, getContactNameLocal]);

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
        if (!opportunity || !isOpen || !branch || !contactId) return;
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
    }, [opportunity, isOpen, branch, contactId, getGHLHeaders]);

    useEffect(() => {
        const fetchInitialDetails = async () => {
            if (!opportunity || !isOpen || !branch || !contactId) return;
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
    }, [isOpen, opportunity, contactId, branch, getGHLHeaders, fetchLatestUpdates]);

    const formatTimeHelper = (iso: string) => {
        if (!iso) return '';
        try {
            const d = new Date(iso);
            return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        } catch { return ''; }
    };

    const getStatusStyles = (status: string | undefined) => {
        const s = String(status || '').toLowerCase().trim();
        if (s === 'won') return { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
        if (s === 'lost') return { dot: 'bg-rose-500', badge: 'bg-red-50 text-red-700 border-red-200' };
        return { dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-700 border-blue-100' };
    };

    const handleOpenEditOpp = async () => {
        if (!memberOppId || !branchId || !firestore || !branch) return;
        
        setIsLoadingOppData(true);
        try {
            const apiKey = (branch.opportunitiesV2ApiKey || branch.contactsV2ApiKey || branch.calendarsApiKey || '').trim();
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

    const handleDeleteOpportunity = async () => {
        if (!opportunity?.id || !branch || !branchId || !firestore) return;
        if (!confirm("ยืนยันการลบ Opportunity นี้? การกระทำนี้ไม่สามารถย้อนกลับได้")) return;

        setIsDeletingOpp(true);
        try {
            // 1. Delete from GHL
            const apiKey = branch.opportunitiesV2ApiKey || branch.opportunitiesApiKey || branch.calendarsApiKey;
            const locationId = branch.opportunitiesLocationId || branch.calendarsLocationId || '';
            const version = branch.opportunitiesV2ApiKey ? 'v2' : 'v1';

            if (!apiKey || !locationId) {
                throw new Error("Missing API Key or Location ID for Opportunity");
            }

            const res = await fetch(`/api/ghl/opportunities?opportunityId=${opportunity.id}`, {
                method: 'DELETE',
                headers: {
                    'x-ghl-api-key': apiKey,
                    'x-ghl-api-version': version,
                    'x-ghl-location-id': locationId,
                    'Accept': 'application/json'
                }
            });

            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.message || "Failed to delete opportunity from GHL");
            }

            // 2. Delete from Firestore
            const oppRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', opportunity.id);
            await deleteDoc(oppRef);

            toast({ title: "ลบ Opportunity สำเร็จ", variant: "default" });
            onOpenChange(false);
            
        } catch (error: any) {
            console.error("Delete Opportunity Error:", error);
            toast({ title: "เกิดข้อผิดพลาดในการลบ", description: error.message, variant: "destructive" });
        } finally {
            setIsDeletingOpp(false);
        }
    };

    return (
        <React.Fragment>
            <style>{`
                .ql-container {
                  min-height: 250px;
                  font-family: inherit;
                  font-size: 14px;
                }
                .ql-editor {
                  min-height: 250px;
                }
                .ql-toolbar.ql-snow {
                  border-top-left-radius: 0.75rem;
                  border-top-right-radius: 0.75rem;
                  border-color: #e2e8f0;
                  background-color: #f8fafc;
                }
                .ql-container.ql-snow {
                  border-bottom-left-radius: 0.75rem;
                  border-bottom-right-radius: 0.75rem;
                  border-color: #e2e8f0;
                  background-color: white;
                }
            `}</style>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="w-[95vw] max-w-4xl max-h-[95vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 text-left">
                    {opportunity && (() => {
                        const status = opportunity.status;
                        const styles = getStatusStyles(status);
                        return (
                            <React.Fragment>
                                <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col">
                                    <DialogHeader className="p-5 md:p-8 pb-4 bg-slate-50/50 border-b flex flex-col md:flex-row justify-between items-start gap-4 text-left shrink-0">
                                        <div className="flex-1 min-w-0 flex gap-4 md:gap-5 text-left text-slate-900">
                                            <div className={cn("mt-1 w-12 h-12 md:w-14 md:h-14 rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0", styles.dot)}>
                                                {String(status).toLowerCase() === 'won' ? <CheckCircle className="w-7 h-7 md:w-8 md:h-8"/> : String(status).toLowerCase() === 'lost' ? <XCircle className="w-7 h-7 md:w-8 md:h-8"/> : <Briefcase className="w-7 h-7 md:w-8 md:h-8"/>}
                                            </div>
                                            <div className="text-left text-slate-900 overflow-hidden">
                                                <DialogTitle className="text-lg md:text-2xl font-black text-slate-900 tracking-tight text-left truncate">{opportunity.name || 'โอกาสการขาย'}</DialogTitle>
                                                <div className="flex items-center gap-2 mt-1 text-slate-500 font-bold text-xs md:text-sm text-left">
                                                    <Clock size={14} className="text-primary" /> Created: {format(new Date(opportunity.createdAt), 'dd MMM yyyy')}
                                                </div>
                                                <span className={cn("inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] md:text-[10px] font-black uppercase tracking-widest border mt-2 shadow-sm text-left", styles.badge)}>{status || 'Unknown'}</span>
                                            </div>
                                        </div>
                                        
                                        <div className="shrink-0 flex flex-col gap-2 items-start md:items-end w-full md:w-auto overflow-x-auto no-scrollbar pb-1">
                                            <div className="flex gap-2 items-center text-slate-900 min-w-max">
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
                                                        <Link href={`/member-progress/${opportunity.id}?branchId=${branch?.id}&ref=${encodeURIComponent(currentPath)}`}>
                                                            <UserIcon size={12} className="mr-1.5" /> Profile
                                                        </Link>
                                                    </Button>
                                                )}
                                                {contactId && (
                                                    <Button 
                                                        variant="outline" 
                                                        size="sm"
                                                        className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm text-white bg-blue-600 hover:bg-blue-700 border-none"
                                                        onClick={() => setIsManageDialogOpen(true)}
                                                    >
                                                        <Plus size={12} className="mr-1.5" /> + NEW
                                                    </Button>
                                                )}
                                                {canManage && (
                                                    <Button 
                                                        variant="destructive" 
                                                        size="sm" 
                                                        className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm"
                                                        onClick={handleDeleteOpportunity}
                                                        disabled={isDeletingOpp}
                                                    >
                                                        {isDeletingOpp ? <Loader2 className="w-3 h-3 animate-spin mr-1.5" /> : <Trash2 size={12} className="mr-1.5" />} 
                                                        DELETE
                                                    </Button>
                                                )}
                                            </div>
                                            <div className="flex gap-2 items-center text-slate-900 min-w-max">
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
                                                    <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] md:text-[10px] tracking-tight h-9 md:h-10 px-3 md:px-5 shadow-sm gap-1.5 text-slate-900" onClick={handleOpenEditOpp}>
                                                        <Edit3 size={12} /> EDIT
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    </DialogHeader>

                                    <div className="p-5 md:p-8 bg-white text-left text-slate-900 overflow-y-auto">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10">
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
                                                            <span className="text-xs md:text-sm font-bold text-slate-700 select-all text-left truncate">{detailedContact?.email || (opportunity.contact as any)?.email || '-'}</span>
                                                        </div>
                                                        <div className="flex items-center gap-3 text-slate-600 bg-slate-50 p-3 md:p-4 rounded-2xl border border-slate-100/50 text-left overflow-hidden">
                                                            <Phone size={16} className="text-slate-300 shrink-0" />
                                                            <span className="text-xs md:text-sm font-bold text-slate-700 select-all text-left truncate">{detailedContact?.phone || (opportunity.contact as any)?.phone || '-'}</span>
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
                                            <div className="space-y-6 md:space-y-8 text-left text-slate-900">
                                                <div className="text-left">
                                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 border-b pb-2 text-left">รายละเอียดโอกาส (Details)</h4>
                                                    <div className="space-y-3 md:space-y-4 text-left text-slate-900">
                                                        <div className="flex items-center justify-between p-3 md:p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left">
                                                            <div className="flex items-center gap-3 text-left">
                                                                <Target size={18} className="text-blue-500" />
                                                                <span className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Monetary Value</span>
                                                            </div>
                                                            <span className="text-xs md:text-sm font-black text-emerald-600 uppercase text-right truncate ml-2">฿{(opportunity.monetaryValue || 0).toLocaleString()}</span>
                                                        </div>
                                                        <div className="flex items-center justify-between p-3 md:p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left">
                                                            <div className="flex items-center gap-3 text-left">
                                                                <UserIcon size={18} className="text-purple-500" />
                                                                <span className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">Trainer ที่ดูแล</span>
                                                            </div>
                                                            <span className="text-xs md:text-sm font-black text-slate-800 uppercase text-right truncate ml-2">{ghlUsersMap.get(opportunity.assignedTo || '') || 'ไม่ได้ระบุ'}</span>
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
                isOpen={isManageDialogOpen}
                onOpenChange={setIsManageDialogOpen}
                appointment={null}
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
