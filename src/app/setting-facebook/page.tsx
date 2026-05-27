
"use client";

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Database, Info, Loader2, Webhook, Copy, Check, Save, AlertCircle, ShieldCheck, XCircle, Link2, Link2Off, Facebook, Building } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { testMetaConnection } from './action';
import { cn } from '@/lib/utils';
import { useSearchParams } from 'next/navigation';

export default function SettingFacebookPage() {
  const { toast } = useToast();
  const { user } = useUser();
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const branchId = searchParams.get('branchId');

  const [pageId, setPageId] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [branchName, setBranchName] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.origin;
      // Static unified webhook URL for all branches
      setWebhookUrl(`${host}/api/facebook/webhook`);
    }
  }, []);

  useEffect(() => {
    if (!firestore || !branchId) {
      if (!branchId) setLoading(false);
      return;
    }

    const docRef = doc(firestore, 'branches', branchId);
    
    const unsubscribe = onSnapshot(
      docRef, 
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setBranchName(data.name || '');
          const social = data.socialChatbot || {};
          setPageId(social.fbPageId || '');
          setToken(social.fbToken || '');
          setIsConnected(!!(social.fbPageId && social.fbToken));
          if (data.updatedAt) {
            const date = data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt);
            setLastUpdated(date.toLocaleString('th-TH'));
          }
        } else {
          setIsConnected(false);
        }
        setLoading(false);
      },
      async (serverError) => {
        const permissionError = new FirestorePermissionError({
          path: docRef.path,
          operation: 'get',
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [firestore, branchId]);

  const handleConnect = async () => {
    if (!branchId) return;
    if (!pageId || !token) {
      setErrorMessage("กรุณาระบุ Page ID และ Access Token ให้ครบถ้วน");
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    
    try {
      const testResult = await testMetaConnection(pageId.trim(), token.trim());
      
      if (!testResult.success) {
        setErrorMessage(testResult.error || "ไม่สามารถเชื่อมต่อกับ Meta ได้ กรุณาตรวจสอบข้อมูล");
        setIsProcessing(false);
        return;
      }

      if (!firestore) return;
      const docRef = doc(firestore, 'branches', branchId);
      const dataToSave = {
        socialChatbot: {
          fbPageId: pageId.trim(),
          fbToken: token.trim(),
          platform: 'facebook'
        },
        updatedAt: serverTimestamp(),
      };

      setDoc(docRef, dataToSave, { merge: true })
        .then(() => {
          setIsProcessing(false);
          toast({
            title: "เชื่อมต่อสำเร็จ!",
            description: `สาขา ${branchName} เชื่อมต่อกับเพจ ${testResult.pageName} เรียบร้อยแล้ว`,
          });
        })
        .catch(async (serverError) => {
          setIsProcessing(false);
          const permissionError = new FirestorePermissionError({
            path: docRef.path,
            operation: 'write',
            requestResourceData: dataToSave,
          } satisfies SecurityRuleContext);
          errorEmitter.emit('permission-error', permissionError);
        });
    } catch (err) {
      setIsProcessing(false);
      setErrorMessage("เกิดข้อผิดพลาดที่ไม่คาดคิดในการทดสอบการเชื่อมต่อ");
    }
  };

  const handleDisconnect = async () => {
    if (!firestore || !branchId) return;
    
    setIsProcessing(true);
    const docRef = doc(firestore, 'branches', branchId);
    const dataToSave = {
        socialChatbot: {
            fbPageId: "",
            fbToken: ""
        },
        updatedAt: serverTimestamp(),
    };

    setDoc(docRef, dataToSave, { merge: true })
      .then(() => {
        setIsProcessing(false);
        setPageId('');
        setToken('');
        setIsConnected(false);
        setErrorMessage(null);
        toast({
          title: "ตัดการเชื่อมต่อแล้ว",
          description: "ข้อมูลการเชื่อมต่อของสาขานี้ถูกลบออกจากระบบเรียบร้อยแล้ว",
        });
      })
      .catch(async (serverError) => {
        setIsProcessing(false);
        const permissionError = new FirestorePermissionError({
          path: docRef.path,
          operation: 'write',
          requestResourceData: dataToSave,
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  const copyToClipboard = (text: string) => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ description: "คัดลอกลงคลิปบอร์ดแล้ว" });
    }
  };

  if (!branchId) {
    return (
      <div className="p-8 text-center text-slate-900">
        <Building className="mx-auto h-12 w-12 text-slate-300 mb-4" />
        <h2 className="text-xl font-bold uppercase text-slate-900 text-center">Please Select a Branch</h2>
        <p className="text-muted-foreground text-center text-slate-900">กรุณาเลือกสาขาเพื่อตั้งค่าการเชื่อมต่อ Facebook</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="flex flex-col items-center gap-4 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground text-center">กำลังโหลดการตั้งค่าของสาขา...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-8 max-w-4xl mx-auto pb-10 text-left font-body text-slate-900">
      <div className="flex items-center gap-3 text-left">
        <div className="bg-[#1877F2] p-2 rounded-lg text-white">
          <Facebook size={24} />
        </div>
        <div className='text-left'>
          <h1 className="text-3xl font-black tracking-tight uppercase text-left text-slate-900">Setting Facebook</h1>
          <p className="text-muted-foreground text-sm font-bold text-left">สาขา: <span className="text-primary">{branchName}</span></p>
        </div>
      </div>

      <Card className="border-primary/20 bg-primary/5 shadow-none overflow-hidden rounded-2xl text-left">
        <CardHeader className="pb-4 text-left">
          <div className="flex items-center gap-2 text-left">
            <Webhook className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg font-bold uppercase text-left">Webhook Setup (Unified)</CardTitle>
          </div>
          <CardDescription className="text-xs font-medium text-left">คัดลอกค่าด้านล่างไปใส่ในหน้า Meta Developer Dashboard (ใช้ร่วมกันทุกสาขา)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-left">
          <Alert className="bg-amber-50 border-amber-200 rounded-xl text-left">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            <AlertTitle className="text-amber-800 font-black text-[10px] uppercase tracking-widest text-left">คำแนะนำการติดตั้งใน Meta</AlertTitle>
            <AlertDescription className="text-[11px] text-amber-700 leading-relaxed font-medium text-left">
              1. นำ <b>Callback URL</b> ไปใส่ในช่อง "URL การเรียกกลับ"<br />
              2. นำ <b>Verify Token กลาง</b> (B8CjCLCZWsPYdfsj7TnMR9rmye92) ไปใส่ในช่อง "ตรวจสอบยืนยันโทเค็น"<br />
              3. ระบบจะแยกแยะสาขาให้โดยอัตโนมัติจาก Page ID ที่ส่งมาจาก Meta
            </AlertDescription>
          </Alert>

          <div className="grid gap-4 text-left">
            <div className="space-y-2 text-left">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-left">Callback URL (URL การเรียกกลับ)</Label>
              <div className="flex gap-2 text-left">
                <Input readOnly value={webhookUrl} className="bg-white border-slate-200 font-mono text-[11px] h-10 rounded-xl text-left" />
                <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl border-slate-200 text-center" onClick={() => copyToClipboard(webhookUrl)}>
                  {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <div className="space-y-2 text-left">
              <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-left">Verify Token กลาง (Common Verify Token)</Label>
              <div className="flex gap-2 text-left">
                <Input readOnly value="B8CjCLCZWsPYdfsj7TnMR9rmye92" className="bg-white border-slate-200 font-mono text-[11px] h-10 rounded-xl text-left" />
                <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl border-slate-200 text-center" onClick={() => copyToClipboard("B8CjCLCZWsPYdfsj7TnMR9rmye92")}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className={cn(
        "border-none shadow-md rounded-[2rem] overflow-hidden border-t-4 transition-all duration-500 bg-white text-left",
        isConnected ? "border-t-emerald-500" : "border-t-slate-300"
      )}>
        <CardHeader className="pb-4 pt-8 px-8 text-left">
          <div className="flex items-center justify-between text-left">
            <div className="flex items-center gap-3 text-left">
              <div className={cn("p-2 rounded-lg", isConnected ? "bg-emerald-50 text-emerald-500" : "bg-slate-50 text-slate-400")}>
                <Database className="h-5 w-5" />
              </div>
              <CardTitle className="text-xl font-black uppercase text-slate-900 text-left">Meta API Credentials</CardTitle>
            </div>
            {isConnected && lastUpdated && (
              <div className="text-[10px] font-black text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-100 flex items-center gap-1.5 uppercase text-left">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse text-left" />
                Branch Connected: {lastUpdated}
              </div>
            )}
          </div>
          <CardDescription className="text-xs font-medium mt-1 text-left">
            ระบุข้อมูลเพื่อใช้ดึงข้อมูลลูกค้าจากฟอร์มโฆษณาแยกเฉพาะสาขา {branchName}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 px-8 pb-8 flex-grow text-left">
          <div className="grid gap-5 text-left">
            <div className="space-y-2 text-left">
              <Label htmlFor="page-id" className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-left">Meta Page ID</Label>
              <Input 
                id="page-id" 
                value={pageId} 
                onChange={(e) => setPageId(e.target.value)} 
                placeholder="เช่น 1101481326371434" 
                className="h-11 rounded-xl border-slate-200 focus:ring-primary font-mono text-sm text-left"
                disabled={isConnected || isProcessing}
              />
            </div>
            <div className="space-y-2 text-left">
              <Label htmlFor="access-token" className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-left">System User Access Token</Label>
              <Input 
                id="access-token" 
                type="password" 
                value={token} 
                onChange={(e) => setToken(e.target.value)} 
                placeholder="EAA8o..." 
                className="h-11 rounded-xl border-slate-200 focus:ring-primary font-mono text-sm text-left"
                disabled={isConnected || isProcessing}
              />
            </div>
          </div>

          {errorMessage && (
            <div className="p-4 rounded-2xl flex items-start gap-3 border bg-rose-50 border-rose-100 text-rose-600 animate-in fade-in slide-in-from-top-1 text-left">
              <XCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="space-y-1 text-left">
                <p className="text-xs font-black uppercase tracking-tight text-left">การเชื่อมต่อล้มเหลว</p>
                <p className="text-xs font-medium opacity-90 text-left">{errorMessage}</p>
              </div>
            </div>
          )}

          {isConnected && !errorMessage && (
            <div className="p-4 rounded-2xl flex items-start gap-3 border bg-emerald-50 border-emerald-100 text-emerald-700 animate-in zoom-in-95 text-left">
              <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5 text-center" />
              <p className="text-xs font-bold text-left">ระบบเชื่อมต่อสำหรับสาขา {branchName} สำเร็จแล้ว</p>
            </div>
          )}

          <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-left">
            <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest flex items-center gap-1.5 italic text-left">
              <Info className="h-3 w-3" /> Encrypted per Branch on Cloud Firestore
            </p>
            <div className="flex gap-3 w-full sm:w-auto text-left">
              {isConnected ? (
                <Button 
                  variant="destructive"
                  className="w-full sm:w-auto px-10 h-11 rounded-xl font-bold uppercase tracking-tight shadow-md text-center"
                  onClick={handleDisconnect}
                  disabled={isProcessing}
                >
                  {isProcessing ? <Loader2 className="mr-2 h-4 w-4 animate-spin text-center" /> : <Link2Off className="mr-2 h-4 w-4 text-center" />}
                  Disconnect
                </Button>
              ) : (
                <Button 
                  className="w-full sm:w-auto px-12 h-11 rounded-xl font-bold uppercase tracking-tight shadow-lg shadow-primary/20 bg-primary hover:bg-primary/90 text-center"
                  onClick={handleConnect}
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    <>
                      <Link2 className="mr-2 h-4 w-4" />
                      Connect Now
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
