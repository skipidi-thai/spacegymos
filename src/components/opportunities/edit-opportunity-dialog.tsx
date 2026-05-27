'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { 
    X, 
    Loader2, 
    Save, 
    User,
    Target,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import type { Branch, GhlOpportunity, GHLUser, GHLContact } from '@/lib/types';
import { useDoc } from '@/firebase/firestore/use-doc'; // Import the useDoc hook

interface EditOpportunityDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    opportunity: GhlOpportunity | null;
    branch: Branch | null | undefined;
    accessToken: string;
    locationId: string;
    pipelines: any[];
    ghlUsers: GHLUser[] | null;
}

export function EditOpportunityDialog({
    isOpen,
    onOpenChange,
    opportunity,
    branch,
    accessToken,
    locationId,
    pipelines,
    ghlUsers
}: EditOpportunityDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();

    const [isSaving, setIsSaving] = useState(false);
    
    const [formData, setFormData] = useState({
        name: '',
        pipelineId: '',
        pipelineStageId: '',
        status: 'open',
        monetaryValue: 0,
        assignedTo: 'unassigned',
        source: ''
    });

    const contactDocRef = useMemo(() => {
        if (!firestore || !branch || !opportunity?.contact?.id) return null;
        return doc(firestore, 'branches', branch.id, 'ghl_contacts', opportunity.contact.id);
    }, [firestore, branch, opportunity]);

    const { data: liveContact, isLoading: isFetchingContact } = useDoc<GHLContact>(contactDocRef);

    useEffect(() => {
        if (isOpen && opportunity) {
            setFormData({
                name: opportunity.name || '',
                pipelineId: opportunity.pipelineId || '',
                pipelineStageId: opportunity.pipelineStageId || '',
                status: (opportunity.status || 'open') as any,
                monetaryValue: opportunity.monetaryValue || 0,
                assignedTo: opportunity.assignedTo || 'unassigned',
                source: (opportunity as any).source || ''
            });
        }
    }, [isOpen, opportunity]);

    const currentStages = useMemo(() => {
        if (!formData.pipelineId) return [];
        const pipe = pipelines.find(p => p.id === formData.pipelineId);
        return pipe?.stages || [];
    }, [formData.pipelineId, pipelines]);

    const handleSave = async () => {
        if (!firestore || !branch || !accessToken || !locationId || !opportunity) return;
        
        if (!formData.pipelineId || !formData.pipelineStageId || !formData.name) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Please fill in all required fields.' });
            return;
        }

        setIsSaving(true);
        try {
            const payload = {
                pipelineId: formData.pipelineId,
                locationId: locationId.trim(),
                name: formData.name,
                pipelineStageId: formData.pipelineStageId,
                status: formData.status,
                monetaryValue: Number(formData.monetaryValue) || 0,
                assignedTo: formData.assignedTo === 'unassigned' ? null : formData.assignedTo,
                source: formData.source
            };

            const response = await fetch(`/api/ghl/opportunities?id=${opportunity.id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'x-ghl-api-key': accessToken.trim()
                },
                body: JSON.stringify({
                    ...payload,
                    assignedTo: payload.assignedTo || undefined
                })
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.message || 'Failed to update opportunity in GHL');
            const updatedOppData = data.opportunity || data;

            const oppRef = doc(firestore, 'branches', branch.id, 'ghl_opportunities', opportunity.id);
            await setDoc(oppRef, {
                ...opportunity,
                ...payload,
                ...updatedOppData,
                contact: liveContact || opportunity.contact, // Save the updated contact info
                updatedAt: new Date().toISOString()
            }, { merge: true });

            toast({ title: 'Updated Successfully!', description: 'Opportunity details have been synced.' });
            onOpenChange(false);

        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const contactName = useMemo(() => {
        // Prioritize live contact information from Firestore to ensure data is fresh.
        if (liveContact) {
            const name = `${liveContact.firstName || ''} ${liveContact.lastName || ''}`.trim();
            return name || liveContact.email || 'Customer'; // Fallback to email if name is empty.
        }
        // Fallback to the contact name stored within the opportunity data if live data is unavailable.
        return opportunity?.contact?.name || 'Customer';
    }, [liveContact, opportunity]);
    
    const contactInitial = useMemo(() => {
        const name = contactName;
        return name?.charAt(0)?.toUpperCase() || 'U';
    }, [contactName]);


    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl h-[95vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden">
                <DialogHeader className="p-8 border-b bg-slate-50/50 flex flex-row justify-between items-center text-left">
                    <div className="text-left">
                        <DialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900">Edit opportunity</DialogTitle>
                        <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left">Update opportunity details for GHL and Firestore</DialogDescription>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full h-10 w-10 text-slate-400">
                        <X size={24} />
                    </Button>
                </DialogHeader>

                <ScrollArea className="flex-1">
                    <div className="p-8 grid grid-cols-1 lg:grid-cols-4 gap-8">
                        
                        <div className="lg:col-span-1 border-r pr-8 hidden lg:block">
                            <div className="bg-blue-50 text-blue-600 p-3 rounded-xl font-bold text-xs uppercase tracking-tight mb-4 text-center">
                                Opportunity Update
                            </div>
                        </div>

                        <div className="lg:col-span-3 space-y-10 text-left">
                            
                            <section className="space-y-6">
                                <div className="flex items-center gap-2 text-slate-800 font-bold">
                                    <User className="h-5 w-5" />
                                    <h3>Contact details</h3>
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Contact Name</Label>
                                        <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-center gap-3 text-left">
                                            {isFetchingContact ? (
                                                <Loader2 className="h-6 w-6 animate-spin text-blue-500"/>
                                            ) : (
                                                <Badge className="bg-blue-600 h-6 w-6 rounded-full p-0 flex items-center justify-center border-none text-white">
                                                    {contactInitial}
                                                </Badge>
                                            )}
                                            <span className="text-sm font-bold text-blue-900">{isFetchingContact ? 'Loading...' : contactName}</span>
                                        </div>
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Email</Label>
                                        <Input readOnly value={liveContact?.email || opportunity?.contact?.email || ''} className="rounded-xl bg-slate-50 border-slate-100 h-11 text-sm italic" />
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Phone</Label>
                                        <Input readOnly value={liveContact?.phone || opportunity?.contact?.phone || ''} className="rounded-xl bg-slate-50 border-slate-100 h-11 text-sm font-mono" />
                                    </div>
                                </div>
                            </section>

                            <Separator className="bg-slate-100" />

                            <section className="space-y-6">
                                <div className="flex items-center gap-2 text-slate-800 font-bold">
                                    <Target className="h-5 w-5" />
                                    <h3>Opportunity Details</h3>
                                </div>

                                <div className="space-y-2 text-left">
                                    <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Opportunity Name <span className="text-red-500">*</span></Label>
                                    <Input value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} placeholder="Enter opportunity name..." className="rounded-xl border-slate-200 h-11 font-bold" />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Pipeline</Label>
                                        <Select value={formData.pipelineId} onValueChange={(val) => setFormData({...formData, pipelineId: val, pipelineStageId: ''})}>
                                            <SelectTrigger className="h-11 rounded-xl border-slate-200">
                                                <SelectValue placeholder="Select Pipeline..." />
                                            </SelectTrigger>
                                            <SelectContent className="text-slate-900">
                                                {pipelines.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Stage</Label>
                                        <Select value={formData.pipelineStageId} onValueChange={(val) => setFormData({...formData, pipelineStageId: val})} disabled={!formData.pipelineId}>
                                            <SelectTrigger className="h-11 rounded-xl border-slate-200">
                                                <SelectValue placeholder="Select Stage..." />
                                            </SelectTrigger>
                                            <SelectContent className="text-slate-900">
                                                {currentStages.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Status</Label>
                                        <Select value={formData.status} onValueChange={(val: any) => setFormData({...formData, status: val})}>
                                            <SelectTrigger className="h-11 rounded-xl border-slate-200">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="text-slate-900">
                                                <SelectItem value="open">Open</SelectItem>
                                                <SelectItem value="won">Won</SelectItem>
                                                <SelectItem value="lost">Lost</SelectItem>
                                                <SelectItem value="abandoned">Abandoned</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Opportunity Value</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">฿</span>
                                            <Input type="number" value={formData.monetaryValue} onChange={e => setFormData({...formData, monetaryValue: Number(e.target.value)})} className="pl-8 h-11 rounded-xl border-slate-200 font-black text-slate-800" />
                                        </div>
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Trainer ที่ดูแล</Label>
                                        <Select value={formData.assignedTo} onValueChange={(val) => setFormData({...formData, assignedTo: val})}>
                                            <SelectTrigger className="h-11 rounded-xl border-slate-200">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="text-slate-900">
                                                <SelectItem value="unassigned">Unassigned</SelectItem>
                                                {ghlUsers?.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Opportunity Source</Label>
                                        <Input value={formData.source} onChange={e => setFormData({...formData, source: e.target.value})} className="h-11 rounded-xl border-slate-200" />
                                    </div>
                                </div>
                            </section>

                        </div>
                    </div>
                </ScrollArea>

                <DialogFooter className="p-6 bg-slate-50 border-t flex justify-end gap-3 shrink-0 text-slate-900">
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving} className="rounded-xl font-bold uppercase text-[10px] h-11 px-8 text-slate-900">Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving || !formData.pipelineStageId} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-lg h-11 px-10 font-black uppercase text-[10px]">
                        {isSaving ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />} Save Changes
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
