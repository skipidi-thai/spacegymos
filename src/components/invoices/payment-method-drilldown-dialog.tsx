'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
    X,
    Loader2,
    CheckCircle2,
    FileText,
    Search,
    Info,
    Calendar as CalendarIcon,
    Edit2,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    Download,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Filter,
    History,
    CreditCard,
    Plus,
    Paperclip,
    Upload,
    Save,
    Image as ImageIcon,
    Trash2,
    Maximize2
} from 'lucide-react';
import { format } from "date-fns";
import { th } from 'date-fns/locale';
import { doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { getStorage, ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from '@/lib/utils';
import { VisualInvoiceDialog } from './visual-invoice-dialog';
import { AddPaymentDialog } from './add-payment-dialog';
import type { Branch } from '@/lib/types';
import Image from 'next/image';

const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAYS_TH_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

const formatDateForInput = (date: Date | null | undefined) => {
  if (!date) return '';
  return `${date.getDate()} ${MONTHS_TH[date.getMonth()]} ${date.getFullYear() + 543}`;
};

const ConfirmBankMatchDialog = ({ isOpen, onOpenChange, invoice, onConfirm, isUpdating }) => {
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const [currentMonth, setCurrentMonth] = useState(new Date());
    const calendarRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (isOpen) {
            setSelectedDate(new Date());
            setCurrentMonth(new Date());
        }
    }, [invoice, isOpen]);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (calendarRef.current && !calendarRef.current.contains(event.target as Node)) {
                setIsCalendarOpen(false);
            }
        }
        if (isOpen && isCalendarOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [isOpen, isCalendarOpen]);

    const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
    const getFirstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

    const renderCalendar = () => {
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth();
        const daysInMonth = getDaysInMonth(year, month);
        const firstDay = getFirstDayOfMonth(year, month);
        const days = [];

        for (let i = 0; i < firstDay; i++) {
            days.push(<div key={`empty-${i}`} className="h-8 w-8"></div>);
        }

        for (let i = 1; i <= daysInMonth; i++) {
            const date = new Date(year, month, i);
            const isSelected = selectedDate && date.toDateString() === selectedDate.toDateString();
            days.push(
                <button
                    key={`day-${i}`}
                    onClick={() => {
                        setSelectedDate(date);
                        setIsCalendarOpen(false);
                    }}
                    className={cn(
                        `h-8 w-8 rounded-full flex items-center justify-center text-sm transition-colors`,
                        isSelected
                            ? 'bg-[#2BB1E4] text-white font-bold shadow-md'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    )}
                >
                    {i}
                </button>
            );
        }
        return days;
    };
    
    const handlePrevMonth = (e: React.MouseEvent) => {
        e.stopPropagation();
        setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
    };

    const handleNextMonth = (e: React.MouseEvent) => {
        e.stopPropagation();
        setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[460px] p-7 rounded-[16px] z-[1000]">
                <DialogHeader className="p-0 text-left">
                    <DialogTitle className="text-[#0B1A2D] text-[18px] font-extrabold tracking-wide uppercase mt-1">
                        Confirm Bank Match
                    </DialogTitle>
                    <DialogDescription className="text-slate-500 text-[15px] mt-3 leading-relaxed pr-4 text-left">
                        Select the date the payment arrived in the bank account for{' '}
                        <span className="font-bold text-[#0B1A2D]">Invoice #{invoice?.invoiceNumber}</span>.
                    </DialogDescription>
                </DialogHeader>

                <div className="mt-6 relative" ref={calendarRef}>
                    <div
                        onClick={() => setIsCalendarOpen(!isCalendarOpen)}
                        className={cn(
                            `flex items-center gap-3 border rounded-xl p-3.5 transition-all cursor-pointer group`,
                            isCalendarOpen ? 'border-[#2BB1E4] ring-1 ring-[#2BB1E4]' : 'border-slate-200 hover:border-[#2BB1E4]'
                        )}
                    >
                        <CalendarIcon
                            size={20}
                            className={cn('transition-colors', isCalendarOpen ? 'text-[#2BB1E4]' : 'text-slate-400 group-hover:text-[#2BB1E4]')}
                        />
                        <span className={`text-[15px] font-medium ${selectedDate ? 'text-slate-700' : 'text-slate-400'}`}>
                            {selectedDate ? formatDateForInput(selectedDate) : "Select Date"}
                        </span>
                    </div>

                    {isCalendarOpen && (
                        <div className="absolute top-full left-0 mt-2 w-full bg-white border border-slate-100 rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.15)] p-4 z-[1100] animate-in slide-in-from-top-2 fade-in duration-200">
                            <div className="flex items-center justify-between mb-4 px-1 text-left">
                                <button onClick={handlePrevMonth} className="p-1 hover:bg-slate-100 rounded-full text-slate-600 transition-colors">
                                    <ChevronLeft size={18} />
                                </button>
                                <span className="font-bold text-slate-800 text-[15px]">
                                    {MONTHS_TH[currentMonth.getMonth()]} {currentMonth.getFullYear() + 543}
                                </span>
                                <button onClick={handleNextMonth} className="p-1 hover:bg-slate-100 rounded-full text-slate-600 transition-colors">
                                    <ChevronRight size={18} />
                                </button>
                            </div>
                            <div className="grid grid-cols-7 gap-1 mb-2">
                                {DAYS_TH_SHORT.map(day => (
                                    <div key={day} className="text-center text-xs font-semibold text-slate-400 py-1">
                                        {day}
                                    </div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-y-2 gap-x-1 justify-items-center">
                                {renderCalendar()}
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="flex items-center justify-end gap-3 mt-8 pt-2 sm:justify-end">
                    <button
                        onClick={() => onOpenChange(false)}
                        className="px-6 py-2.5 bg-slate-100 text-slate-500 text-[13px] font-bold rounded-xl hover:bg-slate-200 hover:text-slate-700 transition-colors tracking-wide"
                    >
                        CANCEL
                    </button>
                    <button
                        onClick={() => onConfirm(invoice, selectedDate)}
                        disabled={isUpdating}
                        className="px-6 py-2.5 bg-[#2BB1E4] text-white text-[13px] font-bold rounded-xl shadow-[0_4px_14px_rgba(43,177,228,0.35)] hover:bg-[#1E99C9] hover:shadow-[0_4px_16px_rgba(43,177,228,0.5)] transition-all tracking-wide flex items-center justify-center"
                    >
                        {isUpdating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} 
                        CONFIRM MATCH
                    </button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

interface PaymentMethodDrilldownDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    invoices: any[];
    branchName?: string;
    branch?: Branch | null;
    onUpdate?: () => void;
}

type SortConfig = {
    key: string;
    direction: 'asc' | 'desc' | null;
};

export function PaymentMethodDrilldownDialog({
    isOpen,
    onOpenChange,
    title,
    invoices,
    branchName,
    branch,
    onUpdate
}: PaymentMethodDrilldownDialogProps) {
    const firestore = useFirestore();
    const storage = getStorage();
    const { toast } = useToast();

    const [internalInvoices, setInternalInvoices] = useState<any[]>([]);
    
    const [searchTerm, setSearchTerm] = useState('');
    const [matchFilter, setMatchFilter] = useState('all');
    const [paymentFilter, setPaymentFilter] = useState('all');
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);
    const [isVisualOpen, setIsVisualOpen] = useState(false);
    const [isAddPaymentOpen, setIsAddPaymentOpen] = useState(false);
    
    // Add Slip Only States
    const [isAddSlipOpen, setIsAddSlipOpen] = useState(false);
    const [addSlipInvoice, setAddSlipInvoice] = useState<any | null>(null);
    const [slipFiles, setSlipFiles] = useState<File[]>([]);
    const [isUploadingSlip, setIsUploadingSlip] = useState(false);
    const slipFileInputRef = useRef<HTMLInputElement>(null);
    
    // Manage/View Slips States
    const [manageSlipsInvoice, setManageSlipsInvoice] = useState<any | null>(null);
    const [viewingSlipUrl, setViewingSlipUrl] = useState<string | null>(null);
    const [isDeletingSlip, setIsDeletingSlip] = useState<string | null>(null);

    const [isNoteEditorOpen, setNoteEditorOpen] = useState(false);
    const [noteEditingInvoice, setNoteEditingInvoice] = useState<any | null>(null);
    const [currentNote, setCurrentNote] = useState('');

    const [isConfirmMatchOpen, setConfirmMatchOpen] = useState(false);
    const [matchingInvoice, setMatchingInvoice] = useState<any | null>(null);

    const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'createdAt', direction: 'desc' });
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 10;

    useEffect(() => {
        if (isOpen) {
            const snapshot = JSON.parse(JSON.stringify(invoices));
            setInternalInvoices(snapshot);
            setSearchTerm('');
            setMatchFilter('all');
            setPaymentFilter('all');
            setCurrentPage(1);
            setUpdatingId(null);
        }
    }, [isOpen, invoices]);

    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat('th-TH', {
            style: 'currency',
            currency: 'THB',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(amount);
    };

    const handleSort = (key: string) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
        setCurrentPage(1);
    };

    const SortIcon = ({ columnKey }: { columnKey: string }) => {
        if (sortConfig.key !== columnKey) return <ArrowUpDown className="ml-1 h-3 w-3 opacity-30" />;
        return sortConfig.direction === 'asc' ? <ArrowUp className="ml-1 h-3 w-3" /> : <ArrowDown className="ml-1 h-3 w-3" />;
    };

    const handleToggleReconciled = async (invoice: any, date: Date | undefined) => {
        if (!firestore || !invoice.branchId || !invoice.id) return;

        const compositeId = `${invoice.branchId}_${invoice.id}`;
        setUpdatingId(compositeId);
        
        try {
            const isMatching = !invoice.isBankReconciled;
            const newBankReconciledAt = isMatching ? (date?.toISOString() || new Date().toISOString()) : null;
            
            const invoiceRef = doc(firestore, 'branches', invoice.branchId, 'ghl_invoices', invoice.id);

            await updateDoc(invoiceRef, {
                isBankReconciled: isMatching,
                bankReconciledAt: newBankReconciledAt
            });

            setInternalInvoices(currentInvoices =>
                currentInvoices.map(inv =>
                    (inv.id === invoice.id && inv.branchId === invoice.branchId)
                        ? { ...inv, isBankReconciled: isMatching, bankReconciledAt: newBankReconciledAt }
                        : inv
                )
            );
            
            setConfirmMatchOpen(false);
            toast({
                title: isMatching ? "Matched!" : "Unmatched",
                description: `Invoice ${invoice.invoiceNumber} updated.`,
            });
            if (onUpdate) onUpdate();
        } catch (error: any) {
            console.error("Update error:", error);
            toast({ variant: "destructive", title: "Update Failed", description: error.message });
        } finally {
            setUpdatingId(null);
        }
    };

    const handleUpdateInternalNote = async (invoice: any, note: string) => {
        if (!firestore || !invoice.branchId || !invoice.id) return;
        
        const compositeId = `${invoice.branchId}_${invoice.id}`;
        setUpdatingId(compositeId);
        
        try {
            const invoiceRef = doc(firestore, 'branches', invoice.branchId, 'ghl_invoices', invoice.id);
            await updateDoc(invoiceRef, { internalNote: note });

            setInternalInvoices(currentInvoices =>
                currentInvoices.map(inv => 
                    (inv.id === invoice.id && inv.branchId === invoice.branchId) 
                        ? { ...inv, internalNote: note } 
                        : inv
                )
            );

            toast({ title: "Note Saved" });
            if (onUpdate) onUpdate();
        } catch (error: any) {
            toast({ variant: "destructive", title: "Failed to save note", description: error.message });
        } finally {
            setUpdatingId(null);
            setNoteEditorOpen(false);
        }
    };

    const filteredInvoices = useMemo(() => {
        let result = internalInvoices.filter(inv => {
            const term = searchTerm.toLowerCase();
            const matchesSearch = (
                (inv.invoiceNumber || '').toLowerCase().includes(term) ||
                (inv.contactDetails?.name || '').toLowerCase().includes(term) ||
                (inv.termsNotes || '').toLowerCase().includes(term) ||
                (inv.internalNote || '').toLowerCase().includes(term)
            );

            const matchesMatchStatus = matchFilter === 'all' ||
                (matchFilter === 'matched' && inv.isBankReconciled) ||
                (matchFilter === 'unmatched' && !inv.isBankReconciled);

            const status = inv.status?.toLowerCase();
            const matchesPaymentStatus = paymentFilter === 'all' ||
                (paymentFilter === 'paid' && status === 'paid') ||
                (paymentFilter === 'partially_paid' && status === 'partially_paid') ||
                (paymentFilter === 'unpaid' && (status === 'sent' || status === 'overdue'));

            return matchesSearch && matchesMatchStatus && matchesPaymentStatus;
        });

        if (sortConfig.key && sortConfig.direction) {
            result.sort((a, b) => {
                let aValue: any;
                let bValue: any;

                if (sortConfig.key === 'bankReconciledAt') {
                    aValue = a.bankReconciledAt ? new Date(a.bankReconciledAt).getTime() : 0;
                    bValue = b.bankReconciledAt ? new Date(b.bankReconciledAt).getTime() : 0;
                } else if (sortConfig.key === 'createdAt') {
                    aValue = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                    bValue = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                } else if (sortConfig.key === 'customer') {
                    aValue = a.contactDetails?.name || '';
                    bValue = b.contactDetails?.name || '';
                } else if (sortConfig.key === 'amount') {
                    aValue = parseFloat(a.total) || 0;
                    bValue = parseFloat(b.total) || 0;
                } else {
                    aValue = a[sortConfig.key] || '';
                    bValue = b[sortConfig.key] || '';
                }

                if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
                if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        }

        return result;
    }, [internalInvoices, searchTerm, matchFilter, paymentFilter, sortConfig]);

    const paginatedInvoices = filteredInvoices.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const totalPages = Math.ceil(filteredInvoices.length / itemsPerPage);

    const getDisplayPaymentDate = (inv: any) => {
        const dateStr = inv.bankReconciledAt;
        if (!dateStr) return '-';
        try {
            const date = new Date(dateStr);
            const year = date.getFullYear() + 543;
            return `${date.getDate()} ${MONTHS_TH[date.getMonth()]} ${year}`;
        } catch (e) {
            return '-';
        }
    };
    
    const getDisplayInvoiceDate = (inv: any) => {
        const dateStr = inv.createdAt;
        if (!dateStr) return '-';
        try {
            const date = new Date(dateStr);
            const year = date.getFullYear() + 543;
            return `${date.getDate()} ${MONTHS_TH[date.getMonth()]} ${year.toString().slice(-2)}`;
        } catch (e) {
            return '-';
        }
    };

    const handleExportCSV = () => {
        const headers = ["Match", "Payment Date", "Invoice #", "Customer", "Invoice Date", "Payment Notes", "Amount", "Internal Note"];
        const rows = filteredInvoices.map(inv => {
            const matchStatus = inv.isBankReconciled ? "Matched" : "Pending";
            const paymentDate = getDisplayPaymentDate(inv);
            const invoiceNo = inv.invoiceNumber || "";
            const customer = inv.contactDetails?.name || "";
            const invoiceDate = inv.createdAt ? format(new Date(inv.createdAt), 'dd MMM yyyy', { locale: th }) : "-";
            const notes = (inv.termsNotes || '').replace(/<[^>]*>?/gm, '').replace(/"/g, '""');
            const amount = inv.total || 0;
            const internalNote = (inv.internalNote || '').replace(/"/g, '""');

            return [matchStatus, paymentDate, invoiceNo, `"${customer}"`, invoiceDate, `"${notes}"`, amount, `"${internalNote}"`].join(",");
        });

        const csvContent = "\uFEFF" + headers.join(",") + "\n" + rows.join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `drilldown_${title.replace(/\s/g, '_')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    // Add Slip Only Functions
    const handleSlipFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setSlipFiles(prev => [...prev, ...newFiles]); // Fixed: Use cumulative list
        }
    };

    const handleUploadSlipsOnly = async () => {
        if (!firestore || !addSlipInvoice || slipFiles.length === 0) return;
        
        setIsUploadingSlip(true);
        try {
            const uploadPromises = slipFiles.map(file => {
                const filePath = `branches/${addSlipInvoice.branchId}/invoices/${addSlipInvoice.id}/slips/${Date.now()}_${file.name}`;
                const fileRef = storageRef(storage, filePath);
                return uploadBytesResumable(fileRef, file).then(task => getDownloadURL(task.ref));
            });

            const newUrls = await Promise.all(uploadPromises);
            const invoiceRef = doc(firestore, 'branches', addSlipInvoice.branchId, 'ghl_invoices', addSlipInvoice.id);
            const whoOpenRef = doc(firestore, 'branches', addSlipInvoice.branchId, 'who_open_invoices', addSlipInvoice.id);

            await updateDoc(invoiceRef, {
                slipUrls: arrayUnion(...newUrls),
                updatedAt: new Date().toISOString()
            });

            try {
                await updateDoc(whoOpenRef, { slipUrls: arrayUnion(...newUrls), updatedAt: new Date().toISOString() });
            } catch (e) {}

            // Update LOCAL state
            setInternalInvoices(current => current.map(inv => 
                inv.id === addSlipInvoice.id ? { ...inv, slipUrls: [...(inv.slipUrls || []), ...newUrls] } : inv
            ));

            toast({ title: "Slips Added", description: `Successfully attached ${newUrls.length} slips.` });
            setIsAddSlipOpen(false);
            setSlipFiles([]);
            if (onUpdate) onUpdate();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Upload Failed", description: error.message });
        } finally {
            setIsUploadingSlip(false);
        }
    };

    const handleDeleteSlip = async (url: string) => {
        if (!manageSlipsInvoice || !confirm("Are you sure you want to remove this slip?")) return;

        setIsDeletingSlip(url);
        try {
            const invoiceRef = doc(firestore, 'branches', manageSlipsInvoice.branchId, 'ghl_invoices', manageSlipsInvoice.id);
            const whoOpenRef = doc(firestore, 'branches', manageSlipsInvoice.branchId, 'who_open_invoices', manageSlipsInvoice.id);

            await updateDoc(invoiceRef, {
                slipUrls: arrayRemove(url),
                updatedAt: new Date().toISOString()
            });

            try {
                await updateDoc(whoOpenRef, { slipUrls: arrayRemove(url), updatedAt: new Date().toISOString() });
            } catch (e) {}

            // Update LOCAL state
            const updatedSlips = (manageSlipsInvoice.slipUrls || []).filter((s: string) => s !== url);
            setManageSlipsInvoice({ ...manageSlipsInvoice, slipUrls: updatedSlips });
            setInternalInvoices(current => current.map(inv => 
                inv.id === manageSlipsInvoice.id ? { ...inv, slipUrls: updatedSlips } : inv
            ));

            toast({ title: "Slip Removed" });
            if (onUpdate) onUpdate();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Remove Failed", description: error.message });
        } finally {
            setIsDeletingSlip(null);
        }
    };

    return (
        <>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-[95vw] w-[1400px] h-[90vh] flex flex-col p-0 rounded-2xl border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left z-[100]">
                    <DialogHeader className="p-6 border-b flex flex-row items-center justify-between shrink-0 text-left">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-blue-100 rounded-lg text-blue-600"><FileText size={20} /></div>
                            <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900">{title}</DialogTitle>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="relative w-80"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" /><Input placeholder="Search..." value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} className="pl-9 h-11 rounded-xl border-slate-200 bg-white" /></div>
                            <Select value={matchFilter} onValueChange={(value) => { setMatchFilter(value); setCurrentPage(1); }}>
                                <SelectTrigger className="w-[180px] h-11 rounded-xl text-slate-900 font-bold border-slate-200"><div className="flex items-center gap-2"><Filter size={16} className="text-slate-400" /><SelectValue placeholder="Match Status" /></div></SelectTrigger>
                                <SelectContent className="z-[200]"><SelectItem value="all" className="font-medium">All Match Status</SelectItem><SelectItem value="matched" className="font-medium text-emerald-600">Matched</SelectItem><SelectItem value="unmatched" className="font-medium text-amber-600">Unmatched</SelectItem></SelectContent>
                            </Select>
                            <Select value={paymentFilter} onValueChange={(value) => { setPaymentFilter(value); setCurrentPage(1); }}>
                                <SelectTrigger className="w-[180px] h-11 rounded-xl text-slate-900 font-bold border-slate-200"><div className="flex items-center gap-2"><Filter size={16} className="text-slate-400" /><SelectValue placeholder="Payment Status" /></div></SelectTrigger>
                                <SelectContent className="z-[200]"><SelectItem value="all" className="font-medium">All Payment Status</SelectItem><SelectItem value="paid" className="font-medium">Paid</SelectItem><SelectItem value="partially_paid" className="font-medium">Partially Paid</SelectItem><SelectItem value="unpaid" className="font-medium">Unpaid</SelectItem></SelectContent>
                            </Select>
                            <Button variant="outline" onClick={handleExportCSV} className="h-11 rounded-xl gap-2 font-bold text-slate-600"><Download size={18} /> Export CSV</Button>
                        </div>
                    </DialogHeader>

                    <div className="flex-1 overflow-hidden flex flex-col p-6">
                        <div className="border rounded-xl overflow-hidden bg-white shadow-sm flex-1 flex flex-col">
                            <ScrollArea className="flex-1">
                                <Table>
                                    <TableHeader className="bg-slate-50 sticky top-0 z-10 text-left"><TableRow className="text-[11px] font-black uppercase tracking-widest text-slate-400 border-none"><TableHead className="w-[80px] text-center">Match</TableHead><TableHead className="cursor-pointer hover:text-slate-900 transition-colors" onClick={() => handleSort('bankReconciledAt')}><div className="flex items-center">Payment Date <SortIcon columnKey="bankReconciledAt" /></div></TableHead><TableHead className="cursor-pointer hover:text-slate-900 transition-colors" onClick={() => handleSort('invoiceNumber')}><div className="flex items-center">Invoice # <SortIcon columnKey="invoiceNumber" /></div></TableHead><TableHead className="cursor-pointer hover:text-slate-900 transition-colors" onClick={() => handleSort('customer')}><div className="flex items-center">Customer <SortIcon columnKey="customer" /></div></TableHead><TableHead className="cursor-pointer hover:text-slate-900 transition-colors" onClick={() => handleSort('createdAt')}><div className="flex items-center">Invoice Date <SortIcon columnKey="createdAt" /></div></TableHead><TableHead className="cursor-pointer hover:text-slate-900 transition-colors" onClick={() => handleSort('termsNotes')}><div className="flex items-center">Payment Notes <SortIcon columnKey="termsNotes" /></div></TableHead><TableHead className="text-right cursor-pointer hover:text-slate-900 transition-colors" onClick={() => handleSort('amount')}><div className="flex items-center justify-end">Amount <SortIcon columnKey="amount" /></div></TableHead><TableHead className="text-left w-[200px] max-w-[200px]">Internal Note</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                                    <TableBody className="text-left">
                                        {paginatedInvoices.map((inv) => {
                                            const compositeId = `${inv.branchId}_${inv.id}`;
                                            const isFullyPaid = inv.status === 'paid';
                                            const missingSlips = inv.slipUrls || [];
                                            return (
                                            <TableRow key={compositeId} className="hover:bg-slate-50 transition-colors border-b last:border-none group">
                                                <TableCell className="text-center">{updatingId === compositeId ? (<Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-300" />) : inv.isBankReconciled ? (<button onClick={() => handleToggleReconciled(inv, undefined)} className="text-emerald-500 hover:scale-110 transition-transform"><CheckCircle2 size={20} /></button>) : (<button onClick={() => { setMatchingInvoice(inv); setConfirmMatchOpen(true); }} className="text-slate-200 hover:text-emerald-400 transition-colors"><CheckCircle2 size={20} /></button>)}</TableCell>
                                                <TableCell><div className="flex items-center gap-2 text-[13px] font-bold text-emerald-600"><CalendarIcon size={14} className={cn(getDisplayPaymentDate(inv) === '-' && "opacity-0")} />{getDisplayPaymentDate(inv)}</div></TableCell>
                                                <TableCell className="font-bold text-slate-900">{inv.invoiceNumber}</TableCell>
                                                <TableCell className="text-[13px] font-medium text-slate-600">{inv.contactDetails?.name || 'Unknown'}</TableCell>
                                                <TableCell><div className="flex items-center gap-1 text-[13px] font-medium text-slate-500">{getDisplayInvoiceDate(inv)}</div></TableCell>
                                                <TableCell className="max-w-[200px]"><div className="text-[11px] text-slate-400 italic line-clamp-1 text-left" dangerouslySetInnerHTML={{ __html: inv.termsNotes || '-' }} /></TableCell>
                                                <TableCell className="text-right font-black text-slate-900 tabular-nums">{formatCurrency(parseFloat(inv.total) || 0)}</TableCell>
                                                <TableCell className="text-left w-[200px] max-w-[200px]"><div className="flex items-center justify-between min-h-[32px] w-full"><div className="group/tooltip relative flex-1 min-w-0 pr-2"><p className="text-xs text-slate-500 italic truncate w-full cursor-help">{inv.internalNote || ""}</p>{inv.internalNote && (<div className="absolute z-50 invisible group-hover/tooltip:visible opacity-0 group-hover/tooltip:opacity-100 transition-opacity bg-slate-800 text-white text-xs rounded p-2 top-full mt-1 left-0 w-max max-w-[300px] whitespace-pre-wrap shadow-lg">{inv.internalNote}</div>)}</div><button className="h-7 w-7 opacity-0 group-hover:opacity-100 shrink-0 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-all" onClick={() => { setNoteEditingInvoice(inv); setCurrentNote(inv.internalNote || ''); setNoteEditorOpen(true);}}><Edit2 size={12} /></button></div></TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {missingSlips.length > 0 && (
                                                            <Button 
                                                                variant="ghost" 
                                                                size="icon" 
                                                                onClick={() => setManageSlipsInvoice(inv)} 
                                                                className="h-8 w-8 text-blue-500 hover:text-blue-700 hover:bg-blue-50" 
                                                                title="Manage Missing Slips"
                                                            >
                                                                <ImageIcon size={16} />
                                                            </Button>
                                                        )}
                                                        <Button variant="ghost" size="icon" onClick={() => { setAddSlipInvoice(inv); setIsAddSlipOpen(true); }} className="h-8 w-8 text-amber-600 hover:text-amber-700 hover:bg-amber-50" title="Add Missing Slips"><Paperclip size={16} /></Button>
                                                        <Button variant="ghost" size="icon" onClick={() => { setSelectedInvoice(inv); setIsAddPaymentOpen(true); }} className={cn("h-8 w-8", isFullyPaid ? "text-slate-500 hover:text-slate-800 hover:bg-slate-100" : "text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50")} title={isFullyPaid ? "View Payment History" : "Add Payment"}>{isFullyPaid ? <History size={16} /> : <CreditCard size={16} />}</Button>
                                                        <Button variant="ghost" size="icon" onClick={() => { setSelectedInvoice(inv); setIsVisualOpen(true); }} className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50" title="View Invoice"><FileText size={16} /></Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )})}
                                    </TableBody>
                                </Table>
                            </ScrollArea>
                            <div className="p-4 border-t bg-slate-50 flex items-center justify-between shrink-0"><div className="text-xs font-bold text-slate-400 uppercase tracking-widest">Showing {paginatedInvoices.length} of {filteredInvoices.length} records</div><div className="flex items-center gap-2"><Button variant="outline" size="icon" onClick={() => setCurrentPage(1)} disabled={currentPage === 1} className="h-8 w-8"><ChevronsLeft size={14} /></Button><Button variant="outline" size="icon" onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))} disabled={currentPage === 1} className="h-8 w-8"><ChevronLeft size={14} /></Button><div className="flex items-center gap-1 mx-2"><span className="text-xs font-bold text-slate-600 uppercase tracking-widest">Page</span><div className="bg-white border rounded px-3 py-1 text-xs font-bold text-slate-900">{currentPage} / {totalPages || 1}</div></div><Button variant="outline" size="icon" onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))} disabled={currentPage === totalPages || totalPages === 0} className="h-8 w-8"><ChevronRight size={14} /></Button><Button variant="outline" size="icon" onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages || totalPages === 0} className="h-8 w-8"><ChevronsRight size={14} /></Button></div></div>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            <ConfirmBankMatchDialog isOpen={isConfirmMatchOpen} onOpenChange={setConfirmMatchOpen} invoice={matchingInvoice} onConfirm={handleToggleReconciled} isUpdating={updatingId === `${matchingInvoice?.branchId}_${matchingInvoice?.id}`} />
            
            <Dialog open={isAddSlipOpen} onOpenChange={setIsAddSlipOpen}>
                <DialogContent className="max-w-md z-[200] rounded-2xl">
                    <DialogHeader className="text-left">
                        <DialogTitle className="uppercase font-black tracking-tight flex items-center gap-2"><Paperclip className="text-amber-500" /> Add Missing Slips</DialogTitle>
                        <DialogDescription className="text-left">Attach one or more payment slips for Invoice <span className="font-bold text-slate-900">#{addSlipInvoice?.invoiceNumber}</span></DialogDescription>
                    </DialogHeader>
                    <div className="py-6 space-y-4 text-left">
                        <input type="file" multiple accept="image/*" ref={slipFileInputRef} onChange={handleSlipFileChange} className="hidden" />
                        {slipFiles.length > 0 ? (
                            <div className="space-y-2">
                                {slipFiles.map((file, i) => (
                                    <div key={i} className="flex items-center justify-between p-3 bg-slate-50 border rounded-xl">
                                        <div className="flex items-center gap-2 overflow-hidden">
                                            <Paperclip size={14} className="text-slate-400 shrink-0" />
                                            <span className="text-xs font-bold truncate">{file.name}</span>
                                        </div>
                                        <Button variant="ghost" size="icon" onClick={() => setSlipFiles(prev => prev.filter((_, idx) => idx !== i))} className="h-7 w-7 text-rose-500"><X size={14}/></Button>
                                    </div>
                                ))}
                                <Button variant="outline" size="sm" onClick={() => slipFileInputRef.current?.click()} className="w-full h-10 rounded-xl border-dashed">Attach More</Button>
                            </div>
                        ) : (
                            <Button variant="outline" onClick={() => slipFileInputRef.current?.click()} className="w-full h-24 rounded-2xl border-dashed flex flex-col gap-2 text-slate-400">
                                <Upload size={24} />
                                <span className="text-xs font-bold uppercase tracking-widest">Select Slip Images</span>
                            </Button>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => { setIsAddSlipOpen(false); setSlipFiles([]); }} className="rounded-xl">Cancel</Button>
                        <Button onClick={handleUploadSlipsOnly} disabled={isUploadingSlip || slipFiles.length === 0} className="bg-amber-500 hover:bg-amber-600 text-white rounded-xl px-8 uppercase font-black text-[11px] tracking-widest">
                            {isUploadingSlip ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />} Save Slips
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Slips Dialog */}
            <Dialog open={!!manageSlipsInvoice} onOpenChange={(open) => !open && setManageSlipsInvoice(null)}>
                <DialogContent className="max-w-2xl z-[200] rounded-2xl flex flex-col p-0 overflow-hidden bg-white text-left">
                    <DialogHeader className="p-8 bg-slate-50 border-b">
                        <DialogTitle className="uppercase font-black tracking-tight flex items-center gap-2 text-slate-900"><ImageIcon className="text-blue-500" /> Manage Missing Slips</DialogTitle>
                        <DialogDescription className="text-left">Viewing and managing slips added via "Add Missing Slips" for Invoice <span className="font-bold text-slate-900">#{manageSlipsInvoice?.invoiceNumber}</span></DialogDescription>
                    </DialogHeader>
                    <ScrollArea className="max-h-[60vh]">
                        <div className="p-8 grid grid-cols-2 gap-4">
                            {(manageSlipsInvoice?.slipUrls || []).map((url: string, index: number) => (
                                <div key={index} className="group relative aspect-square rounded-xl border overflow-hidden bg-slate-100 shadow-sm border-slate-200">
                                    <Image src={url} alt={`Slip ${index + 1}`} fill className="object-cover" />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                                        <Button variant="secondary" size="icon" className="h-9 w-9 rounded-full" onClick={() => setViewingSlipUrl(url)}>
                                            <Maximize2 size={18} />
                                        </Button>
                                        <Button 
                                            variant="destructive" 
                                            size="icon" 
                                            className="h-9 w-9 rounded-full" 
                                            disabled={isDeletingSlip === url}
                                            onClick={() => handleDeleteSlip(url)}
                                        >
                                            {isDeletingSlip === url ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 size={18} />}
                                        </Button>
                                    </div>
                                    <div className="absolute bottom-2 left-2 bg-white/90 px-2 py-0.5 rounded text-[10px] font-bold text-slate-900">
                                        Slip #{index + 1}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </ScrollArea>
                    <DialogFooter className="p-6 border-t bg-slate-50">
                        <Button variant="outline" onClick={() => setManageSlipsInvoice(null)} className="rounded-xl px-8 font-bold text-slate-900">Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isNoteEditorOpen} onOpenChange={setNoteEditorOpen}><DialogContent className="sm:max-w-lg z-[200]"><DialogHeader className="text-left"><DialogTitle>Edit Internal Note</DialogTitle><DialogDescription className="text-left">For invoice <span className="font-bold">#{noteEditingInvoice?.invoiceNumber}</span></DialogDescription></DialogHeader><div className="py-4"><Textarea value={currentNote} onChange={(e) => setCurrentNote(e.target.value)} placeholder="Add an internal note..." rows={5} className="text-left" /></div><DialogFooter><Button variant="outline" onClick={() => setNoteEditorOpen(false)}>Cancel</Button><Button onClick={() => handleUpdateInternalNote(noteEditingInvoice, currentNote)} disabled={updatingId === `${noteEditingInvoice?.branchId}_${noteEditingInvoice?.id}`}>{updatingId === `${noteEditingInvoice?.branchId}_${noteEditingInvoice?.id}` && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save Note</Button></DialogFooter></DialogContent></Dialog>
            <VisualInvoiceDialog isOpen={isVisualOpen} onOpenChange={setIsVisualOpen} invoice={selectedInvoice} branchName={branchName} />
            <AddPaymentDialog isOpen={isAddPaymentOpen} onOpenChange={setIsAddPaymentOpen} invoice={selectedInvoice} branch={branch} isPaid={selectedInvoice?.status === 'paid'} onSuccess={onUpdate} />
            
            {/* Full Screen Preview */}
            <Dialog open={!!viewingSlipUrl} onOpenChange={(open) => !open && setViewingSlipUrl(null)}>
                <DialogContent className="max-w-3xl p-2 bg-background z-[300]">
                    <div className="relative aspect-square w-full">
                        {viewingSlipUrl && <Image src={viewingSlipUrl} alt="Full Slip" layout="fill" objectFit="contain" className="rounded-lg" />}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
