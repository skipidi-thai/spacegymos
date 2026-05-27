
"use client";

import * as React from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Settings, 
  Save, 
  ShieldCheck, 
  RefreshCw, 
  Key, 
  Globe, 
  Copy, 
  Terminal, 
  Eye, 
  Server,
  Activity,
  User,
  Loader2,
  Webhook,
  Building,
  AlertCircle,
  Check
} from "lucide-react";
import { useDoc, useFirestore, useCollection, useMemoFirebase, addDocumentNonBlocking } from "@/firebase";
import { doc, collection, query, orderBy, limit, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { toast } from "@/hooks/use-toast";
import { testInBodyConnection, getServerPublicIP } from "@/actions/inbody";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Branch } from "@/lib/types";

export default function SettingsPage() {
  const db = useFirestore();
  const searchParams = useSearchParams();
  const router = useRouter();
  const branchId = searchParams.get('branchId');

  const [mounted, setMounted] = React.useState(false);
  const [apiKey, setApiKey] = React.useState("");
  const [account, setAccount] = React.useState("");
  const [webhookSecret, setWebhookSecret] = React.useState("");
  const [isTesting, setIsTesting] = React.useState(false);
  const [isSimulating, setIsSimulating] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [serverIP, setServerIP] = React.useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = React.useState("");
  const [copied, setCopied] = React.useState(false);

  // Fetch branches for selection
  const branchesQuery = useMemoFirebase(() => {
    if (!db) return null;
    return query(collection(db, 'branches'), orderBy('order', 'asc'));
  }, [db]);
  const { data: branches } = useCollection<Branch>(branchesQuery);

  // Use branch specific config
  const configRef = React.useMemo(() => (db && branchId) ? doc(db, "branches", branchId) : null, [db, branchId]);
  const { data: branchData, isLoading: isLoadingConfig } = useDoc<Branch>(configRef);

  // Fetch logs filtered by branch - now from subcollection
  const logsQuery = useMemoFirebase(() => {
    if (!db || !branchId) return null;
    return query(
      collection(db, "branches", branchId, "inbody_logs"), 
      orderBy("receivedAt", "desc"), 
      limit(20)
    );
  }, [db, branchId]);
  const { data: webhookLogs } = useCollection(logsQuery);

  React.useEffect(() => {
    setMounted(true);
    if (branchData?.inbody) {
      setApiKey(branchData.inbody.apiKey || "");
      setAccount(branchData.inbody.account || "");
      setWebhookSecret(branchData.inbody.webhookSecret || "");
    } else {
      setApiKey("");
      setAccount("");
      setWebhookSecret("");
    }
    getServerPublicIP().then(res => {
      if (res.success && res.ip) setServerIP(res.ip);
    });

    if (typeof window !== "undefined" && branchId) {
        setWebhookUrl(`${window.location.origin}/api/inbody/webhook/${branchId}`);
    }
  }, [branchData, branchId]);

  const handleSave = async () => {
    if (!configRef) return;
    setIsSaving(true);
    try {
      await updateDoc(configRef, {
        inbody: {
          apiKey: apiKey.trim(),
          account: account.trim(),
          webhookSecret: webhookSecret.trim(),
          updatedAt: new Date().toISOString()
        }
      });

      toast({
        title: "Settings Saved",
        description: `API configuration for ${branchData?.name} has been updated.`
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error Saving", description: e.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (!apiKey || !account) {
      toast({ variant: "destructive", title: "Missing Credentials", description: "Enter API Key and Account." });
      return;
    }
    setIsTesting(true);
    try {
      const result = await testInBodyConnection(apiKey, account);
      if (result.success) {
        toast({ title: "Connected!", description: result.message });
      } else {
        toast({ variant: "destructive", title: "Failed", description: result.message });
      }
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSimulateWebhook = async () => {
    if (!db || !branchId) return;
    setIsSimulating(true);
    try {
      const logsRef = collection(db, "branches", branchId, "inbody_logs");
      await addDocumentNonBlocking(logsRef, {
        UserID: "SIM_TEST",
        receivedAt: Date.now(),
        createdAt: serverTimestamp(),
        syncMethod: 'simulation',
        rawData: { WT: "70.0", AGE: "25", simulation: true }
      });
      toast({ title: "Simulation Logged" });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Simulation Failed", description: e.message });
    } finally {
      setIsSimulating(false);
    }
  };

  const handleBranchChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('branchId', value);
    router.push(`?${params.toString()}`);
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ title: "Copied!" });
  }

  const getSyncLabel = (method: string) => {
    if (!method) return "Cloud Sync";
    const m = method.toLowerCase();
    if (m === 'cloud_webhook') return "Cloud Sync";
    if (m.includes('manual') || m.includes('pull') || m.includes('fetch')) return "Manual Pull";
    return method;
  };

  if (!mounted) return null;

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl space-y-8 text-slate-900 font-body">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="space-y-1 text-left">
          <h1 className="text-3xl font-black italic text-primary flex items-center gap-3 uppercase tracking-tighter">
            <Settings size={32} /> API Configuration
          </h1>
          <p className="text-slate-500 font-bold italic ml-1">Setup your InBody WebAPI credentials</p>
        </div>
        <div className="flex gap-2 items-center">
          <Select value={branchId || ''} onValueChange={handleBranchChange}>
            <SelectTrigger className="w-[200px] h-11 rounded-xl bg-white border-slate-200">
              <div className="flex items-center gap-2">
                <Building className="h-4 w-4 text-slate-400" />
                <SelectValue placeholder="เลือกสาขา" />
              </div>
            </SelectTrigger>
            <SelectContent>
              {branches?.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={handleTest} disabled={isTesting || !apiKey} className="rounded-2xl font-bold uppercase h-11 border-slate-200 px-6">
            {isTesting ? <RefreshCw className="animate-spin mr-2" /> : <ShieldCheck className="mr-2" />} Test
          </Button>
          <Button onClick={handleSave} disabled={isSaving || !branchId || isLoadingConfig} className="rounded-2xl font-bold uppercase h-11 bg-primary hover:bg-primary/90 text-white shadow-lg px-8">
            {isSaving ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2" />} Save
          </Button>
        </div>
      </div>

      {!branchId ? (
        <Card className="p-20 text-center flex flex-col items-center gap-4 border-dashed rounded-[40px]">
          <Building className="h-16 w-16 text-slate-200" />
          <div className="space-y-1">
            <h3 className="text-xl font-bold text-slate-800">Please Select a Branch</h3>
            <p className="text-slate-500">กรุณาเลือกสาขาที่ด้านบนเพื่อดูและจัดการการตั้งค่า API</p>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-left">
            <Card className="md:col-span-2 p-8 rounded-[32px] border-none shadow-sm bg-white space-y-8">
              <div className="space-y-6 text-left">
                <div className="flex items-center gap-2 mb-2 text-left">
                  <Key className="text-primary" size={20} />
                  <h3 className="font-black uppercase italic tracking-tight text-slate-800">1. Credentials</h3>
                </div>
                
                <div className="space-y-2 text-left">
                  <Label className="font-black text-[10px] uppercase text-slate-400 tracking-widest ml-1">WEBAPI KEY</Label>
                  <Input 
                    value={apiKey} 
                    onChange={(e) => setApiKey(e.target.value)} 
                    placeholder="API Key"
                    type="password"
                    className="h-14 rounded-2xl bg-slate-50 border-none font-bold text-lg"
                  />
                </div>

                <div className="space-y-2 text-left">
                  <Label className="font-black text-[10px] uppercase text-slate-400 tracking-widest ml-1">ACCOUNT ID</Label>
                  <Input 
                    value={account} 
                    onChange={(e) => setAccount(e.target.value)} 
                    placeholder="Account ID"
                    className="h-14 rounded-2xl bg-slate-50 border-none font-bold text-lg"
                  />
                </div>

                <div className="space-y-2 text-left">
                  <Label className="font-black text-[10px] uppercase text-slate-400 tracking-widest ml-1 flex items-center gap-2">
                    <Webhook size={14} /> WEBHOOK SECRET
                  </Label>
                  <Input 
                    value={webhookSecret} 
                    onChange={(e) => setWebhookSecret(e.target.value)} 
                    placeholder="Webhook Secret"
                    className="h-14 rounded-2xl bg-slate-50 border-none font-bold text-lg"
                  />
                </div>
              </div>
            </Card>

            <Card className="p-8 rounded-[32px] border-none shadow-sm bg-primary text-white space-y-6 relative overflow-hidden flex flex-col justify-between text-left">
              <div className="relative z-10 space-y-6 text-left">
                <div className="flex items-center gap-2 text-left">
                  <Server size={20} />
                  <h3 className="font-black uppercase italic tracking-tight text-white">Gateway Information</h3>
                </div>
                
                <div className="space-y-3 text-left">
                  <Label className="text-[10px] font-black uppercase tracking-widest opacity-70">Branch Webhook URL</Label>
                  <div className="bg-white/10 p-4 rounded-2xl font-mono text-[10px] border border-white/20 relative break-all pr-10">
                    {webhookUrl || "Loading..."}
                    <Button 
                        size="icon" 
                        variant="ghost" 
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 hover:bg-white/20 text-white"
                        onClick={() => copyText(webhookUrl)}
                    >
                        {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                    </Button>
                  </div>
                </div>

                <div className="space-y-3 text-left">
                  <Label className="text-[10px] font-black uppercase tracking-widest opacity-70">Server Public IP (Whitelist this)</Label>
                  <div className="bg-white/10 p-4 rounded-2xl font-mono text-sm border border-white/20 relative">
                    {serverIP || "Detecting..."}
                    {serverIP && (
                      <Button 
                        size="icon" 
                        variant="ghost" 
                        className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 hover:bg-white/20 text-white"
                        onClick={() => copyText(serverIP)}
                      >
                        <Copy size={14} />
                      </Button>
                    )}
                  </div>
                  <p className="text-[10px] opacity-70 leading-tight">
                    * สำคัญ: ต้องนำ IP นี้ไปลงทะเบียนที่ LookinBody Portal เมนู Setup &rarr; IP Management เพื่อแก้ปัญหา 401 Unauthorized
                  </p>
                </div>

                <Button 
                  onClick={handleSimulateWebhook} 
                  disabled={isSimulating}
                  variant="secondary" 
                  className="w-full h-12 rounded-xl font-black uppercase tracking-widest text-[10px] bg-white/20 hover:bg-white/30 text-white border-none"
                >
                  {isSimulating ? <Loader2 className="animate-spin mr-2" /> : <Activity className="mr-2" />} Simulate Sync
                </Button>
              </div>
              <Globe className="absolute -bottom-10 -right-10 opacity-10" size={240} />
            </Card>
          </div>

          <Card className="rounded-[40px] border-none shadow-sm bg-white overflow-hidden text-left">
            <div className="p-8 border-b border-slate-50 flex justify-between items-center bg-white text-left">
              <div className="flex items-center gap-3 text-left">
                <Terminal className="text-primary" size={24} />
                <h3 className="font-black text-xl uppercase italic tracking-tighter text-slate-800">Branch Activity Logs</h3>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/50">
                  <TableRow className="border-none">
                    <TableHead className="font-black text-[10px] uppercase py-6 pl-8 text-left">Time</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-left">User ID</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-left">Method</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-right pr-8">JSON</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {webhookLogs && webhookLogs.length > 0 ? webhookLogs.map((log) => (
                    <TableRow key={log.id} className="border-b border-slate-50">
                      <TableCell className="font-bold text-slate-400 py-6 pl-8 text-left">
                        {log.receivedAt ? new Date(log.receivedAt).toLocaleString('th-TH') : '-'}
                      </TableCell>
                      <TableCell className="font-black text-slate-800 text-left">{log.UserID || 'System'}</TableCell>
                      <TableCell className="text-left text-primary font-black text-[10px] uppercase">
                        {getSyncLabel(log.syncMethod)}
                      </TableCell>
                      <TableCell className="text-right pr-8">
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button size="icon" variant="ghost" className="rounded-xl hover:bg-primary/10 text-primary">
                              <Eye size={18} />
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="sm:max-w-[600px] rounded-[32px] border-none p-10 bg-slate-900 text-white">
                            <DialogHeader>
                              <DialogTitle className="text-2xl font-black italic uppercase text-primary mb-4 flex items-center gap-2 text-left">
                                <Terminal size={24} /> Raw Data
                              </DialogTitle>
                            </DialogHeader>
                            <div className="bg-slate-800 p-6 rounded-2xl font-mono text-[11px] text-emerald-400 overflow-auto max-h-[400px] text-left">
                              <pre>{JSON.stringify(log.rawData || log, null, 2)}</pre>
                            </div>
                          </DialogContent>
                        </Dialog>
                      </TableCell>
                    </TableRow>
                  )) : (
                    <TableRow>
                      <TableCell colSpan={4} className="h-40 text-center text-slate-400 font-bold uppercase tracking-widest opacity-30">
                        No activity found for this branch
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
