'use client';

import React from 'react';
import { X, Printer } from 'lucide-react';
import { format } from "date-fns";
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Image from 'next/image';
import type { GHLUser } from '@/lib/types';
import { cn } from '@/lib/utils';

interface VisualInvoiceDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    invoice: any | null;
    branchName?: string;
    branch?: any | null;
    ghlUsers?: GHLUser[] | null;
}

const formatCurrencyDetailed = (amount: number, currency: string = 'THB') => {
    if (typeof amount !== 'number') amount = 0;
    return new Intl.NumberFormat('th-TH', { 
        style: 'currency', 
        currency: currency, 
        minimumFractionDigits: 2,
        maximumFractionDigits: 2 
    }).format(amount);
};

const StatusStamp = ({ status, amount, currency }) => {
    const s = status?.toLowerCase();
    
    let config = {
        bgColor: 'bg-gray-500/10',
        borderColor: 'border-gray-500/30',
        textColor: 'text-gray-600',
        text: status,
        amount: null,
    };

    switch (s) {
        case 'paid':
            config = {
                bgColor: 'bg-green-500/10',
                borderColor: 'border-green-500/30',
                textColor: 'text-green-600',
                text: 'PAID',
                amount: amount,
            };
            break;
        case 'partially_paid':
            config = {
                bgColor: 'bg-yellow-500/10',
                borderColor: 'border-yellow-500/30',
                textColor: 'text-yellow-600',
                text: 'PARTIAL',
                amount: amount,
            };
            break;
        case 'overdue':
             config = {
                bgColor: 'bg-red-500/10',
                borderColor: 'border-red-500/30',
                textColor: 'text-red-600',
                text: 'OVERDUE',
                amount: null,
            };
            break;
        case 'sent':
            config = {
                bgColor: 'bg-blue-500/10',
                borderColor: 'border-blue-500/30',
                textColor: 'text-blue-600',
                text: 'SENT',
                amount: null,
            };
            break;
        case 'draft':
             config = {
                bgColor: 'bg-gray-500/10',
                borderColor: 'border-gray-500/30',
                textColor: 'text-gray-600',
                text: 'DRAFT',
                amount: null,
            };
            break;
        case 'void':
            config = {
                bgColor: 'bg-slate-700/10',
                borderColor: 'border-slate-700/30',
                textColor: 'text-slate-700',
                text: 'VOID',
                amount: null,
            };
            break;
        default:
            return null;
    }

    return (
        <div className="absolute -right-8 -top-8 flex items-center justify-center transform rotate-12">
            <div className={cn("p-8 flex items-center justify-center rounded-full h-32 w-32", config.bgColor, config.borderColor, "border-4 border-dashed")}>
                <div className={cn("text-center font-black text-2xl uppercase tracking-wider transform -rotate-12", config.textColor)}>
                    {config.text}
                    {config.amount > 0 && <p className="text-xs font-bold whitespace-nowrap">{formatCurrencyDetailed(config.amount, currency)}</p>}
                </div>
            </div>
        </div>
    );
};


