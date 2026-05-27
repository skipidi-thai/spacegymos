"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Activity, 
  RefreshCw, 
  Users,
  Search,
  Globe,
  Settings as SettingsIcon,
  Eye,
  Database as FetchIcon,
  Terminal,
  FileJson,
  Trash2,
  Loader2,
  Building
} from "lucide-react";
import { useCollection, useFirestore, useMemoFirebase, setDocumentNonBlocking, useDoc, deleteDocumentNonBlocking } from "@/firebase";
import { collection, query, orderBy, limit, serverTimestamp, doc, addDoc, where, getDocs } from "firebase/firestore";
import { toast } from "@/hooks/use-toast";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger,
  DialogFooter
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchInBodyData } from "@/actions/inbody";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function InBodyContent() {
  const db = useFirestore();
  const searchParams = useSearchParams();
  const branchId = searchParams.get("branchId");
  const defaultTab = searchParams.get("tab") || "members";
  
  const [mounted, setMounted] = React.useState(false);
  const [currentTab, setCurrentTab] = React.useState(defaultTab);
  
  // Config from branch
  const branchRef = React.useMemo(() => (db && branchId) ? doc(db, "branches", branchId) : null, [db, branchId]);
  const { data: branchData } = useDoc(branchRef);

  // Scans from branch subcollection
  const scansRef = useMemoFirebase(() => {
    if (!db || !branchId) return null;
    return collection(db, "branches", branchId, "inbody_scans");
  }, [db, branchId]);
  const { data: allScans, isLoading: isLoadingScans } = useCollection(scansRef);

  // Logs from branch subcollection
  const logsQuery = useMemoFirebase(() => {
    if (!db || !branchId) return null;
    return query(collection(db, "branches", branchId, "inbody_logs"), orderBy("receivedAt", "desc"), limit(50));
  }, [db, branchId]);
  const { data: webhookLogs, isLoading: isLoadingLogs } = useCollection(logsQuery);

  const [fetchPhone, setFetchPhone] = React.useState("");
  const [isFetching, setIsFetching] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const formatDate = React.useCallback((dateStr: string) => {
    if (!dateStr) return "-";
    try {
      let d: Date;
      if (/^\d{14}$/.test(dateStr)) {
        const y = dateStr.substring(0, 4);
        const m = dateStr.substring(4, 6);
        const day = dateStr.substring(6, 8);
        const h = dateStr.substring(8, 10);
        const min = dateStr.substring(10, 12);
        const s = dateStr.substring(12, 14);
        d = new Date(`${y}-${m}-${day}T${h}:${min}:${s}`);
      } else {
        d = new Date(dateStr.replace(" ", "T"));
      }
      
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("th-TH", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (e) {
      return dateStr;
    }
  }, []);

  const getSyncLabel = (method: string) => {
    if (!method) return "Cloud Sync";
    const m = method.toLowerCase();
    if (m === 'cloud_webhook' || m === 'cloud_webhook_auto') return "Cloud Sync";
    if (m.includes('manual') || m.includes('pull') || m.includes('fetch')) return "Manual Pull";
    return method;
  };

  const memberList = React.useMemo(() => {
    if (!allScans) return [];
    const membersMap = new Map();
    
    const getTs = (ds: string) => {
      if (!ds) return 0;
      try {
        if (/^\d{14}$/.test(ds)) {
          const y = ds.slice(0, 4);
          const m = ds.slice(4, 6);
          const day = ds.slice(6, 8);
          const h = ds.slice(8, 10);
          const min = ds.slice(10, 12);
          const s = ds.slice(12, 14);
          return new Date(`${y}-${m}-${day}T${h}:${min}:${s}`).getTime();
        }
        return new Date(ds.replace(" ", "T")).getTime() || 0;
      } catch (e) {
        return 0;
      }
    };

    allScans.forEach(scan => {
      const phone = scan.mobileNumber;
      if (!phone) return;
      
      const scanDate = getTs(scan.testDate);
      const existing = membersMap.get(phone);
      const existingDate = existing ? getTs(existing.lastTestDate) : 0;

      if (!existing || scanDate > existingDate) {
        membersMap.set(phone, {
          id: scan.id,
          mobileNo: phone,
          name: (scan.name && scan.name !== "Member") ? scan.name : (existing?.name || scan.name || "Member"),
          age: scan.age || existing?.age || "-",
          height: scan.height || existing?.height || "-",
          lastTestDate: scan.testDate,
          weight: scan.weight || 0,
          pbf: scan.pbf || 0,
          smm: scan.skeletalMuscleMass || 0,
          raw: scan.raw || null
        });
      }
    });
    
    let list = Array.from(membersMap.values());
    if (searchQuery) {
      const lowerQuery = searchQuery.toLowerCase();
      list = list.filter(m => 
        m.mobileNo.includes(searchQuery) || 
        (m.name && m.name.toLowerCase().includes(lowerQuery))
      );
    }
    return list.sort((a, b) => getTs(b.lastTestDate) - getTs(a.lastTestDate));
  }, [allScans, searchQuery]);

  const handleFetchData = async () => {
    if (!fetchPhone || !db || !branchId || !branchData?.inbody?.apiKey) {
      toast({ variant: "destructive", title: "Configuration Error", description: "Please setup API settings for this branch first." });
      return;
    }
    setIsFetching(true);
    try {
      const scansCollectionRef = collection(db, "branches", branchId, "inbody_scans");
      const q = query(scansCollectionRef, where("mobileNumber", "==", fetchPhone));
      const existingDocs = await getDocs(q);
      existingDocs.forEach((existingDoc) => {
        deleteDocumentNonBlocking(existingDoc.ref);
      });

      const { apiKey, account } = branchData.inbody;
      const result = await fetchInBodyData(fetchPhone, apiKey!, account!);
      
      if (result.success && result.data) {
        for (let i = 0; i < result.data.length; i++) {
          const item = result.data[i];
          const rawItem = result.raw ? result.raw[i] : null;
          const cleanDate = item.testDate.replace(/[^0-9]/g, "");
          const scanId = `sc_${item.mobileNumber}_${cleanDate}`;
          const scanRef = doc(scansCollectionRef, scanId);
          setDocumentNonBlocking(scanRef, {
            ...item,
            raw: rawItem,
            createdAt: serverTimestamp(),
            syncMethod: "manual_fetch_replace"
          }, { merge: true });
        }

        const logsRef = collection(db, "branches", branchId, "inbody_logs");
        await addDoc(logsRef, {
          UserID: fetchPhone,
          receivedAt: Date.now(),
          createdAt: serverTimestamp(),
          syncMethod: "manual_fetch_replace",
          rawData: result.raw || result.data
        });

        toast({ title: "Fetch Successful", description: `Updated history with ${result.data.length} records.` });
        setFetchPhone("");
      } else {
        toast({ variant: "destructive", title: "Fetch Error", description: result.message });
      }
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message });
    } finally {
      setIsFetching(false);
    }
  };

  const handleDeleteMember = async (mobileNo: string) => {
    if (!db || !branchId) return;
    try {
      const scansCollectionRef = collection(db, "branches", branchId, "inbody_scans");
      const q = query(scansCollectionRef, where("mobileNumber", "==", mobileNo));
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        deleteDocumentNonBlocking(docSnap.ref);
      });
      toast({ title: "Deleted Successfully", description: `Removed all records for ${mobileNo}` });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message });
    }
  };

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-[#F8F9FA] p-4 md:p-8 space-y-8 pb-24 text-slate-900">
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="space-y-1 text-left">
          <h1 className="text-4xl font-black italic text-primary flex items-center gap-3 uppercase tracking-tighter">
            <Activity size={36} /> Member Portal
          </h1>
          <p className="text-slate-500 font-bold italic ml-1">
            {branchData ? `InBody Dashboard: ${branchData.name}` : 'InBody Cloud Health Dashboard'}
          </p>
        </div>

        <div className="flex items-center gap-4">
           {!branchData?.inbody?.apiKey && branchId && (
             <Link href={`/inbody-api?branchId=${branchId}`}>
               <Button variant="destructive" size="sm" className="rounded-xl font-bold">
                 <SettingsIcon className="mr-2" size={16} /> SETUP API
               </Button>
             </Link>
           )}
           <Card className="p-2 px-4 rounded-3xl border-none shadow-sm bg-white flex items-center gap-3">
              <div className="flex flex-col">
                <span className="text-[10px] font-black uppercase text-slate-400">Connection Status</span>
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${branchData?.inbody?.apiKey ? "bg-emerald-500" : "bg-red-500"}`} />
                  <span className="text-xs font-bold uppercase">{branchData?.inbody?.apiKey ? "Active" : "Offline"}</span>
                </div>
              </div>
           </Card>
        </div>
      </div>

      {!branchId ? (
        <Card className="max-w-6xl mx-auto p-20 text-center flex flex-col items-center gap-4 border-dashed rounded-[40px]">
          <Building className="h-16 w-16 text-slate-200" />
          <div className="space-y-1">
            <h3 className="text-xl font-bold text-slate-800">Please Select a Branch</h3>
            <p className="text-slate-500">กรุณาเลือกสาขาจากเมนูด้านข้างเพื่อดูข้อมูลสมาชิก</p>
          </div>
        </Card>
      ) : (
        <>
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-6">
            <Card className="p-6 rounded-[32px] border-none shadow-sm bg-white flex flex-col justify-center items-center text-center space-y-2">
              <Users className="text-primary/10" size={48} />
              <div>
                <span className="text-3xl font-black text-slate-800">{memberList.length}</span>
                <p className="text-xs font-black uppercase tracking-widest text-slate-400">Total Users</p>
              </div>
            </Card>
            
            <Card className="md:col-span-3 p-8 rounded-[32px] border-none shadow-sm bg-primary text-white relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="relative z-10 space-y-2 text-left">
                <div className="flex items-center gap-2">
                  <Badge className="bg-white/20 text-white border-none font-black text-xs px-2">SYNC ENGINE</Badge>
                  <h3 className="text-2xl font-black italic uppercase tracking-tighter">Fetch InBody History</h3>
                </div>
                <p className="text-white/80 text-sm font-medium opacity-90">ดึงประวัติการวัดผลใหม่ (แทนที่ข้อมูลเดิมสำหรับสาขานี้)</p>
              </div>
              
              <div className="flex gap-3 relative z-10">
                <Dialog>
                  <DialogTrigger asChild>
                    <Button className="bg-white hover:bg-slate-50 text-primary rounded-2xl font-black gap-2 px-8 h-14 shadow-xl uppercase tracking-widest">
                      <FetchIcon size={20} /> Fetch Data
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-[425px] rounded-[40px] border-none shadow-2xl p-10 text-slate-900">
                    <DialogHeader>
                      <div className="w-16 h-16 rounded-3xl bg-primary/5 flex items-center justify-center text-primary mb-6">
                        <FetchIcon size={32} />
                      </div>
                      <DialogTitle className="text-3xl font-black text-slate-800 uppercase italic tracking-tighter mb-2 text-left">Sync Member Data</DialogTitle>
                      <DialogDescription className="text-slate-500 font-medium text-base text-left">
                        ดึงประวัติล่าสุดจาก Cloud (ข้อมูลเก่าของเบอร์นี้ในสาขา {branchData?.name} จะถูกลบออกก่อน)
                      </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-6 py-8">
                      <div className="space-y-3 text-left">
                        <Label className="font-black text-xs uppercase text-slate-400 tracking-widest ml-1">Phone Number (UserToken)</Label>
                        <Input 
                          placeholder="e.g. 0812345678" 
                          className="h-16 rounded-2xl bg-slate-50 border-none font-black text-lg" 
                          value={fetchPhone} 
                          onChange={(e) => setFetchPhone(e.target.value)}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button onClick={handleFetchData} disabled={isFetching || !fetchPhone} className="w-full h-16 rounded-3xl bg-primary hover:bg-primary/90 font-black text-white shadow-2xl uppercase tracking-widest text-lg">
                        {isFetching ? <Loader2 className="animate-spin" /> : "Start Sync"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
              <Globe className="absolute top-0 right-0 p-8 opacity-10" size={160} />
            </Card>
          </div>

          <Tabs value={currentTab} onValueChange={setCurrentTab} className="max-w-6xl mx-auto">
            <TabsList className="bg-white border-none p-1 h-16 rounded-[24px] mb-8 shadow-sm">
              <TabsTrigger value="members" className="rounded-[20px] font-black uppercase tracking-widest h-full px-8 data-[state=active]:bg-primary data-[state=active]:text-white">
                <Users size={18} className="mr-2" /> User List
              </TabsTrigger>
              <TabsTrigger value="scans" className="rounded-[20px] font-black uppercase tracking-widest h-full px-8 data-[state=active]:bg-primary data-[state=active]:text-white">
                <Activity size={18} className="mr-2" /> Scans
              </TabsTrigger>
              <TabsTrigger value="logs" className="rounded-[20px] font-black uppercase tracking-widest h-full px-8 data-[state=active]:bg-primary data-[state=active]:text-white">
                <Terminal size={18} className="mr-2" /> System Logs
              </TabsTrigger>
            </TabsList>

            <TabsContent value="members">
              <Card className="rounded-[40px] border-none shadow-sm bg-white overflow-hidden text-left">
                <div className="p-8 border-b border-slate-50 flex flex-col md:flex-row justify-between items-center bg-white gap-4">
                  <div className="flex items-center gap-3">
                    <Users className="text-primary" size={24} />
                    <h3 className="font-black text-xl uppercase italic tracking-tighter text-slate-800">Branch Members</h3>
                  </div>
                  <div className="relative w-full md:w-80">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                    <Input 
                      placeholder="Search Phone or Name..." 
                      className="pl-12 h-14 rounded-2xl bg-slate-50 border-none font-bold"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
                <Table>
                  <TableHeader className="bg-slate-50/50">
                    <TableRow className="border-none">
                      <TableHead className="font-black text-xs uppercase py-6 text-left pl-8">Name / Phone</TableHead>
                      <TableHead className="font-black text-xs uppercase text-center">Age</TableHead>
                      <TableHead className="font-black text-xs uppercase text-center">Weight</TableHead>
                      <TableHead className="font-black text-xs uppercase text-center">SMM</TableHead>
                      <TableHead className="font-black text-xs uppercase text-right pr-8">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoadingScans ? (
                        <TableRow><TableCell colSpan={5} className="py-20 text-center"><Loader2 className="animate-spin mx-auto text-primary" /></TableCell></TableRow>
                    ) : memberList.map((m) => (
                      <TableRow key={m.mobileNo} className="border-b border-slate-50 hover:bg-primary/5 text-left">
                        <TableCell className="py-6 text-left pl-8">
                          <div className="flex flex-col">
                            <span className="font-black text-slate-800">{m.name}</span>
                            <span className="text-xs font-bold text-slate-400">{m.mobileNo}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-black text-slate-500 text-center">{m.age}</TableCell>
                        <TableCell className="font-black text-slate-800 text-center">{m.weight} kg</TableCell>
                        <TableCell className="font-black text-slate-500 text-center">{m.smm} kg</TableCell>
                        <TableCell className="text-right pr-8">
                          <div className="flex justify-end gap-2">
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button size="sm" variant="outline" className="rounded-xl font-black gap-2 text-xs uppercase tracking-widest h-10 px-4">
                                  <FileJson size={14} /> JSON
                                </Button>
                              </DialogTrigger>
                              <DialogContent className="sm:max-w-[700px] rounded-[32px] border-none p-10 bg-slate-900 text-white">
                                <DialogHeader>
                                  <DialogTitle className="text-2xl font-black italic uppercase text-primary mb-4 flex items-center gap-3 text-left">
                                    <FileJson size={24} /> User Data Payload
                                  </DialogTitle>
                                  <DialogDescription className="text-slate-400 text-left">
                                    Raw measurement data for {m.name} ({m.mobileNo})
                                  </DialogDescription>
                                </DialogHeader>
                                <div className="bg-slate-800 p-6 rounded-2xl font-mono text-[11px] text-emerald-400 overflow-auto max-h-[500px] text-left">
                                  <pre>{JSON.stringify(m.raw || m, null, 2)}</pre>
                                </div>
                              </DialogContent>
                            </Dialog>

                            <Dialog>
                              <DialogTrigger asChild>
                                <Button size="icon" variant="ghost" className="rounded-xl text-red-500 hover:bg-red-50 h-10 w-10">
                                  <Trash2 size={18} />
                                </Button>
                              </DialogTrigger>
                              <DialogContent className="sm:max-w-[400px] rounded-[32px] border-none p-8 text-slate-900">
                                <DialogHeader>
                                  <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center text-red-600 mb-4">
                                    <Trash2 size={32} />
                                  </div>
                                  <DialogTitle className="text-2xl font-black italic uppercase tracking-tighter text-slate-800 text-left">Confirm Delete</DialogTitle>
                                  <DialogDescription className="text-slate-500 font-medium text-left">
                                    Are you sure you want to delete all records for member {m.mobileNo}? This action cannot be undone.
                                  </DialogDescription>
                                </DialogHeader>
                                <DialogFooter className="mt-6 flex flex-col gap-2">
                                  <Button onClick={() => handleDeleteMember(m.mobileNo)} className="w-full bg-red-600 hover:bg-red-700 text-white rounded-2xl font-black uppercase tracking-widest h-12">
                                    Delete Permanently
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>

                            <Badge className="bg-slate-50 text-slate-400 font-black text-[10px] border-none py-2 px-3">
                              {formatDate(m.lastTestDate)}
                            </Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </TabsContent>

            <TabsContent value="scans">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {isLoadingScans ? (
                    <div className="col-span-full py-20 text-center"><Loader2 className="animate-spin mx-auto" /></div>
                ) : allScans?.map((scan) => (
                  <Card key={scan.id} className="rounded-[32px] border-none shadow-sm p-8 bg-white hover:shadow-md transition-all">
                    <div className="flex justify-between items-start mb-6 text-left">
                      <span className="text-sm font-black text-slate-800 truncate w-32">{scan.name || scan.mobileNumber}</span>
                      <Badge className="bg-slate-50 text-slate-400 font-black text-[10px] border-none">
                        {formatDate(scan.testDate)}
                      </Badge>
                    </div>
                    <div className="space-y-6 text-left">
                      <div>
                        <span className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1">Weight</span>
                        <div className="text-4xl font-black text-slate-800 tracking-tighter italic">
                          {scan.weight}<span className="text-sm ml-1 text-slate-300">KG</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block text-left">SMM</span>
                          <span className="font-bold text-slate-800 text-left">{scan.skeletalMuscleMass} kg</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block text-left">PBF</span>
                          <span className="font-bold text-slate-800 text-left">{scan.pbf} %</span>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="logs">
              <Card className="rounded-[40px] border-none shadow-sm bg-white overflow-hidden text-left">
                <div className="p-8 border-b border-slate-50 flex justify-between items-center bg-white text-left">
                  <div className="flex items-center gap-3 text-left">
                    <Terminal className="text-primary" size={24} />
                    <h3 className="font-black text-xl uppercase italic tracking-tighter text-slate-800">Branch Sync History</h3>
                  </div>
                </div>
                <div className="max-h-[600px] overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-slate-50/50 sticky top-0 z-10 shadow-sm">
                      <TableRow className="border-none">
                        <TableHead className="font-black text-xs uppercase py-6 pl-8 text-left">Time</TableHead>
                        <TableHead className="font-black text-xs uppercase text-left">User ID</TableHead>
                        <TableHead className="font-black text-xs uppercase text-left">Source</TableHead>
                        <TableHead className="font-black text-xs uppercase text-right pr-8">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isLoadingLogs ? (
                          <TableRow><TableCell colSpan={4} className="py-20 text-center"><Loader2 className="animate-spin mx-auto" /></TableCell></TableRow>
                      ) : webhookLogs?.map((log) => (
                        <TableRow key={log.id} className="border-b border-slate-50 text-left">
                          <TableCell className="font-bold text-slate-400 py-6 pl-8 text-left">
                            {new Date(log.receivedAt).toLocaleString("th-TH")}
                          </TableCell>
                          <TableCell className="font-black text-slate-800 text-left">{log.UserID || "System"}</TableCell>
                          <TableCell className="text-left">
                            <Badge variant="outline" className="font-black text-[10px] uppercase border-slate-200 text-slate-500">
                              {getSyncLabel(log.syncMethod)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right pr-8">
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button size="icon" variant="ghost" className="rounded-xl hover:bg-primary/10 text-primary">
                                  <Eye size={18} />
                                </Button>
                              </DialogTrigger>
                              <DialogContent className="sm:max-w-[600px] rounded-[32px] border-none p-10 bg-slate-900 text-white text-left">
                                <DialogHeader>
                                  <DialogTitle className="text-2xl font-black italic uppercase text-primary mb-4 flex items-center gap-2 text-left">
                                    <Terminal size={24} /> Raw Sync Data
                                  </DialogTitle>
                                </DialogHeader>
                                <div className="bg-slate-800 p-6 rounded-2xl font-mono text-[11px] text-emerald-400 overflow-auto max-h-[400px] text-left">
                                  <pre>{JSON.stringify(log.rawData || log, null, 2)}</pre>
                                </div>
                              </DialogContent>
                            </Dialog>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

export default function InBodyPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-primary" size={32} /></div>}>
      <InBodyContent />
    </React.Suspense>
  );
}
