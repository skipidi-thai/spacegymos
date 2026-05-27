'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
    X, 
    Search, 
    Loader2, 
    PlusCircle, 
    Trash2, 
    CheckCircle2,
    Save,
    Briefcase,
    Wallet,
    Tag,
    Coins,
    Upload,
    Paperclip
} from 'lucide-react';
import { format, addDays } from "date-fns";
import { doc, setDoc, collection, query, orderBy, getDocs, limit } from 'firebase/firestore';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { getStorage, ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import type { Branch, GHLInvoice, GHLContact, GHLUser } from '@/lib/types';
import { serverTimestamp } from 'firebase/firestore';

const PAYMENT_METHODS = [
    { label: 'เงินสด', value: 'Cash' },
    { label: 'BBL 5267 (ธ.กรุงเทพ 927-712-526-7) - โอนเงิน', value: 'BBL 5267' },
    { label: 'BBL 6786 (ธ.กรุงเทพ 927-712-678-6) - โอนเงิน', value: 'BBL 6786' },
    { label: 'Paysolution - บัตรเครดิต', value: 'Paysolution' },
    { label: 'KTC (ธ.กรุงไทย 071-0-57201-3) - บัตรเครดิต', value: 'KTC' },
    { label: 'Bay (ธ.กรุงศรี 769-130-815-7) - โอนเงิน', value: 'Bay' },
    { label: 'KB (ธ.กสิกร 015-125-248-6) - โอนเงิน', value: 'KB' },
    { label: 'SCB (ธ.ไทยพาณิชย์ 010-449-955-9) - โอนเงิน', value: 'SCB' }
];

interface CreateInvoiceDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    branch: Branch | null | undefined;
    invoicesApiKey: string;
    invoicesLocationId: string;
    allInvoices: GHLInvoice[] | null;
    contacts: GHLContact[] | null;
    ghlUsers: GHLUser[] | null;
    preSelectedContact?: GHLContact | null;
    onSuccess?: () => void;
}

