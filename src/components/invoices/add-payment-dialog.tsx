'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
    X, 
    Loader2, 
    Save, 
    Wallet,
    Coins,
    History,
    CreditCard,
    Info,
    Upload,
    Paperclip,
    ExternalLink
} from 'lucide-react';
import Image from 'next/image';
import { format } from "date-fns";
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { getStorage, ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Branch } from '@/lib/types';
import { cn } from '@/lib/utils';


const PAYMENT_METHODS = [
    { label: 'เงินสด (Cash)', value: 'Cash' },
    { label: 'BBL 5267 (ธ.กรุงเทพ 927-712-526-7) - โอนเงิน', value: 'BBL 5267' },
    { label: 'BBL 6786 (ธ.กรุงเทพ 927-712-678-6) - โอนเงิน', value: 'BBL 6786' },
    { label: 'Paysolution - บัตรเครดิต', value: 'Paysolution' },
    { label: 'KTC (ธ.กรุงไทย 071-0-57201-3) - บัตรเครดิต', value: 'KTC' },
    { label: 'Bay (ธ.กรุงศรี 769-130-815-7) - โอนเงิน', value: 'Bay' },
    { label: 'KB (ธ.กสิกร 015-125-248-6) - โอนเงิน', value: 'KB' },
    { label: 'SCB (ธ.ไทยพาณิชย์ 010-449-955-9) - โอนเงิน', value: 'SCB' }
];

interface AddPaymentDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    invoice: any | null;
    branch: Branch | null | undefined;
    isPaid?: boolean;
    onSuccess?: () => void;
}