export function VisualInvoiceDialog({
    isOpen,
    onOpenChange,
    invoice,
    branchName,
    branch,
    ghlUsers
}: VisualInvoiceDialogProps) {
    
    const businessDetails = invoice?.businessDetails;
    const fromName = businessDetails?.name || branchName || 'Space Gym Co., Ltd.';
    const fromAddress = businessDetails?.address ? 
        `${businessDetails.address.addressLine1 || ''}, ${businessDetails.address.city || ''} ${businessDetails.address.postalCode || ''}` 
        : (branch?.address || 'Bangkok, Thailand');
    const fromPhone = businessDetails?.phoneNo || branch?.phone || '';
    const logoUrl = businessDetails?.logoUrl || 'https://firebasestorage.googleapis.com/v0/b/studio-2641363005-7c210.firebasestorage.app/o/logo%2FLogo%20Space%20Gym%202026_Space%20Gym%20Indigo.png?alt=media&token=dc237892-0e16-4be6-bca2-5146b86385f5';

    const customerName = invoice?.contactDetails?.name || 'Customer';
    const customerEmail = invoice?.contactDetails?.email;

    const billedBy = ghlUsers?.find(u => u.id === invoice?.assignedTo)?.name || 'N/A';
    const paymentMethod = invoice?.paymentMethod || 'N/A';

    const handlePrint = () => {
        const printContent = document.getElementById('printable-invoice-area');
        if (printContent) {
            const printWindow = window.open('', '', 'height=800,width=800');
            if (printWindow) {
                printWindow.document.write('<html><head><title>Print Invoice</title>');
                printWindow.document.write('<script src="https://cdn.tailwindcss.com"></script>');
                printWindow.document.write('<style>@media print { body { -webkit-print-color-adjust: exact; } .no-print { display: none !important; } }</style>');
                printWindow.document.write('</head><body style="font-family: sans-serif;">');
                printWindow.document.write(printContent.innerHTML);
                printWindow.document.write('</body></html>');
                printWindow.document.close();
                
                setTimeout(() => {
                    printWindow.print();
                    printWindow.close();
                }, 500);
            }
        }
    };
    
    const subtotal = invoice?.subtotal || invoice?.invoiceItems?.reduce((acc: number, item: any) => acc + (item.qty * item.amount), 0) || 0;
    const discountAmount = invoice?.discount?.amount || 0;

    if (!invoice) return null;

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl w-[90vw] h-auto max-h-[90vh] flex flex-col p-0 rounded-2xl border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left z-[200]">
                <DialogHeader className="p-6 border-b flex flex-row items-center justify-between shrink-0">
                    <div>
                        <DialogTitle className="text-xl font-bold uppercase tracking-tight text-slate-900">Invoice Preview</DialogTitle>
                        <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">#{invoice.invoiceNumber}</DialogDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={handlePrint} className="gap-2 rounded-lg h-9">
                            <Printer size={16} /> Print
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full h-9 w-9 text-slate-500 hover:bg-slate-100">
                            <X size={20} />
                        </Button>
                    </div>
                </DialogHeader>

                <ScrollArea className="flex-1 bg-slate-50">
                    <div id="printable-invoice-area" className="p-4 sm:p-8 md:p-12">
                        <div className="max-w-3xl mx-auto bg-white p-8 sm:p-10 rounded-2xl shadow-lg border border-gray-100">
                            <div className="flex justify-between items-start">
                                <div>
                                    <Image src={logoUrl} alt="Company Logo" width={120} height={120} />
                                    <h1 className="mt-4 text-xl font-black text-gray-900">{fromName}</h1>
                                    <p className="text-xs text-gray-500 max-w-[200px]">
                                        {fromAddress}<br/>
                                        {fromPhone && `Tel: ${fromPhone}`}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <h2 className="text-3xl font-black uppercase text-gray-400 tracking-widest">Invoice</h2>
                                    <p className="text-sm font-semibold text-gray-600 mt-2">#{invoice.invoiceNumber}</p>
                                    <div className="mt-4 space-y-1 text-xs text-gray-500">
                                        <p><span className="font-bold text-gray-600">Issue Date:</span> {format(new Date(invoice.createdAt || invoice.issueDate), 'dd MMM yyyy')}</p>
                                        <p><span className="font-bold text-gray-600">Due Date:</span> {format(new Date(invoice.dueDate), 'dd MMM yyyy')}</p>
                                        <p><span className="font-bold text-gray-600">Billed by:</span> {billedBy}</p>
                                        <p><span className="font-bold text-gray-600">Payment:</span> {paymentMethod}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="mt-10 grid grid-cols-2 gap-8">
                                <div className="text-xs text-gray-500">
                                    <p className="font-bold uppercase tracking-wider text-gray-900">Bill To</p>
                                    <p className="font-bold text-sm text-gray-700 mt-2">{customerName}</p>
                                    {customerEmail && <p>{customerEmail}</p>}
                                </div>
                                <div className="relative">
                                    <StatusStamp status={invoice.status} amount={invoice.amountPaid} currency={invoice.currency} />
                                </div>
                            </div>
                            
                            <div className="mt-10">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider">
                                            <TableHead className="py-3 px-4 rounded-l-lg">Description</TableHead>
                                            <TableHead className="w-[80px] text-center py-3 px-4">Qty</TableHead>
                                            <TableHead className="w-[120px] text-right py-3 px-4">Unit Price</TableHead>
                                            <TableHead className="w-[120px] text-right py-3 px-4 rounded-r-lg">Amount</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {(invoice.invoiceItems || []).map((item: any, index: number) => (
                                            <TableRow key={index} className="border-b">
                                                <TableCell className="py-4 px-4">
                                                    <p className="font-bold text-sm text-gray-900">{item.name}</p>
                                                    <p className="text-xs text-gray-600">{item.description}</p>
                                                </TableCell>
                                                <TableCell className="py-4 px-4 text-center font-mono text-sm text-gray-600">{item.qty}</TableCell>
                                                <TableCell className="py-4 px-4 text-right font-mono text-sm text-gray-600">{formatCurrencyDetailed(item.amount, invoice.currency)}</TableCell>
                                                <TableCell className="py-4 px-4 text-right font-mono text-sm font-bold text-gray-800">{formatCurrencyDetailed(item.qty * item.amount, invoice.currency)}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>

                            <div className="mt-8 flex justify-end">
                                <div className="w-full max-w-xs space-y-2">
                                    <div className="pt-4 flex justify-between items-center text-slate-900 text-left">
                                        <span className="text-sm font-medium text-gray-500">Subtotal</span>
                                        <span className="text-sm font-semibold text-gray-700 tabular-nums tracking-tighter">
                                            {formatCurrencyDetailed(subtotal, invoice.currency)}
                                        </span>
                                    </div>

                                    {discountAmount > 0 && (
                                        <div className="pt-2 flex justify-between items-center text-slate-900 text-left">
                                            <span className="text-sm font-medium text-gray-500">Discount</span>
                                            <span className="text-sm font-semibold text-red-500 tabular-nums tracking-tighter">
                                                - {formatCurrencyDetailed(discountAmount, invoice.currency)}
                                            </span>
                                        </div>
                                    )}
                                      
                                    <div className="pt-4 border-t border-gray-200 flex justify-between items-center text-slate-900 text-left">
                                        <span className="text-lg font-bold text-gray-900">Total</span>
                                        <span className="text-2xl font-black text-gray-900 tabular-nums tracking-tighter">
                                            {formatCurrencyDetailed(invoice.total, invoice.currency)}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </ScrollArea>
            </DialogContent>
        </Dialog>
    );
}
