
"use client";

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Terminal, RefreshCcw, Code, Clock, AlertCircle, Trash2 } from 'lucide-react';
import { collection, query, orderBy, limit, onSnapshot, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

interface WebhookLog {
  id: string;
  timestamp: any;
  method: string;
  payload: any;
  status: string;
  userId?: string;
}

export default function WebhookLogsPage() {
  const { toast } = useToast();
  const [logs, setLogs] = useState<WebhookLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState<WebhookLog | null>(null);
  const firestore = useFirestore();

  useEffect(() => {
    if (!firestore) return;

    // Use a standard query with ordering. 
    // Fallback logic is included in the listener to handle potential index errors gracefully.
    const q = query(
      collection(firestore, 'webhook_logs'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const logsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as WebhookLog[];
      setLogs(logsData);
      setLoading(false);
    }, (err) => {
      console.error("Logs Snapshot Error:", err);
      // Fallback query without sorting in case of index issues
      const fallbackQ = query(collection(firestore, 'webhook_logs'), limit(50));
      getDocs(fallbackQ).then(snap => {
          const logsData = snap.docs.map(d => ({ id: d.id, ...d.data() })) as WebhookLog[];
          setLogs(logsData);
      }).finally(() => setLoading(false));
      
      toast({ 
        variant: "destructive", 
        title: "Error connecting to logs",
        description: "Attempting to load logs without sorting..." 
      });
    });

    return () => unsubscribe();
  }, [firestore, toast]);

  const clearLogs = async () => {
    if (!firestore || !logs.length) return;
    if (!confirm("คุณต้องการล้าง Log ทั้งหมดใช่หรือไม่?")) return;

    try {
      const snapshot = await getDocs(collection(firestore, 'webhook_logs'));
      const batchSize = 500;
      for (let i = 0; i < snapshot.docs.length; i += batchSize) {
        const chunk = snapshot.docs.slice(i, i + batchSize);
        await Promise.all(chunk.map(d => deleteDoc(doc(firestore, 'webhook_logs', d.id))));
      }
      toast({ title: "Logs cleared successfully" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to delete logs" });
    }
  };

  const getStatusBadge = (status: any) => {
    const s = String(status || '').toLowerCase();
    switch (s) {
      case 'received': return "bg-emerald-500/20 text-emerald-400";
      case 'processing': return "bg-blue-500/20 text-blue-400";
      case 'error': return "bg-red-500/20 text-red-400";
      default: return "bg-slate-500/20 text-slate-400";
    }
  };

  const formatTimestamp = (ts: any) => {
    if (!ts) return '-';
    try {
        if (ts.toDate) return ts.toDate().toLocaleString('th-TH');
        const d = new Date(ts);
        return isNaN(d.getTime()) ? '-' : d.toLocaleString('th-TH');
    } catch (e) {
        return '-';
    }
  }

  return (
    <div className="p-4 sm:p-8 space-y-8 max-w-7xl mx-auto text-left font-body text-slate-900">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-left">
          <div className="bg-slate-900 p-3 rounded-xl">
            <Terminal className="h-6 w-6 text-emerald-400" />
          </div>
          <div className="text-left">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Webhook Logs</h1>
            <p className="text-muted-foreground text-sm font-medium">ติดตามข้อมูลที่ส่งมาจาก Meta API แบบเรียลไทม์</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={clearLogs} className="text-destructive hover:text-destructive hover:bg-destructive/10 border-slate-200">
            <Trash2 className="h-4 w-4 mr-2" /> Clear All
          </Button>
          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-none font-mono font-bold">
            LIVE MONITORING
          </Badge>
        </div>
      </div>

      <Card className="border-none shadow-sm overflow-hidden rounded-2xl bg-white">
        <CardHeader className="bg-slate-900 text-slate-100 border-b border-slate-800">
          <CardTitle className="text-sm font-mono flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Recent Activity (Last 50 Events)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 bg-slate-950 min-h-[400px]">
          {loading ? (
            <div className="p-20 text-center flex flex-col items-center gap-4">
              <RefreshCcw className="h-8 w-8 animate-spin text-emerald-500" />
              <p className="text-slate-400 font-mono text-sm">Waiting for incoming data...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="p-20 text-center text-slate-500 font-mono">
              <AlertCircle className="h-12 w-12 mx-auto mb-4 opacity-20" />
              <p>No webhook activity recorded yet.</p>
              <p className="text-xs mt-2">โปรดใช้เครื่องมือทดสอบ Meta เพื่อส่งข้อมูล</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-4 uppercase tracking-wider">Timestamp</th>
                    <th className="p-4 uppercase tracking-wider">User ID</th>
                    <th className="p-4 uppercase tracking-wider">Method</th>
                    <th className="p-4 uppercase tracking-wider">Status</th>
                    <th className="p-4 uppercase tracking-wider text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300 divide-y divide-slate-800/50">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-900/50 transition-colors group">
                      <td className="p-4 whitespace-nowrap">
                        {formatTimestamp(log.timestamp)}
                      </td>
                      <td className="p-4 text-slate-500">
                        {log.userId ? String(log.userId).substring(0, 8) + "..." : "System"}
                      </td>
                      <td className="p-4">
                        <Badge variant="outline" className="bg-blue-500/10 text-blue-400 border-blue-500/20 px-1 py-0 h-5 font-bold uppercase text-[9px]">
                          {String(log.method || 'UNKNOWN')}
                        </Badge>
                      </td>
                      <td className="p-4">
                        <span className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                          getStatusBadge(log.status)
                        )}>
                          {String(log.status || 'unknown')}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-7 gap-2 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                          onClick={() => setSelectedLog(log)}
                        >
                          <Code className="h-3 w-3" />
                          View Payload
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

      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col bg-slate-950 text-slate-100 border-slate-800 rounded-3xl">
          <DialogHeader className="border-b border-slate-800 pb-4 text-left">
            <DialogTitle className="flex items-center gap-2 font-mono text-emerald-400 text-left">
              <Code className="h-5 w-5" />
              Standardized JSON Payload
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-left">
              Logged Event ID: {selectedLog?.id} | Method: {String(selectedLog?.method)}
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 overflow-y-auto mt-4 pr-2 text-left">
            <div className="bg-slate-900/50 rounded-xl p-6 font-mono text-[11px] leading-relaxed shadow-inner border border-slate-800 text-left">
              <pre className="text-emerald-300 whitespace-pre-wrap">
                {selectedLog?.payload 
                  ? JSON.stringify(selectedLog.payload, null, 2) 
                  : "// No payload data available."}
              </pre>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
