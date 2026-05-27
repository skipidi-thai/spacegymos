'use client';
import { cn } from "@/lib/utils";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
    FileText, 
    ArrowLeft, 
    Activity,
    Trash2,
    CheckCircle2,
    AlertCircle,
    Loader2,
    ClipboardCopy,
    Search,
    Plug,
    Unplug,
    Power,
    PowerOff,
    ChevronDown,
    ChevronUp,
    User,
    XCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFirestore, useCollection, useDoc, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, limit, doc, updateDoc, writeBatch, deleteDoc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';

interface Props {
    params: Promise<{
        branchId: string;
    }>;
}

export default function BranchWebhookExperimentPage({ params }: Props) {
    const router = useRouter();
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const unwrappedParams = React.use(params);
    const branchId = unwrappedParams.branchId;
    
    const [isClearing, setIsClearing] = useState(false);
    const [webhookUrl, setWebhookUrl] = useState('');
    const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
    const [isDeletingLog, setIsDeletingLog] = useState<string | null>(null);
    
    // Webhook Connection State
    const [isTogglingConnection, setIsTogglingConnection] = useState(false);

    // --- Search GHL Contacts State ---
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<any>(null);

    // --- API Connection Test State ---
    const [isTestingConnection, setIsTestingConnection] = useState(false);
    const [connectionStatus, setConnectionStatus] = useState<'idle' | 'success' | 'error'>('idle');

    useEffect(() => {
        if (typeof window !== 'undefined') {
            setWebhookUrl(`${window.location.origin}/api/ghl/contacts-v2-webhook/${branchId}`);
        }
    }, [branchId]);

    const branchQuery = useMemoFirebase(() => (
        firestore ? doc(firestore, 'branches', branchId) : null
    ), [firestore, branchId]);
    const { data: branch } = useDoc(branchQuery);

    const isWebhookConnected = branch?.ghlContactsV2WebhookConnected === true;

    const logsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(
            collection(firestore, 'experiments', 'ghl_webhooks', 'branches', branchId, 'v2_contact_sync_logs'),
            orderBy('receivedAt', 'desc'),
            limit(100)
        );
    }, [firestore, branchId]);

    const { data: logs, isLoading: isLogsLoading } = useCollection(logsQuery);

    const handleCopy = async (text: string) => {
        try {
            if (navigator?.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                toast({ title: 'Copied to clipboard!' });
            } else {
                const textArea = document.createElement("textarea");
                textArea.value = text;
                textArea.style.top = "0";
                textArea.style.left = "0";
                textArea.style.position = "fixed";
                document.body.appendChild(textArea);
                textArea.focus();
                textArea.select();
                try {
                  document.execCommand('copy');
                  toast({ title: 'Copied!' });
                } catch (err) {
                  toast({ variant: 'destructive', title: 'Copy Failed' });
                }
                document.body.removeChild(textArea);
            }
        } catch (err) {
          toast({ variant: 'destructive', title: 'Copy Failed' });
        }
    };

    const handleCopyWebhookUrl = () => {
        if (!webhookUrl) return;
        handleCopy(webhookUrl);
    };

    const handleDeleteSingleLog = async (logId: string) => {
        if (!firestore || !branchId) return;
        if (!confirm('Are you sure you want to delete this specific log entry?')) return;
        
        setIsDeletingLog(logId);
        try {
            const logRef = doc(firestore, 'experiments', 'ghl_webhooks', 'branches', branchId, 'v2_contact_sync_logs', logId);
            await deleteDoc(logRef);
            toast({ title: "Log Deleted" });
        } catch (error: any) {
            toast({ variant: "destructive", title: "Delete Failed", description: error.message });
        } finally {
            setIsDeletingLog(null);
        }
    };

    const handleClearLogs = async () => {
        if (!firestore || !logs || logs.length === 0) return;
        if (!confirm(`Are you sure you want to clear all experiment logs?`)) return;

        setIsClearing(true);
        try {
            const batch = writeBatch(firestore);
            logs.forEach(log => {
                const logRef = doc(firestore, 'experiments', 'ghl_webhooks', 'branches', branchId, 'v2_contact_sync_logs', log.id);
                batch.delete(logRef);
            });
            await batch.commit();
            toast({ title: "Logs Cleared" });
        } catch (error: any) {
            toast({ variant: "destructive", title: "Clear Failed", description: error.message });
        } finally {
            setIsClearing(false);
        }
    };

    const handleToggleWebhookConnection = async () => {
        if (!firestore || !branchId) return;
        setIsTogglingConnection(true);
        const newState = !isWebhookConnected;
        try {
            await updateDoc(doc(firestore, 'branches', branchId), {
                ghlContactsV2WebhookConnected: newState
            });
            toast({ title: newState ? "Webhook Connected" : "Webhook Disconnected", variant: newState ? "default" : "destructive" });
        } catch (error: any) {
            toast({ variant: "destructive", title: "Action Failed", description: error.message });
        } finally {
            setIsTogglingConnection(false);
        }
    };

    const handleTestConnection = async () => {
        if (!branch?.contactsV2ApiKey || !branch?.contactsLocationId) {
            toast({ variant: 'destructive', title: "Missing API Key" });
            return;
        }
        setIsTestingConnection(true);
        setConnectionStatus('idle');
        try {
            const response = await fetch(`/api/ghl/contacts?limit=1`, {
                method: 'GET',
                headers: {
                    'x-ghl-api-key': branch.contactsV2ApiKey,
                    'x-ghl-api-version': 'v2',
                    'x-ghl-location-id': branch.contactsLocationId
                }
            });
            if (!response.ok) throw new Error('Connection failed');
            setConnectionStatus('success');
            toast({ title: "Connection Successful" });
        } catch (error: any) {
            setConnectionStatus('error');
            toast({ variant: "destructive", title: "Connection Failed" });
        } finally {
            setIsTestingConnection(false);
        }
    };

    const handleSearchContact = async () => {
        if (!branch?.contactsV2ApiKey || !branch?.contactsLocationId) {
            toast({ variant: 'destructive', title: "Missing API Key" });
            return;
        }
        setIsSearching(true);
        try {
            const isContactId = searchQuery.trim().length > 18 && !searchQuery.includes('@') && !searchQuery.includes(' ');
            const params = new URLSearchParams();
            if (searchQuery.trim()) {
                if (isContactId) params.append('contactId', searchQuery.trim());
                else params.append('query', searchQuery.trim());
            } else params.append('limit', '20');

            const response = await fetch(`/api/ghl/contacts?${params.toString()}`, {
                method: 'GET',
                headers: {
                    'x-ghl-api-key': branch.contactsV2ApiKey,
                    'x-ghl-api-version': 'v2', 
                    'x-ghl-location-id': branch.contactsLocationId 
                }
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.message || 'Failed');
            setSearchResults(data);
            toast({ title: "Fetch Complete" });
        } catch (error: any) {
            setSearchResults({ error: error.message });
            toast({ variant: "destructive", title: "API Error" });
        } finally {
            setIsSearching(false);
        }
    };

    return (
        <div className="p-4 sm:p-8 space-y-6 max-w-7xl mx-auto text-slate-900 font-body text-left">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                <div className="flex items-center gap-4 text-left">
                    <Button variant="outline" onClick={() => router.back()} className="rounded-xl text-slate-900">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        กลับ
                    </Button>
                    <div className="text-left">
                        <h2 className="text-3xl font-black tracking-tight text-slate-900 flex items-center gap-2 text-left uppercase">
                            <Activity className="h-8 w-8 text-amber-500" />
                            GHL Webhook Logs
                        </h2>
                        <p className="text-slate-500 font-medium text-sm text-left uppercase tracking-tight">
                            {branch ? `Branch: ${branch.name} - ประวัติการซิงค์ข้อมูล Webhook` : 'กำลังโหลด...'}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <Button 
                        variant="destructive" 
                        onClick={handleClearLogs} 
                        disabled={isClearing || !logs || logs.length === 0}
                        className="rounded-xl shadow-sm gap-2 font-bold uppercase text-xs"
                    >
                        {isClearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        Clear Logs
                    </Button>
                </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-6">
                    <Card className={cn(
                        "border shadow-sm rounded-3xl overflow-hidden transition-all duration-500",
                        isWebhookConnected ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200 bg-slate-50"
                    )}>
                        <CardContent className="p-6 text-left">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
                                <div>
                                    <div className="flex items-center gap-3 mb-1 text-left">
                                        <div className={cn(
                                            "p-2 rounded-xl shrink-0 transition-colors",
                                            isWebhookConnected ? "bg-emerald-100 text-emerald-600" : "bg-slate-200 text-slate-500"
                                        )}>
                                            <WebhookIcon connected={isWebhookConnected} />
                                        </div>
                                        <h4 className="text-lg font-black uppercase tracking-tight text-slate-900">Webhook Connection</h4>
                                    </div>
                                    <p className="text-sm font-medium text-slate-500 mt-2 text-left">
                                        {isWebhookConnected 
                                            ? "Currently accepting and logging incoming payloads." 
                                            : "Disconnected. Webhook endpoint will reject incoming requests."}
                                    </p>
                                </div>
                                <Button 
                                    onClick={handleToggleWebhookConnection}
                                    disabled={isTogglingConnection}
                                    variant={isWebhookConnected ? "destructive" : "default"}
                                    className={cn("shrink-0 gap-2 font-bold rounded-xl h-11", !isWebhookConnected && "bg-emerald-500 hover:bg-emerald-600")}
                                >
                                    {isTogglingConnection ? <Loader2 className="h-4 w-4 animate-spin" /> : (isWebhookConnected ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />)}
                                    {isWebhookConnected ? 'Disconnect' : 'Connect'}
                                </Button>
                            </div>
                            
                            <div className="space-y-2 text-left">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-400">Endpoint URL (GHL Workflow)</label>
                                <div className="flex items-center gap-2">
                                    <code className={cn(
                                        "text-sm font-mono flex-1 truncate px-4 py-3 rounded-xl border transition-colors",
                                        isWebhookConnected ? "bg-white border-emerald-200 text-slate-700" : "bg-slate-100 border-slate-200 text-slate-400"
                                    )}>
                                        {webhookUrl || 'Loading URL...'}
                                    </code>
                                    <Button variant="outline" size="icon" onClick={handleCopyWebhookUrl} className="shrink-0 rounded-xl h-11 w-11 bg-white">
                                        <ClipboardCopy size={18} />
                                    </Button>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-none shadow-sm bg-white rounded-3xl overflow-hidden text-left flex flex-col">
                        <CardHeader className="bg-slate-50/50 border-b p-6 flex flex-row items-center justify-between sticky top-0 z-10 text-left">
                            <div className="text-left">
                                <CardTitle className="text-lg font-black uppercase tracking-tight text-slate-800">Sync History</CardTitle>
                                <CardDescription className="text-xs font-bold uppercase tracking-widest text-slate-400">
                                    {logs?.length || 0} Events Received
                                </CardDescription>
                            </div>
                            {isLogsLoading && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
                        </CardHeader>
                        
                        <CardContent className="p-0 text-left flex-1 min-h-[400px]">
                            <ScrollArea className="h-[600px] w-full text-left bg-slate-50/30">
                                {!logs || logs.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center h-full p-10 text-slate-400 gap-4 text-center">
                                        <FileText size={32} strokeWidth={1.5} className="opacity-20" />
                                        <p className="font-bold uppercase tracking-widest text-xs">No logs found</p>
                                    </div>
                                ) : (
                                    <div className="p-4 space-y-3 text-left">
                                        {logs.map((log: any) => (
                                            <div key={log.id} className="bg-white border rounded-2xl p-4 shadow-sm hover:shadow-md transition-all text-left overflow-hidden">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-3 text-left flex-1 min-w-0">
                                                        <div className={cn("p-1.5 rounded-lg shrink-0", log.status === 'success' ? "bg-emerald-50 text-emerald-500" : "bg-rose-50 text-rose-500")}>
                                                            {log.status === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                                                        </div>
                                                        <div className="text-left flex-1 min-w-0">
                                                            <div className="flex flex-col">
                                                                <span className="font-black text-[13px] text-slate-800 truncate">
                                                                    Contact: "{log.contactName || 'Unknown'}"
                                                                </span>
                                                                <div className="flex items-center gap-2 mt-0.5">
                                                                    <Badge variant="outline" className="text-[9px] font-mono uppercase h-4 px-1 shrink-0">ID: {log.contactId}</Badge>
                                                                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-tight">
                                                                        {log.receivedAt ? format(new Date(log.receivedAt), 'dd MMM yyyy, HH:mm:ss') : '-'}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1 shrink-0 ml-2">
                                                        <Button 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            className="h-8 w-8 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleDeleteSingleLog(log.id);
                                                            }}
                                                            disabled={isDeletingLog === log.id}
                                                            title="Delete this log"
                                                        >
                                                            {isDeletingLog === log.id ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                                                        </Button>
                                                        <Button 
                                                            variant="ghost" 
                                                            size="sm" 
                                                            className="h-8 w-8 p-0 rounded-lg text-slate-400 hover:bg-slate-100"
                                                            onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                                                        >
                                                            {expandedLogId === log.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                                        </Button>
                                                    </div>
                                                </div>

                                                {expandedLogId === log.id && (
                                                    <div className="mt-4 animate-in slide-in-from-top-2 duration-200 border-t pt-4">
                                                        <div className="bg-slate-900 rounded-xl p-4 overflow-x-auto text-left relative">
                                                            <div className="absolute right-3 top-3 z-10">
                                                                <Button 
                                                                    variant="ghost" 
                                                                    size="icon" 
                                                                    className="h-7 w-7 text-slate-500 hover:text-white bg-slate-900/50 backdrop-blur-sm"
                                                                    onClick={() => handleCopy(JSON.stringify(log.payload || {}, null, 2))}
                                                                >
                                                                    <ClipboardCopy size={14} />
                                                                </Button>
                                                            </div>
                                                            <pre className="text-[11px] text-emerald-400 font-mono leading-relaxed">
                                                                {JSON.stringify(log.payload || { message: "No payload stored" }, null, 2)}
                                                            </pre>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </ScrollArea>
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-6 flex flex-col text-left">
                     <Card className="border-none shadow-sm bg-white rounded-3xl overflow-hidden flex-1 flex flex-col text-left">
                        <CardHeader className="bg-slate-50/50 border-b p-6 text-left">
                            <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                                <div className="text-left">
                                    <CardTitle className="text-lg font-black uppercase tracking-tight text-slate-800">Contact API Tester</CardTitle>
                                    <CardDescription className="text-xs font-bold text-slate-500 mt-1 uppercase tracking-tight">ดึงข้อมูลผ่าน GHL Contacts API v2</CardDescription>
                                </div>
                                <Button 
                                    variant={connectionStatus === 'success' ? "default" : "outline"}
                                    onClick={handleTestConnection}
                                    disabled={isTestingConnection}
                                    className={cn("shrink-0 gap-2 font-bold", connectionStatus === 'success' && "bg-emerald-500 text-white border-none")}
                                >
                                    {isTestingConnection ? <Loader2 className="h-4 w-4 animate-spin" /> : (connectionStatus === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <Plug className="h-4 w-4" />)}
                                    {connectionStatus === 'success' ? 'Connected' : 'Test API'}
                                </Button>
                            </div>
                            
                            <div className="mt-4 flex items-center gap-2">
                                <div className="relative flex-1">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                    <Input 
                                        placeholder="Contact ID, Name, Email..." 
                                        className="pl-9 bg-white h-11 rounded-xl"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && handleSearchContact()}
                                    />
                                </div>
                                <Button onClick={handleSearchContact} disabled={isSearching} className="h-11 rounded-xl px-6 font-bold uppercase text-xs">Fetch</Button>
                            </div>
                        </CardHeader>
                        
                        <CardContent className="p-0 bg-slate-900 flex-1 min-h-[500px] relative text-left">
                            {isSearching && (
                                <div className="absolute inset-0 bg-slate-900/80 z-10 flex flex-col items-center justify-center text-emerald-400 backdrop-blur-sm text-center">
                                    <Loader2 className="h-8 w-8 animate-spin mb-4" />
                                    <p className="font-mono text-sm uppercase tracking-widest">Fetching GHL v2...</p>
                                </div>
                            )}
                            <ScrollArea className="h-full max-h-[700px] w-full p-6 text-left">
                                {searchResults ? (
                                    <pre className="text-xs text-emerald-400 font-mono leading-relaxed pb-10">
                                        {JSON.stringify(searchResults, null, 2)}
                                    </pre>
                                ) : (
                                    <div className="h-full flex flex-col items-center justify-center text-slate-600 font-mono text-[10px] mt-20 gap-2 opacity-50 text-center uppercase tracking-widest">
                                        <p>// Awaiting command...</p>
                                    </div>
                                )}
                            </ScrollArea>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}

function WebhookIcon({ connected }: { connected: boolean }) {
    return connected ? <Activity size={24} /> : <Unplug size={24} />;
}