export function AddPaymentDialog({
    isOpen,
    onOpenChange,
    invoice,
    branch,
    isPaid = false,
    onSuccess
}: AddPaymentDialogProps) {
    const firestore = useFirestore();
    const storage = getStorage();
    const { toast } = useToast();

    const [isSaving, setIsSaving] = useState(false);
    const [amountToPay, setAmountToPay] = useState<number>(0);
    const [paymentMethod, setPaymentMethod] = useState<string>('Cash');
    const [paymentNote, setPaymentNote] = useState<string>('');
    const [slipFiles, setSlipFiles] = useState<File[]>([]);
    const [viewingSlipUrl, setViewingSlipUrl] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const totalAmount = invoice?.total || 0;
    const amountAlreadyPaid = invoice?.amountPaid || 0;
    const balanceDue = Math.max(0, totalAmount - amountAlreadyPaid);
    
    const fullPaymentHistory = React.useMemo(() => {
        let history = [];
        if (invoice?.paymentHistory && Array.isArray(invoice.paymentHistory)) {
            history = [...invoice.paymentHistory];
        }
        
        const hasInitialPaymentInHistory = history.some(p => p.isInitial);

        if (!hasInitialPaymentInHistory && invoice?.amountPaid > 0) {
            const paidInHistory = history.reduce((sum, p) => sum + p.amount, 0);
            const initialAmount = invoice.amountPaid - paidInHistory;
            
            if (initialAmount > 0) {
                history.unshift({
                    date: invoice.createdAt || invoice.issueDate,
                    amount: initialAmount,
                    method: invoice.paymentMethod || 'Initial Payment',
                    note: 'ชำระเงินครั้งแรก (บันทึกอัตโนมัติ)',
                    isInitial: true,
                    slipUrls: invoice.slipUrl ? [invoice.slipUrl] : [],
                });
            }
        }
        
        return history.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }, [invoice]);

    useEffect(() => {
        if (isOpen) {
            setAmountToPay(0);
            setPaymentMethod('Cash');
            setPaymentNote('');
            setSlipFiles([]);
        }
    }, [isOpen]);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files;
        if (files) {
            const newFiles = Array.from(files);
            setSlipFiles(prevFiles => {
                const existingNames = new Set(prevFiles.map(f => f.name));
                const uniqueNewFiles = newFiles.filter(f => !existingNames.has(f.name));
                return [...prevFiles, ...uniqueNewFiles];
            });
        }
    };
    
    const handleRemoveSlipFile = (index: number) => {
        setSlipFiles(prevFiles => prevFiles.filter((_, i) => i !== index));
    };


    const handlePayFullBalance = () => {
        setAmountToPay(balanceDue);
    };

    const handleConfirmPayment = async () => {
        if (!firestore || !branch?.id || !invoice?.id) return;
        if (amountToPay <= 0) {
            toast({ variant: 'destructive', title: 'Error', description: 'กรุณาระบุจำนวนเงินที่ต้องการชำระ' });
            return;
        }
        if (amountToPay > balanceDue + 0.01) { 
            toast({ variant: 'destructive', title: 'Error', description: 'จำนวนเงินที่ชำระเกินยอดคงเหลือ' });
            return;
        }

        setIsSaving(true);
        try {
            let slipUrls: string[] = [];
            if (slipFiles.length > 0) {
                 const uploadPromises = slipFiles.map(file => {
                    const filePath = `branches/${branch.id}/invoices/${invoice.id}/payments/${Date.now()}_${file.name}`;
                    const fileRef = storageRef(storage, filePath);
                    return uploadBytesResumable(fileRef, file).then(uploadTask => getDownloadURL(uploadTask.ref));
                });
                slipUrls = await Promise.all(uploadPromises);
            }

            const newPaymentEntry: any = {
                date: new Date().toISOString(),
                amount: amountToPay,
                method: paymentMethod,
                note: paymentNote,
                slipUrls: slipUrls
            };

            const newTotalPaid = amountAlreadyPaid + amountToPay;
            const isFullyPaid = newTotalPaid >= totalAmount - 0.01;

            const invoiceRef = doc(firestore, 'branches', branch.id, 'ghl_invoices', invoice.id);
            const whoOpenRef = doc(firestore, 'branches', branch.id, 'who_open_invoices', invoice.id);

            const updateData = {
                amountPaid: newTotalPaid,
                status: isFullyPaid ? 'paid' : 'partially_paid',
                paymentHistory: arrayUnion(newPaymentEntry),
                updatedAt: new Date().toISOString()
            };

            await updateDoc(invoiceRef, updateData);
            
            try {
                await updateDoc(whoOpenRef, updateData);
            } catch (e) {
                // Silently fail if who_open_invoices doc doesn't exist
            }

            toast({ title: 'สำเร็จ', description: 'บันทึกการชำระเงินเรียบร้อยแล้ว' });
            onOpenChange(false);
            if (onSuccess) onSuccess();
        } catch (error: any) {
            console.error("Payment Confirmation Error:", error);
            toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(amount);
    };

    return (
        <>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-2xl h-[90vh] rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 p-0 overflow-hidden flex flex-col text-left z-[200]">
                    <DialogHeader className="p-8 bg-slate-50 border-b text-left shrink-0 relative">
                        <div className="flex items-center gap-3">
                            <div className={`p-3 rounded-2xl ${isPaid ? 'bg-blue-100 text-blue-600' : 'bg-emerald-100 text-emerald-600'}`}>
                                {isPaid ? <History size={24} /> : <Wallet size={24} />}
                            </div>
                            <div className='text-left'>
                                <DialogTitle className="text-2xl font-black uppercase tracking-tight">{isPaid ? "ประวัติการชำระเงิน" : "ชำระเงินเพิ่มเติม"}</DialogTitle>
                                <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left">Invoice: {invoice?.invoiceNumber}</DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    <ScrollArea className="flex-1 overflow-y-auto">
                        <div className="p-8 space-y-10 text-left">
                            <div className="grid grid-cols-3 gap-4 text-left">
                                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 text-left"><Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ยอดเงินทั้งหมด</Label><p className="text-lg font-black text-slate-900 mt-1">{formatCurrency(totalAmount)}</p></div>
                                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 text-left"><Label className="text-[10px] font-black text-blue-400 uppercase tracking-widest">ชำระแล้ว</Label><p className="text-lg font-black text-blue-700 mt-1">{formatCurrency(amountAlreadyPaid)}</p></div>
                                <div className="p-4 bg-rose-50 rounded-2xl border border-rose-100 text-left"><Label className="text-[10px] font-black text-rose-400 uppercase tracking-widest">ยอดคงเหลือ</Label><p className="text-lg font-black text-rose-700 mt-1">{formatCurrency(balanceDue)}</p></div>
                            </div>

                            <div className="space-y-4 text-left">
                                <div className="flex items-center gap-2 border-b pb-2"><History size={16} className="text-slate-400" /><h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ประวัติการชำระเงิน</h3></div>
                                {fullPaymentHistory.length > 0 ? (
                                    <div className="border rounded-2xl overflow-x-auto bg-white shadow-sm"><Table><TableHeader className="bg-slate-50/50"><TableRow className="border-none hover:bg-transparent"><TableHead className="h-10 text-[9px] font-black uppercase text-slate-400 px-4">วันที่</TableHead><TableHead className="h-10 text-[9px] font-black uppercase text-slate-400 px-4">วิธีชำระ / หมายเหตุ</TableHead><TableHead className="h-10 text-[9px] font-black uppercase text-slate-400 px-4 text-right">จำนวนเงิน</TableHead><TableHead className="h-10 text-[9px] font-black uppercase text-slate-400 px-4 text-center">สลิป</TableHead></TableRow></TableHeader><TableBody>
                                        {fullPaymentHistory.map((p: any, idx: number) => {
                                            const slips = p.slipUrls || (p.slipUrl ? [p.slipUrl] : []);
                                            return (
                                            <TableRow key={idx} className={`border-slate-50 hover:bg-slate-50/50 ${p.isInitial ? 'bg-blue-50/20' : ''}`}>
                                                <TableCell className="py-4 px-4 text-xs font-bold text-slate-600 whitespace-nowrap">{p.date ? format(new Date(p.date), 'dd/MM/yyyy HH:mm') : '-'}</TableCell>
                                                <TableCell className="py-4 px-4"><div className="text-xs font-bold text-slate-900">{p.method}</div>{p.note && <div className="text-[10px] text-slate-500 italic mt-0.5 line-clamp-2 max-w-[200px]">{p.note}</div>}</TableCell>
                                                <TableCell className="py-4 px-4 text-xs font-black text-slate-900 text-right tabular-nums">{formatCurrency(p.amount)}</TableCell>
                                                <TableCell className="py-4 px-4"><div className="flex items-center justify-center gap-1">{slips.length > 0 ? slips.map((url: string, i: number) => (<Button key={i} variant="ghost" size="icon" className="h-8 w-8 text-blue-600 hover:bg-blue-100 relative" onClick={() => setViewingSlipUrl(url)}><Paperclip size={14}/>{slips.length > 1 && <span className="absolute -top-0 -right-0 text-blue-800 text-[9px] font-bold">{i+1}</span>}</Button>)) : '-'}</div></TableCell>
                                            </TableRow>
                                        )})}
                                    </TableBody></Table></div>
                                ) : ( <div className="py-8 text-center border-2 border-dashed border-slate-100 rounded-3xl"><p className="text-xs font-bold text-slate-300 uppercase tracking-widest italic">ยังไม่มีประวัติการชำระเงิน</p></div>)}
                            </div>

                            {!isPaid && (
                            <><Separator className="bg-slate-100" />
                            <div className="space-y-8 text-left pb-10">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
                                    <div className="space-y-3 text-left">
                                        <div className="flex justify-between items-center px-1"><Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">จำนวนเงินที่จะชำระ</Label><Button variant="ghost" size="sm" onClick={handlePayFullBalance} className="h-6 text-[9px] font-black text-blue-600 uppercase hover:bg-blue-50 px-2 rounded-full">ชำระทั้งหมด</Button></div>
                                        <div className="relative text-left"><Coins className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-300" /><Input type="number" value={amountToPay || ''} onChange={(e) => setAmountToPay(Number(e.target.value))} className="pl-12 h-16 rounded-[1.25rem] border-slate-200 bg-slate-50/50 font-mono font-black text-2xl text-slate-900 focus:bg-white transition-all shadow-sm focus:ring-2 focus:ring-primary/20" placeholder="0.00"/></div>
                                    </div>
                                    <div className="space-y-3 text-left">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">วิธีชำระเงิน</Label>
                                        <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                                            <SelectTrigger className="h-16 rounded-[1.25rem] border-slate-200 bg-slate-50/50 font-bold text-slate-900 focus:bg-white transition-all shadow-sm"><div className="flex items-center gap-2"><CreditCard size={20} className="text-slate-400" /><SelectValue /></div></SelectTrigger>
                                            <SelectContent className="rounded-[1.25rem] shadow-2xl border-slate-100">{PAYMENT_METHODS.map(m => (<SelectItem key={m.value} value={m.value} className="text-xs font-bold py-3 px-4 focus:bg-slate-50">{m.label}</SelectItem>))}</SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                <div className="space-y-3 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">หมายเหตุ (OPTIONAL)</Label>
                                    <div className="relative"><Info className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-300" /><Input value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} placeholder="เช่น จ่ายงวดที่ 2, มัดจำเพิ่ม..." className="pl-12 h-16 rounded-[1.25rem] border-slate-200 bg-slate-50/50 focus:bg-white transition-all shadow-sm uppercase font-bold text-xs" /></div>
                                </div>
                                <div className="space-y-3 text-left">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">แนบสลิป (OPTIONAL)</Label>
                                    <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" multiple />
                                    <div className="space-y-2">
                                        {slipFiles.map((file, index) => (<div key={index} className="h-11 rounded-xl border border-emerald-200 bg-emerald-50 flex items-center justify-between px-3"><div className="flex items-center gap-2 text-emerald-800"><Paperclip size={16} /><span className="text-xs font-bold truncate max-w-[200px]">{file.name}</span></div><Button variant="ghost" size="icon" onClick={() => handleRemoveSlipFile(index)} className="h-7 w-7 text-emerald-600 hover:bg-emerald-100 rounded-full"><X size={14}/></Button></div>))}
                                        <Button variant="outline" onClick={() => fileInputRef.current?.click()} className="w-full h-16 rounded-[1.25rem] border-dashed border-2 border-slate-300 text-slate-500 font-bold flex items-center justify-center gap-2 hover:bg-slate-50 transition-all"><Upload size={18} /> Attach More Slips</Button>
                                    </div>
                                </div>
                            </div>
                            </>
                            )}
                        </div>
                    </ScrollArea>

                    <DialogFooter className="p-8 bg-slate-50 border-t flex justify-end gap-4 shrink-0 text-left">
                        {isPaid ? (
                             <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-[1.25rem] font-bold uppercase text-[10px] tracking-widest h-14 px-10 text-slate-900 bg-white hover:bg-slate-100 transition-colors">Close</Button>
                        ) : (
                            <>
                                <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving} className="rounded-[1.25rem] font-bold uppercase text-[10px] tracking-widest h-14 px-10 text-slate-900 hover:bg-slate-200 transition-colors">ยกเลิก</Button>
                                <Button onClick={handleConfirmPayment} disabled={isSaving || amountToPay <= 0} className="rounded-[1.25rem] bg-emerald-600 text-white h-14 px-12 shadow-xl shadow-emerald-900/20 hover:bg-emerald-700 font-black uppercase text-[11px] tracking-widest border-none transition-all hover:scale-[1.02] active:scale-[0.98]">
                                    {isSaving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Save className="mr-2 h-5 w-5" />} ยืนยันการชำระเงิน
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!viewingSlipUrl} onOpenChange={(open) => !open && setViewingSlipUrl(null)}>
                <DialogContent className="max-w-xl p-2 bg-background z-[300]">
                    <div className="relative aspect-square w-full">
                        {viewingSlipUrl && <Image src={viewingSlipUrl} alt="Payment Slip" layout="fill" objectFit="contain" />}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