export function CreateInvoiceDialog({
    isOpen,
    onOpenChange,
    branch,
    invoicesApiKey,
    invoicesLocationId,
    allInvoices,
    contacts,
    ghlUsers,
    preSelectedContact,
    onSuccess
}: CreateInvoiceDialogProps) {
    const firestore = useFirestore();
    const storage = getStorage();
    const { toast } = useToast();

    // Refs
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Local State
    const [isCreating, setIsCreating] = useState(false);
    const [contactSearch, setContactSearch] = useState('');
    const [selectedContact, setSelectedContact] = useState<GHLContact | null>(null);
    const [slipFiles, setSlipFiles] = useState<File[]>([]);
    
    // Fetch Local Products from Firestore
    const productsQuery = useMemoFirebase(() => {
        if (!firestore || !branch?.id) return null;
        return query(collection(firestore, 'branches', branch.id, 'ghl_products'), orderBy('name', 'asc'));
    }, [firestore, branch?.id]);
    const { data: localProducts, isLoading: isLoadingProducts } = useCollection(productsQuery);

    const [invoiceData, setInvoiceData] = useState({
        invoiceNumber: '',
        status: 'paid' as any,
        issueDate: format(new Date(), 'yyyy-MM-dd'),
        dueDate: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
        termsNotes: '',
        assignedTo: 'unassigned',
        paymentMethod: 'none',
        discountType: 'amount' as 'amount' | 'percentage',
        discountValue: 0,
        depositAmount: 0,
        items: [{ id: 'none', name: '', description: '', qty: 1, amount: 0 }]
    });

    // Reset and auto-calculate next invoice number
    useEffect(() => {
        if (isOpen && branch && branch.id) {
            const determineNextNumber = async () => {
                let maxNum = 0;
                
                if (allInvoices && allInvoices.length > 0) {
                    maxNum = allInvoices.reduce((max, inv) => {
                        const num = parseInt(inv.invoiceNumber);
                        return !isNaN(num) && num > max ? num : max;
                    }, 0);
                } else {
                    try {
                        const invoicesRef = collection(firestore, 'branches', branch.id, 'ghl_invoices');
                        const q = query(invoicesRef, orderBy('invoiceNumber', 'desc'), limit(5));
                        const snap = await getDocs(q);
                        snap.docs.forEach(d => {
                            const num = parseInt(d.data().invoiceNumber);
                            if (!isNaN(num) && num > maxNum) maxNum = num;
                        });
                    } catch (e) {
                        console.error("Error determining next invoice number", e);
                    }
                }
                
                const nextNum = (maxNum + 1).toString().padStart(6, '0');
                
                setInvoiceData({
                    invoiceNumber: nextNum,
                    status: 'paid',
                    issueDate: format(new Date(), 'yyyy-MM-dd'),
                    dueDate: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
                    termsNotes: '',
                    assignedTo: 'unassigned',
                    paymentMethod: 'none',
                    discountType: 'amount',
                    discountValue: 0,
                    depositAmount: 0,
                    items: [{ id: 'none', name: '', description: '', qty: 1, amount: 0 }]
                });
                setSlipFiles([]); // Reset slip file
            };

            determineNextNumber();
            
            if (preSelectedContact) {
                setSelectedContact(preSelectedContact);
            } else {
                setSelectedContact(null);
            }
            setContactSearch('');
        }
    }, [isOpen, branch, allInvoices, firestore, preSelectedContact]);

    const matchingContacts = useMemo(() => {
        if (!contactSearch.trim() || !contacts) return [];
        const term = contactSearch.toLowerCase();
        return contacts.filter(c => 
            `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase().includes(term) ||
            (c.phone && c.phone.includes(term)) ||
            (c.email && c.email.toLowerCase().includes(term)) ||
            (c.id && c.id.toLowerCase().includes(term))
        ).slice(0, 10);
    }, [contactSearch, contacts]);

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

    const handleItemChange = (index: number, field: string, value: any) => {
        setInvoiceData(prev => {
            const newItems = [...prev.items];
            const updatedItem = { ...newItems[index], [field]: value };
            
            if (field === 'id') {
                if (value === 'none') {
                    updatedItem.name = '';
                    updatedItem.description = '';
                    updatedItem.amount = 0;
                } else {
                    const product = localProducts?.find(p => p.id === value);
                    if (product) {
                        updatedItem.name = product.name;
                        updatedItem.description = (product.description || '').replace(/<[^>]*>?/gm, '');
                        updatedItem.amount = Number(product.extractedPrice) || 0; 
                    }
                }
            }

            newItems[index] = updatedItem;
            return { ...prev, items: newItems };
        });
    };

    const handleAddLineItem = () => {
        setInvoiceData(prev => ({ ...prev, items: [...prev.items, { id: 'none', name: '', description: '', qty: 1, amount: 0 }] }));
    };

    const handleRemoveLineItem = (index: number) => {
        setInvoiceData(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
    };

    const calculateSubtotal = () => invoiceData.items.reduce((acc, item) => acc + (item.qty * item.amount), 0);

    const calculateDiscountAmount = () => {
        const subtotal = calculateSubtotal();
        if (invoiceData.discountType === 'amount') return invoiceData.discountValue;
        return (subtotal * invoiceData.discountValue) / 100;
    };

    const calculateTotal = () => Math.max(0, calculateSubtotal() - calculateDiscountAmount());

    const handleCreateInvoice = async () => {
        if (!firestore || !branch || !branch.id) {
            toast({ variant: 'destructive', title: 'Error', description: 'Branch configuration missing.' });
            return;
        }

        if (!selectedContact) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Please select a customer.' });
            return;
        }

        const total = calculateTotal();
        if (calculateSubtotal() <= 0) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Subtotal must be greater than 0.' });
            return;
        }

        if (invoiceData.status === 'partially_paid') {
            if (invoiceData.depositAmount <= 0) {
                toast({ variant: 'destructive', title: 'Validation Error', description: 'Deposit amount must be > 0.' });
                return;
            }
            if (invoiceData.depositAmount >= total) {
                toast({ variant: 'destructive', title: 'Validation Error', description: 'Deposit is too high. Set status to Paid instead.' });
                return;
            }
        }

        setIsCreating(true);
        try {
            const finalId = `INV_${invoiceData.invoiceNumber}_${Date.now()}`;
            
            let slipUrls: string[] = [];
            if (slipFiles.length > 0) {
                const uploadPromises = slipFiles.map(file => {
                    const filePath = `branches/${branch.id}/invoices/${finalId}/slips/${Date.now()}_${file.name}`;
                    const fileRef = storageRef(storage, filePath);
                    return uploadBytesResumable(fileRef, file).then(uploadTask => getDownloadURL(uploadTask.ref));
                });
                slipUrls = await Promise.all(uploadPromises);
            }

            const amountPaid = invoiceData.status === 'paid' ? total : (invoiceData.status === 'partially_paid' ? invoiceData.depositAmount : 0);
            const paymentHistory = [];

            if (amountPaid > 0) {
                const initialPaymentEntry: any = {
                    date: new Date().toISOString(),
                    amount: amountPaid,
                    method: invoiceData.paymentMethod === 'none' ? 'Initial Payment' : invoiceData.paymentMethod,
                    note: 'Initial payment upon invoice creation',
                    isInitial: true,
                    slipUrls: slipUrls // Use plural
                };
                paymentHistory.push(initialPaymentEntry);
            }
            
            const invoiceToSave: any = {
                id: finalId,
                invoiceNumber: invoiceData.invoiceNumber,
                name: `Invoice ${invoiceData.invoiceNumber}`,
                status: invoiceData.status,
                total: total,
                subtotal: calculateSubtotal(),
                amountPaid: amountPaid,
                depositAmount: invoiceData.status === 'partially_paid' ? invoiceData.depositAmount : 0,
                paymentHistory: paymentHistory,
                discount: {
                    type: invoiceData.discountType,
                    value: invoiceData.discountValue,
                    amount: calculateDiscountAmount()
                },
                currency: 'THB',
                createdAt: new Date().toISOString(),
                dueDate: new Date(invoiceData.dueDate).toISOString(),
                termsNotes: invoiceData.termsNotes,
                assignedTo: invoiceData.assignedTo === 'unassigned' ? null : invoiceData.assignedTo,
                paymentMethod: invoiceData.paymentMethod === 'none' ? null : invoiceData.paymentMethod,
                contactDetails: {
                    id: selectedContact.id,
                    name: `${selectedContact.firstName || ''} ${selectedContact.lastName || ''}`.trim(),
                    email: selectedContact.email || '',
                    phoneNo: selectedContact.phone || ''
                },
                invoiceItems: invoiceData.items.map(item => ({
                    name: item.name || 'Product',
                    description: item.description || '',
                    qty: Number(item.qty) || 1,
                    amount: Number(item.amount) || 0
                })),
                source: 'local_creation',
                // For backward compatibility, save first slip URL to top level if it exists
                slipUrl: slipUrls.length > 0 ? slipUrls[0] : null 
            };

            const invoiceRef = doc(firestore, 'branches', branch.id, 'ghl_invoices', finalId);
            await setDoc(invoiceRef, invoiceToSave);
            
            const whoOpenRef = doc(firestore, 'branches', branch.id, 'who_open_invoices', finalId);
            await setDoc(whoOpenRef, invoiceToSave);

            toast({ title: 'Invoice Created Successfully', description: `Invoice ${invoiceData.invoiceNumber} has been saved.` });
            onOpenChange(false);
            if (onSuccess) onSuccess();
        } catch (error: any) {
            console.error("Invoice Creation Error:", error);
            toast({ variant: 'destructive', title: 'Creation Failed', description: error.message });
        } finally {
            setIsCreating(false);
        }
    };

    const formatCurrencyDetailed = (amount: number) => new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 2 }).format(amount);

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl h-[95vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left">
                <DialogHeader className="p-8 border-b bg-slate-50/50 flex flex-row justify-between items-center text-left">
                    <div className="text-left">
                        <DialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900">Create New Invoice</DialogTitle>
                        <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left">Generated internally and synced to Who Open Invoices</DialogDescription>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full h-10 w-10 text-slate-400 hover:bg-slate-100">
                        <X size={24} />
                    </Button>
                </DialogHeader>

                <ScrollArea className="flex-1">
                    <div className="p-8 space-y-10 text-left">
                        {/* Customer & Business Info */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                            <div className="space-y-4 text-left">
                                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Business Information</h3>
                                <div className="space-y-1 text-left">
                                    <p className="font-bold text-slate-800">{branch?.name || 'Space Gym'}</p>
                                    <p className="text-xs text-slate-500">{branch?.address || 'Head Office'}</p>
                                </div>
                            </div>
                            <div className="space-y-4 text-left">
                                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Customer Information</h3>
                                <div className="space-y-3 relative text-left">
                                    <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Select Customer</Label>
                                    <div className="relative text-left">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input placeholder="Search by name, phone, email..." className="pl-10 rounded-xl border-slate-200 h-11" value={contactSearch} onChange={(e) => setContactSearch(e.target.value)} />
                                    </div>
                                    
                                    {contactSearch && matchingContacts.length > 0 && (
                                        <div className="absolute top-full left-0 right-0 z-50 mt-2 bg-white border rounded-2xl shadow-2xl max-h-64 overflow-y-auto animate-in fade-in slide-in-from-top-2 text-left">
                                            {matchingContacts.map(c => (
                                                <div key={`contact-search-${c.id}`} onClick={() => { setSelectedContact(c); setContactSearch(''); }} className="p-3 hover:bg-slate-50 cursor-pointer border-b last:border-none flex justify-between items-center transition-colors text-left">
                                                    <div className="flex flex-col text-left text-slate-900">
                                                        <span className="text-sm font-bold text-slate-800">{`${c.firstName || ''} ${c.lastName || ''}`.trim()}</span>
                                                        <span className="text-[10px] text-slate-400 font-mono">ID: {c.id}</span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {selectedContact && (
                                        <div className="mt-3 p-4 bg-blue-50 border border-blue-100 rounded-2xl flex justify-between items-center animate-in zoom-in-95 text-left text-slate-900">
                                            <div className="flex items-center gap-4 text-left text-slate-900">
                                                <Avatar className="h-10 w-10 border-2 border-white shadow-sm"><AvatarFallback className="bg-blue-600 text-white font-bold text-xs">{selectedContact.firstName?.charAt(0) || 'U'}</AvatarFallback></Avatar>
                                                <div className="text-left text-slate-900">
                                                    <p className="text-sm font-bold text-blue-900 leading-tight">{`${selectedContact.firstName || ''} ${selectedContact.lastName || ''}`.trim()}</p>
                                                    <p className="text-[9px] font-mono text-blue-400 mt-1 uppercase">Contact ID: {selectedContact.id}</p>
                                                </div>
                                            </div>
                                            <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-400 hover:text-rose-500 hover:bg-white rounded-full" onClick={() => setSelectedContact(null)}><X size={16} /></Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Invoice Settings */}
                        <div className="space-y-4 text-left">
                            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Invoice Settings</h3>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left text-slate-900">
                                <div className="space-y-2 text-left"><Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Invoice Number</Label><Input value={invoiceData.invoiceNumber} onChange={(e) => setInvoiceData(prev => ({...prev, invoiceNumber: e.target.value}))} className="rounded-xl border-slate-200 h-11 font-bold text-slate-700" /></div>
                                <div className="space-y-2 text-left"><Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Assigned To (ผู้เปิดบิล)</Label><Select value={invoiceData.assignedTo} onValueChange={(val) => setInvoiceData(prev => ({...prev, assignedTo: val}))}><SelectTrigger className="h-11 rounded-xl border-slate-200 text-slate-900"><div className="flex items-center gap-2"><Briefcase size={14} className="text-slate-400" /><SelectValue placeholder="เลือกพนักงาน..." /></div></SelectTrigger><SelectContent><SelectItem value="unassigned">Unassigned</SelectItem>{(ghlUsers || []).map(u => (<SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>))}</SelectContent></Select></div>
                                <div className="space-y-2 text-left"><Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Status</Label><Select value={invoiceData.status} onValueChange={(val) => setInvoiceData(prev => ({...prev, status: val}))}><SelectTrigger className="h-11 rounded-xl border-slate-200 text-slate-900"><SelectValue placeholder="Select Status" /></SelectTrigger><SelectContent><SelectItem value="draft">Draft</SelectItem><SelectItem value="sent">Sent</SelectItem><SelectItem value="paid">Paid</SelectItem><SelectItem value="partially_paid">Partially Paid</SelectItem><SelectItem value="overdue">Overdue</SelectItem><SelectItem value="void">Void</SelectItem></SelectContent></Select></div>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left text-slate-900">
                                <div className="space-y-2 text-left"><Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Issue Date</Label><Input type="date" value={invoiceData.issueDate} onChange={(e) => setInvoiceData(prev => ({...prev, issueDate: e.target.value}))} className="rounded-xl border-slate-200 h-11" /></div>
                                <div className="space-y-2 text-left text-slate-900"><Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Due Date</Label><Input type="date" value={invoiceData.dueDate} onChange={(e) => setInvoiceData(prev => ({...prev, dueDate: e.target.value}))} className="rounded-xl border-slate-200 h-11" /></div>
                                {(invoiceData.status === 'paid' || invoiceData.status === 'partially_paid') && (
                                    <div className="space-y-2 text-left animate-in fade-in slide-in-from-top-1"><Label className="text-[10px] font-bold uppercase text-emerald-600 ml-1">Payment Method</Label><Select value={invoiceData.paymentMethod} onValueChange={(val) => setInvoiceData(prev => ({...prev, paymentMethod: val}))}><SelectTrigger className="h-11 rounded-xl border-emerald-200 bg-emerald-50/30 text-slate-900"><div className="flex items-center gap-2"><Wallet size={14} className="text-emerald-500" /><SelectValue placeholder="เลือกวิธีชำระ..." /></div></SelectTrigger><SelectContent className="max-w-[350px]"><SelectItem value="none" className="italic">- ไม่ระบุ -</SelectItem>{PAYMENT_METHODS.map(method => (<SelectItem key={method.value} value={method.value} className="text-xs">{method.label}</SelectItem>))}</SelectContent></Select></div>
                                )}
                            </div>
                             {(invoiceData.status === 'paid' || invoiceData.status === 'partially_paid') && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left text-slate-900 animate-in fade-in slide-in-from-top-1">
                                    {invoiceData.status === 'partially_paid' && (
                                        <div className="space-y-2 text-left"><Label className="text-[10px] font-bold uppercase text-amber-600 ml-1">ยอดมัดจำ (Deposit)</Label><div className="relative"><Coins className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-amber-500" /><Input type="number" value={invoiceData.depositAmount || ''} onChange={(e) => setInvoiceData(prev => ({...prev, depositAmount: Number(e.target.value)}))} className="pl-9 rounded-xl border-amber-200 bg-amber-50/30 h-11 text-slate-900 font-mono font-bold" placeholder="0.00"/></div></div>
                                    )}
                                    <div className="space-y-2 text-left"><Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">แนบสลิป (Optional)</Label>
                                        <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" multiple />
                                        <div className="space-y-2">
                                            {slipFiles.map((file, index) => (
                                                <div key={index} className="h-11 rounded-xl border border-emerald-200 bg-emerald-50 flex items-center justify-between px-3">
                                                    <div className="flex items-center gap-2 text-emerald-800">
                                                        <Paperclip size={16} />
                                                        <span className="text-xs font-bold truncate max-w-[200px]">{file.name}</span>
                                                    </div>
                                                    <Button variant="ghost" size="icon" onClick={() => handleRemoveSlipFile(index)} className="h-7 w-7 text-emerald-600 hover:bg-emerald-100 rounded-full"><X size={14}/></Button>
                                                </div>
                                            ))}
                                            <Button variant="outline" onClick={() => fileInputRef.current?.click()} className="w-full h-11 rounded-xl border-dashed border-2 border-slate-300 text-slate-500 font-bold flex items-center justify-center gap-2 hover:bg-slate-50 transition-all">
                                                <Upload size={16} /> Attach More Slips
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Line Items */}
                        <div className="space-y-4 text-left">
                           <div className="flex items-center justify-between border-b pb-2"><h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Add Products</h3><Button variant="ghost" size="sm" onClick={handleAddLineItem} className="h-8 text-primary font-black uppercase text-[10px] tracking-tight gap-1.5 hover:bg-primary/5 rounded-full"><PlusCircle size={16} /> Add Item</Button></div>
                           <div className="overflow-x-auto text-slate-900"><Table><TableHeader className="bg-slate-50/50"><TableRow className="text-[9px] font-black uppercase tracking-widest text-slate-400 border-none"><TableHead className="py-3">Product Selection</TableHead><TableHead className="py-3">Description</TableHead><TableHead className="py-3 text-center w-[120px]">Price</TableHead><TableHead className="py-3 text-center w-[80px]">Qty</TableHead><TableHead className="py-3 text-right w-[150px]">Subtotal</TableHead><TableHead className="py-3 w-[50px]"></TableHead></TableRow></TableHeader><TableBody>{invoiceData.items.map((item, idx) => (<TableRow key={`invoice-item-${idx}`} className="border-b last:border-none group text-slate-900"><TableCell className="py-4"><Select value={item.id} onValueChange={(val) => handleItemChange(idx, 'id', val)}><SelectTrigger className="border-slate-200 bg-slate-50 rounded-xl text-sm h-11 w-full max-w-[240px] text-slate-900"><SelectValue placeholder={isLoadingProducts ? "Loading Catalog..." : "Select Product"} /></SelectTrigger><SelectContent className="text-slate-900"><SelectItem value="none" key={`prod-none-${idx}`}>- Manual Input -</SelectItem>{(localProducts || []).map((p, pIdx) => (<SelectItem key={`prod-${p.id}-${pIdx}`} value={p.id}>{p.name}</SelectItem>))}</SelectContent></Select></TableCell><TableCell className="py-4"><Input placeholder="Item description" value={item.description || ''} onChange={(e) => handleItemChange(idx, 'description', e.target.value)} className="border-slate-200 bg-white rounded-xl text-sm h-11" /></TableCell><TableCell className="py-4"><Input type="number" value={item.amount} onChange={(e) => handleItemChange(idx, 'amount', Number(e.target.value))} className="border-slate-200 bg-white rounded-xl text-sm text-center h-11 font-mono" /></TableCell><TableCell className="py-4"><Input type="number" value={item.qty} onChange={(e) => handleItemChange(idx, 'qty', Number(e.target.value))} className="border-slate-200 bg-white rounded-xl text-sm text-center h-11 font-mono" /></TableCell><TableCell className="py-4 text-right font-black text-slate-800 tabular-nums">{formatCurrencyDetailed(item.qty * item.amount)}</TableCell><TableCell className="py-4 text-center"><Button variant="ghost" size="icon" disabled={invoiceData.items.length === 1} onClick={() => handleRemoveLineItem(idx)} className="text-slate-300 hover:text-rose-500 rounded-full h-9 w-9 opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 size={16} /></Button></TableCell></TableRow>))}</TableBody></Table></div>
                        </div>

                        {/* Summary & Notes */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 pt-6 border-t text-left">
                            <div className="space-y-4 text-left"><h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Terms & Notes</h3><Textarea placeholder="Add payment notes or terms..." value={invoiceData.termsNotes} onChange={(e) => setInvoiceData(prev => ({...prev, termsNotes: e.target.value}))} className="min-h-[120px] rounded-2xl bg-slate-50 border-slate-100 text-sm italic" /></div>
                            <div className="space-y-4 text-left"><h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">Summary</h3><div className="space-y-4 p-8 bg-slate-50 rounded-[2rem] border border-slate-100 shadow-inner text-slate-900 text-left"><div className="flex justify-between items-center text-sm font-bold text-slate-500 uppercase tracking-tight"><span>Subtotal</span><span className="text-slate-900 tabular-nums font-black">{formatCurrencyDetailed(calculateSubtotal())}</span></div><div className="flex items-center justify-between gap-4 pt-2"><div className="flex items-center gap-2"><Tag size={14} className="text-slate-400" /><span className="text-sm font-bold text-slate-500 uppercase tracking-tight">Discount</span></div><div className="flex items-center gap-2"><Input type="number" value={invoiceData.discountValue || ''} onChange={(e) => setInvoiceData(prev => ({...prev, discountValue: Number(e.target.value)}))} className="w-24 h-8 text-right font-mono text-sm border-slate-200" placeholder="0.00"/><Select value={invoiceData.discountType} onValueChange={(val: 'amount' | 'percentage') => setInvoiceData(prev => ({...prev, discountType: val}))}><SelectTrigger className="w-[80px] h-8 text-xs border-slate-200"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="amount">THB</SelectItem><SelectItem value="percentage">%</SelectItem></SelectContent></Select></div></div>{calculateDiscountAmount() > 0 && (<div className="flex justify-between items-center text-xs font-bold text-rose-500 uppercase tracking-tight animate-in fade-in"><span>Discount Applied</span><span className="tabular-nums">- {formatCurrencyDetailed(calculateDiscountAmount())}</span></div>)}{invoiceData.status === 'partially_paid' && invoiceData.depositAmount > 0 && (<div className="flex justify-between items-center text-xs font-bold text-amber-500 uppercase tracking-tight animate-in fade-in border-t border-slate-200/50 pt-2"><span>Deposit Paid</span><span className="tabular-nums">{formatCurrencyDetailed(invoiceData.depositAmount)}</span></div>)}{invoiceData.status === 'partially_paid' && invoiceData.depositAmount > 0 && (<div className="flex justify-between items-center text-xs font-bold text-slate-400 uppercase tracking-tight"><span>Balance Due</span><span className="tabular-nums">{formatCurrencyDetailed(Math.max(0, calculateTotal() - invoiceData.depositAmount))}</span></div>)}<Separator className="bg-slate-200/50" /><div className="flex justify-between items-center"><span className="text-sm font-black text-gray-900 uppercase tracking-widest">Total Amount</span><span className="text-3xl font-black text-primary tabular-nums tracking-tighter">{formatCurrencyDetailed(calculateTotal())}</span></div></div></div>
                        </div>
                    </div>
                </ScrollArea>

                <DialogFooter className="p-8 bg-slate-50 border-t flex justify-end gap-3 shrink-0 text-slate-900 text-left">
                    <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isCreating} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-12 px-8 text-slate-900">Cancel</Button>
                    <Button onClick={handleCreateInvoice} disabled={isCreating} className="rounded-xl bg-primary text-white h-12 px-10 shadow-lg shadow-primary/20 hover:bg-primary/90 font-black uppercase text-[10px] tracking-widest border-none">
                        {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Create & Sync
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
