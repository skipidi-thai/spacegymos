
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { 
    Loader2, 
    Receipt, 
    Search, 
    Building,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    User,
    Sparkles,
    Save,
    RefreshCw,
    Briefcase,
    Trash2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUser, useFirestore, useCollection, useDoc, useMemoFirebase } from '@/firebase';
import { doc, setDoc, getDoc, writeBatch, collection, updateDoc, query, orderBy, deleteDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GHLInvoice, GHLUser } from '@/lib/types';
import { matchInvoicesToUsers } from '@/ai/flows/match-invoices-to-users';
import type { DateRange } from 'react-day-picker';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';


const getInitials = (name: string = ''): string => {
    if (!name || name === 'Unknown') return '??';
    return name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
};
    
const getCustomerName = (invoice: GHLInvoice): string => {
    return invoice.contactDetails?.name || 'Unknown';
}

const getCustomerEmail = (invoice: GHLInvoice): string => {
    return invoice.contactDetails?.email || '';
}

const formatCurrency = (amount: number, currency: string = 'THB') => {
    const symbol = currency === 'THB' ? '฿' : currency;
    const parsedAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;

    if (parsedAmount >= 1_000_000) {
        return `${symbol}${(parsedAmount / 1_000_000).toFixed(2)}M`;
    }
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
        default: return <Badge variant="outline">{status?.toUpperCase() || 'UNKNOWN'}</Badge>;
    }
};

