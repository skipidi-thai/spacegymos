'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { 
    X, 
    Loader2, 
    Save, 
    Edit3, 
    Search,
    Check,
    Calendar,
    Clock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useFirestore, useUser, useDoc, useMemoFirebase } from '@/firebase';
import { doc, setDoc, collection, getDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Branch, GHLUser, GHLCalendar, GHLContact, UserProfile } from '@/lib/types';
import { logAppointmentActivity } from '@/lib/activity-logger';
import {
    shouldBeCounted,
    syncAppointmentAttendance,
    isCountableStatus as isCountableStatusLocal,
} from '@/lib/customer-progress-utils';

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => {
    const startH = Math.floor(i / 2);
    const startM = (i % 2) * 30;
    const endH = Math.floor((i + 1) / 2);
    const endM = ((i + 1) % 2) * 30;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(startH)}.${pad(startM)} - ${pad(endH)}.${pad(endM)}`;
}).filter((_, i) => i >= 12 && i < 44);

const TIME_OPTIONS = Array.from({ length: 96 }, (_, i) => {
    const h = Math.floor(i / 4);
    const m = (i % 4) * 15;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(h)}.${pad(m)}`;
}).filter((_, i) => i >= 24 && i <= 88);

const toLocalISO = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
};

interface ManageAppointmentDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    appointment: any | null;
    branch: Branch | null | undefined;
    ghlUsers: GHLUser[];
    ghlCalendars: GHLCalendar[];
    ghlContacts: GHLContact[];
    onSuccess?: (updatedApp: any) => void;
    initialDate?: Date;
    initialEndDate?: Date;
    preSelectedContactId?: string;
    preSelectedContactName?: string;
}

