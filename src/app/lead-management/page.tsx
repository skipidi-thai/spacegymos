
"use client";

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { 
  Terminal, 
  RefreshCcw, 
  Code, 
  Clock, 
  UserCheck, 
  PhoneCall, 
  Mail, 
  Facebook, 
  X, 
  ChevronRight,
  User as UserIcon,
  Phone,
  FileJson,
  CheckCircle2,
  Info,
  Loader2,
  ShieldCheck,
  ClipboardList,
  Building
} from 'lucide-react';
import { collection, query, orderBy, limit, onSnapshot, where } from 'firebase/firestore';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Branch } from '@/lib/types';

interface MetaLead {
  id: string;
  metaLeadId: string;
  branchId: string;
  name: string;
  email: string;
  phone: string;
  source: string;
  formResponses: Record<string, any>;
  status: string;
  createdAt: string;
}

export default function LeadsPage() {
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const branchId = searchParams.get('branchId');
  
  const [leads, setLeads] = useState<MetaLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLead, setSelectedLead] = useState<MetaLead | null>(null);
  const [showJson, setShowJson] = useState(false);
  const firestore = useFirestore();

  // Fetch branches for the selector
  const branchesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
  }, [firestore]);
  const { data: branches } = useCollection<Branch>(branchesQuery);

  const currentBranchName = useMemo(() => {
    if (!branchId || !branches) return 'All Branches';
    return branches.find(b => b.id === branchId)?.name || 'Unknown Branch';
  }, [branchId, branches]);

  useEffect(() => {
    if (!firestore) return;

    setLoading(true);
    
    let q = query(
      collection(firestore, 'meta_leads'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    // Apply branch filter if branchId is present in URL
    if (branchId && branchId !== 'all') {
      q = query(
        collection(firestore, 'meta_leads'),
        where('branchId', '==', branchId),
        orderBy('createdAt', 'desc'),
        limit(100)
      );
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as MetaLead[];
      setLeads(leadsData);
      setLoading(false);
    }, (err) => {
      console.error("Leads Snapshot Error:", err);
      setLoading(false);
      // If index is missing, handle gracefully
      if (err.code === 'failed-precondition') {
        toast({
          variant: "destructive",
          title: "Database Index Required",
          description: "A composite index is needed for this query. Please check Firebase console."
        });
      }
    });

    return () => unsubscribe();
  }, [firestore, branchId, toast]);

  const handleBranchChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'all') {
      params.delete('branchId');
    } else {
      params.set('branchId', value);
    }
    router.push(`?${params.toString()}`);
  };

  const getStatusBadge = (status: string) => {
    const s = String(status || '').toLowerCase();
    switch (s) {
      case 'new': return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case 'contacted': return "bg-blue-500/10 text-blue-400 border-blue-500/20";
      default: return "bg-slate-500/10 text-slate-400 border-slate-500/20";
    }
  };

  const formatTime = (isoString: string) => {
    if (!isoString) return '-';
    try {
        const d = new Date(isoString);
        if (isNaN(d.getTime())) return '-';
        return d.toLocaleString('th-TH', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        });
    } catch (e) {
        return '-';
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 p-4 sm:p-8 space-y-6 text-left font-body text-slate-100">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
            <UserCheck className="h-6 w-6 text-emerald-400" />
          </div>
          <div className="text-left">
            <h1 className="text-2xl font-black tracking-tight text-slate-100 uppercase">Lead Management</h1>
            <div className="flex items-center gap-2 mt-0.5">
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-none text-[10px] font-bold px-2 py-0 h-5">
                    {currentBranchName.toUpperCase()}
                </Badge>
                <p className="text-slate-500 text-[11px] font-bold uppercase tracking-widest">Real-time Meta Ads Sync</p>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
            <Select value={branchId || 'all'} onValueChange={handleBranchChange}>
              <SelectTrigger className="w-[200px] bg-slate-900 border-slate-800 text-slate-200">
                <div className="flex items-center gap-2">
                  <Building className="h-4 w-4 text-emerald-400" />
                  <SelectValue placeholder="เลือกสาขา" />
                </div>
              </SelectTrigger>
              <SelectContent className="bg-slate-900 border-slate-800 text-slate-200">
                <SelectItem value="all">ทุกสาขา (All Branches)</SelectItem>
                {branches?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Badge variant="outline" className="hidden sm:inline-flex bg-slate-900 text-slate-400 border-slate-800 font-mono text-[10px] px-3 py-1.5 h-auto">
                v21.0 API ACTIVE
            </Badge>
            <Button variant="ghost" size="icon" onClick={() => setLoading(true)} className="text-slate-500 hover:text-emerald-400">
                <RefreshCcw className={cn("h-4 w-4", loading && "animate-spin")} />
            </Button>
        </div>
      </div>

      {/* Main Table Card */}
      <Card className="border-slate-900 bg-slate-900/40 shadow-2xl rounded-2xl overflow-hidden backdrop-blur-sm">
        <CardHeader className="bg-slate-900/60 border-b border-slate-800/50 py-4 px-6 flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-500 flex items-center gap-2">
            <Clock className="h-3.5 w-3.5" />
            Meta Lead Entries (v21.0 API)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 text-slate-900">
          {loading && leads.length === 0 ? (
            <div className="p-20 text-center flex flex-col items-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
              <p className="text-slate-500 font-bold uppercase text-[10px] tracking-widest">Fetching leads...</p>
            </div>
          ) : leads.length === 0 ? (
            <div className="p-24 text-center text-slate-600 font-bold uppercase tracking-[0.2em] italic">
              <UserCheck className="h-12 w-12 mx-auto mb-4 opacity-10" />
              <p className="text-sm">No leads recorded for this branch</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px] font-medium border-separate border-spacing-0">
                <thead className="bg-slate-900/80 text-slate-500 border-b border-slate-800">
                  <tr>
                    <th className="p-4 pl-6 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Date/Time</th>
                    <th className="p-4 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Lead ID</th>
                    <th className="p-4 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Name</th>
                    <th className="p-4 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Email</th>
                    <th className="p-4 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Phone</th>
                    <th className="p-4 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Source</th>
                    <th className="p-4 uppercase tracking-widest font-black text-[10px] border-b border-slate-800">Status</th>
                    <th className="p-4 pr-6 uppercase tracking-widest font-black text-[10px] border-b border-slate-800 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300 divide-y divide-slate-800/30">
                  {leads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-slate-800/20 transition-all group">
                      <td className="p-4 pl-6 whitespace-nowrap font-bold text-slate-400 group-hover:text-slate-200">
                        {formatTime(lead.createdAt)}
                      </td>
                      <td className="p-4 font-mono text-[10px] text-slate-600 group-hover:text-slate-400">
                        {lead.metaLeadId ? lead.metaLeadId.substring(0, 10) + "..." : "N/A"}
                      </td>
                      <td className="p-4 text-left font-black text-slate-200 uppercase tracking-tight">
                        {lead.name}
                      </td>
                      <td className="p-4 text-left">
                        <div className='flex items-center gap-2 text-slate-500 group-hover:text-slate-300'>
                            <Mail className='h-3 w-3 opacity-50'/>
                            {lead.email || 'N/A'}
                        </div>
                      </td>
                      <td className="p-4 text-left">
                        <div className='flex items-center gap-2 text-slate-500 group-hover:text-slate-300'>
                            <Phone className='h-3 w-3 opacity-50'/>
                            {lead.phone || 'N/A'}
                        </div>
                      </td>
                      <td className="p-4 text-left">
                        <Badge variant="outline" className="bg-slate-900 text-slate-500 border-slate-800 px-2 py-0 h-5 font-black uppercase text-[9px] tracking-tighter truncate max-w-[120px]">
                          {lead.source}
                        </Badge>
                      </td>
                      <td className="p-4 text-left">
                        <Badge className={cn("px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border", getStatusBadge(lead.status))}>
                          {lead.status || 'New'}
                        </Badge>
                      </td>
                      <td className="p-4 pr-6 text-right">
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-8 gap-2 text-emerald-400/60 hover:text-emerald-400 hover:bg-emerald-500/10 font-black uppercase text-[10px] tracking-widest rounded-lg"
                          onClick={() => { setSelectedLead(lead); setShowJson(false); }}
                        >
                          View Details
                          <ChevronRight className="h-3 w-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Details Dialog */}
      <Dialog open={!!selectedLead} onOpenChange={(open) => !open && setSelectedLead(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col bg-[#0B0F1A] text-slate-100 border-slate-800 rounded-[2.5rem] p-0 shadow-2xl ring-1 ring-white/10 [&>button]:hidden">
          <DialogHeader className="border-b border-slate-800/50 p-8 pb-6 text-left relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-3xl -mr-16 -mt-16"></div>
            <div className="flex items-center justify-between relative z-10">
                <div className="space-y-1">
                    <DialogTitle className="flex items-center gap-3 font-black text-2xl text-emerald-400 uppercase tracking-tight text-left">
                        <Code className="h-6 w-6" strokeWidth={3} />
                        Lead Profile & Responses
                    </DialogTitle>
                    <DialogDescription className="text-slate-500 font-bold text-xs uppercase tracking-widest text-left">
                        Lead ID: {selectedLead?.metaLeadId} | From: {selectedLead?.source}
                    </DialogDescription>
                </div>
                <div className="flex flex-col items-end gap-2">
                    <button onClick={() => setSelectedLead(null)} className="p-2 hover:bg-slate-800 rounded-full text-slate-500 transition-colors">
                        <X size={24} />
                    </button>
                    <Badge className={cn("px-3 py-1 rounded-lg font-black uppercase text-[10px] tracking-[0.2em] shadow-sm", getStatusBadge(selectedLead?.status))}>
                        {selectedLead?.status || 'NEW'}
                    </Badge>
                </div>
            </div>
          </DialogHeader>
          
          <div className="flex-1 overflow-hidden p-8 pt-6 grid grid-cols-1 md:grid-cols-3 gap-8">
            
            {/* Left side: Customer Info */}
            <div className='md:col-span-1 space-y-6'>
                <div className='bg-slate-900/40 border border-slate-800 rounded-3xl p-6 space-y-6 text-left relative overflow-hidden'>
                    <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500/50"></div>
                    <h3 className='text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] mb-2'>Customer Info</h3>
                    
                    <div className='space-y-4'>
                        <div className='space-y-1 text-left'>
                            <span className='text-[10px] font-bold text-slate-500 uppercase tracking-widest'>Full Name</span>
                            <p className='text-slate-100 text-lg font-black tracking-tight'>{selectedLead?.name || 'Unknown'}</p>
                        </div>
                        
                        <Separator className="bg-slate-800/50" />
                        
                        <div className='space-y-1.5 text-left'>
                            <span className='text-[10px] font-bold text-slate-500 uppercase tracking-widest'>Email Address</span>
                            <div className='flex items-center gap-2 text-emerald-400/80'><Mail className='h-4 w-4'/><p className='text-sm font-bold truncate'>{selectedLead?.email || 'N/A'}</p></div>
                        </div>
                        
                        <div className='space-y-1.5 text-left'>
                            <span className='text-[10px] font-bold text-slate-500 uppercase tracking-widest'>Phone Number</span>
                            <div className='flex items-center gap-2 text-emerald-400/80'><Phone className='h-4 w-4'/><p className='text-sm font-bold'>{selectedLead?.phone || 'N/A'}</p></div>
                        </div>
                    </div>
                </div>

                <div className='bg-slate-900/20 border border-dashed border-slate-800 rounded-2xl p-4 space-y-2 text-left'>
                    <div className='flex items-center gap-2 text-slate-500'><Clock size={14}/><span className='text-[10px] font-black uppercase tracking-widest'>Entry Timestamp</span></div>
                    <p className='text-xs font-bold text-slate-400'>{formatTime(selectedLead?.createdAt || '')}</p>
                </div>
            </div>

            {/* Right side: Form Responses or JSON */}
            <div className='md:col-span-2 flex flex-col min-h-0'>
                <div className='bg-slate-900/40 border border-slate-800 rounded-3xl flex flex-col flex-1 min-h-0 relative'>
                    <div className='p-6 pb-2 flex items-center justify-between'>
                        <h3 className='text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]'>{showJson ? 'Raw JSON Payload' : 'Form Responses'}</h3>
                        <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setShowJson(!showJson)}
                            className="h-7 px-3 text-[10px] font-black uppercase tracking-widest text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 rounded-lg gap-2"
                        >
                            {showJson ? <ClipboardList size={14} /> : <FileJson size={14} />}
                            {showJson ? 'Show List' : 'View JSON'}
                        </Button>
                    </div>
                    
                    <ScrollArea className='flex-1 p-6 pt-2 text-left'>
                        {showJson ? (
                            <div className='bg-black/40 rounded-xl p-4 font-mono text-[11px] leading-relaxed text-emerald-400/90 shadow-inner border border-white/5'>
                                <pre className="whitespace-pre-wrap">{JSON.stringify(selectedLead, null, 2)}</pre>
                            </div>
                        ) : (
                            <div className='space-y-4 font-mono text-[11px] leading-relaxed'>
                                {selectedLead?.formResponses ? Object.entries(selectedLead.formResponses).map(([key, value]) => (
                                    <div key={key} className='group flex flex-col gap-1 pb-3 border-b border-slate-800/50 last:border-none'>
                                        <span className='text-slate-500 font-bold uppercase tracking-widest text-[9px]'>{key}:</span>
                                        <span className='text-emerald-300/90 text-sm font-medium pl-1 break-words'>{String(value)}</span>
                                    </div>
                                )) : (
                                    <div className="py-10 text-center text-slate-600 italic">No responses recorded.</div>
                                )}
                            </div>
                        )}
                    </ScrollArea>
                </div>
            </div>
          </div>

          <DialogFooter className="p-6 bg-slate-900/20 border-t border-slate-800/50 flex justify-between items-center sm:justify-between">
            <p className='text-[9px] font-black text-slate-600 uppercase tracking-[0.2em] flex items-center gap-2'>
                <ShieldCheck size={12} className="text-emerald-500/50" />
                Meta API Connection Secured
            </p>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
