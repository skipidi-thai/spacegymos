'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Users, 
  Search, 
  MessageSquare, 
  Activity, 
  Utensils, 
  Watch, 
  Loader2, 
  MessageCircleCode,
  Image as ImageIcon,
  Calendar,
  ChevronRight,
  ChevronLeft,
  X,
  Maximize2,
  ExternalLink,
  RefreshCw,
  Heart,
  Zap,
  Moon,
  Footprints,
  Ruler,
  UserCircle,
  Target,
  ShieldAlert,
  AlertCircle,
  Droplets,
  Stethoscope,
  Wind,
  Thermometer,
  Download,
  Table as TableIcon,
  BrainCircuit,
  Unlink,
  CreditCard,
  Smartphone,
  Receipt,
} from 'lucide-react';
import { useUser } from '@/firebase';
import { getCompanyChatHistories as getChatHistories, getCompanyChatMessages as getChatMessages, getCompanySocialUserHealthLogs as getSocialUserHealthLogs, reparseCompanyHealthLogData as reparseHealthLogData, unlinkCompanyMemberFromChat as unlinkMemberFromChat } from '@/actions/social-company-chat-actions';
import { HealthAnalyticsDialog } from '@/components/health-analytics/HealthAnalyticsDialog';
import { SlipAnalyticsDialog } from '@/components/slip-analytics/SlipAnalyticsDialog';
import type { SlipType } from '@/ai/flows/analyze-slip-types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { format, isSameDay } from 'date-fns';
import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

// --- Shared Identity Constant ---
const SHARED_ADMIN_ID = "system_admin";

// --- Components ---

const MessageBubble = ({ message }: { message: any }) => {
    const isUser = message.role === 'user';
    const content = message.content || "";
    
    const isImage = content.includes('[[img:');
    let imageUrl = null;
    if (isImage) {
        const match = content.match(/\[\[img:([^\]]+)\]\]/);
        imageUrl = match ? match[1] : null;
    }

    return (
        <div className={cn("flex flex-col mb-4", isUser ? "items-end" : "items-start")}>
            <div className={cn(
                "max-w-[80%] p-3 rounded-2xl text-sm shadow-sm",
                isUser ? "bg-primary text-white rounded-tr-none" : "bg-slate-100 text-slate-800 rounded-tl-none"
            )}>
                {isImage && imageUrl ? (
                    <div className="relative aspect-video w-48 rounded-lg overflow-hidden mb-2">
                        <Image src={imageUrl} alt="Chat attachment" fill className="object-cover" />
                    </div>
                ) : (
                    <p className="whitespace-pre-wrap">{content}</p>
                )}
                <div className={cn("text-[9px] mt-1 opacity-50 font-bold", isUser ? "text-right" : "text-left")}>
                    {format(new Date(message.timestamp), 'HH:mm')}
                </div>
            </div>
        </div>
    );
};

