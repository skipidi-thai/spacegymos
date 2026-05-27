'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { 
    Loader2, 
    Search, 
    RefreshCw, 
    ChevronLeft, 
    ChevronRight, 
    ChevronsLeft, 
    ChevronsRight, 
    X, 
    Save, 
    Sparkles, 
    Building, 
    FileJson, 
    Settings, 
    FileText, 
    PlusCircle, 
    Package, 
    Edit, 
    Download, 
    CreditCard,
    History 
} from 'lucide-react';
import { format, addDays } from "date-fns"
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { useUser, useFirestore, useCollection, useMemoFirebase, useDoc } from '@/firebase';
import { doc, getDocs, writeBatch, collection, updateDoc, query, orderBy, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { summarizeInvoices, type SummarizeInvoicesInput } from '@/ai/flows/summarize-invoices';
import type { Branch, Role, UserProfile, GHLContact, GHLUser } from '@/lib/types';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from 'react-day-picker';
import { CreateInvoiceDialog } from '@/components/invoices/create-invoice-dialog';
import { EditInvoiceDialog } from '@/components/invoices/edit-invoice-dialog';
import { GHLProductListDialog } from '@/components/invoices/ghl-product-list-dialog';
import { VisualInvoiceDialog } from '@/components/invoices/visual-invoice-dialog';
import { AddPaymentDialog } from '@/components/invoices/add-payment-dialog';

interface InvoiceContact {
    id: string;
    name: string;
    email: string;
    phoneNo?: string;
    address?: {
        countryCode?: string;
    };
}

interface Invoice {
    id: string;
    invoiceNumber: string;
    contactDetails?: InvoiceContact;
    status: 'paid' | 'sent' | 'draft' | 'overdue' | 'void' | 'partially_paid';
    total: number;
    currency: string;
    createdAt: string;
    dueDate: string;
    name?: string;
    termsNotes?: string;
    meta?: any;
    assignedTo?: string;
    paymentMethod?: string;
    title?: string;
    issueDate?: string;
    amountDue?: number;
    amountPaid?: number;
    paymentHistory?: any[];
    invoiceItems?: Array<{
        qty: number;
        name: string;
        description?: string;
        amount: number;
    }>;
    businessDetails?: {
        name: string;
        phoneNo?: string;
        logoUrl?: string;
        website?: string;
        address?: {
            addressLine1?: string;
            state?: string;
            city?: string;
            postalCode?: string;
            countryCode?: string;
        };
    };
}

const getInitials = (name: string = ''): string => {
    if (!name || name === 'Unknown') return '??';
    return name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
};
    
const getCustomerName = (invoice: Invoice): string => {
    return invoice.contactDetails?.name || 'Unknown';
}

const getCustomerEmail = (invoice: Invoice): string => {
    return invoice.contactDetails?.email || '';
}

const formatCurrencyDisplay = (amount: number, currency: string = 'THB') => {
    const symbol = currency === 'THB' ? '฿' : currency;
    const parsedAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
    if (parsedAmount >= 1_000_000) return `${symbol}${(parsedAmount / 1_000_000).toFixed(2)}M`;
    return `${symbol}${parsedAmount.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
}

const getStatusBadge = (status: string) => {
    switch (status?.toLowerCase()) {
        case 'paid': return <Badge variant="secondary" className="bg-green-100 text-green-700 border-green-200">Paid</Badge>;
        case 'partially_paid': return <Badge variant="secondary" className="bg-yellow-100 text-yellow-700 border-yellow-200">Partially Paid</Badge>;
        case 'sent': return <Badge variant="secondary" className="bg-blue-100 text-blue-700 border-blue-200">Sent</Badge>;
        case 'draft': return <Badge variant="secondary" className="bg-gray-100 text-gray-700 border-gray-200">Draft</Badge>;
        case 'overdue': return <Badge variant="destructive" className="bg-red-100 text-red-700 border-red-200">Overdue</Badge>;
        case 'void': return <Badge variant="secondary" className="bg-zinc-100 text-zinc-700 border-zinc-200">Void</Badge>;
        default: return <Badge variant="outline">{(status || '').toUpperCase()}</Badge>;
    }
};

export default function GHLInvoicesPage() {
    const searchParams = useSearchParams();
    const { user, isUserLoading } = useUser();
    const firestore = useFirestore();
    const { toast } = useToast();

    const branchId = searchParams.get('branchId');

    const branchQuery = useMemoFirebase(() => (
        (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null
    ), [firestore, branchId, user]);

    const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

    const [invoicesApiKey, setInvoicesApiKey] = useState('');
    const [invoicesLocationId, setInvoicesLocationId] = useState('');
    
    const [fetchedGhlInvoices, setFetchedGhlInvoices] = useState<Invoice[]>([]);
    const [loading, setLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    
    const [stats, setStats] = useState({
        draft: { count: 0, amount: 0 },
        due: { count: 0, amount: 0 },
        received: { count: 0, amount: 0 },
        overdue: { count: 0, amount: 0 },
    });
    
    const [progress, setProgress] = useState(0);

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);
    const [isInvoiceVisualOpen, setIsInvoiceVisualOpen] = useState(false);
    const [isProductListOpen, setIsProductListOpen] = useState(false);
    const [isEditInvoiceOpen, setIsEditInvoiceOpen] = useState(false);
    const [isAddPaymentOpen, setIsAddPaymentOpen] = useState(false);
    const [showConfig, setShowConfig] = useState(!branchId);

    const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState(false);

    const [date, setDate] = useState<DateRange | undefined>();
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    const [isSummarizing, setIsSummarizing] = useState(false);
    const [summaryResult, setSummaryResult] = useState<any[] | null>(null);
    const [summaryDateRange, setSummaryDateRange] = useState<{start: Date, end: Date} | null>(null);
    
    const invoicesQuery = useMemoFirebase(() => {
      if (!firestore || !branchId || !user) return null;
      return query(collection(firestore, 'branches', branchId, 'ghl_invoices'), orderBy('createdAt', 'desc'));
    }, [firestore, branchId, user]);

    const { data: allInvoicesFromFirestore, isLoading: isFirestoreLoading } = useCollection<Invoice>(invoicesQuery);

    const ghlContactsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_contacts'), orderBy('firstName', 'asc'));
    }, [firestore, branchId, user]);
    const { data: contacts } = useCollection<GHLContact>(ghlContactsQuery);

    const ghlUsersQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
    }, [firestore, branchId, user]);
    const { data: ghlUsers } = useCollection<GHLUser>(ghlUsersQuery);

    const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
    const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

    const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
    const { data: userRoleProfile } = useDoc<UserProfile>(userProfileQuery);

    const canManage = useMemo(() => {
        if (user?.email === 'admin@skipidi.com') return true;
        if (!userRoleProfile || !roles) return false;
        const userRole = roles.find(r => r.id === userRoleProfile.roleId);
        if (!userRole || !userRole.permissions) return false;
        try {
            const permissions = JSON.parse(userRole.permissions);
            return !!permissions.manage_ghl_invoices_data;
        } catch (e) {
            console.error("Error parsing permissions", e);
            return false;
        }
    }, [user, userRoleProfile, roles]);

    useEffect(() => {
        setFetchedGhlInvoices([]);
        setShowConfig(!branchId);
        setError(null);
        setSearchTerm('');
        setPagination({ pageIndex: 0, pageSize: 10 });
        setDate(undefined);
        
        if (isUserLoading || !branchId) return;

        if (!isBranchLoading && branch) {
            setInvoicesApiKey(branch.invoicesApiKey || '');
            setInvoicesLocationId(branch.invoicesLocationId || '');
        }
    }, [isUserLoading, branchId, branch, isBranchLoading]);


    const handleSaveKeys = async () => {
        if (isUserLoading || !firestore || !user || !branchId) {
            toast({ variant: "destructive", title: "Cannot save", description: "User or branch not ready." });
            return;
        }
        
        const dataToSave = {
            invoicesApiKey: invoicesApiKey.trim(),
            invoicesLocationId: invoicesLocationId.trim(),
        };

        if (!dataToSave.invoicesApiKey || !dataToSave.invoicesLocationId) {
            toast({ variant: "destructive", title: "Validation Error", description: "API Key and Location ID are required."});
            return;
        }

        setSaving(true);
        try {
            const branchDocRef = doc(firestore, 'branches', branchId);
            await updateDoc(branchDocRef, dataToSave);
            toast({
                title: "Branch Keys Saved!",
                description: `API Key and Location ID for Invoices have been saved for branch "${branch?.name}".`,
            });
            setShowConfig(false);
        } catch(e: any) {
            toast({
                variant: "destructive",
                title: "Error saving keys",
                description: e.message,
            });
        } finally {
            setSaving(false);
        }
    }
    
    const updateStats = useCallback((invoicesToStat: Invoice[]) => {
        const newStats = {
            draft: { count: 0, amount: 0 },
            due: { count: 0, amount: 0 },
            received: { count: 0, amount: 0 },
            overdue: { count: 0, amount: 0 },
        };
        invoicesToStat.forEach(inv => {
            const amount = typeof inv.total === 'number' ? inv.total : 0;
            const status = inv.status?.toLowerCase();
            if (status === 'draft') {
                newStats.draft.count++;
                newStats.draft.amount += amount;
            } else if (status === 'paid' || status === 'partially_paid') {
                newStats.received.count++;
                newStats.received.amount += amount;
            } else if (status === 'overdue') {
                newStats.overdue.count++;
                newStats.overdue.amount += amount;
            } else if (status === 'sent') {
                newStats.due.count++;
                newStats.due.amount += amount;
            }
        });
        setStats(newStats);
    }, []);
    
    const fetchPage = useCallback(async (key: string, locId: string, limit: number, offset: number) => {
        const url = new URL('/api/ghl/invoices', window.location.origin);
        url.searchParams.append('limit', String(limit));
        url.searchParams.append('offset', String(offset));

        const response = await fetch(url.toString(), {
            method: 'GET',
            headers: {
                'x-ghl-api-key': key,
                'x-ghl-location-id': locId,
                'Accept': 'application/json'
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || `HTTP Error: ${response.status}`);
        }
        
        return data;

    }, []);
    
    const displayedInvoices = useMemo(() => 
        fetchedGhlInvoices.length > 0 ? fetchedGhlInvoices : (allInvoicesFromFirestore || [])
  , [fetchedGhlInvoices, allInvoicesFromFirestore]);

    const filteredInvoices = useMemo(() => {
        return displayedInvoices.filter(invoice => {
            const searchLower = searchTerm.toLowerCase();
            const customerName = getCustomerName(invoice).toLowerCase();
            const invoiceNumber = (invoice.invoiceNumber || '').toLowerCase();
            const termsNotes = (invoice.termsNotes || '').toLowerCase();
            const matchesSearch = !searchTerm || customerName.includes(searchLower) || invoiceNumber.includes(searchLower) || termsNotes.includes(searchLower);

            const matchesStatus = statusFilter === 'all' || invoice.status?.toLowerCase() === statusFilter.toLowerCase();

            let matchesDate = true;
            if (date?.from) {
                if (!invoice.createdAt) {
                    matchesDate = false;
                } else {
                    const invoiceDate = new Date(invoice.createdAt);
                    const fromDate = date.from;
                    const toDate = date.to ? new Date(date.to) : new Date(date.from);
                    if (date.to) {
                        toDate.setHours(23, 59, 59, 999);
                    }
                    matchesDate = invoiceDate >= fromDate && invoiceDate <= toDate;
                }
            }

            return matchesDate && matchesSearch && matchesStatus;
        });
    }, [displayedInvoices, date, searchTerm, statusFilter]);
    
    const pageCount = filteredInvoices.length > 0 ? Math.ceil(filteredInvoices.length / pagination.pageSize) : 1;

    const paginatedInvoices = useMemo(() => filteredInvoices.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
    ), [filteredInvoices, pagination]);

    useEffect(() => {
        setPagination(prev => ({...prev, pageIndex: 0}));
    }, [date, searchTerm, statusFilter, displayedInvoices, branchId]);

    useEffect(() => {
        updateStats(filteredInvoices);
    }, [filteredInvoices, updateStats]);

    const fetchAllInvoices = useCallback(async () => {
        if (!invoicesApiKey || !invoicesLocationId) {
            setError('กรุณาระบุทั้ง Token และ Location ID');
            return;
        }
        setLoading(true);
        setError(null);
        setFetchedGhlInvoices([]);
        setProgress(0);

        let offset = 0;
        const limit = 100;
        let runningInvoiceList: Invoice[] = [];

        try {
            while(true) {
                const data = await fetchPage(invoicesApiKey, invoicesLocationId, limit, offset);
                const fetchedInvoices: Invoice[] = data.invoices || [];
                if (fetchedInvoices.length > 0) {
                    runningInvoiceList = [...runningInvoiceList, ...fetchedInvoices];
                    setFetchedGhlInvoices(runningInvoiceList);
                    const totalFromApi = data.total || data.meta?.total || runningInvoiceList.length;
                    if (totalFromApi > 0) {
                        setProgress((runningInvoiceList.length / totalFromApi) * 100);
                    }
                    offset += limit;
                } else {
                    break;
                }
            }
            setProgress(100);
        } catch (error: any) {
            setError(`เกิดข้อผิดพลาด: ${error.message}`);
            setProgress(0);
        } finally {
            setLoading(false);
        }
    }, [invoicesApiKey, invoicesLocationId, fetchPage]);

    const handleSyncToFirestore = async () => {
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }
        if (fetchedGhlInvoices.length === 0) {
            toast({ variant: 'destructive', title: 'No Invoices to Sync', description: 'Please fetch invoices from GHL first.' });
            return;
        }
        setSyncing(true);
        const invoicesCollectionRef = collection(firestore, 'branches', branchId, 'ghl_invoices');
        try {
            const BATCH_SIZE = 400;
            const totalInvoices = fetchedGhlInvoices.length;
            
            for (let i = 0; i < totalInvoices; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = fetchedGhlInvoices.slice(i, i + BATCH_SIZE);
                
                chunk.forEach(inv => {
                    const docId = inv.id || inv.invoiceNumber;
                    if (docId) {
                        const docRef = doc(invoicesCollectionRef, docId);
                        batch.set(docRef, inv, { merge: true });
                    }
                });

                await batch.commit();
            }

            toast({ title: 'Sync Successful', description: `${totalInvoices} invoices synced for ${branch?.name}.` });
            setFetchedGhlInvoices([]);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Sync Failed', description: error.message });
        } finally {
            setSyncing(false);
        }
    };

    const handleUpdateMissingInvoices = useCallback(async () => {
        if (!invoicesApiKey || !invoicesLocationId) {
            setError('Please provide both API Key and Location ID.');
            return;
        }
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }

        setLoading(true);
        setSyncing(true);
        setError(null);
        setProgress(0);
        toast({ title: 'Full Sync Started' });

        let allFetchedInvoices: Invoice[] = [];
        let offset = 0;
        const limit = 100;

        try {
            while (true) {
                const data = await fetchPage(invoicesApiKey, invoicesLocationId, limit, offset);
                const fetchedChunk: Invoice[] = data.invoices || [];
                if (fetchedChunk.length > 0) {
                    allFetchedInvoices = [...allFetchedInvoices, ...fetchedChunk];
                    const totalFromApi = data.total || data.meta?.total || allFetchedInvoices.length;
                    if (totalFromApi > 0) {
                        setProgress((allFetchedInvoices.length / totalFromApi) * 100);
                    }
                    offset += limit;
                } else {
                    break;
                }
            }
            
            if (allFetchedInvoices.length === 0) {
                toast({ title: 'No invoices found.' });
                return;
            }

            const invoicesCollectionRef = collection(firestore, 'branches', branchId, 'ghl_invoices');
            const BATCH_SIZE = 400;
            for (let i = 0; i < allFetchedInvoices.length; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = allFetchedInvoices.slice(i, i + BATCH_SIZE);
                chunk.forEach(invoice => {
                    if (invoice && invoice.invoiceNumber) {
                        const docId = invoice.id || invoice.invoiceNumber;
                        const docRef = doc(invoicesCollectionRef, docId);
                        const cleanInvoice: Invoice = { ...invoice, total: parseFloat(invoice.total as any) || 0 };
                        batch.set(docRef, cleanInvoice, { merge: true });
                    }
                });
                await batch.commit();
            }
            toast({ title: 'Full Sync Successful!', description: `Synced ${allFetchedInvoices.length} invoices.` });
            setFetchedGhlInvoices([]);
        } catch (error: any) {
            setError(`Sync failed: ${error.message}`);
        } finally {
            setLoading(false);
            setSyncing(false);
            setProgress(0);
        }
    }, [invoicesApiKey, invoicesLocationId, fetchPage, firestore, branchId, toast]);


    const handleGenerateSummary = async () => {
        if (!allInvoicesFromFirestore || !date?.from) {
            toast({ variant: 'destructive', title: 'Please select a date range.' });
            return;
        }
        setIsSummarizing(true);
        setSummaryResult(null);
        setSummaryDateRange(null);
        try {
            const fromDate = date.from;
            const toDate = date.to ? new Date(date.to) : new Date(date.from);
            toDate.setHours(23, 59, 59, 999);
            const relevantInvoices = allInvoicesFromFirestore.filter(inv => {
                if (!inv.createdAt) return false;
                const invoiceDate = new Date(inv.createdAt);
                return inv.status === 'paid' && invoiceDate >= fromDate && invoiceDate <= toDate;
            });
            if (relevantInvoices.length === 0) {
                toast({ title: 'No paid invoices found.'});
                setIsSummarizing(false);
                return;
            }
            const invoicesForAI: SummarizeInvoicesInput = {
              invoices: relevantInvoices.map(inv => ({
                termsNotes: inv.termsNotes || '',
                total: typeof inv.total === 'number' ? inv.total : 0,
              }))
            };
            const result = await summarizeInvoices(invoicesForAI);
            result.summary.sort((a, b) => b.totalAmount - a.totalAmount);
            setSummaryResult(result.summary);
            setSummaryDateRange({ start: date.from, end: date.to ?? date.from });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'AI Summary Failed', description: error.message });
        } finally {
            setIsSummarizing(false);
        }
    };

    const handleExportCSV = () => {
        if (filteredInvoices.length === 0) {
            toast({ variant: 'destructive', title: 'ไม่มีข้อมูลให้ส่งออก (No data to export)' });
            return;
        }

        const BOM = "\uFEFF";
        const headers = ["วันที่ (Date)", "เลขที่ใบแจ้งหนี้ (Invoice Number)", "ลูกค้า (Customer Name)", "อีเมล (Email)", "สถานะ (Status)", "ยอดเงิน (Amount)", "สกุลเงิน (Currency)", "หมายเหตุ (Notes)"];
        
        const rows = filteredInvoices.map(inv => {
            const dateStr = inv.createdAt ? format(new Date(inv.createdAt), 'dd/MM/yyyy') : '-';
            const customerName = getCustomerName(inv).replace(/"/g, '""');
            const email = getCustomerEmail(inv).replace(/"/g, '""');
            const notes = (inv.termsNotes || '').replace(/<[^>]*>?/gm, '').replace(/"/g, '""').replace(/\n/g, ' ');
            
            return [
                `"\t${dateStr}"`,
                `"${inv.invoiceNumber || ''}"`,
                `"${customerName}"`,
                `"${email}"`,
                `"${inv.status}"`,
                inv.total,
                `"${inv.currency}"`,
                `"${notes}"`
            ].join(',');
        });

        const csvContent = BOM + headers.join(',') + '\n' + rows.join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `Invoices_Export_${format(new Date(), 'dd-MM-yyyy')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว" });
    };

    return (
        <div className="max-w-7xl mx-auto p-4 md:p-8 text-left text-slate-900">
            <style jsx global>{`
                .no-print-scrollbar::-webkit-scrollbar { display: none; }
                .no-print-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}</style>
            
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 text-left">
                <div className="text-left text-slate-900"><h1 className="text-3xl font-bold text-gray-900 text-left">Invoices</h1><p className="text-gray-500 mt-1 text-left">Manage and track all invoices.</p></div>
                <div className="flex items-center gap-3">
                    <Button variant="outline" onClick={handleExportCSV} disabled={!branchId || filteredInvoices.length === 0} className="h-11 rounded-xl border-slate-200 text-slate-600 hover:bg-slate-50 font-bold px-6"><Download className="mr-2 h-5 w-5" /> Export CSV</Button>
                    <Button variant="outline" onClick={() => setIsProductListOpen(true)} disabled={!branchId || isBranchLoading} className="h-11 rounded-xl border-[#592B81] text-[#592B81] hover:bg-[#592B81]/5 font-bold px-6"><Package className="mr-2 h-5 w-5" /> Product List</Button>
                    <Button onClick={() => setIsCreateInvoiceOpen(true)} disabled={!branchId || isBranchLoading} className="h-11 rounded-xl bg-[#592B81] hover:bg-[#592B81]/90 font-bold px-6 text-white border-none shadow-lg shadow-purple-900/20"><PlusCircle className="mr-2 h-5 w-5" /> Create Invoice</Button>
                </div>
            </div>

            {branchId && (
                <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3 text-left text-slate-900">
                    <div className="flex items-center gap-3"><Building className="h-5 w-5 text-blue-600" />{isBranchLoading ? <p className="text-sm text-blue-800">Loading...</p> : branch ? <p className="text-sm text-blue-800">Viewing: <span className="font-semibold">{branch.name}</span></p> : <p className="text-sm text-red-800">Branch not found.</p>}</div>
                    {branch && !isBranchLoading && ( <div className="text-sm font-semibold text-blue-800">Total: {(isFirestoreLoading && displayedInvoices.length === 0) ? <Loader2 className="h-4 w-4 animate-spin inline-block" /> : displayedInvoices.length}</div>)}
                </div>
            )}

             <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 text-left text-slate-900">
                <Card className="text-slate-900"><CardHeader className="pb-2 text-left"><CardTitle className="text-sm font-medium text-gray-500 text-left">{stats.draft.count} Draft</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-left">{formatCurrencyDisplay(stats.draft.amount)}</p></CardContent></Card>
                <Card className="text-slate-900"><CardHeader className="pb-2 text-left"><CardTitle className="text-sm font-medium text-gray-500 text-left">{stats.due.count} Due</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-left">{formatCurrencyDisplay(stats.due.amount)}</p></CardContent></Card>
                <Card className="text-slate-900"><CardHeader className="pb-2 text-left"><CardTitle className="text-sm font-medium text-gray-500 text-left">{stats.received.count} Paid</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-green-600 text-left">{formatCurrencyDisplay(stats.received.amount)}</p></CardContent></Card>
                <Card className="text-slate-900"><CardHeader className="pb-2 text-left"><CardTitle className="text-sm font-medium text-gray-500 text-left">{stats.overdue.count} Overdue</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-red-600 text-left">{formatCurrencyDisplay(stats.overdue.amount)}</p></CardContent></Card>
            </div>
            
             <div className="bg-white rounded-t-lg p-4 border-x border-t flex flex-wrap items-center gap-4 text-left text-slate-900">
                 <CustomDateRangePicker date={date} onDateChange={setDate} disabled={!branchId} align="start" />
                 <div className="relative flex-grow max-w-xs text-left"><Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" /><Input placeholder="Search..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-9 pr-3 py-2 border rounded-md text-sm" disabled={!branchId} /></div>
                 <Select value={statusFilter} onValueChange={setStatusFilter} disabled={!branchId}><SelectTrigger className="w-[180px] text-slate-900"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent className="text-slate-900"><SelectItem value="all">All</SelectItem><SelectItem value="paid">Paid</SelectItem><SelectItem value="partially_paid">Partially Paid</SelectItem><SelectItem value="sent">Sent</SelectItem><SelectItem value="draft">Draft</SelectItem><SelectItem value="overdue">Overdue</SelectItem><SelectItem value="void">Void</SelectItem></SelectContent></Select>
                 <Button onClick={handleGenerateSummary} disabled={isSummarizing || !date?.from || !branchId} className="text-white"><Sparkles className="w-4 h-4 mr-2" /> AI Summary</Button>
                {canManage && <Button variant="ghost" size="icon" onClick={() => setShowConfig(true)} disabled={!branchId} className="text-slate-900"><Settings className="w-4 h-4" /></Button>}
             </div>

            <div className="bg-white rounded-b-lg shadow-sm border overflow-hidden text-left text-slate-900">
                <Table>
                    <TableHeader className="text-slate-900"><TableRow><TableHead className="w-[50px] text-slate-900"><Checkbox /></TableHead><TableHead className="text-slate-900">Name</TableHead><TableHead className="text-slate-900">Number</TableHead><TableHead className="text-slate-900">Customer</TableHead><TableHead className="text-slate-900">Notes</TableHead><TableHead className="text-slate-900">Issue Date</TableHead><TableHead className="text-right text-slate-900">Amount</TableHead><TableHead className="text-slate-900">Status</TableHead><TableHead className="text-right text-slate-900">Actions</TableHead></TableRow></TableHeader>
                    <TableBody className="text-slate-900">
                         {(loading || isFirestoreLoading) && paginatedInvoices.length === 0 ? (
                            <TableRow><TableCell colSpan={9} className="h-24 text-center text-slate-900"><Loader2 className="mx-auto animate-spin text-primary" /></TableCell></TableRow>
                        ) : !branchId ? (
                            <TableRow><TableCell colSpan={9} className="h-60 text-center text-gray-400 font-medium">Please select a branch</TableCell></TableRow>
                        ) : paginatedInvoices.length === 0 ? (
                            <TableRow><TableCell colSpan={9} className="h-24 text-center text-gray-500">No invoices found.</TableCell></TableRow>
                        ) : (
                            paginatedInvoices.map((inv, index) => {
                                const isPaid = inv.status?.toLowerCase() === 'paid';
                                return (
                                    <TableRow key={`${inv.id}-${index}`} className={cn("text-slate-900", inv.status?.toLowerCase() === 'void' && "bg-red-50 text-red-700 line-through opacity-70")}>
                                        <TableCell className="text-slate-900"><Checkbox /></TableCell>
                                        <TableCell className="font-medium text-gray-900"><button onClick={() => { setSelectedInvoice(inv); setIsInvoiceVisualOpen(true); }} className="hover:underline text-blue-600 font-bold text-left bg-transparent border-none p-0 outline-none">{inv.name || 'New Invoice'}</button></TableCell>
                                        <TableCell className="text-gray-500">{inv.invoiceNumber || 'N/A'}</TableCell>
                                        <TableCell className="text-slate-900"><div className="flex items-center gap-2 text-left text-slate-900"><Avatar className="h-8 w-8 text-slate-900"><AvatarFallback className="bg-blue-100 text-blue-600 font-semibold text-xs">{getInitials(getCustomerName(inv))}</AvatarFallback></Avatar><div className='text-left text-slate-900'><div className="font-medium text-gray-800 text-sm">{getCustomerName(inv)}</div><div className="text-xs text-gray-500">{getCustomerEmail(inv)}</div></div></div></TableCell>
                                        <TableCell className="text-slate-900 text-xs max-w-[150px] truncate" title={inv.termsNotes?.replace(/<[^>]*>?/gm, '')}>{inv.termsNotes ? <div dangerouslySetInnerHTML={{ __html: inv.termsNotes }} className="line-clamp-2" /> : '-'}</TableCell>
                                        <TableCell className="text-gray-500">{new Date(inv.createdAt).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric'})}</TableCell>
                                        <TableCell className="text-right font-semibold text-slate-900">{formatCurrencyDisplay(inv.total, inv.currency)}</TableCell>
                                        <TableCell className="text-slate-900">{getStatusBadge(inv.status)}</TableCell>
                                        <TableCell className="text-right text-slate-900">
                                          <div className="flex justify-end gap-2 text-slate-900">
                                            {canManage && (inv.status?.toLowerCase() !== 'draft' && inv.status?.toLowerCase() !== 'void') && ( <Button variant="outline" size="icon" onClick={() => { setSelectedInvoice(inv); setIsAddPaymentOpen(true); }} className={cn(isPaid ? "text-blue-600 border-blue-200 hover:bg-blue-50" : "text-emerald-600 border-emerald-200 hover:bg-emerald-50")} title={isPaid ? "ดูประวัติการชำระเงิน (View Payment History)" : "ชำระเงินเพิ่มเติม (Add Payment)"}>{isPaid ? <History className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}</Button>)}
                                            {canManage && (<Button variant="outline" size="icon" onClick={() => { setSelectedInvoice(inv); setIsEditInvoiceOpen(true); }} className="text-slate-900" title="Edit Invoice"><Edit className="w-4 h-4" /></Button>)}
                                            <Button variant="outline" size="icon" onClick={() => { setSelectedInvoice(inv); setIsInvoiceVisualOpen(true); }} className="text-slate-900" title="View Visual Invoice"><FileText className="w-4 h-4" /></Button>
                                            <Button variant="ghost" size="sm" onClick={() => { setSelectedInvoice(inv); setIsJsonViewerOpen(true); }} className="text-slate-900">JSON</Button>
                                          </div>
                                        </TableCell>
                                    </TableRow>
                                )
                            })
                        )}
                    </TableBody>
                </Table>
            </div>
            
            {paginatedInvoices.length > 0 && (
                <div className="flex items-center justify-between p-2 mt-4 text-slate-900">
                    <div className="text-sm text-muted-foreground">{filteredInvoices.length} total</div>
                    <div className="flex items-center gap-4 text-slate-900">
                        <div className="flex items-center gap-2 text-slate-900"><p className="text-sm font-medium">Rows</p><Select value={`${pagination.pageSize}`} onValueChange={(value) => setPagination(prev => ({...prev, pageSize: Number(value), pageIndex: 0}))}><SelectTrigger className="h-8 w-[70px] text-slate-900"><SelectValue placeholder={`${pagination.pageSize}`} /></SelectTrigger><SelectContent side="top" className="text-slate-900">{[10, 20, 30, 40, 50].map(size => (<SelectItem key={size} value={`${size}`}>{size}</SelectItem>))}</SelectContent></Select></div>
                        <div className="text-sm font-medium">Page {pagination.pageIndex + 1} of {pageCount}</div>
                        <div className="flex items-center gap-1 text-slate-900"><Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button><Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeft className="h-4 w-4" /></Button><Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex + 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight className="h-4 w-4" /></Button><Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button></div>
                    </div>
                </div>
            )}

            {summaryResult && (
                <div className="mt-8 animate-in fade-in-50 text-slate-900 text-left">
                    <Card className="text-slate-900"><CardHeader className='text-left'><CardTitle className="flex items-center gap-3"><Sparkles className="w-6 h-6 text-primary" /> AI Sales Summary</CardTitle><CardDescription className='text-left'>{summaryDateRange?.start ? `From ${format(summaryDateRange.start, "PPP")} to ${format(summaryDateRange.end, "PPP")}` : ''}</CardDescription></CardHeader><CardContent><div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{summaryResult.map((item, index) => (<Card key={`summary-${index}`} className="flex flex-col text-slate-900"><CardHeader className="flex-row items-center gap-4 pb-2 text-left"><Avatar><AvatarFallback>{item.name.charAt(0)}</AvatarFallback></Avatar><div className='text-left'><CardTitle className="text-lg text-left text-slate-900">{item.name}</CardTitle><CardDescription className='text-left'>{item.invoiceCount} invoices</CardDescription></div></CardHeader><CardContent className="mt-auto"><p className="text-3xl font-bold text-green-600 text-left">{formatCurrencyDisplay(item.totalAmount)}</p></CardContent></Card>))}</div></CardContent></Card>
                    <div className="text-center mt-4"><Button variant="ghost" onClick={() => { setSummaryResult(null); setSummaryDateRange(null); }} className="text-slate-900">Clear Summary</Button></div>
                </div>
            )}
            
            <Dialog open={isJsonViewerOpen} onOpenChange={setIsJsonViewerOpen}>
                <DialogContent className="max-w-2xl text-slate-900 text-left">
                <DialogHeader className='text-left text-slate-900'><DialogTitle className='text-left text-slate-900'>Raw JSON Data</DialogTitle></DialogHeader>
                {selectedInvoice && (<div className="mt-4 bg-gray-900 text-white rounded-lg p-4 max-h-[70vh] overflow-auto text-left"><pre className="text-sm font-mono whitespace-pre-wrap">{JSON.stringify(selectedInvoice, null, 2)}</pre></div>)}
                 <DialogFooter className="p-6 bg-slate-900 border-t border-white/5"><Button variant="ghost" onClick={() => setIsJsonViewerOpen(false)} className="text-white hover:bg-white/5 font-bold uppercase text-[10px] tracking-widest h-10 px-6 text-slate-900">Close Viewer</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            <VisualInvoiceDialog isOpen={isInvoiceVisualOpen} onOpenChange={setIsInvoiceVisualOpen} invoice={selectedInvoice} branch={branch} ghlUsers={ghlUsers} />
             <Dialog open={showConfig && canManage} onOpenChange={setShowConfig}>
                <DialogContent className='text-slate-900 text-left'>
                    <DialogHeader className='text-left'><DialogTitle className='text-left'>GHL Invoices Setup</DialogTitle></DialogHeader>
                     <div className="space-y-4 py-4 text-left text-slate-900">
                        <div className='text-left text-slate-900'><Label className='text-left' htmlFor="apiKeyField">Agency API Key (PIT)</Label><Input id="apiKeyField" type="password" placeholder="API Key" value={invoicesApiKey} onChange={(e) => setInvoicesApiKey(e.target.value)} className="w-full px-4 py-2 border rounded-lg text-slate-900" /></div>
                        <div className='text-left text-slate-900'><Label className='text-left' htmlFor="locIdField">Location ID</Label><Input id="locIdField" type="text" placeholder="Location ID" value={invoicesLocationId} onChange={(e) => setInvoicesLocationId(e.target.value)} className="w-full px-4 py-2 border rounded-lg text-slate-900" /></div>
                    </div>
                    <div className='flex flex-wrap items-center gap-2 text-left'>
                       <Button onClick={handleSaveKeys} disabled={saving} className="bg-indigo-600 text-white"><Save className="w-5 h-5 mr-2" /> Save</Button>
                       <Button onClick={fetchAllInvoices} disabled={loading} className="text-white"><Download className="w-5 h-5 mr-2" /> Fetch All</Button>
                       <Button onClick={handleSyncToFirestore} disabled={syncing || fetchedGhlInvoices.length === 0} variant="secondary" className="text-slate-900"><Save className="mr-2 h-4 w-4" /> Sync to Firestore</Button>
                       <Button onClick={handleUpdateMissingInvoices} disabled={loading || syncing} variant="secondary" className="text-slate-900"><RefreshCw className="mr-2 h-4 w-4" /> Update Missing</Button>
                    </div>
                    {loading && progress > 0 && progress < 100 && <div className="space-y-2 pt-2 text-left"><Progress value={progress} /><p className="text-sm text-center text-gray-500">Syncing... {Math.round(progress)}%</p></div>}
                    {error && <div className="my-4 p-3 rounded-lg font-medium text-center flex items-center justify-center gap-2 bg-red-100 text-red-700"><X className="w-4 h-4" /> {error} </div>}
                </DialogContent>
            </Dialog>

            <CreateInvoiceDialog isOpen={isCreateInvoiceOpen} onOpenChange={setIsCreateInvoiceOpen} branch={branch} invoicesApiKey={invoicesApiKey} invoicesLocationId={invoicesLocationId} allInvoices={allInvoicesFromFirestore || []} contacts={contacts || []} ghlUsers={ghlUsers || []} />
            <EditInvoiceDialog isOpen={isEditInvoiceOpen} onOpenChange={setIsEditInvoiceOpen} invoice={selectedInvoice} branch={branch} onSuccess={() => {}} />
            <GHLProductListDialog isOpen={isProductListOpen} onOpenChange={setIsProductListOpen} branchName={branch?.name || 'Selected Branch'} apiKey={invoicesApiKey} locationId={invoicesLocationId} branchId={branchId} />
            <AddPaymentDialog isOpen={isAddPaymentOpen} onOpenChange={setIsAddPaymentOpen} invoice={selectedInvoice} branch={branch} isPaid={selectedInvoice?.status === 'paid'} />
        </div>
    );
}
