'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
    X, 
    Loader2, 
    Save, 
    User,
    Mail,
    Phone,
    Calendar,
    Briefcase,
    Tag,
    Trophy,
    Target,
    Activity,
    Globe
} from 'lucide-react';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import type { GHLContact, GHLUser, Branch, CustomerProgress } from '@/lib/types';

interface EditContactDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    contact: GHLContact | null;
    branch: Branch | null | undefined;
    apiKey: string;
    apiType: 'v1' | 'v2';
    locationId: string;
    ghlUsers: GHLUser[];
    contactIdProp?: string;
}

export function EditContactDialog({
    isOpen,
    onOpenChange,
    contact,
    branch,
    apiKey,
    apiType,
    locationId,
    ghlUsers,
    contactIdProp
}: EditContactDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const branchId = branch?.id;

    const [isSaving, setIsSaving] = useState(false);
    const [isLoadingData, setIsLoadingData] = useState(false);
    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        dateOfBirth: '',
        source: '',
        assignedTo: 'unassigned',
        tags: '',
        purchased: 0,
        attended: 0,
        remaining: 0,
        course: '',
        membershipStartDate: '',
        membershipEndDate: ''
    });

    const formatDateForInput = (val: any) => {
        if (!val) return '';
        try {
            const d = new Date(val);
            if (isNaN(d.getTime())) return '';
            return d.toISOString().split('T')[0];
        } catch (e) { return ''; }
    };

    const fetchFullContactFromGHL = useCallback(async (targetContactId: string) => {
        if (!apiKey || !branch) return;
        setIsLoadingData(true);
        try {
            const url = `/api/ghl/contacts?contactId=${targetContactId}`;
            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'x-ghl-api-key': apiKey,
                    'x-ghl-api-version': apiType,
                    'x-ghl-location-id': locationId
                }
            });

            if (!response.ok) throw new Error('Failed to fetch contact from GHL');
            const data = await response.json();
            const c = data.contact || data;

            setFormData(prev => ({
                ...prev,
                firstName: c.firstName || '',
                lastName: c.lastName || '',
                email: c.email || '',
                phone: c.phone || '',
                dateOfBirth: formatDateForInput(c.dateOfBirth),
                source: c.source || '',
                assignedTo: c.assignedTo || 'unassigned',
                tags: Array.isArray(c.tags) ? c.tags.join(', ') : (typeof c.tags === 'string' ? c.tags : ''),
            }));
        } catch (e: any) {
            console.error("Fetch GHL Contact Error:", e);
        } finally {
            setIsLoadingData(false);
        }
    }, [apiKey, branch, apiType, locationId]);

    useEffect(() => {
        if (isOpen && firestore) {
            const targetId = contact?.id || contactIdProp;
            if (!targetId) return;

            const loadData = async () => {
                setIsLoadingData(true);
                
                if (contact) {
                    setFormData(prev => ({
                        ...prev,
                        firstName: contact.firstName || '',
                        lastName: contact.lastName || '',
                        email: contact.email || '',
                        phone: contact.phone || '',
                        dateOfBirth: formatDateForInput((contact as any).dateOfBirth),
                        source: (contact as any).source || '',
                        assignedTo: (contact as any).assignedTo || 'unassigned',
                        tags: Array.isArray(contact.tags) ? contact.tags.join(', ') : (typeof contact.tags === 'string' ? contact.tags : ''),
                    }));
                }

                try {
                    const progressRef = doc(firestore, 'customer_progress', targetId);
                    const progressSnap = await getDoc(progressRef);
                    if (progressSnap.exists()) {
                        const p = progressSnap.data() as CustomerProgress;
                        setFormData(prev => ({
                            ...prev,
                            purchased: p.purchased || 0,
                            attended: p.attended || 0,
                            remaining: p.remaining || 0,
                            course: p.course || '',
                            membershipStartDate: formatDateForInput(p.membershipStartDate),
                            membershipEndDate: formatDateForInput(p.membershipEndDate)
                        }));
                    }
                } catch (e) { console.error("Error loading progress", e); }

                await fetchFullContactFromGHL(targetId);
            };
            loadData();
        }
    }, [isOpen, contact, contactIdProp, firestore, fetchFullContactFromGHL]);

    const handleSave = async () => {
        const targetId = contact?.id || contactIdProp;
        if (!firestore || !branchId || !targetId || !apiKey || !branch) {
            toast({ variant: 'destructive', title: 'Save Failed', description: 'Missing required data.' });
            return;
        }
        
        setIsSaving(true);
        try {
            const customFields: { id: string, value: any }[] = [];
            const addField = (fieldId: string | undefined, value: any) => {
                if (fieldId) customFields.push({ id: fieldId, value: value === '' ? null : value });
            };

            addField(branch.memberProgressPurchasedFieldId, formData.purchased);
            addField(branch.memberProgressAttendedFieldId, formData.attended);
            addField(branch.memberProgressRemainingFieldId, formData.remaining);
            addField(branch.memberProgressCourseFieldId, formData.course);
            addField(branch.memberProgressStartFieldId, formData.membershipStartDate ? new Date(formData.membershipStartDate).toISOString() : null);
            addField(branch.memberProgressEndFieldId, formData.membershipEndDate ? new Date(formData.membershipEndDate).toISOString() : null);

            const ghlPayload: any = {
                locationId: locationId?.trim() || '',
                firstName: formData.firstName?.trim() || '',
                lastName: formData.lastName?.trim() || '',
                email: formData.email?.trim() || null,
                phone: formData.phone?.trim() || '',
                dateOfBirth: formData.dateOfBirth ? new Date(formData.dateOfBirth).toISOString() : null,
                assignedTo: formData.assignedTo === 'unassigned' ? null : formData.assignedTo,
                source: formData.source?.trim() || null,
                tags: formData.tags ? formData.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
                customFields: customFields
            };

            const response = await fetch(`/api/ghl/contacts?contactId=${targetId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'x-ghl-api-key': apiKey,
                    'x-ghl-api-version': apiType,
                    'x-ghl-location-id': locationId
                },
                body: JSON.stringify(ghlPayload)
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.message || `GHL Update failed (${response.status})`);
            }

            const updatedContactFromGHL = data.contact || data;
            
            // ** CRITICAL FIX: ABSOLUTELY AND PERMANENTLY DO NOT OVERWRITE dateAdded **
            // We strip any fields related to creation date before saving to Firestore.
            if (updatedContactFromGHL.dateAdded) {
                delete updatedContactFromGHL.dateAdded;
            }
            if (updatedContactFromGHL.date_added) {
                delete updatedContactFromGHL.date_added;
            }

            const collectionName = 'ghl_contacts';
            const contactRef = doc(firestore, 'branches', branch.id, collectionName, targetId);
            
            // We use { merge: true } and since we deleted dateAdded from payload, it stays as is in Firestore.
            await setDoc(contactRef, {
                ...updatedContactFromGHL,
                _syncSource: 'ui_edit',
                dateUpdated: new Date().toISOString(),
                lastUiUpdate: new Date().toISOString()
            }, { merge: true });

            const progressRef = doc(firestore, 'customer_progress', targetId);
            await setDoc(progressRef, {
                id: targetId,
                purchased: formData.purchased || 0,
                attended: formData.attended || 0,
                remaining: formData.remaining || 0,
                course: formData.course || null,
                membershipStartDate: formData.membershipStartDate || null,
                membershipEndDate: formData.membershipEndDate || null,
                updatedAt: serverTimestamp()
            }, { merge: true });

            toast({ title: 'Updated Successfully!', description: 'Contact details have been synced.' });
            onOpenChange(false);

        } catch (error: any) {
            console.error("Save Contact Error:", error);
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl h-[95vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left">
                <DialogHeader className="p-8 border-b bg-slate-50/50 flex flex-row justify-between items-center text-left text-slate-900">
                    <div className="text-left">
                        <DialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900 text-left">Edit Contact</DialogTitle>
                        <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left mt-1">
                            Update information for {formData.firstName} {formData.lastName}
                        </DialogDescription>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full h-10 w-10 text-slate-400 hover:bg-slate-100">
                        <X size={24} />
                    </Button>
                </DialogHeader>

                <ScrollArea className="flex-1 text-slate-900">
                    <div className="p-8 space-y-10 text-left text-slate-900">
                        {isLoadingData ? (
                            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
                                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                                <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Auto-fetching member data...</p>
                            </div>
                        ) : (
                            <>
                                {/* Basic Info Section */}
                                <div className="space-y-6 text-left">
                                    <div className="flex items-center gap-2 text-slate-800 font-bold border-b pb-2">
                                        <User className="h-5 w-5 text-blue-600" />
                                        <h3>Basic Information</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">First Name <span className="text-red-500">*</span></Label>
                                            <Input value={formData.firstName} onChange={e => setFormData({...formData, firstName: e.target.value})} className="rounded-xl border-slate-200 h-11 text-slate-900" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Last Name</Label>
                                            <Input value={formData.lastName} onChange={e => setFormData({...formData, lastName: e.target.value})} className="rounded-xl border-slate-200 h-11 text-slate-900" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Email (Optional)</Label>
                                            <div className="relative">
                                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                <Input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="pl-10 rounded-xl border-slate-200 h-11 text-slate-900" placeholder="Optional" />
                                            </div>
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Phone Number</Label>
                                            <div className="relative">
                                                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                <Input type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="pl-10 rounded-xl border-slate-200 h-11 text-slate-900" />
                                            </div>
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Date of Birth</Label>
                                            <div className="relative">
                                                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                <Input type="date" value={formData.dateOfBirth} onChange={e => setFormData({...formData, dateOfBirth: e.target.value})} className="pl-10 rounded-xl border-slate-200 h-11 text-slate-900" />
                                            </div>
                                        </div>
                                        <div className="space-y-2 text-left text-slate-900">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Assigned Staff</Label>
                                            <Select value={formData.assignedTo} onValueChange={val => setFormData({...formData, assignedTo: val})}>
                                                <SelectTrigger className="rounded-xl border-slate-200 h-11 text-slate-900">
                                                    <div className="flex items-center gap-2">
                                                        <Briefcase className="h-4 w-4 text-slate-400" />
                                                        <SelectValue placeholder="Select staff..." />
                                                    </div>
                                                </SelectTrigger>
                                                <SelectContent className="text-slate-900">
                                                    <SelectItem value="unassigned">Unassigned</SelectItem>
                                                    {(ghlUsers || []).map(u => (
                                                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                </div>

                                {/* Member Progress Section */}
                                <div className="space-y-6 text-left">
                                    <div className="flex items-center gap-2 text-slate-800 font-bold border-b pb-2">
                                        <Trophy className="h-5 w-5 text-amber-500" />
                                        <h3>Member Progress (Custom Fields Sync)</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Purchased (Total)</Label>
                                            <Input type="number" value={formData.purchased} onChange={e => setFormData({...formData, purchased: Number(e.target.value)})} className="rounded-xl border-slate-200 h-11" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Attended</Label>
                                            <Input type="number" value={formData.attended} onChange={e => setFormData({...formData, attended: Number(e.target.value)})} className="rounded-xl border-slate-200 h-11" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Remaining</Label>
                                            <Input type="number" value={formData.remaining} onChange={e => setFormData({...formData, remaining: Number(e.target.value)})} className="rounded-xl border-slate-200 h-11" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Course / Package</Label>
                                            <div className="relative">
                                                <Target className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                <Input value={formData.course} onChange={e => setFormData({...formData, course: e.target.value})} placeholder="e.g. PT 20 Sessions" className="pl-10 rounded-xl border-slate-200 h-11" />
                                            </div>
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Membership Start Date</Label>
                                            <Input type="date" value={formData.membershipStartDate} onChange={e => setFormData({...formData, membershipStartDate: e.target.value})} className="rounded-xl border-slate-200 h-11" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Membership End Date</Label>
                                            <Input type="date" value={formData.membershipEndDate} onChange={e => setFormData({...formData, membershipEndDate: e.target.value})} className="rounded-xl border-slate-200 h-11" />
                                        </div>
                                    </div>
                                </div>

                                {/* Extra Info Section */}
                                <div className="space-y-6 text-left">
                                    <div className="flex items-center gap-2 text-slate-800 font-bold border-b pb-2">
                                        <Activity className="h-5 w-5 text-indigo-500" />
                                        <h3>Classification</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left text-slate-900">
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Source</Label>
                                            <Input value={formData.source} onChange={e => setFormData({...formData, source: e.target.value})} className="rounded-xl border-slate-200 h-11 text-slate-900" />
                                        </div>
                                        <div className="space-y-2 text-left">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Tags (Comma separated)</Label>
                                            <div className="relative">
                                                <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                <Input value={formData.tags} onChange={e => setFormData({...formData, tags: e.target.value})} className="pl-10 rounded-xl border-slate-200 h-11 text-slate-900" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </ScrollArea>

                <DialogFooter className="p-8 bg-slate-50 border-t flex justify-end gap-3 shrink-0 text-slate-900">
                    <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-12 px-8 text-slate-900">Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving || isLoadingData} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white h-12 px-10 shadow-lg shadow-blue-200 font-black uppercase text-[10px] border-none text-white">
                        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save Changes
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
