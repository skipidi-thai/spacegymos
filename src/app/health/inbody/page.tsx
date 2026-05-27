
'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Activity, Search, Loader2, Phone, Calendar, Ruler, Weight, UserCircle, AlertCircle } from "lucide-react";
import { useFirebase } from '@/firebase';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useToast } from '@/hooks/use-toast';

export default function InbodyAnalysisPage() {
    const { firebaseApp } = useFirebase();
    const { toast } = useToast();
    const [usertoken, setUsertoken] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<any | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleFetchData = async () => {
        if (!usertoken.trim()) {
            toast({ variant: 'destructive', title: 'กรุณากรอกเบอร์โทรศัพท์หรือ UserID' });
            return;
        }

        setIsLoading(true);
        setError(null);
        setResult(null);

        try {
            const functions = getFunctions(firebaseApp, 'asia-southeast1');
            const getInBodyData = httpsCallable(functions, 'getInBodyData');
            
            const response: any = await getInBodyData({ usertoken: usertoken.trim() });
            
            if (response.data && response.data.Data) {
                setResult(response.data.Data[0] || response.data.Data);
            } else {
                throw new Error("ไม่พบข้อมูลสำหรับรหัสนี้");
            }
        } catch (err: any) {
            console.error("Fetch InBody Error:", err);
            setError(err.message || "เกิดข้อผิดพลาดในการดึงข้อมูลจาก InBody");
            toast({ variant: 'destructive', title: 'ดึงข้อมูลไม่สำเร็จ', description: err.message });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="p-4 sm:p-8 space-y-6 max-w-5xl mx-auto text-slate-900 font-body">
            <div className="flex items-center gap-3 mb-2">
                <div className="bg-red-600 p-2 rounded-lg text-white">
                    <Activity size={24} />
                </div>
                <h2 className="text-3xl font-black tracking-tight uppercase">InBody Data Analysis</h2>
            </div>

            <Card className="shadow-sm border-slate-200 bg-white">
                <CardHeader>
                    <CardTitle className="text-lg font-bold">ค้นหาข้อมูลผลการวัด</CardTitle>
                    <CardDescription>กรอกเบอร์โทรศัพท์หรือ UserID ที่ใช้ตอนชั่งน้ำหนักเพื่อดึงข้อมูลล่าสุด</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input 
                                placeholder="เบอร์โทรศัพท์ (เช่น 0812345678)" 
                                value={usertoken}
                                onChange={(e) => setUsertoken(e.target.value)}
                                className="pl-10 h-11 border-slate-200"
                                onKeyDown={(e) => e.key === 'Enter' && handleFetchData()}
                            />
                        </div>
                        <Button onClick={handleFetchData} disabled={isLoading} className="h-11 px-8 bg-red-600 hover:bg-red-700 text-white font-bold uppercase tracking-tight">
                            {isLoading ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Search className="mr-2 h-4 w-4" />}
                            ดึงข้อมูลล่าสุด
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                    <AlertCircle className="h-5 w-5 text-red-600 mt-0.5" />
                    <p className="text-sm text-red-700 font-medium">{error}</p>
                </div>
            )}

            {result ? (
                <div className="grid gap-6 md:grid-cols-3 animate-in fade-in zoom-in-95 duration-300">
                    {/* Basic Info */}
                    <Card className="md:col-span-1 border-l-4 border-l-red-600 bg-white shadow-sm">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-black uppercase tracking-wider text-slate-500">ข้อมูลพื้นฐาน</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center gap-3">
                                <div className="bg-slate-100 p-2 rounded-full"><UserCircle className="h-5 w-5 text-slate-600" /></div>
                                <div>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase">ชื่อ-นามสกุล</p>
                                    <p className="font-bold text-sm">{result.Name || '-'}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="bg-slate-100 p-2 rounded-full"><Calendar className="h-5 w-5 text-slate-600" /></div>
                                <div>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase">วันที่วัดล่าสุด</p>
                                    <p className="font-bold text-sm">{result.TestDatetimes || '-'}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="bg-slate-100 p-2 rounded-full"><Ruler className="h-5 w-5 text-slate-600" /></div>
                                <div>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase">ส่วนสูง</p>
                                    <p className="font-bold text-sm">{result.Height || '-'} cm</p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Weight & BMI */}
                    <Card className="md:col-span-2 bg-white shadow-sm">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-black uppercase tracking-wider text-slate-500">ผลการวิเคราะห์</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-center">
                                    <Weight className="h-5 w-5 text-blue-600 mx-auto mb-2" />
                                    <p className="text-[10px] text-slate-500 uppercase font-black">น้ำหนัก</p>
                                    <p className="text-xl font-black text-slate-900">{result.Weight || '-'} kg</p>
                                </div>
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-center">
                                    <Activity className="h-5 w-5 text-emerald-600 mx-auto mb-2" />
                                    <p className="text-[10px] text-slate-500 uppercase font-black">BMI</p>
                                    <p className="text-xl font-black text-slate-900">{result.BMI || '-'}</p>
                                </div>
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-center">
                                    <div className="h-5 w-5 text-orange-600 mx-auto mb-2 flex items-center justify-center font-black text-[10px]">%</div>
                                    <p className="text-[10px] text-slate-500 uppercase font-black">Body Fat %</p>
                                    <p className="text-xl font-black text-slate-900">{result.PBF || '-'}%</p>
                                </div>
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-center">
                                    <div className="h-5 w-5 text-purple-600 mx-auto mb-2 flex items-center justify-center font-black text-[10px]">SMM</div>
                                    <p className="text-[10px] text-slate-500 uppercase font-black">กล้ามเนื้อ</p>
                                    <p className="text-xl font-black text-slate-900">{result.SMM || '-'} kg</p>
                                </div>
                            </div>
                            
                            <div className="mt-6 pt-6 border-t border-slate-100">
                                <details className="group">
                                    <summary className="flex items-center justify-between cursor-pointer hover:text-red-600 transition-colors list-none">
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ข้อมูลดิบ (Detailed JSON)</span>
                                        <div className="text-slate-400 group-open:rotate-180 transition-transform">▼</div>
                                    </summary>
                                    <div className="mt-4 p-4 bg-slate-900 rounded-xl overflow-x-auto">
                                        <pre className="text-[10px] text-emerald-400 font-mono leading-tight">
                                            {JSON.stringify(result, null, 2)}
                                        </pre>
                                    </div>
                                </details>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            ) : !isLoading && !error && (
                <div className="flex flex-col items-center justify-center py-24 bg-white rounded-3xl border-2 border-dashed border-slate-200">
                    <Activity size={48} className="text-slate-200 mb-4" />
                    <p className="text-slate-400 font-bold uppercase tracking-widest text-sm">ระบุรหัสเพื่อเรียกดูข้อมูลวิเคราะห์</p>
                </div>
            )}
        </div>
    );
}
