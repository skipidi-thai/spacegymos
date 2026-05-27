
'use client';

import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Copy, 
  Check, 
  Facebook,
  Loader2,
  Save,
  Unplug,
  Plug,
  Smartphone,
  Info,
  XCircle,
  AlertCircle,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser, useDoc, useMemoFirebase } from '@/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * Social Company Chatbot
 * 
 * Clone จากหน้า Social Your Chatbot แต่ใช้สำหรับเชื่อมต่อช่องทาง "บริษัท" (My Company)
 * แยก Firestore document ออกจากของเดิม:
 *   - settings/social_chatbot_config        => Social Your Chatbot (เดิม / สาขา)
 *   - settings/social_company_chatbot_config => Social Company Chatbot (ใหม่ / บริษัท)
 * 
 * Webhook endpoints ที่ใช้เป็นคนละชุดกัน (จะถูกสร้างภายหลังหรือชี้ไปยัง LINE/Facebook account ของบริษัท):
 *   - /api/line/company-webhook
 *   - /api/facebook/company-webhook
 */
export default function SocialCompanyChatbotPage() {
  const { toast } = useToast();
  const { user } = useUser();
  const firestore = useFirestore();
  
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');

  const [lineToken, setLineToken] = useState("");
  const [fbToken, setFbToken] = useState("");
  
  // Real Connection Status for LINE
  const [lineStatus, setLineStatus] = useState<'not_set' | 'verifying' | 'connected' | 'error'>('not_set');
  const [lineError, setLineError] = useState<string | null>(null);

  // NEW: เก็บใน document แยกของบริษัท
  const settingsRef = useMemoFirebase(
    () => (firestore) ? doc(firestore, 'settings', 'social_company_chatbot_config') : null,
    [firestore]
  );
  const { data: globalSettings, isLoading: isLoadingSettings } = useDoc<any>(settingsRef);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.origin;
      const finalHost = window.location.hostname.includes('skipidi.com') 
        ? 'https://skipidi.com' 
        : host;
      setBaseUrl(finalHost);
    }
  }, []);

  useEffect(() => {
    if (globalSettings?.socialCompanyChatbot) {
      setLineToken(globalSettings.socialCompanyChatbot.lineToken || "");
      setFbToken(globalSettings.socialCompanyChatbot.fbToken || "");
      
      if (globalSettings.socialCompanyChatbot.lineToken) {
        verifyLine(globalSettings.socialCompanyChatbot.lineToken);
      }
    }
  }, [globalSettings]);

  const verifyLine = async (token: string) => {
    if (!token) {
      setLineStatus('not_set');
      return;
    }
    
    setLineStatus('verifying');
    setLineError(null);
    
    try {
      const response = await fetch('/api/line/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim() })
      });
      
      const data = await response.json();
      
      if (response.ok && data.success) {
        setLineStatus('connected');
      } else {
        setLineStatus('error');
        setLineError(data.error || 'Token ไม่ถูกต้อง หรือสิทธิ์การใช้งานไม่เพียงพอ');
      }
    } catch (e) {
      setLineStatus('error');
      setLineError('ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ LINE ได้');
    }
  };

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    toast({ title: "คัดลอกแล้ว", description: "ข้อมูลถูกคัดลอกไปยัง Clipboard แล้ว" });
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSave = async () => {
    if (!settingsRef) return;
    setIsSaving(true);
    
    if (lineToken) {
      await verifyLine(lineToken);
    }

    try {
      await setDoc(settingsRef, {
        socialCompanyChatbot: {
          lineToken: lineToken.trim(),
          fbToken: fbToken.trim(),
          updatedBy: user?.uid,
          updatedAt: new Date().toISOString()
        }
      }, { merge: true });
      
      toast({ title: "บันทึกสำเร็จ", description: "ตั้งค่าการเชื่อมต่อ Social Company Chatbot เรียบร้อยแล้ว (ใช้ร่วมกันระดับบริษัท)" });
    } catch (error: any) {
      toast({ variant: "destructive", title: "เกิดข้อผิดพลาด", description: error.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisconnect = async (platform: 'line' | 'fb') => {
    if (!settingsRef) return;
    setIsSaving(true);
    try {
      const update: any = { socialCompanyChatbot: { ...globalSettings?.socialCompanyChatbot } };
      if (platform === 'line') {
        update.socialCompanyChatbot.lineToken = "";
        setLineToken("");
        setLineStatus('not_set');
        setLineError(null);
      } else {
        update.socialCompanyChatbot.fbToken = "";
        setFbToken("");
      }
      await setDoc(settingsRef, update, { merge: true });
      toast({ title: "ยกเลิกการเชื่อมต่อแล้ว", description: `ตัดการเชื่อมต่อกับ ${platform.toUpperCase()} (Company) เรียบร้อย` });
    } catch (error: any) {
      toast({ variant: "destructive", title: "เกิดข้อผิดพลาด", description: error.message });
    } finally {
      setIsSaving(false);
    }
  };

  // Unified Webhook Paths สำหรับ Company (แยกจากของสาขา)
  const lineWebhook = baseUrl ? `${baseUrl}/api/line/company-webhook` : "Loading...";
  const fbWebhook = baseUrl ? `${baseUrl}/api/facebook/company-webhook` : "Loading...";

  if (isLoadingSettings) {
    return (
      <div className="flex h-[calc(100vh-64px)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-8 max-w-6xl mx-auto text-slate-900 font-body">
      
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1 text-left">
          <div className="flex items-center gap-3 text-left">
            <div className="bg-indigo-600 p-2.5 rounded-xl text-white shadow-lg shadow-indigo-600/20">
              <Building2 size={28} />
            </div>
            <div className='text-left'>
              <h1 className="text-3xl font-black tracking-tight uppercase text-slate-900 text-left">Social Company Chatbot</h1>
              <p className="text-slate-500 text-sm font-medium text-left">เชื่อมต่อแชทบอทระดับบริษัท (ช่องทางแยกจากสาขา) ใช้ Token ของบริษัทโดยตรง</p>
            </div>
          </div>
        </div>
        <div className="flex gap-2 text-left">
          <Button onClick={handleSave} disabled={isSaving} className="bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-600/20 px-8 h-11 rounded-xl font-bold uppercase tracking-tight">
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            บันทึกการตั้งค่า (Company)
          </Button>
        </div>
      </div>

      <Alert className="bg-indigo-50 border-indigo-100 rounded-2xl">
        <Info className="h-5 w-5 text-indigo-600" />
        <AlertTitle className="font-black uppercase tracking-tight text-indigo-800 text-left">Company-Level Connection</AlertTitle>
        <AlertDescription className="text-indigo-700 text-xs font-medium mt-1 text-left">
          การตั้งค่าในหน้านี้เป็นช่องทางของ "บริษัท" (My Company) ซึ่งแยกออกจาก Social Your Chatbot ของสาขา
          โดยจะใช้ LINE/Facebook account คนละชุดและ webhook endpoint แยกต่างหาก เพื่อให้ทีมส่วนกลางบริหารแยกได้
        </AlertDescription>
      </Alert>

      <div className="grid md:grid-cols-2 gap-8 text-left">
        
        {/* LINE Chatbot Card */}
        <Card className="border-none shadow-md bg-white rounded-[2rem] flex flex-col overflow-hidden transition-all hover:shadow-lg text-left">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 pt-8 px-8 text-left">
            <div className="flex items-center gap-4 text-left">
              <div className="bg-[#00B900] p-3 rounded-2xl shadow-lg shadow-green-500/20 text-center">
                <Smartphone className="w-6 h-6 text-white" />
              </div>
              <div className='text-left'>
                <CardTitle className="text-xl font-black text-slate-900 uppercase text-left">LINE Company</CardTitle>
                <CardDescription className="font-medium text-[10px] uppercase tracking-widest text-slate-400 text-left">LINE Messaging API (Corporate)</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2 text-left">
              {lineStatus === 'connected' ? (
                <Badge className="bg-green-50 text-green-600 border-green-100 gap-1.5 py-1 px-3 rounded-full font-bold">
                  <Check className="w-3 h-3" /> Connected
                </Badge>
              ) : lineStatus === 'error' ? (
                <Badge variant="destructive" className="gap-1.5 py-1 px-3 rounded-full font-bold">
                  <XCircle className="w-3 h-3" /> เชื่อมต่อไม่ได้
                </Badge>
              ) : lineStatus === 'verifying' ? (
                <Badge variant="secondary" className="gap-1.5 py-1 px-3 rounded-full font-bold animate-pulse">
                  <Loader2 className="w-3 h-3 animate-spin" /> Verifying
                </Badge>
              ) : (
                <Badge variant="outline" className="text-slate-400 border-slate-200 py-1 px-3 rounded-full font-bold">
                  Not Set
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-6 px-8 pb-8 flex-grow text-left">
            <div className="space-y-2 text-left">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 text-left">Webhook URL (Company)</label>
              <div className="relative group text-left">
                <Input 
                  readOnly 
                  value={lineWebhook} 
                  className="bg-slate-50 border-slate-100 text-slate-600 pr-12 focus:ring-indigo-500 rounded-xl h-11 text-xs font-mono text-left"
                />
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 transition-colors text-center"
                  onClick={() => handleCopy(lineWebhook, 'line')}
                >
                  {copiedField === 'line' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              <p className="text-[10px] text-slate-400 font-medium ml-1 text-left">ใช้ Webhook นี้ใน LINE Developers Console ของ LINE OA ของบริษัท</p>
            </div>

            <div className="space-y-2 text-left">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 text-left">Channel Access Token (Company)</label>
              <div className="flex gap-2 text-left">
                <Input 
                  type="password"
                  placeholder="Paste company LINE Token here"
                  value={lineToken}
                  onChange={(e) => setLineToken(e.target.value)}
                  className={cn(
                    "bg-white border-slate-200 text-slate-700 focus:ring-indigo-500 rounded-xl h-11 text-xs font-mono flex-1 text-left",
                    lineStatus === 'connected' && "border-green-500/50",
                    lineStatus === 'error' && "border-rose-500/50"
                  )}
                />
                <Button 
                  variant="outline" 
                  size="icon" 
                  className="h-11 w-11 rounded-xl shrink-0 text-center" 
                  onClick={() => verifyLine(lineToken)}
                  disabled={!lineToken || lineStatus === 'verifying'}
                >
                  <RefreshCw className={cn("w-4 h-4", lineStatus === 'verifying' && "animate-spin")} />
                </Button>
              </div>
            </div>

            {lineError && (
              <Alert variant="destructive" className="bg-rose-50 border-rose-100 rounded-2xl animate-in fade-in slide-in-from-top-2">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle className="text-xs font-black uppercase tracking-tight text-left">สาเหตุที่เชื่อมต่อไม่ได้</AlertTitle>
                <AlertDescription className="text-xs mt-1 text-left">
                  {lineError}
                </AlertDescription>
              </Alert>
            )}

            <Button variant="link" className="text-indigo-600 hover:text-indigo-700 p-0 h-auto text-xs font-bold gap-1 uppercase tracking-tighter text-left" asChild>
              <a href="https://developers.line.biz/en/docs/messaging-api/" target="_blank" rel="noreferrer">
                View Setup Guide <ArrowUpRight className="w-3 h-3" />
              </a>
            </Button>
          </CardContent>
          <CardFooter className="px-8 py-4 bg-slate-50/50 border-t flex justify-end text-left">
            {lineStatus === 'connected' ? (
              <Button 
                variant="ghost" 
                className="text-rose-500 hover:text-rose-600 hover:bg-rose-50 gap-2 font-black uppercase text-[10px] tracking-widest text-center"
                onClick={() => handleDisconnect('line')}
                disabled={isSaving}
              >
                <Unplug className="w-3.5 h-3.5" /> Disconnect
              </Button>
            ) : (
              <Button 
                variant="ghost" 
                className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 gap-2 font-black uppercase text-[10px] tracking-widest text-center"
                onClick={handleSave}
                disabled={!lineToken.trim() || isSaving}
              >
                <Plug className="w-3.5 h-3.5" /> Connect
              </Button>
            )}
          </CardFooter>
        </Card>

        {/* Facebook Chatbot Card */}
        <Card className="border-none shadow-md bg-white rounded-[2rem] flex flex-col overflow-hidden transition-all hover:shadow-lg text-left">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 pt-8 px-8 text-left">
            <div className="flex items-center gap-4 text-left">
              <div className="bg-[#1877F2] p-3 rounded-2xl shadow-lg shadow-blue-600/20 text-center">
                <Facebook className="w-6 h-6 text-white" />
              </div>
              <div className='text-left'>
                <CardTitle className="text-xl font-black text-slate-900 uppercase text-left">Facebook Company</CardTitle>
                <CardDescription className="font-medium text-[10px] uppercase tracking-widest text-slate-400 text-left">Corporate Page Integration</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2 text-left">
              {fbToken ? (
                <Badge className="bg-green-50 text-green-600 border-green-100 gap-1.5 py-1 px-3 rounded-full font-bold">
                  <Check className="w-3 h-3" /> Connected
                </Badge>
              ) : (
                <Badge variant="outline" className="text-slate-400 border-slate-200 py-1 px-3 rounded-full font-bold">
                  Not Set
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-6 px-8 pb-8 flex-grow text-left">
            <div className="space-y-2 text-left">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 text-left">Webhook URL (Company)</label>
              <div className="relative group text-left">
                <Input 
                  readOnly 
                  value={fbWebhook} 
                  className="bg-slate-50 border-slate-100 text-slate-600 pr-12 focus:ring-indigo-500 rounded-xl h-11 text-xs font-mono text-left"
                />
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 transition-colors text-center"
                  onClick={() => handleCopy(fbWebhook, 'fb-url')}
                >
                  {copiedField === 'fb-url' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              <p className="text-[10px] text-slate-400 font-medium ml-1 text-left">ใช้ Webhook นี้ใน Meta App ของเพจบริษัท แยกจากเพจสาขา</p>
            </div>

            <div className="space-y-2 text-left">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 text-left">Shared Access Token (Company)</label>
              <Input 
                type="password"
                placeholder="Paste company Facebook Token here"
                value={fbToken}
                onChange={(e) => setFbToken(e.target.value)}
                className={cn(
                  "bg-white border-slate-200 text-slate-700 focus:ring-indigo-500 rounded-xl h-11 text-xs font-mono text-left",
                  fbToken && "border-indigo-500/50 focus:ring-indigo-500"
                )}
              />
            </div>

            <Button variant="link" className="text-indigo-600 hover:text-indigo-700 p-0 h-auto text-xs font-bold gap-1 uppercase tracking-tighter text-left" asChild>
              <a href="#">
                View Workflow Diagram <ArrowUpRight className="w-3 h-3" />
              </a>
            </Button>
          </CardContent>
          <CardFooter className="px-8 py-4 bg-slate-50/50 border-t flex justify-end text-left">
            {fbToken ? (
              <Button 
                variant="ghost" 
                className="text-rose-500 hover:text-rose-600 hover:bg-rose-50 gap-2 font-black uppercase text-[10px] tracking-widest text-center"
                onClick={() => handleDisconnect('fb')}
                disabled={isSaving}
              >
                <Unplug className="w-3.5 h-3.5" /> Disconnect
              </Button>
            ) : (
              <Button 
                variant="ghost" 
                className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 gap-2 font-black uppercase text-[10px] tracking-widest text-center"
                onClick={handleSave}
                disabled={!fbToken.trim() || isSaving}
              >
                <Plug className="w-3.5 h-3.5" /> Connect
              </Button>
            )}
          </CardFooter>
        </Card>

      </div>
    </div>
  );
}