const LogItem = ({ log, onImageClick, onReparse, isReparsing }: { log: any, onImageClick: (url: string) => void, onReparse: (log: any) => void, isReparsing?: boolean }) => {
    const getVal = (key: string) => {
        if (!log.data) return (['gender', 'inbodyId', 'testDate', 'vitamins', 'ecg'].includes(key)) ? '-' : '0';
        const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
        if (val === undefined || val === null) return (['gender', 'inbodyId', 'testDate', 'vitamins', 'ecg'].includes(key)) ? '-' : '0';
        return val;
    };

    return (
        <div className="p-4 rounded-2xl border border-slate-100 bg-white shadow-sm space-y-3 group hover:border-primary/20 transition-all text-left">
            <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px] uppercase font-black tracking-widest text-primary border-primary/20 bg-primary/5">
                        {log.type}
                    </Badge>
                    <span className="text-[10px] font-bold text-slate-400">
                        {format(new Date(log.timestamp), 'dd MMM yyyy HH:mm')}
                    </span>
                    {(log.type === 'inbody' || log.type === 'food' || log.type === 'smartwatch' || log.type === 'bloodtest') && (
                        <Button 
                            variant="ghost" 
                            size="sm" 
                            className="h-6 px-2 text-[9px] font-black uppercase text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg gap-1.5"
                            onClick={() => onReparse(log)}
                            disabled={isReparsing}
                        >
                            {isReparsing ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <RefreshCw className="h-2.5 w-2.5" />}
                            ดึงข้อมูลอีกครั้ง
                        </Button>
                    )}
                </div>
                {log.imageUrl && (
                    <Button variant="ghost" size="icon" className="h-6 w-6 rounded-full opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => onImageClick(log.imageUrl)}>
                        <Maximize2 size={12} />
                    </Button>
                )}
            </div>

            <div className="flex gap-4">
                {Array.isArray(log.imageUrls) && log.imageUrls.length > 0 ? (
                    <div className="flex flex-col gap-2 flex-shrink-0">
                        {log.imageUrls.slice(0, 4).map((url: string, i: number) => (
                            <div key={i} className="relative w-24 h-24 rounded-xl overflow-hidden border border-slate-50 cursor-pointer" onClick={() => onImageClick(url)}>
                                <Image src={url} alt={`Log image ${i+1}`} fill className="object-cover" />
                            </div>
                        ))}
                        {log.imageUrls.length > 4 && (
                            <span className="text-[10px] font-bold text-slate-400 text-center">+{log.imageUrls.length - 4} more</span>
                        )}
                    </div>
                ) : log.imageUrl && (
                    <div className="relative w-24 h-24 rounded-xl overflow-hidden flex-shrink-0 border border-slate-50 cursor-pointer" onClick={() => onImageClick(log.imageUrl)}>
                        <Image src={log.imageUrl} alt="Log image" fill className="object-cover" />
                    </div>
                )}
                <div className="flex-1 space-y-3">
                    {log.type === 'food' && (
                        <div className="p-4 bg-orange-50/30 rounded-2xl border border-orange-100 space-y-4">
                            <div className="space-y-3">
                                <p className="text-[11px] font-black text-orange-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    <Utensils size={14} /> ข้อมูลโภชนาการโดยประมาณ:
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[13px] font-bold">
                                    <div className="flex items-center justify-between border-b border-orange-100/50 pb-1.5">
                                        <span className="text-slate-500">🔥 พลังงาน:</span>
                                        <span className="text-slate-900 font-black">{getVal('calories')} kcal</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-orange-100/50 pb-1.5">
                                        <span className="text-slate-500">💪 โปรตีน:</span>
                                        <span className="text-slate-900 font-black">{getVal('protein')} g</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-orange-100/50 pb-1.5">
                                        <span className="text-slate-500">🍞 คาร์โบไฮเดรต:</span>
                                        <span className="text-slate-900 font-black">{getVal('carbs')} g</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-orange-100/50 pb-1.5">
                                        <span className="text-slate-500">🥑 ไขมัน:</span>
                                        <span className="text-slate-900 font-black">{getVal('fat')} g</span>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-3 pt-2">
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">
                                    🧪 รายละเอียดสารอาหารเพิ่มเติม:
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12px] font-bold">
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-400 font-medium">- น้ำตาล:</span>
                                        <span className="text-slate-700">{getVal('sugar')} g</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-400 font-medium">- ใยอาหาร:</span>
                                        <span className="text-slate-700">{getVal('fiber')} g</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-400 font-medium">- ไขมันอิ่มตัว:</span>
                                        <span className="text-slate-700">{getVal('saturatedFat')} g</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-400 font-medium">- ไขมันทรานส์:</span>
                                        <span className="text-slate-700">{getVal('transFat')} g</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-rose-400 font-medium">- โซเดียม:</span>
                                        <span className="text-rose-600">{getVal('sodium')} mg</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-rose-400 font-medium">- คอเลสเตอรอล:</span>
                                        <span className="text-rose-600">{getVal('cholesterol')} mg</span>
                                    </div>
                                </div>
                            </div>

                            {getVal('vitamins') !== '-' && (
                                <div className="p-3 bg-white/50 rounded-xl border border-orange-100 text-[11px] text-orange-800">
                                    <span className="font-black mr-2">💊 วิตามินและแร่ธาตุ:</span>
                                    {getVal('vitamins')}
                                </div>
                            )}

                            <div className="flex items-center justify-between pt-2">
                                <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-black text-pink-600 uppercase tracking-widest">คะแนนสุขภาพ:</span>
                                    <span className="text-lg font-black text-pink-600">{getVal('healthScore')}/10</span>
                                </div>
                                {log.data?.ingredients && log.data.ingredients.length > 0 && (
                                    <div className="flex flex-wrap gap-1 justify-end max-w-[60%]">
                                        {log.data.ingredients.slice(0, 3).map((ing: string, i: number) => (
                                            <Badge key={i} variant="secondary" className="bg-white text-slate-500 border-slate-100 text-[9px] font-medium">
                                                {ing}
                                            </Badge>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                    {log.type === 'inbody' && (
                        <div className="p-4 bg-red-50/30 rounded-2xl border border-red-100 space-y-4">
                            <div className="space-y-3">
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    📋 ข้อมูลทั่วไป
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[13px] font-bold">
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-500">🆔 ID:</span>
                                        <span className="text-slate-900 font-black">{getVal('inbodyId')}</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-500">👤 เพศ:</span>
                                        <span className="text-slate-900 font-black">{getVal('gender')}</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-500">🎂 อายุ:</span>
                                        <span className="text-slate-900 font-black">{getVal('age')} ปี</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                                        <span className="text-slate-500">📏 ส่วนสูง:</span>
                                        <span className="text-slate-900 font-black">{getVal('height')} ซม.</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1 sm:col-span-2">
                                        <span className="text-slate-500">📅 วันที่ตรวจ:</span>
                                        <span className="text-slate-900 font-black">{getVal('testDate')}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="p-3 bg-red-600 text-white rounded-xl shadow-lg flex justify-between items-center">
                                <div className="flex items-center gap-2">
                                    <Target size={18} />
                                    <span className="text-xs font-black uppercase tracking-tight">InBody Score</span>
                                </div>
                                <span className="text-2xl font-black">{getVal('inbodyScore')} / 100</span>
                            </div>

                            <div className="space-y-3">
                                <p className="text-[11px] font-black text-red-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    <Activity size={14} /> ดัชนีร่างกายสำคัญ:
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-[13px] font-bold">
                                    <div className="flex items-center justify-between border-b border-red-100/50 pb-1.5">
                                        <span className="text-slate-500">⚖️ น้ำหนัก:</span>
                                        <span className="text-slate-900 font-black">{getVal('weight')} kg</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-red-100/50 pb-1.5">
                                        <span className="text-slate-500">🧬 BMI:</span>
                                        <span className="text-slate-900 font-black">{getVal('bmi')}</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-red-100/50 pb-1.5">
                                        <span className="text-slate-500">🔥 อัตราเผาผลาญ (BMR):</span>
                                        <span className="text-slate-900 font-black">{getVal('bmr')} kcal</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-red-100/50 pb-1.5">
                                        <span className="text-slate-500">💪 มวลกล้ามเนื้อ (SMM):</span>
                                        <span className="text-slate-900 font-black">{getVal('smm')} kg</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-red-100/50 pb-1.5">
                                        <span className="text-slate-500">📉 % ไขมัน (PBF):</span>
                                        <div className="flex items-center gap-1">
                                            <span className="text-slate-900 font-black">{getVal('pbf')}%</span>
                                            <span className="text-red-400">✨</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                    {log.type === 'smartwatch' && (
                        <div className="p-4 bg-blue-50/30 rounded-2xl border border-blue-100 space-y-6">
                            <div className="space-y-3">
                                <p className="text-[11px] font-black text-blue-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    🏃 การติดตามสุขภาพและกิจกรรมพื้นฐาน:
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-[13px] font-bold">
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">❤️ Heart Rate:</span>
                                        <span className="text-slate-900 font-black">{getVal('heartRate')} BPM</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">😴 Sleep:</span>
                                        <span className="text-slate-900 font-black">{getVal('sleep')}% ({getVal('sleepHours')} ชม.)</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">👣 Steps:</span>
                                        <span className="text-slate-900 font-black">{Number(getVal('steps')).toLocaleString()} ({getVal('distance')} กม.)</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">🔥 Calories:</span>
                                        <span className="text-slate-900 font-black">{getVal('caloriesBurned')} kcal</span>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <p className="text-[11px] font-black text-blue-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    🔬 ข้อมูลสุขภาพเชิงลึก:
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-[13px] font-bold">
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">🩸 SpO2:</span>
                                        <span className="text-slate-900 font-black">{getVal('spo2')}%</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">💓 ECG:</span>
                                        <span className="text-slate-900 font-black">{getVal('ecg')}</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">🧘 Stress (HRV):</span>
                                        <span className="text-slate-900 font-black">{getVal('hrv')} ms (Lvl: {getVal('stressLevel')})</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-blue-100/50 pb-1.5">
                                        <span className="text-slate-500 flex items-center gap-1.5">🌡️ Body Temp:</span>
                                        <span className="text-slate-900 font-black">{getVal('bodyTemp')} °C</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                    {log.type === 'bloodtest' && (
                        <div className="space-y-4">
                            <div className="p-4 bg-rose-50/30 rounded-2xl border border-rose-100 space-y-3">
                                <p className="text-[11px] font-black text-rose-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    🧪 Blood Chemistry (น้ำตาล / ไต / ไขมัน / ตับ)
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12px] font-bold">
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🩸 Glucose (Fasting):</span><span className="text-slate-900 font-black">{getVal('glucoseFasting')} mg/dL</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">💉 HbA1c:</span><span className="text-slate-900 font-black">{getVal('hba1c')} %</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">📊 eAG:</span><span className="text-slate-900 font-black">{getVal('estimateAverageGlucose')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🧫 BUN:</span><span className="text-slate-900 font-black">{getVal('bun')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🫘 Creatinine:</span><span className="text-slate-900 font-black">{getVal('creatinine')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">📈 eGFR:</span><span className="text-slate-900 font-black">{getVal('egfr')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">💎 Uric Acid:</span><span className="text-slate-900 font-black">{getVal('uricAcid')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🧈 Total Cholesterol:</span><span className="text-slate-900 font-black">{getVal('totalCholesterol')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-green-600">✅ HDL:</span><span className="text-green-700 font-black">{getVal('hdlCholesterol')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-orange-600">⚠️ LDL:</span><span className="text-orange-700 font-black">{getVal('ldlCholesterol')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🥓 Triglyceride:</span><span className="text-slate-900 font-black">{getVal('triglyceride')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🩺 SGOT (AST):</span><span className="text-slate-900 font-black">{getVal('sgotAst')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🩺 SGPT (ALT):</span><span className="text-slate-900 font-black">{getVal('sgptAlt')}</span></div>
                                    <div className="flex items-center justify-between border-b border-rose-100/50 pb-1"><span className="text-slate-500">🧬 ALP:</span><span className="text-slate-900 font-black">{getVal('alkalinePhosphatase')}</span></div>
                                </div>
                            </div>
                            <div className="p-4 bg-indigo-50/30 rounded-2xl border border-indigo-100 space-y-3">
                                <p className="text-[11px] font-black text-indigo-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    🔬 Complete Blood Count (CBC)
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12px] font-bold">
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">🔴 RBC Count:</span><span className="text-slate-900 font-black">{getVal('rbcCount')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">🧲 Hemoglobin:</span><span className="text-slate-900 font-black">{getVal('hemoglobin')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">📊 Hematocrit:</span><span className="text-slate-900 font-black">{getVal('hematocrit')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">📏 MCV:</span><span className="text-slate-900 font-black">{getVal('mcv')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">📐 RDW:</span><span className="text-slate-900 font-black">{getVal('rdw')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">⚪ WBC Count:</span><span className="text-slate-900 font-black">{getVal('wbcCount')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">- Neutrophil:</span><span className="text-slate-700">{getVal('neutrophil')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">- Lymphocyte:</span><span className="text-slate-700">{getVal('lymphocyte')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">- Monocyte:</span><span className="text-slate-700">{getVal('monocyte')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">- Eosinophil:</span><span className="text-slate-700">{getVal('eosinophil')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">- Basophil:</span><span className="text-slate-700">{getVal('basophil')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">🟣 Platelet Count:</span><span className="text-slate-900 font-black">{getVal('plateletCount')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1"><span className="text-slate-500">📏 MPV:</span><span className="text-slate-900 font-black">{getVal('mpv')}</span></div>
                                    <div className="flex items-center justify-between border-b border-indigo-100/50 pb-1 sm:col-span-2"><span className="text-slate-500">🧫 RBC Morphology:</span><span className="text-slate-900 font-black text-right">{getVal('rbcMorphology')}</span></div>
                                </div>
                            </div>
                        </div>
                    )}
                    <div className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap">
                        {log.analysis}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function LineCompanyUsersPage() {
    const { user } = useUser();
    const { toast } = useToast();

    const [conversations, setConversations] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");

    const [selectedUser, setSelectedUser] = useState<any | null>(null);
    const [activeTab, setActiveTab] = useState("chat");
    const [messages, setMessages] = useState<any[]>([]);
    const [logs, setLogs] = useState<any[]>([]);
    const [isLoadingDetails, setIsLoadingDetails] = useState(false);
    const [isReparsingId, setIsReparsingId] = useState<string | null>(null);
    const [fullScreenImage, setFullScreenImage] = useState<string | null>(null);
    const [showInbodySummary, setShowInbodySummary] = useState(false);
    const [showFoodSummary, setShowFoodSummary] = useState(false);
    const [showHealthSummary, setShowHealthSummary] = useState(false);
    const [showBloodTestSummary, setShowBloodTestSummary] = useState(false);
    const [showAnalyticsDialog, setShowAnalyticsDialog] = useState(false);
    const [analyticsUser, setAnalyticsUser] = useState<any | null>(null);

    // Slip analytics
    const [slipUser, setSlipUser] = useState<any | null>(null);
    const [slipType, setSlipType] = useState<SlipType | null>(null);
    const openSlipDialog = (convo: any, type: SlipType) => {
        setSlipUser(convo);
        setSlipType(type);
    };

    const handleUnlink = async (convo: any) => {
        if (!user || !convo?.linkedContactId) return;
        const confirmed = window.confirm(`ยืนยันการยกเลิกการเชื่อมโยง LINE: "${convo.userName}" ออกจากสมาชิกใช่หรือไม่?`);
        if (!confirmed) return;
        try {
            const res = await unlinkMemberFromChat({
                userId: user.uid,
                socialUserId: convo.socialUserId,
                contactId: convo.linkedContactId,
            });
            if (res.success) {
                toast({ title: "Unlink สำเร็จ", description: "บัญชี LINE ถูกยกเลิกการเชื่อมกับสมาชิกเรียบร้อยแล้ว" });
                await loadLineUsers();
            } else {
                throw new Error(res.error);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Unlink ไม่สำเร็จ', description: err.message });
        }
    };

    const handleExportBloodTestCSV = () => {
        if (!logs || logs.length === 0 || activeTab !== 'bloodtest') return;
        const headers = [
            "Date",
            "Glucose (Fasting)", "HbA1c", "Estimate Avg Glucose", "BUN", "Creatinine", "eGFR",
            "Uric Acid", "Total Cholesterol", "HDL", "LDL", "Triglyceride", "SGOT (AST)", "SGPT (ALT)", "Alkaline Phosphatase",
            "RBC Count", "Hemoglobin", "Hematocrit", "MCV", "RDW", "WBC Count",
            "Neutrophil", "Lymphocyte", "Monocyte", "Eosinophil", "Basophil",
            "Lymphocyte Count", "Platelet Count", "MPV", "RBC Morphology",
            "Image Count", "Analysis"
        ];
        const rows = logs.map(log => {
            const getVal = (key: string) => {
                if (!log.data) return '-';
                const val = log.data[key];
                return val !== undefined && val !== null ? val : '-';
            };
            const imageCount = Array.isArray(log.imageUrls) ? log.imageUrls.length : (log.imageUrl ? 1 : 0);
            return [
                `"${format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm')}"`,
                `"${getVal('glucoseFasting')}"`, `"${getVal('hba1c')}"`, `"${getVal('estimateAverageGlucose')}"`,
                `"${getVal('bun')}"`, `"${getVal('creatinine')}"`, `"${getVal('egfr')}"`,
                `"${getVal('uricAcid')}"`, `"${getVal('totalCholesterol')}"`, `"${getVal('hdlCholesterol')}"`,
                `"${getVal('ldlCholesterol')}"`, `"${getVal('triglyceride')}"`, `"${getVal('sgotAst')}"`,
                `"${getVal('sgptAlt')}"`, `"${getVal('alkalinePhosphatase')}"`,
                `"${getVal('rbcCount')}"`, `"${getVal('hemoglobin')}"`, `"${getVal('hematocrit')}"`,
                `"${getVal('mcv')}"`, `"${getVal('rdw')}"`, `"${getVal('wbcCount')}"`,
                `"${getVal('neutrophil')}"`, `"${getVal('lymphocyte')}"`, `"${getVal('monocyte')}"`,
                `"${getVal('eosinophil')}"`, `"${getVal('basophil')}"`, `"${getVal('lymphocyteCount')}"`,
                `"${getVal('plateletCount')}"`, `"${getVal('mpv')}"`, `"${getVal('rbcMorphology')}"`,
                `"${imageCount}"`, `"${(log.analysis || "").replace(/"/g, '""')}"`,
            ].join(",");
        });
        const BOM = "\uFEFF";
        const csvContent = BOM + headers.join(",") + "\n" + rows.join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `BloodTest_Export_${selectedUser?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: "Export Successful" });
    };

    const handleExportInbodyCSV = () => {
        if (!logs || logs.length === 0 || activeTab !== 'inbody') return;

        const headers = [
            "Date",
            "InBody ID",
            "Gender",
            "Age",
            "Height (cm)",
            "InBody Score",
            "Weight (kg)",
            "BMI",
            "BMR (kcal)",
            "SMM (kg)",
            "PBF (%)",
            "Analysis"
        ];

        const rows = logs.map(log => {
            const getVal = (key: string) => {
                if (!log.data) return '-';
                const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
                return val !== undefined && val !== null ? val : '-';
            };

            return [
                `"${format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm')}"`,
                `"${getVal('inbodyId')}"`,
                `"${getVal('gender')}"`,
                `"${getVal('age')}"`,
                `"${getVal('height')}"`,
                `"${getVal('inbodyScore')}"`,
                `"${getVal('weight')}"`,
                `"${getVal('bmi')}"`,
                `"${getVal('bmr')}"`,
                `"${getVal('smm')}"`,
                `"${getVal('pbf')}"`,
                `"${(log.analysis || "").replace(/"/g, '""')}"`
            ].join(",");
        });

        const BOM = "\uFEFF";
        const csvContent = BOM + headers.join(",") + "\n" + rows.join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `InBody_Export_${selectedUser?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว" });
    };

    const handleExportFoodCSV = () => {
        if (!logs || logs.length === 0 || activeTab !== 'food') return;

        const headers = [
            "วันที่เพิ่ม",
            "ชื่อเมนูอาหาร (menuName)",
            "พลังงานทั้งหมด (kcal)",
            "โปรตีน (กรัม)",
            "คาร์โบไฮเดรตทั้งหมด (กรัม)",
            "น้ำตาล (กรัม)",
            "ใยอาหาร (กรัม)",
            "ไขมันทั้งหมด (กรัม)",
            "ไขมันอิ่มตัว (กรัม)",
            "ไขมันทรานส์ (กรัม)",
            "คอเลสเตอรอล (มิลลิกรัม)",
            "โซเดียม (มิลลิกรัม)",
            "รายละเอียดวิตามินและแร่ธาตุ",
            "รายการวัตถุดิบหลัก",
            "คะแนนสุขภาพ (เต็ม 10)"
        ];

        const rows = logs.map(log => {
            const getVal = (key: string) => {
                if (!log.data) return '-';
                const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
                return val !== undefined && val !== null ? val : '-';
            };

            const ingredients = Array.isArray(log.data?.ingredients) ? log.data.ingredients.join(' | ') : (typeof getVal('ingredients') === 'string' ? getVal('ingredients') : '-');
            const menuName = getVal('menuName') || getVal('mealName') || getVal('name') || '-';

            return [
                `"${format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm')}"`,
                `"${String(menuName).replace(/"/g, '""')}"`,
                `"${getVal('calories')}"`,
                `"${getVal('protein')}"`,
                `"${getVal('carbs')}"`,
                `"${getVal('sugar')}"`,
                `"${getVal('fiber')}"`,
                `"${getVal('fat')}"`,
                `"${getVal('saturatedFat')}"`,
                `"${getVal('transFat')}"`,
                `"${getVal('cholesterol')}"`,
                `"${getVal('sodium')}"`,
                `"${String(getVal('vitamins')).replace(/"/g, '""')}"`,
                `"${ingredients.replace(/"/g, '""')}"`,
                `"${getVal('healthScore')}"`
            ].join(",");
        });

        const BOM = "\uFEFF";
        const csvContent = BOM + headers.join(",") + "\n" + rows.join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `Food_Export_${selectedUser?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV สำหรับ Food เรียบร้อยแล้ว" });
    };

    const handleExportHealthCSV = () => {
        if (!logs || logs.length === 0 || activeTab !== 'smartwatch') return;

        const headers = ["Date","Metric","Value","Unit","Source","Analysis"];

        const rows = logs.map(log => {
            const getVal = (key: string) => {
                if (!log.data) return '-';
                const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
                return val !== undefined && val !== null ? val : '-';
            };

            const metric = getVal('metric') || getVal('type') || Object.keys(log.data || {})[0] || '-';
            const value = getVal('value') || getVal(metric) || '-';
            const unit = getVal('unit') || '';

            return [
                `"${format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm')}"`,
                `"${metric}"`,
                `"${value}"`,
                `"${unit}"`,
                `"${log.source || getVal('source') || '-'}"`,
                `"${(log.analysis || "").replace(/"/g, '""')}"`
            ].join(",");
        });

        const BOM = "\uFEFF";
        const csvContent = BOM + headers.join(",") + "\n" + rows.join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `Health_Export_${selectedUser?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV สำหรับ Health เรียบร้อยแล้ว" });
    };

    const loadLineUsers = useCallback(async () => {
        if (!user) return;
        setIsLoading(true);
        try {
            // No userId passed to fetch all shared histories
            const data = await getChatHistories();
            console.log('[LineUsers] getChatHistories returned', data?.length ?? 0, 'rows');
            const lineRows = (data || []).filter((c: any) => c?.platform === 'line');
            console.log('[LineUsers] platform=line filtered:', lineRows.length);
            setConversations(lineRows);
            if ((data?.length ?? 0) > 0 && lineRows.length === 0) {
                toast({
                    variant: 'destructive',
                    title: 'ไม่พบผู้ใช้ LINE',
                    description: `มีบทสนทนา ${data.length} รายการ แต่ไม่มีที่ platform = "line"`,
                });
            }
        } catch (error: any) {
            console.error('Load Line Users Error:', error);
            toast({
                variant: 'destructive',
                title: 'โหลดข้อมูล LINE Users ไม่สำเร็จ',
                description: error?.message || 'Unknown error — ดู console',
            });
        } finally {
            setIsLoading(false);
        }
    }, [user, toast]);

    useEffect(() => {
        loadLineUsers();
    }, [loadLineUsers]);

    const handleRefreshDetails = async (targetUser: any, targetTab: string) => {
        if (!targetUser || !user) return;
        setIsLoadingDetails(true);
        try {
            if (targetTab === 'chat') {
                // Fetch shared global history
                const msgs = await getChatMessages(targetUser.socialUserId);
                setMessages(msgs);
            } else {
                const healthType = targetTab === 'inbody' ? 'inbody' : targetTab === 'food' ? 'food' : targetTab === 'bloodtest' ? 'bloodtest' : 'smartwatch';
                const healthLogs = await getSocialUserHealthLogs(targetUser.socialUserId, healthType as any);
                setLogs(healthLogs);
            }
        } catch (error) {
            console.error("Refresh Details Error:", error);
            toast({ variant: 'destructive', title: 'Failed to refresh data' });
        } finally {
            setIsLoadingDetails(false);
        }
    }

    const handleOpenDetails = async (convo: any, tab: string) => {
        setSelectedUser(convo);
        setActiveTab(tab);
        await handleRefreshDetails(convo, tab);
    };

    const handleTabChange = async (value: string) => {
        if (!selectedUser || !user) return;
        setActiveTab(value);
        await handleRefreshDetails(selectedUser, value);
    };

    const handleReparse = async (log: any) => {
        if (!selectedUser || !user || isReparsingId) return;
        
        setIsReparsingId(log.id);
        toast({ title: "กำลังดึงข้อมูลใหม่อีกครั้ง...", description: "AI กำลังพยายามสกัดข้อมูลจากข้อความวิเคราะห์" });
        
        try {
            const result = await reparseHealthLogData({
                logId: log.id,
                socialUserId: selectedUser.socialUserId,
                analysisText: log.analysis,
                type: log.type,
                contactId: selectedUser.linkedContactId
            });

            if (result.success) {
                toast({ title: "ดึงข้อมูลสำเร็จ", description: "ข้อมูลในกรอบสี่เหลี่ยมถูกอัปเดตแล้ว" });
                await handleRefreshDetails(selectedUser, activeTab);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'ดึงข้อมูลไม่สำเร็จ', description: error.message });
        } finally {
            setIsReparsingId(null);
        }
    }

    const filteredUsers = useMemo(() => {
        return conversations.filter(c => 
            c.userName.toLowerCase().includes(searchTerm.toLowerCase()) || 
            c.socialUserId.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [conversations, searchTerm]);

    return (
        <div className="p-4 sm:p-8 space-y-8 bg-[#F8FAFC] min-h-screen text-slate-900 font-body text-left">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="text-left">
                    <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3 uppercase">
                        <MessageCircleCode className="h-8 w-8 text-indigo-600" />
                        LINE Company Users
                    </h1>
                    <p className="text-slate-400 font-bold mt-1 uppercase text-[10px] tracking-widest">บริหารจัดการผู้ใช้ LINE ของบริษัท (My Company)</p>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-auto">
                    <div className="relative w-full sm:w-[300px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input 
                            placeholder="ค้นหาชื่อ หรือ ID..." 
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-9 h-11 bg-white border-slate-200 rounded-xl shadow-sm focus:ring-primary/20"
                        />
                    </div>
                    <Button variant="outline" size="icon" onClick={loadLineUsers} className="h-11 w-11 rounded-xl shrink-0">
                        <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
                    </Button>
                </div>
            </div>

            <Card className="border-none shadow-sm rounded-[2rem] overflow-hidden bg-white text-left">
                <CardContent className="p-0 text-left">
                    <div className="overflow-x-auto text-left">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[11px] font-black text-slate-400 uppercase tracking-widest border-b text-slate-900">
                                    <TableHead className="py-6 text-left pl-10">USER PROFILE</TableHead>
                                    <TableHead className="py-6 text-left">LINE ID</TableHead>
                                    <TableHead className="py-6 text-left">LINKED ACCOUNT</TableHead>
                                    <TableHead className="py-6 pr-10 text-right">ACTIONS</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    <TableRow><TableCell colSpan={4} className="h-60 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" /></TableCell></TableRow>
                                ) : filteredUsers.length === 0 ? (
                                    <TableRow><TableCell colSpan={4} className="h-60 text-center text-slate-300 font-bold uppercase tracking-widest opacity-30">No LINE users found</TableCell></TableRow>
                                ) : (
                                    filteredUsers.map((convo) => (
                                        <TableRow key={convo.socialUserId} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-left">
                                            <TableCell className="py-5 pl-10">
                                                <div className="flex items-center gap-4 text-left">
                                                    <Avatar className="h-12 w-12 border-2 border-white shadow-md">
                                                        <AvatarImage src={convo.avatarUrl} />
                                                        <AvatarFallback className="bg-slate-100 text-slate-400 font-bold text-center">
                                                            {convo.userName?.charAt(0) || 'U'}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="flex flex-col text-left">
                                                        <span className="font-black text-slate-900 uppercase tracking-tight text-left">{convo.userName}</span>
                                                        <span className="text-[10px] text-slate-400 font-bold uppercase text-left">Updated: {format(new Date(convo.updatedAt), 'dd MMM HH:mm')}</span>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="py-5">
                                                <div className="flex items-center gap-2 text-left">
                                                    <code className="text-[11px] font-mono bg-slate-50 px-2 py-1 rounded-lg text-slate-500 border border-slate-100">{convo.socialUserId}</code>
                                                </div>
                                            </TableCell>
                                            <TableCell className="py-5">
                                                {convo.linkedContactId ? (
                                                    <div className="flex flex-col gap-2 items-start">
                                                        <Badge className="bg-primary/10 text-primary border-none text-[10px] font-black uppercase rounded-lg px-2">
                                                            Linked: {convo.linkedContactId.substring(0, 8)}...
                                                        </Badge>
                                                        <div className="flex items-center gap-1">
                                                            {convo.linkedRelationId && (
                                                                <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-[10px] font-black uppercase text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg">
                                                                    <Link href={`/member-progress/${convo.linkedRelationId}?branchId=${convo.linkedBranchId || ''}`}>
                                                                        <ExternalLink size={12} className="mr-1" /> Member Progress
                                                                    </Link>
                                                                </Button>
                                                            )}
                                                            <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px] font-black uppercase text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg" onClick={() => handleUnlink(convo)}>
                                                                <Unlink size={12} className="mr-1" /> Unlink
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-300 text-[10px] font-bold uppercase italic">Not linked</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="py-5 pr-10 text-right">
                                                <div className="flex flex-wrap items-center justify-end gap-2">
                                                    <Button variant="outline" size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase border-slate-200 text-slate-900" onClick={() => handleOpenDetails(convo, 'chat')}>
                                                        <MessageSquare size={14} className="text-blue-500" /> Chat
                                                    </Button>
                                                    <Button variant="outline" size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase border-slate-200 text-slate-900" onClick={() => handleOpenDetails(convo, 'inbody')}>
                                                        <Activity size={14} className="text-red-500" /> Inbody
                                                    </Button>
                                                    <Button variant="outline" size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase border-slate-200 text-slate-900" onClick={() => handleOpenDetails(convo, 'food')}>
                                                        <Utensils size={14} className="text-orange-500" /> Food
                                                    </Button>
                                                    <Button variant="outline" size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase border-slate-200 text-slate-900" onClick={() => handleOpenDetails(convo, 'smartwatch')}>
                                                        <Watch size={14} className="text-blue-600" /> Watch
                                                    </Button>
                                                    <Button variant="outline" size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase border-rose-200 text-rose-900 bg-rose-50/40 hover:bg-rose-50" onClick={() => handleOpenDetails(convo, 'bloodtest')}>
                                                        <Droplets size={14} className="text-rose-600" /> Chem + CBC
                                                    </Button>
                                                    <Button size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white border-none shadow-md" onClick={() => { setAnalyticsUser(convo); setShowAnalyticsDialog(true); }}>
                                                        <BrainCircuit size={14} /> วิเคราะห์
                                                    </Button>
                                                    {/* Slip Analytics — 3 buttons */}
                                                    <Button size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase bg-gradient-to-r from-indigo-500 to-purple-600 hover:opacity-90 text-white border-none shadow-md" onClick={() => openSlipDialog(convo, 'EDC_SETTLEMENT')} title="วิเคราะห์สลิปสรุปยอดเครื่องรูดบัตร">
                                                        <CreditCard size={14} /> EDC
                                                    </Button>
                                                    <Button size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-90 text-white border-none shadow-md" onClick={() => openSlipDialog(convo, 'MOBILE_E_SLIP')} title="วิเคราะห์สลิปโอนเงินแอปธนาคาร">
                                                        <Smartphone size={14} /> e-Slip
                                                    </Button>
                                                    <Button size="sm" className="h-9 px-3 rounded-xl gap-2 font-bold text-[10px] uppercase bg-gradient-to-r from-orange-500 to-rose-600 hover:opacity-90 text-white border-none shadow-md" onClick={() => openSlipDialog(convo, 'RECEIPT_TAX_INVOICE')} title="วิเคราะห์ใบเสร็จ/ใบกำกับภาษีอย่างย่อ">
                                                        <Receipt size={14} /> Receipt
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={!!selectedUser} onOpenChange={(open) => !open && setSelectedUser(null)}>
                <DialogContent className="max-w-4xl h-[85vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-10 pb-6 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="flex items-center gap-4 text-left">
                            <Avatar className="h-14 w-14 border-4 border-white shadow-lg">
                                <AvatarImage src={selectedUser?.avatarUrl} />
                                <AvatarFallback className="bg-slate-200 text-slate-400 font-bold text-xl text-center">
                                    {selectedUser?.userName?.charAt(0) || 'U'}
                                </AvatarFallback>
                            </Avatar>
                            <div className="text-left">
                                <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">{selectedUser?.userName}</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1 text-left">HISTORY ID: {selectedUser?.socialUserId}</DialogDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            {activeTab === 'inbody' && logs.length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowInbodySummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-blue-600 border-blue-200 hover:bg-blue-50"
                                    >
                                        <TableIcon size={12} className="mr-2" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportInbodyCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-2" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {activeTab === 'food' && logs.length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowFoodSummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-orange-600 border-orange-200 hover:bg-orange-50"
                                    >
                                        <TableIcon size={12} className="mr-2" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportFoodCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-2" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {activeTab === 'smartwatch' && logs.length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowHealthSummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-blue-600 border-blue-200 hover:bg-blue-50"
                                    >
                                        <TableIcon size={12} className="mr-2" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportHealthCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-2" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {activeTab === 'bloodtest' && logs.length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowBloodTestSummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-rose-600 border-rose-200 hover:bg-rose-50"
                                    >
                                        <TableIcon size={12} className="mr-2" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportBloodTestCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-2" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {selectedUser && (
                                <Button
                                    size="sm"
                                    onClick={() => { setAnalyticsUser(selectedUser); setShowAnalyticsDialog(true); }}
                                    className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white border-none shadow-md gap-2"
                                >
                                    <BrainCircuit size={12} /> AI วิเคราะห์
                                </Button>
                            )}
                            <Button variant="outline" size="icon" onClick={() => handleRefreshDetails(selectedUser, activeTab)} className="h-10 w-10 rounded-xl" disabled={isLoadingDetails}>
                                <RefreshCw className={cn("h-4 w-4", isLoadingDetails && "animate-spin")} />
                            </Button>
                        </div>
                    </DialogHeader>

                    <Tabs value={activeTab} onValueChange={handleTabChange} className="flex-1 flex flex-col min-h-0">
                        <div className="px-10 py-4 bg-white border-b flex items-center justify-center">
                            <TabsList className="bg-slate-100/50 p-1 rounded-2xl h-12 w-full max-w-2xl">
                                <TabsTrigger value="chat" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Chat History</TabsTrigger>
                                <TabsTrigger value="inbody" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Inbody</TabsTrigger>
                                <TabsTrigger value="food" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Food</TabsTrigger>
                                <TabsTrigger value="smartwatch" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Health</TabsTrigger>
                                <TabsTrigger value="bloodtest" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Chem + CBC</TabsTrigger>
                            </TabsList>
                        </div>

                        <div className="flex-1 overflow-hidden p-10 pt-6">
                            {isLoadingDetails ? (
                                <div className="h-full flex flex-col items-center justify-center gap-4 text-slate-400 uppercase font-black text-[10px] tracking-widest">
                                    <Loader2 className="h-10 w-10 animate-spin text-primary" />
                                    Synchronizing Records...
                                </div>
                            ) : (
                                <ScrollArea className="h-full pr-4 text-left">
                                    <TabsContent value="chat" className="m-0 focus-visible:outline-none">
                                        {messages.length === 0 ? (
                                            <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30">No chat messages found</div>
                                        ) : (
                                            <div className="space-y-2 text-left text-slate-900">
                                                {messages.map((msg, index) => {
                                                    const prevMsg = messages[index - 1];
                                                    const showDateSeparator = !prevMsg || !isSameDay(new Date(msg.timestamp), new Date(prevMsg.timestamp));
                                                    return (
                                                        <React.Fragment key={msg.id}>
                                                            {showDateSeparator && (
                                                                <div className="flex items-center gap-4 py-6 text-center text-slate-900">
                                                                    <Separator className="flex-1 opacity-10" />
                                                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 px-3 py-1 rounded-full border border-slate-100">
                                                                        {format(new Date(msg.timestamp), 'EEEE, d MMMM yyyy')}
                                                                    </span>
                                                                    <Separator className="flex-1 opacity-10" />
                                                                </div>
                                                            )}
                                                            <MessageBubble message={msg} />
                                                        </React.Fragment>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </TabsContent>
                                    <TabsContent value="inbody" className="m-0 focus-visible:outline-none space-y-4">
                                        {logs.length === 0 ? (
                                            <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30">No Inbody records found</div>
                                        ) : (
                                            logs.map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparse} isReparsing={isReparsingId === log.id} />)
                                        )}
                                    </TabsContent>
                                    <TabsContent value="food" className="m-0 focus-visible:outline-none space-y-4">
                                        {logs.length === 0 ? (
                                            <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30">No food intake records found</div>
                                        ) : (
                                            logs.map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparse} isReparsing={isReparsingId === log.id} />)
                                        )}
                                    </TabsContent>
                                    <TabsContent value="smartwatch" className="m-0 focus-visible:outline-none space-y-4">
                                        {logs.length === 0 ? (
                                            <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30">No health monitoring records found</div>
                                        ) : (
                                            logs.map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparse} isReparsing={isReparsingId === log.id} />)
                                        )}
                                    </TabsContent>
                                    <TabsContent value="bloodtest" className="m-0 focus-visible:outline-none space-y-4">
                                        {logs.length === 0 ? (
                                            <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30">No blood test (Chemistry/CBC) records found</div>
                                        ) : (
                                            logs.map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparse} isReparsing={isReparsingId === log.id} />)
                                        )}
                                    </TabsContent>
                                </ScrollArea>
                            )}
                        </div>
                    </Tabs>
                </DialogContent>
            </Dialog>

            <Dialog open={showFoodSummary} onOpenChange={setShowFoodSummary}>
                <DialogContent className="max-w-[95vw] w-[1100px] h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="text-left">
                            <DialogTitle className="text-xl font-black text-slate-900 tracking-tight uppercase">Food Summary Table</DialogTitle>
                            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">สรุปข้อมูลการทานอาหารของ {selectedUser?.userName}</DialogDescription>
                        </div>
                        <Button variant="outline" size="sm" onClick={handleExportFoodCSV} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-4 text-green-600 border-green-200 hover:bg-green-50">
                            <Download size={12} className="mr-2" /> Export CSV
                        </Button>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-6">
                        <ScrollArea className="h-full w-full border rounded-xl">
                          <div className="min-w-[1600px]">
                            <Table>
                                <TableHeader className="bg-slate-50 sticky top-0 z-10">
                                    <TableRow className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                                        <TableHead className="w-[140px]">วันที่เพิ่ม</TableHead>
                                        <TableHead className="min-w-[160px]">ชื่อเมนูอาหาร</TableHead>
                                        <TableHead className="text-orange-600">พลังงาน (kcal)</TableHead>
                                        <TableHead>โปรตีน (g)</TableHead>
                                        <TableHead>คาร์โบไฮเดรต (g)</TableHead>
                                        <TableHead>น้ำตาล (g)</TableHead>
                                        <TableHead>ใยอาหาร (g)</TableHead>
                                        <TableHead>ไขมัน (g)</TableHead>
                                        <TableHead>ไขมันอิ่มตัว (g)</TableHead>
                                        <TableHead>ไขมันทรานส์ (g)</TableHead>
                                        <TableHead className="text-rose-600">คอเลสเตอรอล (mg)</TableHead>
                                        <TableHead className="text-rose-600">โซเดียม (mg)</TableHead>
                                        <TableHead className="min-w-[200px]">วิตามินและแร่ธาตุ</TableHead>
                                        <TableHead className="min-w-[200px]">วัตถุดิบหลัก</TableHead>
                                        <TableHead className="text-pink-600">คะแนนสุขภาพ /10</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {logs.map((log) => {
                                        const getVal = (key: string) => {
                                            if (!log.data) return '-';
                                            const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
                                            return val !== undefined && val !== null ? val : '-';
                                        };
                                        const ingredients = Array.isArray(log.data?.ingredients) ? log.data.ingredients.join(', ') : (typeof getVal('ingredients') === 'string' ? getVal('ingredients') : '-');
                                        const menuName = getVal('menuName') || getVal('mealName') || getVal('name') || '-';
                                        return (
                                            <TableRow key={log.id} className="text-[12px] font-bold text-slate-700 hover:bg-slate-50/50">
                                                <TableCell className="whitespace-nowrap">{format(new Date(log.timestamp), 'dd MMM yyyy HH:mm')}</TableCell>
                                                <TableCell className="max-w-[220px] whitespace-pre-wrap break-words">{menuName}</TableCell>
                                                <TableCell className="text-orange-600 font-black">{getVal('calories')}</TableCell>
                                                <TableCell>{getVal('protein')}</TableCell>
                                                <TableCell>{getVal('carbs')}</TableCell>
                                                <TableCell>{getVal('sugar')}</TableCell>
                                                <TableCell>{getVal('fiber')}</TableCell>
                                                <TableCell>{getVal('fat')}</TableCell>
                                                <TableCell>{getVal('saturatedFat')}</TableCell>
                                                <TableCell>{getVal('transFat')}</TableCell>
                                                <TableCell className="text-rose-600">{getVal('cholesterol')}</TableCell>
                                                <TableCell className="text-rose-600">{getVal('sodium')}</TableCell>
                                                <TableCell className="text-[11px] font-medium text-slate-500 max-w-[260px]">
                                                    <div className="max-h-[100px] overflow-y-auto pr-2 whitespace-pre-wrap">{getVal('vitamins')}</div>
                                                </TableCell>
                                                <TableCell className="text-[11px] font-medium text-slate-500 max-w-[260px]">
                                                    <div className="max-h-[100px] overflow-y-auto pr-2 whitespace-pre-wrap">{ingredients}</div>
                                                </TableCell>
                                                <TableCell className="text-pink-600 font-black">{getVal('healthScore')}</TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                          </div>
                          <ScrollBar orientation="horizontal" />
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showHealthSummary} onOpenChange={setShowHealthSummary}>
                <DialogContent className="max-w-[95vw] w-[1100px] h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="text-left">
                            <DialogTitle className="text-xl font-black text-slate-900 tracking-tight uppercase">Health Summary Table</DialogTitle>
                            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">สรุปข้อมูล Health / Smartwatch ของ {selectedUser?.userName}</DialogDescription>
                        </div>
                        <Button variant="outline" size="sm" onClick={handleExportHealthCSV} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-4 text-green-600 border-green-200 hover:bg-green-50">
                            <Download size={12} className="mr-2" /> Export CSV
                        </Button>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-6">
                        <ScrollArea className="h-full border rounded-xl">
                            <Table>
                                <TableHeader className="bg-slate-50 sticky top-0 z-10">
                                    <TableRow className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                                        <TableHead className="w-[150px]">Date</TableHead>
                                        <TableHead>Metric</TableHead>
                                        <TableHead>Value</TableHead>
                                        <TableHead>Unit</TableHead>
                                        <TableHead>Source</TableHead>
                                        <TableHead className="min-w-[200px]">Analysis</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {logs.map((log) => {
                                        const getVal = (key: string) => {
                                            if (!log.data) return '-';
                                            const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
                                            return val !== undefined && val !== null ? val : '-';
                                        };

                                        const metric = getVal('metric') || getVal('type') || Object.keys(log.data || {})[0] || '-';
                                        const value = getVal('value') || getVal(metric) || '-';
                                        const unit = getVal('unit') || '';

                                        return (
                                            <TableRow key={log.id} className="text-[12px] font-bold text-slate-700 hover:bg-slate-50/50">
                                                <TableCell className="whitespace-nowrap">{format(new Date(log.timestamp), 'dd MMM yyyy HH:mm')}</TableCell>
                                                <TableCell>{metric}</TableCell>
                                                <TableCell>{value}</TableCell>
                                                <TableCell>{unit}</TableCell>
                                                <TableCell>{log.source || getVal('source') || '-'}</TableCell>
                                                <TableCell className="text-[11px] font-medium text-slate-500 leading-relaxed">{log.analysis}</TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>
            <Dialog open={!!fullScreenImage} onOpenChange={(open) => !open && setFullScreenImage(null)}>
                <DialogContent className="p-0 border-0 max-w-4xl bg-transparent shadow-none flex items-center justify-center">
                    <div className="relative w-full h-[80vh] flex items-center justify-center">
                        <Image
                            src={fullScreenImage!}
                            alt="Full screen"
                            fill
                            className="object-contain rounded-3xl"
                        />
                        <button className="absolute top-4 right-4 bg-black/50 text-white hover:bg-black/70 rounded-full" onClick={() => setFullScreenImage(null)}>
                            <X className="h-6 w-6" />
                        </button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showInbodySummary} onOpenChange={setShowInbodySummary}>
                <DialogContent className="max-w-[95vw] w-[1200px] h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="text-left">
                            <DialogTitle className="text-xl font-black text-slate-900 tracking-tight uppercase">Inbody Summary Table</DialogTitle>
                            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">สรุปข้อมูล Inbody ทั้งหมดของ {selectedUser?.userName}</DialogDescription>
                        </div>
                        <Button variant="outline" size="sm" onClick={handleExportInbodyCSV} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-4 text-green-600 border-green-200 hover:bg-green-50">
                            <Download size={12} className="mr-2" /> Export CSV
                        </Button>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden p-6">
                        <ScrollArea className="h-full border rounded-xl">
                            <Table>
                                <TableHeader className="bg-slate-50 sticky top-0 z-10">
                                    <TableRow className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                                        <TableHead className="w-[150px]">Date</TableHead>
                                        <TableHead>ID</TableHead>
                                        <TableHead>Gender</TableHead>
                                        <TableHead>Age</TableHead>
                                        <TableHead>Height</TableHead>
                                        <TableHead className="text-red-600">Score</TableHead>
                                        <TableHead>Weight</TableHead>
                                        <TableHead>BMI</TableHead>
                                        <TableHead>BMR</TableHead>
                                        <TableHead>SMM</TableHead>
                                        <TableHead>PBF</TableHead>
                                        <TableHead className="min-w-[300px]">Analysis</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {logs.map((log) => {
                                        const getVal = (key: string) => {
                                            if (!log.data) return '-';
                                            const val = log.data[key.toLowerCase()] ?? log.data[key.toUpperCase()] ?? log.data[key];
                                            return val !== undefined && val !== null ? val : '-';
                                        };
                                        return (
                                            <TableRow key={log.id} className="text-[12px] font-bold text-slate-700 hover:bg-slate-50/50">
                                                <TableCell className="whitespace-nowrap">{format(new Date(log.timestamp), 'dd MMM yyyy HH:mm')}</TableCell>
                                                <TableCell>{getVal('inbodyId')}</TableCell>
                                                <TableCell>{getVal('gender')}</TableCell>
                                                <TableCell>{getVal('age')}</TableCell>
                                                <TableCell>{getVal('height')}</TableCell>
                                                <TableCell className="text-red-600 font-black">{getVal('inbodyScore')}</TableCell>
                                                <TableCell>{getVal('weight')} kg</TableCell>
                                                <TableCell>{getVal('bmi')}</TableCell>
                                                <TableCell>{getVal('bmr')}</TableCell>
                                                <TableCell>{getVal('smm')} kg</TableCell>
                                                <TableCell>{getVal('pbf')}%</TableCell>
                                                <TableCell className="text-[11px] font-medium text-slate-500 leading-relaxed">
                                                    <div className="max-h-[100px] overflow-y-auto pr-2 whitespace-pre-wrap">
                                                        {log.analysis}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showBloodTestSummary} onOpenChange={setShowBloodTestSummary}>
                <DialogContent className="max-w-[98vw] w-[1500px] h-[85vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="text-left">
                            <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900">Blood Test Summary (Chemistry + CBC)</DialogTitle>
                            <DialogDescription className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">
                                {selectedUser?.userName} • {logs.length} records
                            </DialogDescription>
                        </div>
                        <Button variant="outline" size="sm" onClick={handleExportBloodTestCSV} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-4 text-green-600 border-green-200 hover:bg-green-50">
                            <Download size={12} className="mr-2" /> Export CSV
                        </Button>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden">
                        <ScrollArea className="h-full">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500 sticky left-0 bg-slate-50/70 z-10">Date</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Glucose</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">HbA1c</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">eAG</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">BUN</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Creatinine</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">eGFR</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Uric</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Total Chol</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">HDL</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">LDL</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">TG</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">AST</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">ALT</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">ALP</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">RBC</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Hb</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Hct</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">MCV</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">WBC</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Neut</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Lymph</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Mono</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Eos</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Baso</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Platelet</TableHead>
                                        <TableHead className="text-[10px] font-black uppercase tracking-widest text-slate-500">Analysis</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {logs.map(log => {
                                        const getVal = (key: string) => log.data && log.data[key] != null ? log.data[key] : '-';
                                        return (
                                            <TableRow key={log.id} className="hover:bg-slate-50/50">
                                                <TableCell className="whitespace-nowrap font-bold sticky left-0 bg-white z-10">{format(new Date(log.timestamp), 'dd MMM yy HH:mm')}</TableCell>
                                                <TableCell className="text-rose-600 font-black">{getVal('glucoseFasting')}</TableCell>
                                                <TableCell className="text-rose-600 font-black">{getVal('hba1c')}</TableCell>
                                                <TableCell>{getVal('estimateAverageGlucose')}</TableCell>
                                                <TableCell>{getVal('bun')}</TableCell>
                                                <TableCell>{getVal('creatinine')}</TableCell>
                                                <TableCell>{getVal('egfr')}</TableCell>
                                                <TableCell>{getVal('uricAcid')}</TableCell>
                                                <TableCell>{getVal('totalCholesterol')}</TableCell>
                                                <TableCell className="text-green-600 font-black">{getVal('hdlCholesterol')}</TableCell>
                                                <TableCell className="text-orange-600 font-black">{getVal('ldlCholesterol')}</TableCell>
                                                <TableCell>{getVal('triglyceride')}</TableCell>
                                                <TableCell>{getVal('sgotAst')}</TableCell>
                                                <TableCell>{getVal('sgptAlt')}</TableCell>
                                                <TableCell>{getVal('alkalinePhosphatase')}</TableCell>
                                                <TableCell>{getVal('rbcCount')}</TableCell>
                                                <TableCell>{getVal('hemoglobin')}</TableCell>
                                                <TableCell>{getVal('hematocrit')}</TableCell>
                                                <TableCell>{getVal('mcv')}</TableCell>
                                                <TableCell>{getVal('wbcCount')}</TableCell>
                                                <TableCell>{getVal('neutrophil')}</TableCell>
                                                <TableCell>{getVal('lymphocyte')}</TableCell>
                                                <TableCell>{getVal('monocyte')}</TableCell>
                                                <TableCell>{getVal('eosinophil')}</TableCell>
                                                <TableCell>{getVal('basophil')}</TableCell>
                                                <TableCell>{getVal('plateletCount')}</TableCell>
                                                <TableCell className="text-[11px] font-medium text-slate-500 leading-relaxed">
                                                    <div className="max-h-[100px] overflow-y-auto pr-2 whitespace-pre-wrap max-w-[260px]">
                                                        {log.analysis}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>

            {analyticsUser && (
                <HealthAnalyticsDialog
                    open={showAnalyticsDialog}
                    onOpenChange={(open) => { setShowAnalyticsDialog(open); if (!open) setAnalyticsUser(null); }}
                    socialUserId={analyticsUser.socialUserId}
                    userName={analyticsUser.userName}
                    contactId={analyticsUser.linkedContactId}
                />
            )}

            {/* Slip Analytics Dialog — opened by 3 type buttons */}
            {slipUser && slipType && (
                <SlipAnalyticsDialog
                    open={!!slipType}
                    onOpenChange={(open) => { if (!open) { setSlipType(null); setSlipUser(null); } }}
                    slipType={slipType}
                    socialUserId={slipUser.socialUserId}
                    userName={slipUser.userName}
                    contactId={slipUser.linkedContactId}
                    source="line-users"
                />
            )}
        </div>
    );
}
