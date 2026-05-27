'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { 
    X, 
    Search, 
    Loader2, 
    Plus,
    User,
    Target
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
import type { Branch, GHLContact, GHLUser } from '@/lib/types';
import { serverTimestamp } from 'firebase/firestore';

interface CreateOpportunityDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    branch: Branch | null | undefined;
    accessToken: string;
    locationId: string;
    pipelines: any[];
    contacts: GHLContact[] | null;
    ghlUsers: GHLUser[] | null;
}

export function CreateOpportunityDialog({
    isOpen,
    onOpenChange,
    branch,
    accessToken,
    locationId,
    pipelines,
    contacts,
    ghlUsers
}: CreateOpportunityDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();

    // Local UI State
    const [isCreating, setIsCreating] = useState(false);
    const [contactSearch, setContactSearch] = useState('');
    const [selectedContact, setSelectedContact] = useState<GHLContact | null>(null);
    
    // Form State
    const [formData, setFormData] = useState({
        name: '',
        pipelineId: '',
        pipelineStageId: '',
        status: 'open',
        monetaryValue: 0,
        assignedTo: 'unassigned',
        source: 'SpaceGym OS'
    });

    // Sync form name with contact name initially
    useEffect(() => {
        if (selectedContact && !formData.name) {
            setFormData(prev => ({
                ...prev,
                name: `${selectedContact.firstName || ''} ${selectedContact.lastName || ''}`.trim() || 'New Opportunity'
            }));
        }
    }, [selectedContact, formData.name]);

    // Update stages when pipeline changes
    const currentStages = useMemo(() => {
        if (!formData.pipelineId) return [];
        const pipe = pipelines.find(p => p.id === formData.pipelineId);
        return pipe?.stages || [];
    }, [formData.pipelineId, pipelines]);

    // Search Logic
    const matchingContacts = useMemo(() => {
        if (!contactSearch.trim() || !contacts) return [];
        const term = contactSearch.toLowerCase();
        return contacts.filter(c => 
            `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase().includes(term) ||
            (c.phone && c.phone.includes(term)) ||
            (c.email && c.email.toLowerCase().includes(term))
        ).slice(0, 8);
    }, [contactSearch, contacts]);

    const handleCreate = async () => {
        if (!firestore || !branch || !accessToken || !locationId) return;
        if (!selectedContact) {
            toast({ variant: 'destructive', title: 'Missing Contact', description: 'Please select a contact first.' });
            return;
        }
        if (!formData.pipelineId || !formData.pipelineStageId || !formData.name) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Please fill in all required fields.' });
            return;
        }

        setIsCreating(true);
        try {
            const payload = {
                pipelineId: formData.pipelineId,
                locationId: locationId.trim(),
                name: formData.name,
                pipelineStageId: formData.pipelineStageId,
                status: formData.status,
                contactId: selectedContact.id,
                monetaryValue: Number(formData.monetaryValue) || 0,
                assignedTo: formData.assignedTo === 'unassigned' ? null : formData.assignedTo,
                source: formData.source
            };

            const response = await fetch('/api/ghl/opportunities', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-ghl-api-key': accessToken.trim()
                },
                body: JSON.stringify({
                    ...payload,
                    assignedTo: payload.assignedTo || undefined // API might prefer undefined
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || 'Failed to create opportunity in GHL');
            }

            // GHL V2 might return nested or direct object. Ensure we get the ID.
            const createdOpp = data.opportunity || data;
            const finalId = createdOpp.id;

            if (!finalId) {
                throw new Error("GHL API did not return an opportunity ID.");
            }

            // Sync to local Firestore (branches/{id}/ghl_opportunities)
            const oppRef = doc(firestore, 'branches', branch.id, 'ghl_opportunities', finalId);
            await setDoc(oppRef, {
                ...createdOpp,
                ...payload, // Include local payload data (using null for assignedTo)
                updatedAt: new Date().toISOString()
            }, { merge: true });

            toast({ title: 'Success!', description: 'Opportunity created and synced to Firestore.' });
            onOpenChange(false);
            
            // Reset form
            setFormData({
                name: '',
                pipelineId: '',
                pipelineStageId: '',
                status: 'open',
                monetaryValue: 0,
                assignedTo: 'unassigned',
                source: 'SpaceGym OS'
            });
            setSelectedContact(null);

        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl h-[95vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden">
                <DialogHeader className="p-8 border-b bg-slate-50/50 flex flex-row justify-between items-center text-left">
                    <div className="text-left">
                        <DialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900">Add new opportunity</DialogTitle>
                        <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left">Create new opportunity by filling in details and selecting a contact</DialogDescription>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full h-10 w-10 text-slate-400">
                        <X size={24} />
                    </Button>
                </DialogHeader>

                <ScrollArea className="flex-1">
                    <div className="p-8 grid grid-cols-1 lg:grid-cols-4 gap-8">
                        
                        {/* Sidebar */}
                        <div className="lg:col-span-1 border-r pr-8 hidden lg:block">
                            <div className="bg-blue-50 text-blue-600 p-3 rounded-xl font-bold text-xs uppercase tracking-tight mb-4 text-center">
                                Opportunity Details
                            </div>
                        </div>

                        {/* Form Content */}
                        <div className="lg:col-span-3 space-y-10 text-left">
                            
                            {/* Contact Details Section */}
                            <section className="space-y-6">
                                <div className="flex items-center gap-2 text-slate-800 font-bold">
                                    <User className="h-5 w-5" />
                                    <h3>Contact details</h3>
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                                    <div className="space-y-2 relative text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Primary Contact Name <span className="text-red-500">*</span></Label>
                                        <div className="relative">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                            <Input 
                                                placeholder="Search contacts..." 
                                                className="pl-10 rounded-xl border-slate-200 h-11"
                                                value={contactSearch}
                                                onChange={(e) => setContactSearch(e.target.value)}
                                            />
                                        </div>
                                        
                                        {contactSearch && matchingContacts.length > 0 && (
                                            <div className="absolute top-full left-0 right-0 z-50 mt-2 bg-white border rounded-2xl shadow-2xl max-h-64 overflow-y-auto animate-in fade-in slide-in-from-top-2">
                                                {matchingContacts.map(c => (
                                                    <div 
                                                        key={`search-${c.id}`} 
                                                        onClick={() => {
                                                            setSelectedContact(c);
                                                            setContactSearch('');
                                                        }}
                                                        className="p-3 hover:bg-slate-50 cursor-pointer border-b last:border-none flex justify-between items-center transition-colors"
                                                    >
                                                        <span className="text-sm font-bold text-slate-800">{`${c.firstName || ''} ${c.lastName || ''}`.trim()}</span>
                                                        <span className="text-[10px] text-slate-400 font-mono">ID: {c.id.substring(0, 8)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {selectedContact && (
                                            <div className="mt-3 p-3 bg-blue-50 border border-blue-100 rounded-xl flex items-center gap-3 animate-in zoom-in-95">
                                                <Badge className="bg-blue-600 h-6 w-6 rounded-full p-0 flex items-center justify-center border-none text-white">
                                                    {selectedContact.firstName?.charAt(0) || 'U'}
                                                </Badge>
                                                <span className="text-xs font-bold text-blue-900">{`${selectedContact.firstName || ''} ${selectedContact.lastName || ''}`.trim()}</span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Primary Email</Label>
                                        <Input readOnly value={selectedContact?.email || ''} placeholder="Email will auto-populate" className="rounded-xl bg-slate-50 border-slate-100 h-11 text-sm italic" />
                                    </div>

                                    <div className="space-y-2 text-left">
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Primary Phone</Label>
                                        <Input readOnly value={selectedContact?.phone || ''} placeholder="Phone will auto-populate" className="rounded-xl bg-slate-50 border-slate-100 h-11 text-sm font-mono" />
                                    </div>
                                </div>
                            </section>

                            <Separator className="bg-slate-100" />

                            {/* Opportunity Details Section */}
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
                                        <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Trainer ที่ดูแล</Label>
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
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isCreating} className="rounded-xl font-bold uppercase text-[10px] h-11 px-8 text-slate-900">Cancel</Button>
                    <Button onClick={handleCreate} disabled={isCreating || !selectedContact || !formData.pipelineStageId} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-lg h-11 px-10 font-black uppercase text-[10px]">
                        {isCreating ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : null} Create
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
