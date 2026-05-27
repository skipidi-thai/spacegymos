'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { 
    X, 
    Loader2, 
    Save,
    Briefcase,
    Lock
} from 'lucide-react';
import { format } from "date-fns";
import { doc, updateDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import type { Branch, GHLInvoice } from '@/lib/types';
import { cn } from '@/lib/utils';

interface EditInvoiceDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    invoice: GHLInvoice | any | null;
    branch: Branch | null | undefined;
    onSuccess?: () => void;
}

export function EditInvoiceDialog({
    isOpen,
    onOpenChange,
    invoice,
    branch,
    onSuccess
}: EditInvoiceDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();

    const [isSaving, setIsSaving] = useState(false);
    const [status, setStatus] = useState('');

    useEffect(() => {
        if (isOpen && invoice) {
            setStatus(invoice.status || 'sent');
        }
    }, [isOpen, invoice]);


    const handleUpdateStatus = async () => {
        if (!firestore || !branch || !invoice) {
            toast({ variant: 'destructive', title: 'Error', description: 'Missing required data to update.' });
            return;
        }

        setIsSaving(true);
        try {
            const invoiceRef = doc(firestore, 'branches', branch.id, 'ghl_invoices', invoice.id);
            const whoOpenRef = doc(firestore, 'branches', branch.id, 'who_open_invoices', invoice.id);
            
            const updatePayload = {
                status: status,
                updatedAt: new Date().toISOString()
            };

            await updateDoc(invoiceRef, updatePayload);
            
            // Also update the 'who_open_invoices' record for consistency
            try {
                await updateDoc(whoOpenRef, updatePayload);
            } catch(e) {
                // Silently ignore if 'who_open_invoices' does not exist
            }

            toast({ title: 'Update Successful', description: `Invoice ${invoice.invoiceNumber} status has been updated to ${status}.` });
            onOpenChange(false);
            if (onSuccess) onSuccess();

        } catch (error: any) {
            console.error("Invoice Status Update Error:", error);
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    const formatCurrencyDetailed = (amount: number) => {
        return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 2 }).format(amount || 0);
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-3xl h-auto max-h-[90vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left">
                <DialogHeader className="p-8 border-b bg-slate-50/50 flex flex-row justify-between items-center text-left">
                    <div className="text-left">
                        <DialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900">Edit Invoice Status</DialogTitle>
                        <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left">Invoice #{invoice?.invoiceNumber}</DialogDescription>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full h-10 w-10 text-slate-400 hover:bg-slate-100">
                        <X size={24} />
                    </Button>
                </DialogHeader>

                <ScrollArea className="flex-1">
                    <div className="p-8 space-y-8 text-left">
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
                            <div className="space-y-4 text-left">
                                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Customer</h3>
                                <div className="flex items-center gap-4 text-left">
                                    <Avatar className="h-12 w-12 border-2 border-white shadow-sm">
                                        <AvatarFallback className="bg-blue-600 text-white font-bold">
                                            {invoice?.contactDetails?.name?.charAt(0) || 'U'}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="text-left">
                                        <p className="text-lg font-bold text-slate-900 leading-tight">{invoice?.contactDetails?.name || 'Customer'}</p>
                                        <p className="text-xs font-mono text-slate-400">{invoice?.contactDetails?.email}</p>
                                    </div>
                                </div>
                            </div>
                            <div className="space-y-4 text-left">
                                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Total Amount</h3>
                                <p className="text-4xl font-black text-primary tracking-tighter">{formatCurrencyDetailed(invoice?.total)}</p>
                            </div>
                        </div>


                        <div className="space-y-4 text-left">
                            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Update Status</h3>
                            <div className="max-w-xs space-y-2">
                                <Label htmlFor="status-select" className="text-sm font-medium">Invoice Status</Label>
                                <Select value={status} onValueChange={setStatus}>
                                    <SelectTrigger id="status-select" className="h-12 rounded-xl border-slate-200 text-slate-900 text-base font-bold">
                                        <SelectValue placeholder="Select Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="draft">Draft</SelectItem>
                                        <SelectItem value="sent">Sent</SelectItem>
                                        <SelectItem value="paid">Paid</SelectItem>
                                        <SelectItem value="partially_paid">Partially Paid</SelectItem>
                                        <SelectItem value="overdue">Overdue</SelectItem>
                                        <SelectItem value="void">Void</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-amber-800">
                            <Lock size={20} className="flex-shrink-0 mt-0.5" />
                            <div className="text-left">
                                <h4 className="font-bold text-sm">Editing is Locked</h4>
                                <p className="text-xs mt-1">
                                    To maintain data integrity with GoHighLevel, you can only update the invoice status locally. Other details such as line items, amounts, and customer information are read-only.
                                </p>
                            </div>
                        </div>

                    </div>
                </ScrollArea>

                <DialogFooter className="p-8 bg-slate-50 border-t flex justify-end gap-3 shrink-0 text-slate-900">
                    <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-12 px-8">Cancel</Button>
                    <Button onClick={handleUpdateStatus} disabled={isSaving || status === invoice?.status} className="rounded-xl bg-[#592B81] hover:bg-[#592B81]/90 text-white h-12 px-10 shadow-lg shadow-purple-900/20 font-black uppercase text-[10px] tracking-widest border-none">
                        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Update Status
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