export default function WhoOpenInvoicesPage() {
    const searchParams = useSearchParams();
    const { user } = useUser();
    const firestore = useFirestore();
    const { toast } = useToast();
    const branchId = searchParams.get('branchId');

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [assignedToFilter, setAssignedToFilter] = useState('all');
    const [date, setDate] = useState<DateRange | undefined>();
    
    const [isMatching, setIsMatching] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [aiAssignments, setAiAssignments] = useState<Record<string, string | null>>({});
    
    const branchQuery = useMemoFirebase(() => (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId, user]);
    const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

    const invoicesQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'who_open_invoices'), orderBy('createdAt', 'desc'));
    }, [firestore, branchId, user]);
    const { data: invoices, isLoading: isInvoicesLoading } = useCollection<GHLInvoice>(invoicesQuery);

    const usersQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
    }, [firestore, branchId, user]);
    const { data: users, isLoading: areUsersLoading } = useCollection<GHLUser>(usersQuery);

    const ghlInvoicesQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !user) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_invoices'));
    }, [firestore, branchId, user]);
    const { data: ghlInvoices, isLoading: isGhlInvoicesLoading } = useCollection<GHLInvoice>(ghlInvoicesQuery);

    const handleAssignUser = async (invoiceId: string, userId: string) => {
        if (!firestore || !branchId) return;
        const invoiceRef = doc(firestore, 'branches', branchId, 'who_open_invoices', invoiceId);
        try {
            await updateDoc(invoiceRef, { assignedTo: userId });
            toast({ title: 'Invoice Assigned', description: 'The invoice has been assigned successfully.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: `Failed to assign invoice: ${error.message}` });
        }
    };

    const handleDeleteInvoice = async (invoiceId: string) => {
        if (!firestore || !branchId) return;
        if (!confirm('ยืนยันการลบข้อมูลใบแจ้งหนี้ชิ้นนี้ใช่หรือไม่? ข้อมูลจะถูกลบออกจากรายการของระบบเราเท่านั้น')) return;
        
        try {
            await deleteDoc(doc(firestore, 'branches', branchId, 'who_open_invoices', invoiceId));
            toast({ title: 'ลบสำเร็จ', description: 'ข้อมูลใบแจ้งหนี้ถูกนำออกจากรายการแล้ว' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: `ไม่สามารถลบข้อมูลได้: ${error.message}` });
        }
    };
    
    const handleMatchAssignments = async () => {
        if (!invoices || !users) {
            toast({ variant: 'destructive', title: 'Data not ready', description: 'Invoices or user data is not loaded yet.' });
            return;
        }

        const unassignedInvoices = invoices.filter(inv => !inv.assignedTo);
        if (unassignedInvoices.length === 0) {
            toast({ title: 'No Unassigned Invoices', description: 'All invoices are already assigned.' });
            return;
        }

        setIsMatching(true);
        toast({ title: 'AI Matching Started', description: 'The AI is analyzing invoices to match them with users. This may take a moment.' });

        try {
            const invoiceDataForAI = {
                invoices: unassignedInvoices.map(inv => ({
                    id: inv.id,
                    termsNotes: inv.termsNotes || '',
                })),
                users: users.map(user => ({
                    id: user.id,
                    name: user.name,
                }))
            };
            
            const result = await matchInvoicesToUsers(invoiceDataForAI);
            
            if (result && result.matches && result.matches.length > 0) {
                const newAssignments: Record<string, string | null> = {};
                 let successfulMatches = 0;
                result.matches.forEach((match: { invoiceId: string, matchedUserId: string | null }) => {
                    // Store the result, even if it's null, to indicate it has been processed
                    newAssignments[match.invoiceId] = match.matchedUserId;
                    if(match.matchedUserId) {
                        successfulMatches++;
                    }
                });
                setAiAssignments(newAssignments);
                toast({ title: 'Matching Complete!', description: `${successfulMatches} invoices have been automatically matched. Review the suggestions and click 'Update Assignments' to save.` });
            } else {
                 toast({ title: 'No Matches Found', description: 'The AI could not find any clear matches.' });
            }

        } catch (error: any) {
            console.error("AI Matching Error:", error);
            toast({
                variant: 'destructive',
                title: 'AI Matching Failed',
                description: error.message || 'An unknown error occurred.',
            });
        } finally {
            setIsMatching(false);
        }
    };
    
    const handleUpdateAssignments = async () => {
        if (Object.keys(aiAssignments).length === 0 || !firestore || !branchId) {
            toast({ variant: 'destructive', title: 'No assignments to update' });
            return;
        }
        
        setIsUpdating(true);
        const batch = writeBatch(firestore);
        
        Object.entries(aiAssignments).forEach(([invoiceId, userId]) => {
             if (userId) { // Only update if there is a user ID to assign
                const invoiceRef = doc(firestore, 'branches', branchId, 'who_open_invoices', invoiceId);
                batch.update(invoiceRef, { assignedTo: userId });
            }
        });
        
        try {
            await batch.commit();
            toast({ title: 'Assignments Updated!', description: 'The suggested assignments have been saved.' });
            setAiAssignments({}); // Clear assignments after saving
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsUpdating(false);
        }
    };
    
    const handleSyncFromGhlInvoices = async () => {
        if (!firestore || !branchId || !ghlInvoices) {
            toast({
                variant: 'destructive',
                title: 'Cannot Sync',
                description: 'Required data is not ready. Please wait for data to load.',
            });
            return;
        }

        setIsSyncing(true);
        toast({ title: 'Starting sync and status update from GHL Invoices...' });

        try {
            const whoOpenInvoicesRef = collection(firestore, 'branches', branchId, 'who_open_invoices');
            
            const totalToSync = ghlInvoices.length;

            if (totalToSync === 0) {
                toast({ title: 'No invoices found in GHL to sync.' });
                setIsSyncing(false);
                return;
            }
            
            const BATCH_SIZE = 400;
            for (let i = 0; i < totalToSync; i += BATCH_SIZE) {
                const batch = writeBatch(firestore);
                const chunk = ghlInvoices.slice(i, i + BATCH_SIZE);
                
                chunk.forEach(invoice => {
                    const docRef = doc(whoOpenInvoicesRef, invoice.id);
                    // Omit assignedTo to prevent overwriting existing local assignment
                    const { assignedTo, ...rest } = invoice;
                    // Use set with merge: true to update fields like status while preserving others
                    batch.set(docRef, rest, { merge: true });
                });

                await batch.commit();
                toast({
                    description: `Syncing ${Math.min(i + BATCH_SIZE, totalToSync)} of ${totalToSync} invoices...`,
                });
            }

            toast({
                title: 'Sync Complete!',
                description: `Successfully synced and updated statuses for ${totalToSync} invoices.`,
            });

        } catch (error: any) {
            toast({
                title: 'Sync Failed',
                description: error.message,
                variant: 'destructive',
            });
            console.error("Sync error:", error);
        } finally {
            setIsSyncing(false);
        }
    };

    const userSalesSummary = useMemo(() => {
        if (!invoices || !users) return [];

        // This is the full set of invoices after search, status, and date filters have been applied.
        const baseFilteredInvoices = invoices.filter(invoice => {
            const matchesStatus = statusFilter === 'all' || invoice.status === statusFilter;

            let matchesDate = true;
            if (date?.from) {
                if (!invoice.createdAt) return false;
                const invoiceDate = new Date(invoice.createdAt);
                const fromDate = date.from;
                const toDate = date.to ? new Date(date.to) : new Date(date.from);
                if (date.to) toDate.setHours(23, 59, 59, 999);
                matchesDate = invoiceDate >= fromDate && invoiceDate <= toDate;
            }

            const searchLower = searchTerm.toLowerCase();
            const customerName = getCustomerName(invoice).toLowerCase();
            const invoiceNumber = (invoice.invoiceNumber || '').toLowerCase();
            const termsNotes = (invoice.termsNotes || '').toLowerCase();
            const matchesSearch = !searchTerm || customerName.includes(searchLower) || invoiceNumber.includes(searchLower) || termsNotes.includes(searchLower);

            // We don't filter by assignedTo here, because we want to calculate summary for all users + unassigned
            return matchesSearch && matchesStatus && matchesDate;
        });

        const salesByUser = new Map<string, { totalAmount: number; invoiceCount: number }>();
        let unassignedSales = { totalAmount: 0, invoiceCount: 0 };

        baseFilteredInvoices.forEach(invoice => {
            if (invoice.status === 'paid' || invoice.status === 'partially_paid') {
                if (invoice.assignedTo) {
                    const userSales = salesByUser.get(invoice.assignedTo) || { totalAmount: 0, invoiceCount: 0 };
                    userSales.totalAmount += invoice.total || 0;
                    userSales.invoiceCount += 1;
                    salesByUser.set(invoice.assignedTo, userSales);
                } else {
                    unassignedSales.totalAmount += invoice.total || 0;
                    unassignedSales.invoiceCount += 1;
                }
            }
        });

        const usersMap = new Map(users.map(u => [u.id, u.name]));

        const assignedSummary = Array.from(salesByUser.entries())
            .map(([userId, sales]) => ({
                userId,
                userName: usersMap.get(userId) || 'Unknown User',
                ...sales,
            }))
            .sort((a, b) => b.totalAmount - a.totalAmount);
        
        // Add unassigned to the list if it has any sales
        if (unassignedSales.invoiceCount > 0) {
            assignedSummary.push({
                userId: 'unassigned',
                userName: 'Unassigned',
                ...unassignedSales,
            });
        }

        return assignedSummary;
    }, [invoices, users, searchTerm, statusFilter, date]);

    const filteredInvoices = useMemo(() => {
        if (!invoices) return [];
        return invoices.filter(invoice => {
            const matchesStatus = statusFilter === 'all' || invoice.status === statusFilter;

            const matchesAssignedTo = assignedToFilter === 'all' 
                || (assignedToFilter === 'unassigned' && !invoice.assignedTo) 
                || invoice.assignedTo === assignedToFilter;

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

            const searchLower = searchTerm.toLowerCase();
            const customerName = getCustomerName(invoice).toLowerCase();
            const invoiceNumber = (invoice.invoiceNumber || '').toLowerCase();
            const termsNotes = (invoice.termsNotes || '').toLowerCase();
            const matchesSearch = !searchTerm || customerName.includes(searchLower) || invoiceNumber.includes(searchLower) || termsNotes.includes(searchLower);

            return matchesSearch && matchesStatus && matchesAssignedTo && matchesDate;
        });
    }, [invoices, searchTerm, statusFilter, date, assignedToFilter]);
    
    const pageCount = filteredInvoices.length > 0 ? Math.ceil(filteredInvoices.length / pagination.pageSize) : 1;

    const paginatedInvoices = useMemo(() => filteredInvoices.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
    ), [filteredInvoices, pagination]);

    useEffect(() => {
        setPagination(prev => ({...prev, pageIndex: 0}));
    }, [searchTerm, statusFilter, branchId, date, assignedToFilter]);

    const isLoading = isBranchLoading || isInvoicesLoading || areUsersLoading || isGhlInvoicesLoading;

    return (
        <div className="p-4 sm:p-8">
            <Card>
                <CardHeader>
                    <CardTitle>Who Open Invoices</CardTitle>
                    <CardDescription>
                        Track and assign invoices that have been opened.
                        {branch && ` - Viewing for branch: ${branch.name}`}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {!branchId ? (
                        <div className="flex flex-col items-center justify-center text-center min-h-[400px]">
                             <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                                <Building className="h-12 w-12 text-muted-foreground" />
                            </div>
                            <h3 className="mt-4 text-lg font-semibold">Please Select a Branch</h3>
                            <p className="text-muted-foreground">You must select a branch to view and assign invoices.</p>
                        </div>
                    ) : (
                        <>
                             {userSalesSummary.length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                                    {userSalesSummary.map((summary) => (
                                        <Card key={summary.userId}>
                                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                                <CardTitle className="text-sm font-medium">{summary.userName}</CardTitle>
                                                {summary.userId === 'unassigned' ? (
                                                    <Briefcase className="h-4 w-4 text-muted-foreground" />
                                                ) : (
                                                    <User className="h-4 w-4 text-muted-foreground" />
                                                )}
                                            </CardHeader>
                                            <CardContent>
                                                <div className={`text-2xl font-bold ${summary.userId === 'unassigned' ? 'text-orange-600' : ''}`}>
                                                    {formatCurrency(summary.totalAmount)}
                                                </div>
                                                <p className="text-xs text-muted-foreground">{summary.invoiceCount} paid invoices</p>
                                            </CardContent>
                                        </Card>
                                    ))}
                                </div>
                            )}
                             <div className="bg-white rounded-t-lg p-4 border-x border-t flex flex-wrap items-center gap-4">
                                <div className="relative flex-grow max-w-xs">
                                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input 
                                        type="text" 
                                        placeholder="Search..." 
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-9 pr-3 py-2 border rounded-md text-sm" 
                                    />
                                </div>
                                <Select value={statusFilter} onValueChange={setStatusFilter}>
                                    <SelectTrigger className="w-[180px]">
                                        <SelectValue placeholder="Filter by status..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All Statuses</SelectItem>
                                        <SelectItem value="paid">Paid</SelectItem>
                                        <SelectItem value="partially_paid">Partially Paid</SelectItem>
                                        <SelectItem value="sent">Sent</SelectItem>
                                        <SelectItem value="draft">Draft</SelectItem>
                                        <SelectItem value="overdue">Overdue</SelectItem>
                                        <SelectItem value="void">Void</SelectItem>
                                    </SelectContent>
                                </Select>
                                 <Select value={assignedToFilter} onValueChange={setAssignedToFilter} disabled={areUsersLoading}>
                                    <SelectTrigger className="w-[180px]">
                                        <SelectValue placeholder="Filter by user..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All Users</SelectItem>
                                        <SelectItem value="unassigned">Unassigned</SelectItem>
                                        {users?.map(user => (
                                            <SelectItem key={user.id} value={user.id}>
                                                <div className="flex items-center gap-2">
                                                    <User className="h-4 w-4" />
                                                    {user.name}
                                                </div>
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <CustomDateRangePicker date={date} onDateChange={setDate} />
                                <Button onClick={handleMatchAssignments} disabled={isMatching || isUpdating}>
                                    {isMatching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                    Match Assigned To
                                </Button>
                                {Object.keys(aiAssignments).length > 0 && (
                                    <Button onClick={handleUpdateAssignments} disabled={isUpdating} className="bg-green-600 hover:bg-green-700">
                                        {isUpdating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                        Update Assignments
                                    </Button>
                                )}
                                <Button onClick={handleSyncFromGhlInvoices} variant="outline" disabled={isSyncing || isLoading}>
                                    {isSyncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                    Sync from Invoices
                                </Button>
                            </div>
                            <div className="overflow-x-auto border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[50px]"><Checkbox /></TableHead>
                                            <TableHead>Invoice Name</TableHead>
                                            <TableHead>Invoice Number</TableHead>
                                            <TableHead>Customer</TableHead>
                                            <TableHead>Terms Notes</TableHead>
                                            <TableHead>Issue Date</TableHead>
                                            <TableHead className="text-right">Amount</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Assigned To</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {isLoading && (
                                            <TableRow><TableCell colSpan={10} className="h-24 text-center"><Loader2 className="mx-auto animate-spin" /></TableCell></TableRow>
                                        )}
                                        {!isLoading && paginatedInvoices.length === 0 && (
                                            <TableRow><TableCell colSpan={10} className="h-24 text-center text-gray-500">No invoices found for this branch.</TableCell></TableRow>
                                        )}
                                        {!isLoading && paginatedInvoices.map((inv) => (
                                            <TableRow key={inv.id}>
                                                <TableCell><Checkbox /></TableCell>
                                                <TableCell className="font-medium text-gray-900">{inv.name || 'New Invoice'}</TableCell>
                                                <TableCell className="text-gray-500">{inv.invoiceNumber || 'N/A'}</TableCell>
                                                <TableCell>
                                                    <div className="flex items-center gap-2">
                                                        <Avatar className="h-8 w-8">
                                                            <AvatarFallback className="bg-blue-100 text-blue-600 font-semibold text-xs">
                                                                {getInitials(getCustomerName(inv))}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <div>
                                                            <div className="font-medium text-gray-800 text-sm">{getCustomerName(inv)}</div>
                                                            <div className="text-xs text-gray-500">{getCustomerEmail(inv)}</div>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-gray-500 text-xs max-w-[150px] truncate">
                                                    {inv.termsNotes ? <div dangerouslySetInnerHTML={{ __html: inv.termsNotes }} /> : '-'}
                                                </TableCell>
                                                <TableCell className="text-gray-500">
                                                    {new Date(inv.createdAt).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric'})}
                                                </TableCell>
                                                <TableCell className="text-right font-semibold">{formatCurrency(inv.total, inv.currency)}</TableCell>
                                                <TableCell>{getStatusBadge(inv.status)}</TableCell>
                                                <TableCell>
                                                    <Select
                                                        value={aiAssignments[inv.id] || inv.assignedTo || 'unassigned'}
                                                        onValueChange={(value) => {
                                                            if (aiAssignments[inv.id]) {
                                                                // If it's an AI assignment, allow user to change it locally
                                                                const newAssignments = { ...aiAssignments };
                                                                if (value === 'unassigned') {
                                                                    delete newAssignments[inv.id];
                                                                } else {
                                                                    newAssignments[inv.id] = value;
                                                                }
                                                                setAiAssignments(newAssignments);
                                                            } else {
                                                                // Otherwise, it's a direct update
                                                                handleAssignUser(inv.id, value === 'unassigned' ? '' : value);
                                                            }
                                                        }}
                                                        disabled={areUsersLoading || isUpdating}
                                                    >
                                                        <SelectTrigger className="w-[180px]">
                                                            <SelectValue placeholder="Assign to..." />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="unassigned">Unassigned</SelectItem>
                                                            {users?.map(user => (
                                                                <SelectItem key={user.id} value={user.id}>
                                                                    <div className="flex items-center gap-2">
                                                                        <User className="h-4 w-4" />
                                                                        {user.name}
                                                                    </div>
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <Button 
                                                        variant="ghost" 
                                                        size="icon" 
                                                        className="text-red-500 hover:text-red-700 hover:bg-red-50 h-8 w-8"
                                                        onClick={() => handleDeleteInvoice(inv.id)}
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                            {paginatedInvoices.length > 0 && (
                                <div className="flex items-center justify-between p-2 mt-4">
                                    <div className="text-sm text-muted-foreground">{filteredInvoices.length} total invoices</div>
                                    <div className="flex items-center gap-4">
                                        <div className="flex items-center gap-2">
                                            <p className="text-sm font-medium">Rows per page</p>
                                            <Select value={`${pagination.pageSize}`} onValueChange={(value) => setPagination(prev => ({...prev, pageSize: Number(value), pageIndex: 0}))}>
                                                <SelectTrigger className="h-8 w-[70px]"><SelectValue placeholder={`${pagination.pageSize}`} /></SelectTrigger>
                                                <SelectContent side="top">
                                                    {[10, 20, 50, 100].map(size => (<SelectItem key={size} value={`${size}`}>{size}</SelectItem>))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="text-sm font-medium">Page {pagination.pageIndex + 1} of {pageCount}</div>
                                        <div className="flex items-center gap-1">
                                            <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: 0}))} disabled={pagination.pageIndex === 0}><ChevronsLeft className="h-4 w-4" /></Button>
                                            <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex - 1}))} disabled={pagination.pageIndex === 0}><ChevronLeft className="h-4 w-4" /></Button>
                                            <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: prev.pageIndex + 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight className="h-4 w-4" /></Button>
                                            <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(prev => ({...prev, pageIndex: pageCount - 1}))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight className="h-4 w-4" /></Button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
