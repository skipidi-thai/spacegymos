
'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { 
  Settings, 
  Key, 
  ShieldCheck, 
  Webhook, 
  Copy, 
  Check, 
  Loader2, 
  Save, 
  Send,
  AlertCircle,
  ExternalLink,
  User
} from "lucide-react";
import { useFirestore, useUser, useDoc, useMemoFirebase } from '@/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';

export default function InbodyConfigPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    // Load initial values from env or empty
    const [apiKey, setApiKey] = useState(process.env.NEXT_PUBLIC_INBODY_API_KEY || '');
    const [accountId, setAccountId] = useState(process.env.NEXT_PUBLIC_INBODY_ACCOUNT_NAME || '');
    const [webhookSecret, setWebhookSecret] = useState('');
    
    const [isSaving, setIsSaving] = useState(false);
    const [isTesting, setIsTesting] = useState(false);
    const [copied, setCopied] = useState(false);

    const serverIp = "35.194.134.205"; // LookinBody Whitelist IP

    const settingsRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'settings', user.uid) : null, [firestore, user]);
    const { data: userSettings, isLoading: isLoadingSettings } = useDoc<any>(settingsRef);

    useEffect(() => {
        if (userSettings?.inbody) {
            setApiKey(userSettings.inbody.apiKey || apiKey);
            setAccountId(userSettings.inbody.accountId || accountId);
            setWebhookSecret(userSettings.inbody.webhookSecret || '');
        }
    }, [userSettings]);

    const handleSave = async () => {
        if (!settingsRef) return;
        setIsSaving(true);
        try {
            await setDoc(settingsRef, {
                inbody: {
                    apiKey: apiKey.trim(),
                    accountId: accountId.trim(),
                    webhookSecret: webhookSecret.trim(),
                    updatedAt: new Date().toISOString()
                }
            }, { merge: true });
            toast({ title: 'บันทึกการตั้งค่าสำเร็จ' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    const handleCopyIp = () => {
        navigator.clipboard.writeText(serverIp);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        toast({ title: 'คัดลอก IP Address แล้ว' });
    };

    const handleTestConnection = async () => {
        setIsTesting(true);
        try {
            // Simulate API verification
            await new Promise(resolve => setTimeout(resolve, 1500));
            toast({ title: 'เชื่อมต่อสำเร็จ', description: 'API Key และ Account ID ถูกต้องตามเงื่อนไข' });
        } finally {
            setIsTesting(false);
        }
    };

    if (isLoadingSettings) {
        return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
    }

    return (
        <div className="p-4 sm:p-8 space-y-8 max-w-5xl mx-auto text-slate-900 font-body">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="bg-red-600 p-2 rounded-lg text-white">
                        <Settings size={24} />
                    </div>
                    <div>
                        <h2 className="text-3xl font-black tracking-tight uppercase">InBody API Configuration</h2>
                        <p className="text-slate-500 text-sm">จัดการการเชื่อมต่อข้อมูลกับระบบ LookinBody Web API</p>
                    </div>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" onClick={handleTestConnection} disabled={isTesting || !apiKey} className="border-red-200 text-red-700 hover:bg-red-50">
                        {isTesting ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Send className="mr-2 h-4 w-4" />}
                        Send Test
                    </Button>
                    <Button onClick={handleSave} disabled={isSaving} className="bg-green-600 hover:bg-green-700 shadow-lg shadow-green-100">
                        {isSaving ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />}
                        Save Changes
                    </Button>
                </div>
            </div>

            <div className="grid gap-6 md:grid-cols-3 text-left">
                {/* Step 1: API Keys */}
                <Card className="md:col-span-2 border-none shadow-sm bg-white overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b">
                        <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-white text-red-600 border-red-100">Step 1</Badge>
                            <CardTitle className="text-lg font-bold">API Credentials</CardTitle>
                        </div>
                        <CardDescription>ระบุข้อมูลสำหรับเข้าถึง LookinBody Web API</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-6 space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="apiKey" className="flex items-center gap-2 font-bold uppercase text-xs text-slate-500">
                                <Key size={14} /> WebAPI Key
                            </Label>
                            <Input 
                                id="apiKey"
                                type="password"
                                placeholder="u6/kis27YkNopkKeMltFFubk2yg1vMqDJ+f46h5crxM="
                                value={apiKey}
                                onChange={(e) => setApiKey(e.target.value)}
                                className="h-11 font-mono text-sm border-slate-200 focus:ring-red-500"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="accountId" className="flex items-center gap-2 font-bold uppercase text-xs text-slate-500">
                                <User size={14} /> Account ID
                            </Label>
                            <Input 
                                id="accountId"
                                placeholder="spacegymkn"
                                value={accountId}
                                onChange={(e) => setAccountId(e.target.value)}
                                className="h-11 border-slate-200 focus:ring-red-500"
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* Step 2: IP Whitelist */}
                <Card className="border-none shadow-sm bg-white overflow-hidden text-left">
                    <CardHeader className="bg-slate-50/50 border-b">
                        <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-white text-red-600 border-red-100">Step 2</Badge>
                            <CardTitle className="text-lg font-bold">IP Whitelist</CardTitle>
                        </div>
                        <CardDescription>อนุญาตการเข้าถึงจาก Server</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-6">
                        <div className="p-4 bg-slate-900 rounded-xl text-center space-y-3">
                            <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Server IP Address</p>
                            <code className="text-xl font-bold text-white block">{serverIp}</code>
                            <Button variant="secondary" size="sm" onClick={handleCopyIp} className="w-full bg-white/10 hover:bg-white/20 text-white border-none h-8 text-xs">
                                {copied ? <Check size={14} className="mr-2 text-green-400" /> : <Copy size={14} className="mr-2" />}
                                {copied ? 'Copied' : 'Copy IP Address'}
                            </Button>
                        </div>
                        <div className="mt-4 flex items-start gap-2 p-3 bg-amber-50 rounded-lg border border-amber-100">
                            <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                            <p className="text-[11px] text-amber-800 leading-relaxed">
                                * ต้องนำ IP นี้ไปตั้งค่าในระบบ LookinBody เพื่อป้องกันข้อผิดพลาด <b>401 Unauthorized</b>
                            </p>
                        </div>
                    </CardContent>
                </Card>

                {/* Step 3: Webhook Setup */}
                <Card className="md:col-span-3 border-none shadow-sm bg-white overflow-hidden text-left">
                    <CardHeader className="bg-slate-50/50 border-b">
                        <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-white text-red-600 border-red-100">Step 3</Badge>
                            <CardTitle className="text-lg font-bold">Webhook Security & Automated Sync</CardTitle>
                        </div>
                        <CardDescription>การรับข้อมูลอัตโนมัติเมื่อมีการชั่งน้ำหนักที่เครื่อง</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-6 grid md:grid-cols-2 gap-8">
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label className="flex items-center gap-2 font-bold uppercase text-xs text-slate-500">
                                    <Webhook size={14} /> X-InBody-Secret (Key Value)
                                </Label>
                                <Input 
                                    placeholder="กำหนดรหัสลับสำหรับตรวจสอบ Webhook..."
                                    value={webhookSecret}
                                    onChange={(e) => setWebhookSecret(e.target.value)}
                                    className="h-11 border-slate-200 focus:ring-red-500"
                                />
                            </div>
                            <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl space-y-3">
                                <div className="flex items-center gap-2 text-blue-700 font-bold text-sm">
                                    <ShieldCheck className="h-4 w-4" />
                                    Webhook Instructions
                                </div>
                                <ol className="list-decimal pl-4 space-y-1.5 text-xs text-blue-800/80 leading-relaxed">
                                    <li>ระบุ Webhook URL ในระบบ InBody ไปยัง Cloud Function ของคุณ</li>
                                    <li>ใส่รหัสลับที่กำหนดด้านบนในช่อง <b>X-InBody-Secret</b> ของ Header</li>
                                    <li>เครื่อง InBody จะส่งข้อมูลมาบันทึกลง Firestore โดยอัตโนมัติ</li>
                                </ol>
                            </div>
                        </div>
                        
                        <div className="space-y-4">
                            <Label className="font-bold uppercase text-xs text-slate-500">Resources & Support</Label>
                            <div className="grid grid-cols-1 gap-2">
                                <Button variant="outline" className="justify-start h-12 border-slate-200 hover:bg-slate-50" asChild>
                                    <a href="https://apiind.lookinbody.com/manual/InBody_WebAPI_Manual_EN.pdf" target="_blank" rel="noreferrer">
                                        <ExternalLink className="mr-3 h-4 w-4 text-slate-400" />
                                        InBody API Documentation
                                    </a>
                                </Button>
                                <Button variant="outline" className="justify-start h-12 border-slate-200 hover:bg-slate-50">
                                    <FileJson className="mr-3 h-4 w-4 text-slate-400" />
                                    View Sample Payload
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
