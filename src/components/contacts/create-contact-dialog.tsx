
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { 
    X, 
    Search, 
    Loader2, 
    Plus,
    User,
    Mail,
    Phone,
    Calendar,
    Briefcase,
    Tag,
    Trophy,
    Target,
    Activity,
    CalendarDays
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import type { GHLUser, Branch } from '@/lib/types';
import { serverTimestamp } from 'firebase/firestore';

interface CreateContactDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    branch: Branch | null | undefined;
    apiKey: string;
    apiType: 'v1' | 'v2';
    locationId: string;
    ghlUsers: GHLUser[];
}

export function CreateContactDialog({
    isOpen,
    onOpenChange,
    branch,
    apiKey,
    apiType,
    locationId,
    ghlUsers
}: CreateContactDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const branchId = branch?.id;

    const [isCreating, setIsCreating] = useState(false);
    const [contactSearch, setContactSearch] = useState('');
    
    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        email: '',
        phone: '+66',
        dateOfBirth: '',
        source: '',
        assignedTo: 'unassigned',
        tags: '',
        // Member Progress Fields
        purchased: 0,
        attended: 0,
        remaining: 0,
        course: '',
        membershipStartDate: '',
        membershipEndDate: ''
    });

    const handleCreate = async () => {
        if (!firestore || !branchId || !apiKey || !branch) return;
        
        if (!formData.firstName && (!formData.phone || formData.phone === '+66') && !formData.email) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Please provide at least a name, phone, or email.' });
            return;
        }

        setIsCreating(true);
        try {
            // 1. Prepare GHL Custom Fields based on branch mapping
            const customFields: { id: string, value: any }[] = [];
            
            const addField = (fieldId: string | undefined, value: any) => {
                if (fieldId && value !== undefined && value !== '') {
                    customFields.push({ id: fieldId, value });
                }
            };

            addField(branch.memberProgressPurchasedFieldId, formData.purchased);
            addField(branch.memberProgressAttendedFieldId, formData.attended);
            addField(branch.memberProgressRemainingFieldId, formData.remaining);
            addField(branch.memberProgressCourseFieldId, formData.course);
            addField(branch.memberProgressStartFieldId, formData.membershipStartDate);
            addField(branch.memberProgressEndFieldId, formData.membershipEndDate);

            const payload: any = {
                firstName: formData.firstName.trim(),
                lastName: formData.lastName.trim(),
                phone: formData.phone.trim(),
                tags: formData.tags.split(',').map(t => t.trim()).filter(Boolean),
            };

            // CRITICAL: Only include email if not empty to satisfy GHL validation
            if (formData.email.trim()) {
                payload.email = formData.email.trim();
            }

            if (formData.dateOfBirth) payload.dateOfBirth = formData.dateOfBirth;
            if (formData.source.trim()) payload.source = formData.source.trim();
            if (formData.assignedTo !== 'unassigned') payload.assignedTo = formData.assignedTo;
            if (customFields.length > 0) payload.customFields = customFields;

            // STEP A: CREATE CONTACT
            const response = await fetch('/api/ghl/contacts', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-ghl-api-key': apiKey,
                    'x-ghl-api-version': apiType,
                    'x-ghl-location-id': locationId
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || 'Failed to create contact in GHL');
            }

            const contactData = data.contact || data;
            const finalId = contactData.id;

            if (!finalId) {
                throw new Error("GHL API did not return a contact ID.");
            }

            // Sync to local Firestore (branches/{id}/ghl_contacts)
            const contactRef = doc(firestore, 'branches', branchId, 'ghl_contacts', finalId);
            const firestoreContact: any = {
                ...contactData,
                firstName: formData.firstName.trim() || null,
                lastName: formData.lastName.trim() || null,
                email: formData.email.trim() || null,
                phone: formData.phone.trim() || null,
                dateOfBirth: formData.dateOfBirth || null,
                source: formData.source.trim() || null,
                assignedTo: formData.assignedTo === 'unassigned' ? null : formData.assignedTo,
                tags: payload.tags || [],
                dateAdded: contactData.dateAdded || new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            await setDoc(contactRef, firestoreContact, { merge: true });

            // Sync to local Firestore (customer_progress)
            const progressRef = doc(firestore, 'customer_progress', finalId);
            await setDoc(progressRef, {
                id: finalId,
                purchased: formData.purchased,
                attended: formData.attended,
                remaining: formData.remaining,
                course: formData.course,
                membershipStartDate: formData.membershipStartDate,
                membershipEndDate: formData.membershipEndDate,
                updatedAt: serverTimestamp()
            }, { merge: true });

            // STEP B: AUTOMATIC OPPORTUNITY CREATION
            try {
                // 1. Fetch Pipelines to find "New opportunitie"
                const pipeRes = await fetch(`/api/ghl/opportunities?endpoint=pipelines`, {
                    headers: {
                        'x-ghl-api-key': apiKey,
                        'x-ghl-api-version': 'v2',
                        'x-ghl-location-id': locationId
                    }
                });

                if (pipeRes.ok) {
                    const pipeData = await pipeRes.json();
                    const pipelines = pipeData.pipelines || [];
                    
                    const targetPipeline = pipelines.find((p: any) => {
                        const n = (p.name || '').toLowerCase().trim();
                        return n === 'new opportunitie' || n === 'new opportunities' || n === 'new opportunity';
                    }) || pipelines[0];

                    if (targetPipeline) {
                        const targetStage = targetPipeline.stages?.find((s: any) => {
                            const sn = (s.name || '').toLowerCase().trim();
                            return sn === 'new lead';
                        }) || targetPipeline.stages?.[0];

                        if (targetStage) {
                            const oppPayload = {
                                pipelineId: targetPipeline.id,
                                locationId: locationId.trim(),
                                name: `${formData.firstName} ${formData.lastName}`.trim() || 'New Opportunity',
                                pipelineStageId: targetStage.id,
                                status: 'open',
                                contactId: finalId,
                                monetaryValue: 0,
                                assignedTo: formData.assignedTo === 'unassigned' ? null : formData.assignedTo,
                                source: 'SpaceGym OS (Auto)'
                            };

                            const oppRes = await fetch('/api/ghl/opportunities', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'x-ghl-api-key': apiKey
                                },
                                body: JSON.stringify({
                                    ...oppPayload,
                                    assignedTo: oppPayload.assignedTo || undefined
                                })
                            });

                            if (oppRes.ok) {
                                const oppData = await oppRes.json();
                                const finalOpp = oppData.opportunity || oppData;
                                
                                // Sync Opportunity to Firestore
                                const oppRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', finalOpp.id);
                                await setDoc(oppRef, {
                                    ...finalOpp,
                                    ...oppPayload,
                                    updatedAt: new Date().toISOString()
                                }, { merge: true });
                            }
                        }
                    }
                }
            } catch (oppError) {
                console.error("Auto Opportunity Creation Failed:", oppError);
                // Non-blocking error for main contact creation flow
            }

            toast({ title: 'Success!', description: 'Contact and Opportunity created successfully.' });
            onOpenChange(false);
            
            // Reset form
            setFormData({ 
                firstName: '', lastName: '', email: '', phone: '+66', dateOfBirth: '', source: '', assignedTo: 'unassigned', tags: '',
                purchased: 0, attended: 0, remaining: 0, course: '', membershipStartDate: '', membershipEndDate: ''
            });

        } catch (error: any) {
            console.error("Create Contact Error:", error);
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl h-[95vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left">
                <DialogHeader className="p-8 border-b bg-slate-50/50 text-left">
                    <DialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900">Add New Contact</DialogTitle>
                    <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left mt-1">
                        Create a new profile for {branch?.name}
                    </DialogDescription>
                </DialogHeader>

                <ScrollArea className="flex-1">
                    <div className="p-8 space-y-10 text-left">
                        {/* Basic Info Section */}
                        <div className="space-y-6 text-left">
                            <div className="flex items-center gap-2 text-slate-800 font-bold border-b pb-2">
                                <User className="h-5 w-5 text-blue-600" />
                                <h3>Basic Information</h3>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">First Name <span className="text-red-500">*</span></Label>
                                    <Input value={formData.firstName} onChange={e => setFormData({...formData, firstName: e.target.value})} placeholder="e.g. John" className="rounded-xl border-slate-200 h-11" />
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Last Name</Label>
                                    <Input value={formData.lastName} onChange={e => setFormData({...formData, lastName: e.target.value})} placeholder="e.g. Doe" className="rounded-xl border-slate-200 h-11" />
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Email (Optional)</Label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} placeholder="john.doe@example.com" className="pl-10 rounded-xl border-slate-200 h-11" />
                                    </div>
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Phone Number</Label>
                                    <div className="relative">
                                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} placeholder="+66812345678" className="pl-10 rounded-xl border-slate-200 h-11" />
                                    </div>
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Date of Birth</Label>
                                    <div className="relative">
                                        <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input type="date" value={formData.dateOfBirth} onChange={e => setFormData({...formData, dateOfBirth: e.target.value})} className="pl-10 rounded-xl border-slate-200 h-11" />
                                    </div>
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Assigned Staff</Label>
                                    <Select value={formData.assignedTo} onValueChange={val => setFormData({...formData, assignedTo: val})}>
                                        <SelectTrigger className="rounded-xl border-slate-200 h-11">
                                            <div className="flex items-center gap-2">
                                                <Briefcase className="h-4 w-4 text-slate-400" />
                                                <SelectValue placeholder="Select staff..." />
                                            </div>
                                        </SelectTrigger>
                                        <SelectContent>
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
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Source</Label>
                                    <Input value={formData.source} onChange={e => setFormData({...formData, source: e.target.value})} placeholder="e.g. Facebook" className="rounded-xl border-slate-200 h-11" />
                                </div>
                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Tags (Comma separated)</Label>
                                    <div className="relative">
                                        <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input value={formData.tags} onChange={e => setFormData({...formData, tags: e.target.value})} placeholder="new lead, member" className="pl-10 rounded-xl border-slate-200 h-11" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </ScrollArea>

                <DialogFooter className="p-8 bg-slate-50 border-t flex justify-end gap-3 shrink-0 text-slate-900 text-left">
                    <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isCreating} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-11 px-8 text-slate-900">Cancel</Button>
                    <Button onClick={handleCreate} disabled={isCreating} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black uppercase text-[10px] tracking-widest h-11 px-10 shadow-lg shadow-blue-200 border-none">
                        {isCreating ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />} Create Contact
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