export function ManageAppointmentDialog({
    isOpen,
    onOpenChange,
    appointment,
    branch,
    ghlUsers,
    ghlCalendars,
    ghlContacts,
    onSuccess,
    initialDate,
    initialEndDate,
    preSelectedContactId,
    preSelectedContactName
}: ManageAppointmentDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user: authUser } = useUser();

    // Fetch the logged-in system employee's profile to get their linked ghlUserId
    const employeeRef = useMemoFirebase(() => (firestore && authUser) ? doc(firestore, 'employees', authUser.uid) : null, [firestore, authUser]);
    const { data: employeeProfile } = useDoc<UserProfile>(employeeRef);

    const [isSaving, setIsSaving] = useState(false);
    const [timeMode, setTimeMode] = useState<'default' | 'custom'>('default');
    const [contactSearchTerm, setContactSearchTerm] = useState('');
    const [editingApp, setEditingApp] = useState<any | null>(null);

    useEffect(() => {
        if (isOpen) {
            if (appointment) {
                let cName = preSelectedContactName || '';
                const cId = appointment.contactId || appointment.contact?.id || '';
                
                if (!cName && appointment.contact?.name && !['customer', 'booked', 'appointment', 'unknown'].includes(appointment.contact.name.toLowerCase())) {
                    cName = appointment.contact.name;
                }
                if (!cName && cId && ghlContacts) {
                    const found = ghlContacts.find(c => c.id === cId);
                    if (found) cName = `${found.firstName || ''} ${found.lastName || ''}`.trim();
                }
                if (!cName && appointment.title && !['appointment', 'booked'].includes(appointment.title.toLowerCase())) {
                    cName = appointment.title;
                }
                if (!cName) cName = 'Unknown Member';

                const startLocal = appointment.startTime ? toLocalISO(new Date(appointment.startTime)) : "";
                const endLocal = appointment.endTime ? toLocalISO(new Date(appointment.endTime)) : startLocal;

                // For existing app, use saved bookedBy or fallback to linked ghlUserId
                const bookedByValue = appointment.createdBy?.userId || appointment.bookedBy || employeeProfile?.ghlUserId || '';

                setEditingApp({
                    ...appointment,
                    startTime: startLocal,
                    endTime: endLocal,
                    status: appointment.appointmentStatus || appointment.status || 'confirmed',
                    assignedTo: appointment.assignedUserId || appointment.user?.id || '',
                    bookedBy: bookedByValue,
                    contactId: cId,
                    contact: { ...appointment.contact, name: cName }
                });
            } else {
                const now = new Date();
                const start = initialDate ? new Date(initialDate) : new Date();
                if (!initialDate) {
                    start.setHours(Math.max(6, Math.min(21, now.getHours())), now.getMinutes());
                }
                const end = initialEndDate ? new Date(initialEndDate) : new Date(start);
                if (!initialEndDate) end.setMinutes(end.getMinutes() + 30);

                let contactName = preSelectedContactName || '';
                const cId = preSelectedContactId || '';
                if (!contactName && cId && ghlContacts) {
                    const c = ghlContacts.find(item => item.id === cId);
                    if (c) contactName = `${c.firstName || ''} ${c.lastName || ''}`.trim();
                }
                if (!contactName) contactName = 'Select Customer';

                // Auto-set bookedBy to the linked GHL user of the logged-in system user
                const initialBookedBy = employeeProfile?.ghlUserId || '';

                setEditingApp({
                    id: `new_${Date.now()}`,
                    title: contactName !== 'Select Customer' ? contactName : 'นัดหมายใหม่',
                    startTime: toLocalISO(start),
                    endTime: toLocalISO(end),
                    status: 'confirmed',
                    assignedTo: '',
                    bookedBy: initialBookedBy, 
                    contactId: cId,
                    calendarId: ghlCalendars?.[0]?.id || '',
                    contact: { name: contactName }
                });
            }
            setTimeMode('default');
            setContactSearchTerm('');
        }
    }, [isOpen, appointment, initialDate, initialEndDate, ghlCalendars, preSelectedContactId, ghlContacts, preSelectedContactName, employeeProfile]);

    const matchingContacts = useMemo(() => {
        if (!contactSearchTerm.trim() || !ghlContacts) return [];
        const lowerTerm = contactSearchTerm.toLowerCase();
        return ghlContacts.filter(c => {
            const firstName = (c.firstName || '').toLowerCase();
            const lastName = (c.lastName || '').toLowerCase();
            const fullName = `${firstName} ${lastName}`.trim();
            const phone = (c.phone || '').toLowerCase();
            const email = (c.email || '').toLowerCase();
            const id = (c.id || '').toLowerCase();
            return fullName.includes(lowerTerm) || phone.includes(lowerTerm) || email.includes(lowerTerm) || id.includes(lowerTerm);
        }).slice(0, 10);
    }, [contactSearchTerm, ghlContacts]);

    const trainerUsers = useMemo(() => {
        if (!ghlUsers) return [];
        return ghlUsers.filter(u => u.jobPosition === 'Trainer');
    }, [ghlUsers]);

    const handleSlotChange = (slotValue: string) => {
        if (!editingApp) return;
        const [startT, endT] = slotValue.replace(/\./g, ':').split(' - ');
        const datePart = editingApp.startTime.split('T')[0];
        setEditingApp({ ...editingApp, startTime: `${datePart}T${startT}`, endTime: `${datePart}T${endT}` });
    };

    const currentSlot = useMemo(() => {
        if (!editingApp || !editingApp.startTime || !editingApp.endTime) return '';
        const startPart = editingApp.startTime.split('T')[1]?.substring(0, 5).replace(/:/g, '.');
        const endPart = editingApp.endTime.split('T')[1]?.substring(0, 5).replace(/:/g, '.');
        if (!startPart || !endPart) return '';
        return `${startPart} - ${endPart}`;
    }, [editingApp]);

    const handleCustomDateTimeChange = (type: 'start' | 'end', dateVal?: string, timeVal?: string) => {
        if (!editingApp) return;
        const targetField = type === 'start' ? 'startTime' : 'endTime';
        const currentVal = editingApp[targetField];
        const currentDate = dateVal || currentVal.split('T')[0];
        const currentTime = timeVal ? timeVal.replace('.', ':') : (currentVal.split('T')[1] || '00:00');
        setEditingApp({ ...editingApp, [targetField]: `${currentDate}T${currentTime}` });
    };

    const handleSave = async () => {
        if (!firestore || !branch?.id || !editingApp) return;
        setIsSaving(true);
        try {
            const isNew = editingApp.id.startsWith('new_');
            let finalId: string;
            let appRef;
            if (isNew) {
                const newDocRef = doc(collection(firestore, 'branches', branch.id, 'ghl_appointments'));
                finalId = newDocRef.id;
                appRef = newDocRef;
            } else {
                finalId = editingApp.id;
                appRef = doc(firestore, 'branches', branch.id, 'ghl_appointments', finalId);
            }

            const dataToSave = { 
                ...editingApp, 
                id: finalId,
                appointmentStatus: editingApp.status, 
                status: editingApp.status, 
                assignedUserId: editingApp.assignedTo, 
                updatedAt: new Date().toISOString(),
                calendarId: editingApp.calendarId,
                startTime: new Date(editingApp.startTime).toISOString(),
                endTime: new Date(editingApp.endTime).toISOString(),
                createdBy: editingApp.bookedBy ? { userId: editingApp.bookedBy, source: 'SpaceGymOS' } : null
            };
            await setDoc(appRef, dataToSave, { merge: true });

            // ── Attendance Sync (Regular Training only) ────────────────────
            // When this appointment is on the "Regular Training" calendar AND
            // its status is confirmed/showed, increment the member's `attended`
            // count and decrement `remaining`. We re-read the saved
            // __attendedCounted flag from Firestore (not the stale `appointment`
            // prop) so repeated saves never double count.
            try {
                const calendarsById = new Map(
                    (ghlCalendars || []).map(c => [c.id, { name: c.name }])
                );

                // Read the current "counted" flag from Firestore. For brand new
                // appointments this is always false.
                let wasCounted = false;
                if (!isNew) {
                    try {
                        const fresh = await getDoc(appRef);
                        wasCounted = !!fresh.data()?.__attendedCounted;
                    } catch {
                        wasCounted = !!(appointment as any)?.__attendedCounted;
                    }
                }

                const shouldCount = shouldBeCounted({
                    calendarId: dataToSave.calendarId,
                    status: dataToSave.status,
                    calendarsById,
                });
                const targetContactId =
                    (dataToSave as any)?.contactId ||
                    (dataToSave as any)?.contact?.id;

                const calName = calendarsById.get(dataToSave.calendarId)?.name;
                console.log('[attendance-sync]', {
                    appointmentId: finalId,
                    calendarId: dataToSave.calendarId,
                    calendarName: calName,
                    status: dataToSave.status,
                    contactId: targetContactId,
                    wasCounted,
                    shouldCount,
                });

                // Surface diagnostics so staff understand why the counter did
                // NOT change. Only shown when we expected it to.
                if (!targetContactId) {
                    toast({
                        variant: 'destructive',
                        title: 'ไม่พบ contactId ในนัดหมาย',
                        description: 'ไม่สามารถอัปเดต Attended ได้ (กรุณาเลือกลูกค้าก่อน)',
                    });
                } else if (
                    !shouldCount &&
                    !wasCounted &&
                    isCountableStatusLocal(dataToSave.status) &&
                    !calName
                ) {
                    toast({
                        variant: 'destructive',
                        title: 'ไม่พบข้อมูลปฏิทิน',
                        description: 'ลองโหลดหน้าใหม่และจัดเก็บอีกครั้ง',
                    });
                } else if (
                    !shouldCount &&
                    isCountableStatusLocal(dataToSave.status) &&
                    calName &&
                    !calName.toLowerCase().includes('regular training')
                ) {
                    // Calendar is NOT Regular Training — silent, this is expected.
                } else if (targetContactId) {
                    const { delta } = await syncAppointmentAttendance({
                        firestore,
                        branchId: branch.id,
                        appointmentId: finalId,
                        contactId: targetContactId,
                        wasCounted,
                        shouldCount,
                    });
                    if (delta !== 0) {
                        toast({
                            title: delta > 0 ? '✅ บันทึก Attended +1' : '↩️ คืนค่า Attended -1',
                            description: `Calendar: ${calName || '-'} • Status: ${dataToSave.status}`,
                        });
                    }
                }
            } catch (e) {
                console.error('[handleSave] attendance sync failed:', e);
                toast({
                    variant: 'destructive',
                    title: 'อัปเดต Attended ไม่สำเร็จ',
                    description: e instanceof Error ? e.message : 'Unknown error',
                });
            }

            // --- Activity Logging ---
            const actorName = (employeeProfile as any)?.name 
                || (employeeProfile as any)?.displayName 
                || authUser?.displayName 
                || authUser?.email 
                || 'Staff';
            const actorId = authUser?.uid || employeeProfile?.ghlUserId || 'system';

            // Detect status change for existing appointments
            const oldStatus = ((appointment as any)?.appointmentStatus || (appointment as any)?.status || '').toLowerCase().trim();
            const newStatus = (editingApp.status || '').toLowerCase().trim();
            const statusChanged = !isNew && oldStatus && newStatus && oldStatus !== newStatus;

            // Detect time change
            const oldStart = (appointment as any)?.startTime ? new Date((appointment as any).startTime).toISOString() : null;
            const oldEnd = (appointment as any)?.endTime ? new Date((appointment as any).endTime).toISOString() : null;
            const newStart = dataToSave.startTime;
            const newEnd = dataToSave.endTime;
            const timeChanged = !isNew && oldStart && (oldStart !== newStart || oldEnd !== newEnd);

            if (isNew) {
                await logAppointmentActivity({
                    firestore,
                    branchId: branch.id,
                    appointmentId: finalId,
                    action: 'created',
                    details: `สร้างนัดหมายใหม่ (สถานะ: ${newStatus || 'confirmed'})`,
                    userId: actorId,
                    userName: actorName,
                    statusTo: newStatus,
                });
            } else {
                if (statusChanged) {
                    await logAppointmentActivity({
                        firestore,
                        branchId: branch.id,
                        appointmentId: finalId,
                        action: 'status_changed',
                        details: `เปลี่ยนสถานะ: ${oldStatus} → ${newStatus}`,
                        userId: actorId,
                        userName: actorName,
                        statusFrom: oldStatus,
                        statusTo: newStatus,
                    });
                }
                if (timeChanged) {
                    await logAppointmentActivity({
                        firestore,
                        branchId: branch.id,
                        appointmentId: finalId,
                        action: 'moved',
                        details: `เปลี่ยนเวลานัด`,
                        userId: actorId,
                        userName: actorName,
                        extra: { oldStart, oldEnd, newStart, newEnd },
                    });
                }
                if (!statusChanged && !timeChanged) {
                    await logAppointmentActivity({
                        firestore,
                        branchId: branch.id,
                        appointmentId: finalId,
                        action: 'updated',
                        details: 'อัปเดตข้อมูลนัดหมาย',
                        userId: actorId,
                        userName: actorName,
                    });
                }
            }

            toast({ title: "สำเร็จ", description: "บันทึกการจองลงใน Firestore เรียบร้อยแล้ว" });
            onOpenChange(false);
            if (onSuccess) onSuccess(dataToSave);
        } catch (e: any) {
            console.error("Firestore save error:", e);
            toast({ variant: 'destructive', title: "เกิดข้อผิดพลาด", description: `ไม่สามารถบันทึกข้อมูลลง Firestore ได้: ${e.message}` });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md w-full h-full sm:h-auto sm:max-h-[95vh] sm:rounded-3xl rounded-none p-0 flex flex-col border-none shadow-2xl bg-white text-slate-900 text-left overflow-hidden">
                <DialogHeader className="p-6 md:p-8 pb-4 md:pb-6 bg-slate-50 border-b text-left shrink-0">
                    <DialogTitle className="text-lg md:text-xl font-black uppercase tracking-tight flex items-center gap-2 text-slate-900">
                        <Edit3 size={20} className="text-primary" /> จัดการการจอง
                    </DialogTitle>
                    <DialogDescription className="text-slate-400 font-bold uppercase text-[9px] md:text-[10px] tracking-widest mt-1 text-left">
                        ข้อมูลจะถูกบันทึกไปยังระบบภายในเท่านั้น
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto no-scrollbar">
                    <div className="p-6 md:p-8 space-y-6 text-left text-slate-900">
                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">ทำรายการโดย (Booked By)</Label>
                            <Select value={editingApp?.bookedBy || 'unassigned'} onValueChange={val => setEditingApp({...editingApp, bookedBy: val})}>
                                <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900">
                                    <SelectValue placeholder="เลือกผู้ทำรายการ..." />
                                </SelectTrigger>
                                <SelectContent className="text-slate-900">
                                    <SelectItem value="unassigned">- ไม่ระบุ -</SelectItem>
                                    {ghlUsers?.map(u => (
                                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="flex p-1 bg-slate-100 rounded-xl w-fit">
                            <button onClick={() => setTimeMode('default')} className={cn("px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest", timeMode === 'default' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>Default</button>
                            <button onClick={() => setTimeMode('custom')} className={cn("px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest", timeMode === 'custom' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>Custom</button>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">หัวข้อนัดหมาย (Title)</Label>
                            <Input value={editingApp?.title || ''} onChange={e => setEditingApp({...editingApp, title: e.target.value})} className="rounded-xl border-slate-200 h-11 font-bold text-slate-700" />
                        </div>

                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">เลือกปฏิทิน (Calendar)</Label>
                            <Select value={editingApp?.calendarId || ''} onValueChange={val => setEditingApp({...editingApp, calendarId: val})}>
                                <SelectTrigger className="h-11 rounded-xl border-slate-200 text-slate-900">
                                    <SelectValue placeholder="เลือกปฏิทิน..." />
                                </SelectTrigger>
                                <SelectContent className="text-slate-900">
                                    {ghlCalendars?.map(cal => (<SelectItem key={cal.id} value={cal.id}>{cal.name}</SelectItem>))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">ค้นหาลูกค้า (Search Contact)</Label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <Input placeholder="ค้นหาลูกค้า..." className="pl-10 rounded-xl border-slate-200 h-11" value={contactSearchTerm} onChange={(e) => setContactSearchTerm(e.target.value)} />
                            </div>
                            {contactSearchTerm && matchingContacts.length > 0 && (
                                <div className="mt-2 border rounded-xl bg-slate-50 max-h-48 overflow-y-auto shadow-inner text-slate-900">
                                    {matchingContacts.map(c => {
                                        const fullName = `${c.firstName || ''} ${c.lastName || ''}`.trim();
                                        return (
                                            <div key={c.id} onClick={() => { setEditingApp({ ...editingApp, contactId: c.id, contact: { name: fullName }, title: fullName }); setContactSearchTerm(''); }} className="p-3 hover:bg-slate-50 cursor-pointer border-b last:border-none flex justify-between items-center transition-colors">
                                                <div className="flex flex-col text-left">
                                                    <span className="text-sm font-bold text-slate-800">{fullName}</span>
                                                    <span className="text-[10px] text-slate-400 font-mono">ID: {c.id.substring(0, 8)}...</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            {editingApp?.contactId && (
                                <div className="mt-3 p-3 bg-blue-50 border border-blue-100 rounded-xl flex justify-between items-center text-left text-slate-900">
                                    <div className="flex items-center gap-3">
                                        <Avatar className="h-10 w-10 border-2 border-white shadow-sm"><AvatarFallback className="bg-blue-600 text-white font-bold text-[10px]">{editingApp.contact?.name?.charAt(0) || 'U'}</AvatarFallback></Avatar>
                                        <div className="text-left overflow-hidden"><p className="text-sm font-bold text-blue-900 leading-tight truncate">{editingApp.contact?.name || 'Customer'}</p><p className="text-[9px] font-mono text-blue-400 mt-1 uppercase truncate">ID: {editingApp.contactId}</p></div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {timeMode === 'default' ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">วันที่ (Date)</Label>
                                    <div className="relative">
                                        <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                                        <Input type="date" value={editingApp?.startTime?.split('T')[0] || ''} onChange={e => { const newDate = e.target.value; const startTimeT = editingApp.startTime.split('T')[1]; const endTimeT = editingApp.endTime.split('T')[1]; setEditingApp({ ...editingApp, startTime: `${newDate}T${startTimeT}`, endTime: `${newDate}T${endTimeT}` }); }} className="rounded-xl border-slate-200 h-11 font-bold bg-slate-50/50 text-slate-900 pl-10" />
                                    </div>
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">ช่วงเวลา (Slot)</Label>
                                    <Select value={currentSlot} onValueChange={handleSlotChange}>
                                        <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900"><SelectValue placeholder="เลือกเวลา..." /></SelectTrigger>
                                        <SelectContent className="text-slate-900">{TIME_SLOTS.map(slot => (<SelectItem key={slot} value={slot}>{slot}</SelectItem>))}</SelectContent>
                                    </Select>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">START DATE</Label>
                                        <div className="relative"><Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" /><Input type="date" value={editingApp?.startTime?.split('T')[0] || ''} onChange={e => handleCustomDateTimeChange('start', e.target.value)} className="rounded-xl border-slate-200 h-11 font-bold bg-slate-50/50 text-slate-900 pl-10" /></div>
                                    </div>
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">START TIME (24H)</Label>
                                        <div className="relative"><Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" /><Select value={editingApp?.startTime?.split('T')[1]?.substring(0, 5).replace(/:/g, '.') || ''} onValueChange={(val) => handleCustomDateTimeChange('start', undefined, val)}><SelectTrigger className="rounded-xl border-slate-200 h-11 bg-slate-50/50 font-bold text-slate-900 pl-10"><SelectValue placeholder="เวลาเริ่ม..." /></SelectTrigger><SelectContent className="max-h-60 text-slate-900">{TIME_OPTIONS.map(opt => (<SelectItem key={`start-${opt}`} value={opt}>{opt}</SelectItem>))}</SelectContent></Select></div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">END DATE</Label>
                                        <div className="relative"><Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" /><Input type="date" value={editingApp?.endTime?.split('T')[0] || ''} onChange={e => handleCustomDateTimeChange('end', e.target.value)} className="rounded-xl border-slate-200 h-11 font-bold bg-slate-50/50 text-slate-900 pl-10" /></div>
                                    </div>
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">END TIME (24H)</Label>
                                        <div className="relative"><Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" /><Select value={editingApp?.endTime?.split('T')[1]?.substring(0, 5).replace(/:/g, '.') || ''} onValueChange={(val) => handleCustomDateTimeChange('end', undefined, val)}><SelectTrigger className="rounded-xl border-slate-200 h-11 bg-slate-50/50 font-bold text-slate-900 pl-10"><SelectValue placeholder="เวลาสิ้นสุด..." /></SelectTrigger><SelectContent className="max-h-60 text-slate-900">{TIME_OPTIONS.map(opt => (<SelectItem key={`end-${opt}`} value={opt}>{opt}</SelectItem>))}</SelectContent></Select></div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">Trainer ที่ดูแล (Assigned Staff)</Label>
                            <Select value={editingApp?.assignedTo || 'unassigned'} onValueChange={val => setEditingApp({...editingApp, assignedTo: val})}>
                                <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900"><SelectValue placeholder="เลือกพนักงาน..." /></SelectTrigger>
                                <SelectContent className='text-slate-900'><SelectItem value="unassigned">- ไม่ระบุ -</SelectItem>{trainerUsers?.map(u => (<SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>))}</SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2 pb-6">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">สถานะ (Status)</Label>
                            <Select value={editingApp?.status || 'confirmed'} onValueChange={val => setEditingApp({...editingApp, status: val})}>
                                <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900"><SelectValue placeholder="เลือกสถานะ..." /></SelectTrigger>
                                <SelectContent className='text-slate-900'><SelectItem value="confirmed">Confirmed (ยืนยัน)</SelectItem><SelectItem value="showed">Showed (มาแล้ว)</SelectItem><SelectItem value="new">New (รายการใหม่)</SelectItem><SelectItem value="scheduled">Scheduled (ตามกำหนด)</SelectItem><SelectItem value="cancelled">Cancelled (ยกเลิก)</SelectItem><SelectItem value="noshow">No Show (ไม่มา)</SelectItem></SelectContent>
                            </Select>
                        </div>
                    </div>
                </div>

                <DialogFooter className="p-4 md:p-6 bg-slate-50 border-t shrink-0 flex flex-row justify-end gap-2 text-slate-900">
                    <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1 sm:flex-none rounded-xl font-bold uppercase text-[10px] tracking-widest h-11 px-4 md:px-8 text-slate-900 border border-slate-200">ยกเลิก</Button>
                    <Button onClick={handleSave} disabled={isSaving || !editingApp?.contactId} className="flex-[2] sm:flex-none rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-lg h-11 px-4 md:px-10 font-black uppercase text-[10px] border-none">{isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
