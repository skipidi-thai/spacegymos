'use client';

import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    Loader2, 
    DollarSign, 
    User as UserIcon, 
    Mail, 
    Phone, 
    Briefcase, 
    StickyNote, 
    ClipboardList, 
    ArrowLeft, 
    Building, 
    Calendar, 
    Upload, 
    Paperclip, 
    Trash2, 
    Download, 
    Link2, 
    MessageSquare, 
    Unlink, 
    Activity, 
    Watch, 
    Maximize2, 
    RefreshCw, 
    X, 
    CheckCircle, 
    XCircle, 
    Clock, 
    CalendarDays, 
    ChevronRight, 
    ExternalLink, 
    FileText, 
    CheckSquare, 
    Plus, 
    Save, 
    Target, 
    ShieldCheck,
    Search,
    ChevronLeft,
    Smartphone,
    Trophy,
    UserCheck,
    Check,
    File as FileIcon,
    Utensils,
    Heart,
    Zap,
    Moon,
    Footprints,
    MessageCircleCode,
    Facebook,
    ShieldAlert,
    AlertCircle,
    Droplets,
    Stethoscope,
    Wind,
    Thermometer,
    Receipt,
    Printer,
    Globe,
    Sparkles,
    ChevronDown,
    PlusCircle,
    TrendingUp,
    History,
    Edit2,
    Table as TableIcon,
    Send,
    Bot,
    BrainCircuit,
    CreditCard,
} from 'lucide-react';
import { useDoc, useUser as useUserHook, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, updateDoc, query, orderBy, limit, where, getDocs, deleteField, setDoc, getDoc, serverTimestamp, arrayUnion, arrayRemove } from 'firebase/firestore';
import { getStorage, ref as sRef, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import type { Branch, GhlOpportunity, GHLUser, GHLCalendar, GHLContact, UserProfile, Role, CustomerProgress, SocialChatSummary, GHLAppointment, GHLInvoice } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import { format, isSameDay } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getMemberInvoices } from '@/actions/invoice-actions';
import { MemberActions } from '@/components/member-progress/member-actions';
import { CreateAgreementPopup } from '@/components/space-gym-form/create-agreement-popup';
import { CreateHealthInfoPopup } from '@/components/space-gym-form/create-health-info-popup';
import { getChatHistories, getChatMessages, getSocialUserHealthLogs, linkMemberToChat, unlinkMemberFromChat, reparseHealthLogData } from '@/actions/social-chat-actions';
import { sendSocialReply } from '@/actions/send-social-reply';
import { askMemberProgressChatbot } from '@/ai/flows/member-progress-chatbot';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { VisualInvoiceDialog } from '@/components/invoices/visual-invoice-dialog';
import { MemberChatbotWidget } from '@/components/member-progress/member-chatbot-widget';
import { HealthAnalyticsDialog } from '@/components/health-analytics/HealthAnalyticsDialog';
import { SlipAnalyticsDialog } from '@/components/slip-analytics/SlipAnalyticsDialog';
import type { SlipType } from '@/ai/flows/analyze-slip-types';

// Shared Identity Constant
const SHARED_ADMIN_ID = "system_admin";

// Helper to format bytes
const formatBytes = (bytes: number, decimals = 2) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

// --- Sub-components for Social Chat (Synchronized with Shared Identity) ---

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
                    {(log.type === 'inbody' || log.type === 'food' || log.type === 'smartwatch' || log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc') && (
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
                <div className="flex-1 space-y-3 text-left">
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
                    {(log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc') && (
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
                    <div className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap text-left">
                        {log.analysis}
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- Main Member Page ---

export default function MemberDetailPage() {
    const router = useRouter();
    const params = useParams();
    const searchParams = useSearchParams();
    const firestore = useFirestore();
    const storage = getStorage();
    const { user, isUserLoading } = useUserHook();
    const { toast } = useToast();

    const memberId = params.memberId as string;
    const branchId = searchParams.get('branchId');

    const inputFileInputRef = useRef<HTMLInputElement>(null);
    const outputFileInputRef = useRef<HTMLInputElement>(null);
    const photoInputRef = useRef<HTMLInputElement>(null);

    // ── Data Fetching ──
    const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
    const { data: branches, isLoading: isBranchesLoading } = useCollection<Branch>(branchesQuery);

    const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
    const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

    const opportunityQuery = useMemoFirebase(() => {
        if (!firestore || !branchId || !memberId) return null;
        return doc(firestore, 'branches', branchId, 'ghl_opportunities', memberId);
    }, [firestore, branchId, memberId]);
    const { data: opportunity, isLoading: isLoadingOpportunity } = useDoc<GhlOpportunity>(opportunityQuery);
    
    const contactId = useMemo(() => opportunity?.contact?.id || (opportunity as any)?.contactId, [opportunity]);

    const ghlCalendarsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_calendars'), orderBy('name', 'asc'));
    }, [firestore, branchId]);
    const { data: ghlCalendars, isLoading: isGhlCalendarsLoading } = useCollection<GHLCalendar>(ghlCalendarsQuery);

    const ghlUsersQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return collection(firestore, 'branches', branchId, 'ghl_users');
    }, [firestore, branchId]);
    const { data: ghlUsers, isLoading: isGhlUsersLoading } = useCollection<GHLUser>(ghlUsersQuery);

    const ghlContactsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return collection(firestore, 'branches', branchId, 'ghl_contacts');
    }, [firestore, branchId]);
    const { data: ghlContacts, isLoading: isGhlContactsLoading } = useCollection<GHLContact>(ghlContactsQuery);

    const contact = useMemo(() => {
        if (!ghlContacts || !contactId) return opportunity?.contact;
        return ghlContacts.find(c => c.id === contactId) || opportunity?.contact;
    }, [ghlContacts, contactId, opportunity]);

    const progressQuery = useMemoFirebase(() => {
        if (!firestore || !contactId) return null;
        return doc(firestore, 'customer_progress', contactId);
    }, [firestore, contactId]);
    const { data: progressData, isLoading: isLoadingProgress } = useDoc<CustomerProgress>(progressQuery);

    // ── Member Invoices (Bypass Permission with Server Action) ──
    const [memberInvoices, setMemberInvoices] = useState<GHLInvoice[]>([]);
    const [isLoadingInvoicesList, setIsLoadingInvoicesList] = useState(false);

    useEffect(() => {
        const fetchInvoices = async () => {
            if (!branchId || !contactId) return;
            setIsLoadingInvoicesList(true);
            try {
                const data = await getMemberInvoices(branchId, contactId);
                setMemberInvoices(data || []);
            } catch (err) {
                console.error(err);
            } finally {
                setIsLoadingInvoicesList(false);
            }
        };
        fetchInvoices();
    }, [branchId, contactId]);

    // ── Local UI State ──
    const [isCreateAgreementOpen, setIsCreateAgreementOpen] = useState(false);
    const [isCreateHealthInfoOpen, setIsCreateHealthInfoOpen] = useState(false);
    const [isLinkAgreementDialogOpen, setIsLinkAgreementDialogOpen] = useState(false);
    const [isLinkHealthInfoDialogOpen, setIsLinkHealthInfoDialogOpen] = useState(false);
    const [isLinkSocialChatOpen, setIsLinkSocialChatOpen] = useState(false);
    
    const [availableAgreements, setAvailableAgreements] = useState<any[]>([]);
    const [availableHealthInfos, setAvailableHealthInfos] = useState<any[]>([]);
    const [availableSocialChats, setAvailableSocialChats] = useState<SocialChatSummary[]>([]);
    
    const [agreementSearch, setAgreementSearch] = useState('');
    const [healthInfoSearch, setHealthInfoSearch] = useState('');
    const [socialSearch, setSocialSearch] = useState('');
    
    const [memberAppointments, setMemberAppointments] = useState<GHLAppointment[]>([]);
    const [isLoadingAppts, setIsLoadingAppts] = useState(false);
    const [extraData, setExtraData] = useState<Record<string, any>>({});
    const pendingRequests = useRef<Set<string>>(new Set());

    const [isUploading, setIsUploading] = useState<'input' | 'output' | null>(null);
    const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

    // Social Data States
    const [isSocialDetailOpen, setIsSocialDetailOpen] = useState(false);
    const [socialActiveTab, setSocialActiveTab] = useState("chat");
    const [socialMessages, setMessages] = useState<any[]>([]);
    const [socialLogs, setLogs] = useState<any[]>([]);
    const [isLoadingSocialDetails, setIsLoadingSocialDetails] = useState(false);
    const [isReparsingLogId, setIsReparsingLogId] = useState<string | null>(null);
    const [fullScreenImage, setFullScreenImage] = useState<string | null>(null);
    const [showInbodySummary, setShowInbodySummary] = useState(false);
    const [showFoodSummary, setShowFoodSummary] = useState(false);
    const [showHealthSummary, setShowHealthSummary] = useState(false);
    const [showBloodTestSummary, setShowBloodTestSummary] = useState(false);
    const [showAnalyticsDialog, setShowAnalyticsDialog] = useState(false);
    const [slipType, setSlipType] = useState<SlipType | null>(null);

    // Social Chat Input States
    const [newMessage, setNewMessage] = useState("");
    const [isSending, setIsSending] = useState(false);
    const [isGeneratingAI, setIsGeneratingAI] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Visual Invoice State
    const [selectedInvoice, setSelectedInvoice] = useState<GHLInvoice | any | null>(null);
    const [isInvoiceVisualOpen, setIsInvoiceVisualOpen] = useState(false);
    const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);

    // Dropdown Management
    const [isManageOpen, setIsManageOpen] = useState(false);
    const [isStatusOpen, setIsStatusOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const manageDropdownRef = useRef<HTMLDivElement>(null);
    const statusDropdownRef = useRef<HTMLDivElement>(null);

    // Click Outside Logic
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (manageDropdownRef.current && !manageDropdownRef.current.contains(event.target as Node)) {
                setIsManageOpen(false);
            }
            if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target as Node)) {
                setIsStatusOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const fetchAppointments = useCallback(async () => {
        if (!branchId || !contactId || !firestore) return;
        setIsLoadingAppts(true);
        try {
            // ดึงข้อมูลการนัดหมายจาก GHL Appointments โดยตรง (เหมือนหน้า GHL Appointments)
            const apptsQuery = query(
                collection(firestore, 'branches', branchId, 'ghl_appointments'),
                where('contactId', '==', contactId)
            );
            const apptsSnap = await getDocs(apptsQuery);
            
            if (apptsSnap.empty) {
                setMemberAppointments([]);
                return;
            }

            const apptsData = apptsSnap.docs.map(doc => {
                const data = doc.data();
                
                // Helper to safely format dates
                const formatDate = (val: any) => {
                    if (!val) return null;
                    if (typeof val === 'string') return val;
                    if (val.toDate && typeof val.toDate === 'function') return val.toDate().toISOString();
                    return null;
                };

                return {
                    id: doc.id,
                    ...data,
                    startTime: formatDate(data.startTime),
                    endTime: formatDate(data.endTime),
                    createdAt: formatDate(data.createdAt),
                    updatedAt: formatDate(data.updatedAt)
                } as GHLAppointment;
            });

            // Sort by start time descending
            apptsData.sort((a, b) => {
                const dateA = a.startTime ? new Date(a.startTime).getTime() : 0;
                const dateB = b.startTime ? new Date(b.startTime).getTime() : 0;
                return dateB - dateA;
            });

            setMemberAppointments(apptsData);
        } catch (error) {
            console.error("Error fetching direct appointments:", error);
            setMemberAppointments([]);
        } finally {
            setIsLoadingAppts(false);
        }
    }, [branchId, contactId, firestore]);

    const fetchExtraDataForAppts = useCallback(async (cId: string) => {
        if (!branches || !cId || pendingRequests.current.has(cId)) return;
        const bObj = branches.find(b => b.id === branchId);
        if (!bObj) return;

        pendingRequests.current.add(cId);
        setExtraData(prev => ({ ...prev, [cId]: { isLoading: true } }));

        const headers: HeadersInit = { 'Accept': 'application/json' };
        let version = 'v1'; let key = ''; let locId = '';
        if (bObj.contactsV2ApiKey) { version = 'v2'; key = bObj.contactsV2ApiKey; locId = bObj.contactsLocationId || ''; }
        else { key = bObj.contactsApiKey || ''; }

        try {
            const [noteRes, taskRes] = await Promise.all([
                fetch(`/api/ghl/notes?contactId=${cId}`, { headers: { ...headers, 'x-ghl-api-key': key, 'x-ghl-api-version': version, 'x-ghl-location-id': locId } }),
                fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers: { ...headers, 'x-ghl-api-key': key, 'x-ghl-api-version': version, 'x-ghl-location-id': locId } })
            ]);
            const noteData = noteRes.ok ? await noteRes.json() : null;
            const taskData = taskRes.ok ? await taskRes.json() : null;
            setExtraData(prev => ({
                ...prev, [cId]: {
                    note: noteData?.notes?.[0] ? { body: noteData.notes[0].body, date: noteData.notes[0].dateAdded } : undefined,
                    task: taskData?.tasks?.[0] ? { title: taskData.tasks[0].title, date: taskData.tasks[0].dueDate } : undefined,
                    isLoading: false
                }
            }));
        } catch {
            setExtraData(prev => ({ ...prev, [cId]: { isLoading: false } }));
        } finally {
            pendingRequests.current.delete(cId);
        }
    }, [branches, branchId, contactId]);

    useEffect(() => {
        if (contactId) {
            fetchAppointments();
        }
    }, [contactId, fetchAppointments]);

    useEffect(() => {
        if (memberAppointments.length > 0) {
            memberAppointments.forEach(app => {
                if (app.contactId && !extraData[app.contactId]) {
                    fetchExtraDataForAppts(app.contactId);
                }
            });
        }
    }, [memberAppointments, fetchExtraDataForAppts]);

    const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !firestore || !branchId || !memberId) return;

        setIsUploadingPhoto(true);
        try {
            const storagePath = `branches/${branchId}/opportunities/${memberId}/profile/${Date.now()}_${file.name}`;
            const storageRef = sRef(storage, storagePath);
            const uploadTask = await uploadBytesResumable(storageRef, file);
            const downloadUrl = await getDownloadURL(uploadTask.ref);

            const docRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', memberId);
            await updateDoc(docRef, {
                photoURL: downloadUrl
            });

            toast({ title: "Update Success", description: "Profile photo updated." });
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Upload failed', description: err.message });
        } finally {
            setIsUploadingPhoto(false);
            if (e.target) e.target.value = '';
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'input' | 'output') => {
        const files = e.target.files ? Array.from(e.target.files) : [];
        if (files.length === 0 || !firestore || !branchId || !memberId) return;

        setIsUploading(type);
        setUploadProgress({ current: 0, total: files.length });

        const docRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', memberId);
        const field = type === 'input' ? 'inputAttachments' : 'outputAttachments';

        let successCount = 0;
        const failed: string[] = [];

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            setUploadProgress({ current: i + 1, total: files.length });
            try {
                // Add a small random suffix to avoid collisions when many files share a timestamp.
                const safe = file.name.replace(/[^\w.\-]+/g, '_');
                const storagePath = `branches/${branchId}/opportunities/${memberId}/${type}/${Date.now()}_${i}_${safe}`;
                const storageRef = sRef(storage, storagePath);
                const uploadTask = await uploadBytesResumable(storageRef, file);
                const downloadUrl = await getDownloadURL(uploadTask.ref);

                const newAttachment = {
                    name: file.name,
                    url: downloadUrl,
                    storagePath,
                    size: file.size,
                    type: file.type,
                    createdAt: new Date().toISOString(),
                };

                await updateDoc(docRef, { [field]: arrayUnion(newAttachment) });
                successCount++;
            } catch (err: any) {
                console.error(`[upload ${type}] ${file.name} failed:`, err);
                failed.push(file.name);
            }
        }

        if (successCount > 0) {
            toast({
                title: `อัปโหลดสำเร็จ ${successCount}/${files.length} ไฟล์`,
                description:
                    failed.length > 0
                        ? `ล้มเหลว: ${failed.join(', ')}`
                        : `บันทึกไปที่ ${type === 'input' ? 'Input' : 'Output'} Documents เรียบร้อย`,
            });
        }
        if (successCount === 0 && failed.length > 0) {
            toast({
                variant: 'destructive',
                title: 'อัปโหลดไม่สำเร็จ',
                description: `ล้มเหลวทั้งหมด: ${failed.join(', ')}`,
            });
        }

        setIsUploading(null);
        setUploadProgress(null);
        if (e.target) e.target.value = '';
    };

    const handleDeleteFile = async (attachment: any, type: 'input' | 'output') => {
        if (!firestore || !branchId || !memberId || !confirm(`ยืนยันการลบไฟล์ \"${attachment.name}\"?`)) return;

        try {
            const fileRef = sRef(storage, attachment.storagePath);
            await deleteObject(fileRef).catch(e => console.warn("File already deleted from storage or access denied", e));

            const docRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', memberId);
            await updateDoc(docRef, {
                [type === 'input' ? 'inputAttachments' : 'outputAttachments']: arrayRemove(attachment)
            });

            toast({ title: "Deleted Successfully" });
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Delete failed', description: err.message });
        }
    };

    const loadAvailableAgreements = async () => {
        if (!firestore) return;
        try {
            const q = query(collection(firestore, 'membership_agreements'), orderBy('createdAt', 'desc'), limit(100));
            const snap = await getDocs(q);
            setAvailableAgreements(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (err) { console.error(err); }
    };

    const loadAvailableHealthInfos = async () => {
        if (!firestore) return;
        try {
            const q = query(collection(firestore, 'member_health_info'), orderBy('createdAt', 'desc'), limit(100));
            const snap = await getDocs(q);
            setAvailableHealthInfos(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (err) { console.error(err); }
    };

    const loadSocialChats = async () => {
        if (!user || !firestore) return;
        try {
            const data = await getChatHistories();
            setAvailableSocialChats(data as any);
        } catch (err) { console.error(err); }
    };

    const handleLinkAgreement = async (id: string) => {
        if (!firestore || !contactId) return;
        try {
            await updateDoc(doc(firestore, 'customer_progress', contactId), { linkedAgreementId: id });
            toast({ title: "Agreement Linked" });
            setIsLinkAgreementDialogOpen(false);
        } catch (err: any) { toast({ variant: 'destructive', title: 'Linking failed', description: err.message }); }
    };

    const handleLinkHealthInfo = async (id: string) => {
        if (!firestore || !contactId) return;
        try {
            await updateDoc(doc(firestore, 'customer_progress', contactId), { linkedHealthInfoId: id });
            toast({ title: "Health Info Linked" });
            setIsLinkHealthInfoDialogOpen(false);
        } catch (err: any) { toast({ variant: 'destructive', title: 'Linking failed', description: err.message }); }
    };

    const handleLinkSocialChat = async (socialConvo: SocialChatSummary) => {
        if (!user || !contactId || !branchId || !memberId) return;
        try {
            const res = await linkMemberToChat({
                userId: user.uid,
                socialUserId: socialConvo.socialUserId,
                userName: socialConvo.userName,
                avatarUrl: socialConvo.avatarUrl,
                platform: socialConvo.platform,
                contactId: contactId,
                relationId: memberId,
                branchId: branchId
            });
            if (res.success) {
                toast({ title: "Linked successfully" });
                setIsLinkSocialChatOpen(false);
            } else {
                throw new Error(res.error);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: "Linking failed", description: err.message });
        }
    };

    const handleUnlinkDoc = async (field: 'linkedAgreementId' | 'linkedHealthInfoId') => {
        if (!firestore || !contactId) return;
        try {
            await updateDoc(doc(firestore, 'customer_progress', contactId), { [field]: deleteField() });
            toast({ title: "Unlinked successfully" });
        } catch (err: any) { toast({ variant: 'destructive', title: 'Unlinking failed', description: err.message }); }
    };

    const handleUnlinkSocial = async () => {
        if (!user || !contactId || !progressData?.socialUserId) return;
        try {
            const res = await unlinkMemberFromChat({
                userId: user.uid,
                socialUserId: progressData.socialUserId,
                contactId: contactId
            });
            if (res.success) {
                toast({ title: "Social Unlinked" });
            } else {
                throw new Error(res.error);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: "Unlink failed", description: err.message });
        }
    };

    const handleRefreshSocialDetails = async (targetSocialUserId: string, targetTab: string) => {
        if (!user || !targetSocialUserId) return;
        setIsLoadingSocialDetails(true);
        try {
            if (targetTab === 'chat') {
                const msgs = await getChatMessages(targetSocialUserId);
                setMessages(msgs);
                setTimeout(() => {
                    if (messagesEndRef.current) {
                        messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
                    }
                }, 100);
            } else {
                const healthLogs = await getSocialUserHealthLogs(targetSocialUserId, targetTab as any);
                setLogs(healthLogs);
            }
        } catch (error) {
            console.error("Refresh Social Details Error:", error);
        } finally {
            setIsLoadingSocialDetails(false);
        }
    };

    const openSocialDetails = (tab: string) => {
        if (!progressData?.socialUserId) return;
        setSocialActiveTab(tab);
        setIsSocialDetailOpen(true);
        handleRefreshSocialDetails(progressData.socialUserId, tab);
    };

    const handleSocialTabChange = (val: string) => {
        if (!progressData?.socialUserId) return;
        setSocialActiveTab(val);
        handleRefreshSocialDetails(progressData.socialUserId, val);
    };

    const handleExportInbodyCSV = () => {
        if (!socialLogs || socialLogs.length === 0 || socialActiveTab !== 'inbody') return;

        const inbodyLogs = socialLogs.filter(log => log.type === 'inbody');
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

        const rows = inbodyLogs.map(log => {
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
        link.setAttribute("download", `InBody_Export_${linkedSocialSummary?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว" });
    };

    const handleExportFoodCSV = () => {
        if (!socialLogs || socialLogs.length === 0 || socialActiveTab !== 'food') return;

        const foodLogs = socialLogs.filter(log => log.type === 'food');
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

        const rows = foodLogs.map(log => {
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
        link.setAttribute("download", `Food_Export_${linkedSocialSummary?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV สำหรับ Food เรียบร้อยแล้ว" });
    };

    const handleExportHealthCSV = () => {
        if (!socialLogs || socialLogs.length === 0 || socialActiveTab !== 'smartwatch') return;

        const hwLogs = socialLogs.filter(log => log.type === 'smartwatch');
        const headers = ["Date","Metric","Value","Unit","Source","Analysis"];

        const rows = hwLogs.map(log => {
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
        link.setAttribute("download", `Health_Export_${linkedSocialSummary?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV สำหรับ Health เรียบร้อยแล้ว" });
    };

    const handleExportBloodTestCSV = () => {
        if (!socialLogs || socialLogs.length === 0 || socialActiveTab !== 'bloodtest') return;
        const bloodLogs = socialLogs.filter(log => log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc');
        if (bloodLogs.length === 0) return;
        const headers = [
            "Date",
            "Glucose (Fasting)", "HbA1c", "Estimate Avg Glucose", "BUN", "Creatinine", "eGFR",
            "Uric Acid", "Total Cholesterol", "HDL", "LDL", "Triglyceride", "SGOT (AST)", "SGPT (ALT)", "Alkaline Phosphatase",
            "RBC Count", "Hemoglobin", "Hematocrit", "MCV", "RDW", "WBC Count",
            "Neutrophil", "Lymphocyte", "Monocyte", "Eosinophil", "Basophil",
            "Lymphocyte Count", "Platelet Count", "MPV", "RBC Morphology",
            "Image Count", "Analysis"
        ];
        const rows = bloodLogs.map(log => {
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
        link.setAttribute("download", `BloodTest_Export_${linkedSocialSummary?.userName || 'User'}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: "Export Successful", description: "ดาวน์โหลดไฟล์ CSV สำหรับ Blood Test เรียบร้อยแล้ว" });
    };

    const handleReparseLog = async (log: any) => {
        if (!progressData?.socialUserId || !user || isReparsingLogId) return;
        setIsReparsingLogId(log.id);
        try {
            const result = await reparseHealthLogData({
                logId: log.id,
                socialUserId: progressData.socialUserId,
                analysisText: log.analysis,
                type: log.type,
                contactId: contactId
            });
            if (result.success) {
                toast({ title: "Reparsed successfully" });
                handleRefreshSocialDetails(progressData.socialUserId, socialActiveTab);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: "Reparse failed", description: err.message });
        } finally {
            setIsReparsingLogId(null);
        }
    };

    const handleAskAISuggestion = async () => {
        const lastUserMsg = socialMessages.slice().reverse().find(m => m.role === 'user');
        const question = lastUserMsg ? lastUserMsg.content : "ช่วยสรุปข้อมูลของลูกค้าท่านนี้ให้หน่อย";

        setIsGeneratingAI(true);
        try {
            const contextData = `
                วันนี้คือวันที่: ${format(new Date(), 'dd MMM yyyy')}
                แพ็กเกจ/คอร์สปัจจุบัน: ${progressData?.course || 'ไม่มีข้อมูล'}
                ซื้อมาทั้งหมด: ${progressData?.purchased || 0} ครั้ง
                เข้าเรียนแล้ว: ${progressData?.attended || 0} ครั้ง
                จำนวนครั้งคงเหลือ: ${progressData?.remaining || 0} ครั้ง
                สถานะการเข้าเรียน: ${progressData?.progress || 'ไม่มีข้อมูล'}
                วันที่เริ่มสมาชิก: ${progressData?.membershipStartDate ? format(new Date(progressData.membershipStartDate), 'dd MMM yyyy') : 'ไม่มีข้อมูล'}
                วันที่หมดอายุ: ${progressData?.membershipEndDate ? format(new Date(progressData.membershipEndDate), 'dd MMM yyyy') : 'ไม่มีข้อมูล'}
            `.trim();

            let customerDetailsStr = '';
            if (contact) {
                let staffName = contact.assignedTo || 'ไม่ระบุ';
                if (ghlUsers && contact.assignedTo) {
                    const foundStaff = ghlUsers.find((u: any) => u.id === contact.assignedTo);
                    if (foundStaff) {
                        staffName = foundStaff.name || `${foundStaff.firstName || ''} ${foundStaff.lastName || ''}`.trim() || staffName;
                    }
                }
                customerDetailsStr = `
                    อีเมล: ${contact.email || 'ไม่ระบุ'}
                    เบอร์โทรศัพท์: ${contact.phone || 'ไม่ระบุ'}
                    เทรนเนอร์ที่ดูแล (Assigned Staff): ${staffName}
                `.trim();
            }

            let appointmentsStr = 'ไม่มีข้อมูลการนัดหมาย';
            if (memberAppointments && memberAppointments.length > 0) {
                const sortedAppts = [...memberAppointments].slice(0, 15);
                appointmentsStr = sortedAppts.map((app: any) => {
                    const dateStr = app.startTime ? format(new Date(app.startTime), 'dd MMM yyyy เวลา HH:mm') : 'ไม่ระบุ';
                    return `- หัวข้อ/คลาส: ${app.title || 'ไม่ระบุ'} \n  วันที่: ${dateStr}\n  สถานะ: ${app.appointmentStatus || app.status}`;
                }).join('\n\n');
            }

            const recentHistory = socialMessages.slice(-10).map(m => ({ role: m.role, content: m.content }));

            const response = await askMemberProgressChatbot({
                question: question,
                memberName: contactName || 'ลูกค้า',
                contextData: contextData,
                customerDetails: customerDetailsStr,
                appointmentsData: appointmentsStr,
                chatHistory: recentHistory
            });

            // Trigger actual sending after getting AI response
            if (response.reply && user && progressData?.socialUserId) {
                const senderName = user.displayName || "Admin (AI)";
                const platform = linkedSocialSummary?.platform || 'line';

                const result = await sendSocialReply({
                    userId: user.uid,
                    socialUserId: progressData.socialUserId,
                    platform: platform,
                    content: response.reply,
                    senderName: senderName
                });

                if (result.success) {
                    toast({ title: "AI Responded & Sent", description: "AI ได้ตอบและส่งข้อความหาลูกค้าเรียบร้อยแล้ว" });
                    handleRefreshSocialDetails(progressData.socialUserId, 'chat');
                    setTimeout(() => {
                        if (messagesEndRef.current) {
                            messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
                        }
                    }, 100);
                } else {
                    throw new Error(result.error);
                }
            } else {
                setNewMessage(response.reply);
                toast({ title: "AI Suggested", description: "ร่างข้อความเรียบร้อยแล้ว" });
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: "AI Error", description: error.message });
        } finally {
            setIsGeneratingAI(false);
        }
    };

    const handleSendSocialReply = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!newMessage.trim() || !user || !progressData?.socialUserId || isSending) return;

        setIsSending(true);
        const text = newMessage.trim();
        setNewMessage("");

        try {
            const senderName = user.displayName || "Admin";
            const platform = linkedSocialSummary?.platform || 'line';

            const result = await sendSocialReply({
                userId: user.uid,
                socialUserId: progressData.socialUserId,
                platform: platform,
                content: text,
                senderName: senderName
            });

            if (result.success) {
                handleRefreshSocialDetails(progressData.socialUserId, 'chat');
                setTimeout(() => {
                    if (messagesEndRef.current) {
                        messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
                    }
                }, 100);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Failed to send', description: error.message });
            setNewMessage(text);
        } finally {
            setIsSending(false);
        }
    };

    const updateStatus = async (newStatus: string) => {
        if (!firestore || !contactId) return;
        try {
            await updateDoc(doc(firestore, 'customer_progress', contactId), {
                progress: newStatus,
                updatedAt: serverTimestamp()
            });
            toast({ title: "Status Updated" });
            setIsStatusOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        }
    };

    const handleManageAction = async (type: 'New' | 'Renew' | 'Up Course') => {
        if (!firestore || !contactId) return;
        
        const historyEntry = {
            type,
            title: type === 'New' ? 'เปิดสมาชิกใหม่' : type === 'Renew' ? 'ต่ออายุสมาชิก' : 'อัปเกรดแพ็กเกจ',
            description: `${type} membership package recorded`,
            timestamp: new Date().toISOString(),
            startDate: progressData?.membershipStartDate || '',
            endDate: progressData?.membershipEndDate || ''
        };

        try {
            await updateDoc(doc(firestore, 'customer_progress', contactId), {
                history: arrayUnion(historyEntry),
                updatedAt: serverTimestamp()
            });
            toast({ title: `บันทึกรายการ ${type} สำเร็จ` });
            setIsManageOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: e.message });
        }
    };

    const linkedSummaryQuery = useMemoFirebase(() => {
        if (!firestore || !user || !progressData?.socialUserId) return null;
        return doc(firestore, 'social_chat_summaries', `${SHARED_ADMIN_ID}_${progressData.socialUserId}`);
    }, [firestore, user, progressData?.socialUserId]);
    const { data: linkedSocialSummary } = useDoc<SocialChatSummary>(linkedSummaryQuery);

    const isLoading = isLoadingOpportunity || isBranchLoading || isLoadingProgress || isUserLoading || isBranchesLoading || isGhlCalendarsLoading || isGhlUsersLoading || isGhlContactsLoading;

    if (isLoading) return <div className="flex h-screen items-center justify-center text-slate-900"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>;
    
    if (!opportunity) return <div className="flex flex-col h-screen items-center justify-center gap-4 text-center p-4 text-slate-900"><XCircle className="h-12 w-12 text-rose-500" /><h2 className="text-xl font-bold">ไม่พบข้อมูลสมาชิก</h2><Button variant="outline" onClick={() => router.back()}>กลับไปหน้าก่อนหน้า</Button></div>;

    const contactName = (contact?.firstName && contact?.lastName) ? `${contact.firstName} ${contact.lastName}`.trim() : contact?.firstName || contact?.lastName || opportunity.name || 'Unknown Contact';

    return (
        <div className="p-4 sm:p-8 max-w-7xl mx-auto text-slate-900 font-body text-left">
            <div className="mb-6">
                <Button variant="outline" onClick={() => router.back()} className="rounded-xl"><ArrowLeft className="mr-2 h-4 w-4" /> กลับ</Button>
            </div>
            
            <div className="grid lg:grid-cols-4 gap-8">
                {/* 1. Sidebar Left: Actions & Chat Linking */}
                <div className="lg:col-span-1 space-y-6">
                    <MemberActions 
                        memberId={memberId} 
                        branchId={branchId} 
                        contactId={contactId}
                        contactName={contactName}
                        branch={branch} 
                        ghlUsers={ghlUsers || []} 
                        ghlCalendars={ghlCalendars || []}
                        ghlContacts={ghlContacts || []} 
                        progressData={progressData || null} 
                        onRefresh={fetchAppointments}
                    />

                    <MemberChatbotWidget 
                        memberName={contactName} 
                        progressData={progressData || {}} 
                        contactData={contact || {}}
                        ghlUsers={ghlUsers || []}
                        contactId={contactId}
                        memberAppointments={memberAppointments || []}
                    />


                    <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900">
                        <CardHeader className="bg-slate-50/50 border-b pb-4 text-left">
                            <div className="flex items-center gap-2 text-left text-slate-900">
                                <Link2 className="text-primary h-5 w-5" />
                                <CardTitle className="text-base font-bold text-slate-900 text-left">Social Chat Linking</CardTitle>
                            </div>
                        </CardHeader>
                        <CardContent className="p-6">
                            {progressData?.socialUserId ? (
                                <div className="space-y-4 text-left">
                                    <div className="flex items-center justify-between group">
                                        <div className="flex items-center gap-3 text-left text-slate-900">
                                            <Avatar className="h-12 w-12 border-2 border-white shadow-sm">
                                                <AvatarImage src={linkedSocialSummary?.avatarUrl} />
                                                <AvatarFallback className="bg-slate-100 text-slate-400 text-[10px] font-bold">
                                                    {linkedSocialSummary?.userName?.charAt(0) || 'U'}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="flex flex-col text-left">
                                                <span className="text-sm font-bold text-slate-900 truncate max-w-[120px] text-left">{linkedSocialSummary?.userName || 'User'}</span>
                                                <span className="text-[10px] font-mono text-slate-400 text-left">ID: {progressData.socialUserId.substring(0, 10)}...</span>
                                            </div>
                                        </div>
                                        <button onClick={handleUnlinkSocial} className="text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-rose-50 rounded-full" title="Unlink social account">
                                            <Unlink size={16} />
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 mt-4">
                                        <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-8 gap-1.5" onClick={() => openSocialDetails('chat')}>
                                            <MessageSquare size={12} className="text-blue-500" /> CHAT
                                        </Button>
                                        <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-8 gap-1.5" onClick={() => openSocialDetails('inbody')}>
                                            <Activity size={12} className="text-red-500" /> INBODY
                                        </Button>
                                        <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-8 gap-1.5" onClick={() => openSocialDetails('food')}>
                                            <Utensils size={12} className="text-orange-500" /> FOOD
                                        </Button>
                                        <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-8 gap-1.5" onClick={() => openSocialDetails('smartwatch')}>
                                            <Watch size={12} className="text-blue-600" /> WATCH
                                        </Button>
                                        <Button variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-8 gap-1.5 border-rose-200 text-rose-900 bg-rose-50/40 hover:bg-rose-50 col-span-2" onClick={() => openSocialDetails('bloodtest')}>
                                            <Droplets size={12} className="text-rose-600" /> Chem + CBC
                                        </Button>
                                        <Button size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-9 gap-1.5 col-span-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white border-none shadow-md" onClick={() => setShowAnalyticsDialog(true)}>
                                            <BrainCircuit size={12} /> AI วิเคราะห์สุขภาพ
                                        </Button>

                                        {/* Slip Analytics — 3 separate buttons */}
                                        <Button size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-9 gap-1.5 col-span-2 bg-gradient-to-r from-indigo-500 to-purple-600 hover:opacity-90 text-white border-none shadow-md" onClick={() => setSlipType('EDC_SETTLEMENT')} title="วิเคราะห์สลิปสรุปยอดเครื่องรูดบัตร">
                                            <CreditCard size={12} /> สลิปเครื่องรูดบัตร (EDC)
                                        </Button>
                                        <Button size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-9 gap-1.5 col-span-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-90 text-white border-none shadow-md" onClick={() => setSlipType('MOBILE_E_SLIP')} title="วิเคราะห์สลิปโอนเงินแอปธนาคาร">
                                            <Smartphone size={12} /> สลิปโอนเงิน (e-Slip)
                                        </Button>
                                        <Button size="sm" className="rounded-xl font-bold uppercase text-[9px] tracking-tight h-9 gap-1.5 col-span-2 bg-gradient-to-r from-orange-500 to-rose-600 hover:opacity-90 text-white border-none shadow-md" onClick={() => setSlipType('RECEIPT_TAX_INVOICE')} title="วิเคราะห์ใบเสร็จ / ใบกำกับภาษีอย่างย่อ">
                                            <Receipt size={12} /> ใบเสร็จ (POS Receipt)
                                        </Button>
                                    </div>
                                </div>
                            ) : (
                                <Button 
                                    variant="outline" 
                                    onClick={() => { setIsLinkSocialChatOpen(true); loadSocialChats(); }}
                                    className="w-full h-12 rounded-xl border-dashed border-primary/30 text-primary font-bold hover:bg-primary/5"
                                >
                                    <MessageSquare className="h-4 w-4 mr-2" /> Link Social Chat
                                </Button>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900">
                        <CardHeader className="bg-slate-50/50 border-b pb-4 text-left">
                            <div className="flex items-center gap-2 text-left">
                                <Paperclip className="text-slate-400 h-5 w-5" />
                                <CardTitle className="text-base font-bold text-slate-900 text-left">Input Documents</CardTitle>
                            </div>
                            <input type="file" ref={inputFileInputRef} className="hidden" multiple onChange={(e) => handleFileUpload(e, 'input')} />
                            <div className="flex items-center gap-2">
                                {isUploading === 'input' && uploadProgress && (
                                    <span className="text-[10px] font-bold text-primary uppercase tracking-wider whitespace-nowrap">
                                        {uploadProgress.current}/{uploadProgress.total}
                                    </span>
                                )}
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-primary"
                                    onClick={() => inputFileInputRef.current?.click()}
                                    disabled={isUploading === 'input'}
                                    title="เลือกไฟล์ได้หลายไฟล์พร้อมกัน"
                                >
                                    {isUploading === 'input' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus size={20} />}
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent className="p-4">
                            <div className="space-y-2">
                                {opportunity?.inputAttachments && opportunity.inputAttachments.length > 0 ? (
                                    opportunity.inputAttachments.map((file, idx) => (
                                        <div key={`input-${idx}`} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100 group transition-all text-left">
                                            <div className="flex items-center gap-3 overflow-hidden text-left">
                                                <FileIcon className="h-4 w-4 text-blue-500 shrink-0" />
                                                <div className="flex flex-col overflow-hidden text-left">
                                                    <span className="text-[11px] font-bold text-slate-700 truncate">{file.name}</span>
                                                    <span className="text-[9px] text-slate-400 font-bold uppercase">{formatBytes(file.size)}</span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <Button asChild variant="ghost" size="icon" className="h-7 w-7 text-blue-500"><a href={file.url} target="_blank"><Download size={14}/></a></Button>
                                                <Button variant="ghost" size="icon" className="h-7 w-7 text-rose-500" onClick={() => handleDeleteFile(file, 'input')}><Trash2 size={14}/></Button>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-10 border-2 border-dashed border-slate-100 rounded-2xl bg-slate-50/30 text-center text-slate-900">
                                        <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest text-center">No Documents</p>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* 2. Main Content Center */}
                <div className="lg:col-span-2 space-y-8">
                    <Card className="w-full overflow-hidden rounded-[2rem] border-slate-200 shadow-lg bg-white text-left text-slate-900">
                        <CardHeader className="p-8 bg-slate-50/50 border-b text-left">
                            <div className="flex justify-between items-start">
                                <div className="text-left text-slate-900">
                                    <CardTitle className="text-3xl font-black text-slate-900 tracking-tight uppercase text-left">{contactName}</CardTitle>
                                    <CardDescription className="text-slate-400 font-bold uppercase tracking-widest text-[11px] mt-1 text-left">
                                        {branch?.name ? `สาขา: ${branch.name}` : 'Contact Info & Quick Profile'}
                                    </CardDescription>
                                </div>
                                <Badge className={cn("px-4 py-1 rounded-full font-black uppercase text-[10px] tracking-widest shadow-sm text-white border-none", 
                                    opportunity.status === 'won' ? 'bg-green-500' : 'bg-primary')}>
                                    {opportunity.status}
                                </Badge>
                            </div>
                        </CardHeader>
                        <CardContent className="p-8 space-y-8">
                            <div className="bg-slate-900 text-white rounded-[1.5rem] border-none shadow-xl overflow-hidden relative p-8 text-left">
                                <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full blur-3xl -mr-16 -mt-16"></div>
                                <div className="space-y-1 mb-4 text-left text-slate-900">
                                    <p className="text-[10px] font-black text-primary uppercase tracking-widest opacity-70 text-left">OPPORTUNITY VALUE</p>
                                </div>
                                <div className="flex justify-between items-center relative z-10 text-left text-slate-900">
                                    <p className="text-4xl font-black tracking-tighter text-white">฿{(opportunity.monetaryValue || 0).toLocaleString()}</p>
                                    <div className="bg-primary/20 p-4 rounded-2xl text-primary shadow-lg shadow-primary/10">
                                        <DollarSign className="h-8 w-8" strokeWidth={3} />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-6 text-left text-slate-900">
                                <h4 className="font-black text-slate-400 text-xs uppercase tracking-widest flex items-center gap-2 text-left text-slate-900"><UserIcon size={16} className="text-primary" /> Customer Details</h4>
                                <div className="flex items-center gap-8 text-left text-slate-900">
                                    <div className="relative w-28 h-28 flex-shrink-0 group">
                                        <Image src={opportunity.photoURL || `https://i.pravatar.cc/150?u=${contactId}`} alt="Avatar" width={112} height={112} className="rounded-full object-cover border-4 border-white shadow-xl" />
                                        
                                        <input 
                                            type="file" 
                                            ref={photoInputRef} 
                                            className="hidden" 
                                            accept="image/*" 
                                            onChange={handlePhotoUpload} 
                                        />
                                        
                                        <Button 
                                            variant="outline" 
                                            size="icon" 
                                            className="absolute bottom-0 right-0 rounded-full h-8 w-8 shadow-md border-2 border-white bg-white hover:bg-slate-100 z-10"
                                            onClick={() => photoInputRef.current?.click()}
                                            disabled={isUploadingPhoto}
                                        >
                                            {isUploadingPhoto ? (
                                                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                            ) : (
                                                <Edit2 className="h-4 w-4 text-[#5C2B83]" />
                                            )}
                                        </Button>
                                    </div>
                                    <div className="space-y-4 flex-1 text-left text-slate-900">
                                        <div className="grid sm:grid-cols-1 gap-3 text-left">
                                            {contact?.email && <div className="flex items-center gap-3 text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100/50 text-left"><Mail size={14} className="text-gray-400" /><span className="text-sm font-bold truncate">{contact.email}</span></div>}
                                            {contact?.phone && <div className="flex items-center gap-3 text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100/50 text-left"><Phone size={14} className="text-gray-400" /><span className="text-sm font-bold">{contact.phone}</span></div>}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Membership Details Card */}
                    <Card className="w-full overflow-hidden rounded-[2.5rem] border-slate-200 shadow-xl bg-white text-left text-slate-900">
                        {/* Header with Trophy and Manage Button */}
                        <div className="p-8 pb-6 flex justify-between items-start text-left text-slate-900">
                            <div className="flex items-center gap-4 text-left text-slate-900">
                                <div className="bg-emerald-50/80 p-4 rounded-2xl text-emerald-600 shadow-sm border border-emerald-100 flex items-center justify-center">
                                    <Trophy size={32} strokeWidth={2.5} />
                                </div>
                                <div className="text-left text-slate-900">
                                    <h3 className="text-2xl font-black text-blue-600 uppercase tracking-tight text-left">สรุปข้อมูลสมาชิก</h3>
                                    <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px] mt-0.5 text-left">MEMBERSHIP & PROGRESS DETAIL</p>
                                </div>
                            </div>
                            
                            {/* Manage Dropdown */}
                            <div className="relative" ref={manageDropdownRef}>
                                <Button 
                                    variant="outline" 
                                    className="h-10 px-6 rounded-xl border-slate-200 font-bold text-blue-600 gap-2 hover:bg-blue-50 bg-white"
                                    onClick={() => setIsManageOpen(!isManageOpen)}
                                >
                                    <span className="text-sm">จัดการ</span>
                                    <ChevronDown className={cn("h-4 w-4 transition-transform", isManageOpen && "rotate-180")} />
                                </Button>
                                
                                {isManageOpen && (
                                    <div className="absolute top-full right-0 mt-2 w-48 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 py-2 animate-in fade-in slide-in-from-top-2 text-left">
                                        <button onClick={() => handleManageAction('New')} className="w-full px-4 py-3 flex items-center gap-3 hover:bg-blue-50 text-blue-600 font-bold text-sm transition-colors border-l-4 border-transparent hover:border-blue-500 text-left">
                                            <PlusCircle size={16} /> New
                                        </button>
                                        <button onClick={() => handleManageAction('Renew')} className="w-full px-4 py-3 flex items-center gap-3 hover:bg-emerald-50 text-emerald-600 font-bold text-sm transition-colors border-l-4 border-transparent hover:border-emerald-500 text-left">
                                            <RefreshCw size={16} /> Renew
                                        </button>
                                        <button onClick={() => handleManageAction('Up Course')} className="w-full px-4 py-3 flex items-center gap-3 hover:bg-orange-50 text-orange-600 font-bold text-sm transition-colors border-l-4 border-transparent hover:border-orange-500 text-left">
                                            <TrendingUp size={16} /> Up Course
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Main Stats Grid */}
                        <CardContent className="p-8 pt-0 text-left">
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-10 mb-10 text-left text-slate-900">
                                <div className="space-y-2 text-left text-slate-900">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] text-left">COURSE / PACKAGE</p>
                                    <p className="text-lg font-black text-slate-800 text-left">{progressData?.course || '-'}</p>
                                </div>
                                <div className="space-y-2 text-left text-slate-900">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] text-left">PURCHASED</p>
                                    <p className="text-4xl font-black text-slate-900 tracking-tighter text-left">{progressData?.purchased || 0}</p>
                                </div>
                                <div className="space-y-2 text-left text-slate-900">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] text-left">ATTENDED</p>
                                    <p className="text-4xl font-black text-blue-600 tracking-tighter text-left">{progressData?.attended || 0}</p>
                                </div>
                                <div className="space-y-2 text-left text-slate-900">
                                    <Badge className="bg-slate-900 text-white font-black uppercase text-[10px] tracking-widest border-none px-2.5 py-1 mb-1 shadow-sm text-center">REMAINING</Badge>
                                    <p className="text-4xl font-black text-slate-900 tracking-tighter text-left">{progressData?.remaining || 0}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 pt-8 border-t border-slate-50 text-left text-slate-900">
                                {/* Status Dropdown */}
                                <div className="space-y-3 relative text-left text-slate-900" ref={statusDropdownRef}>
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] ml-1 text-left">STATUS</p>
                                    <button 
                                        onClick={() => setIsStatusOpen(!isStatusOpen)}
                                        className={cn(
                                            "flex items-center justify-between w-full sm:w-40 px-4 h-9 rounded-full font-black text-[10px] uppercase tracking-widest transition-all shadow-sm border",
                                            progressData?.progress === 'good' ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100" :
                                            progressData?.progress === 'bad' ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100" :
                                            "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                                        )}
                                    >
                                        <span>{progressData?.progress || 'UNKNOWN'}</span>
                                        <ChevronDown size={14} className={cn("transition-transform", isStatusOpen && "rotate-180")} />
                                    </button>
                                    {isStatusOpen && (
                                        <div className="absolute top-full left-0 mt-2 w-48 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 py-2 animate-in fade-in slide-in-from-top-2 text-left">
                                            <button onClick={() => updateStatus('good')} className="w-full px-4 py-2.5 flex items-center gap-2 hover:bg-emerald-50 text-emerald-600 font-bold text-xs transition-colors text-left">
                                                <div className="w-2 h-2 rounded-full bg-emerald-500" /> Good
                                            </button>
                                            <button onClick={() => updateStatus('unchanged')} className="w-full px-4 py-2.5 flex items-center gap-2 hover:bg-slate-100 text-slate-500 font-bold text-xs transition-colors text-left">
                                                <div className="w-2 h-2 rounded-full bg-slate-400" /> Unchanged
                                            </button>
                                            <button onClick={() => updateStatus('bad')} className="w-full px-4 py-2.5 flex items-center gap-2 hover:bg-rose-50 text-rose-600 font-bold text-xs transition-colors text-left">
                                                <div className="w-2 h-2 rounded-full bg-rose-500" /> Bad
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-2 text-left">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] ml-1 text-left">START DATE</p>
                                    <div className="flex items-center gap-2.5 text-slate-800 font-bold text-sm bg-slate-50/50 p-2 rounded-xl border border-slate-100/50 text-left text-slate-900">
                                        <Calendar size={14} className="text-slate-400" />
                                        {progressData?.membershipStartDate ? format(new Date(progressData.membershipStartDate), 'dd MMM yyyy') : '-'}
                                    </div>
                                </div>

                                <div className="space-y-2 text-left text-slate-900">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em] ml-1 text-left">END DATE</p>
                                    <div className="flex items-center gap-2.5 text-slate-800 font-bold text-sm bg-slate-50/50 p-2 rounded-xl border border-slate-100/50 text-left text-slate-900 text-slate-900">
                                        <Calendar size={14} className="text-slate-400" />
                                        {progressData?.membershipEndDate ? format(new Date(progressData.membershipEndDate), 'dd MMM yyyy') : '-'}
                                    </div>
                                </div>
                            </div>
                        </CardContent>

                        {/* History Timeline Section */}
                        <div className="border-t border-slate-100 p-8 pt-6 bg-slate-50/20 text-left text-slate-900">
                            <button 
                                onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                                className="flex items-center justify-between w-full group text-left text-slate-900"
                            >
                                <div className="flex items-center gap-2 text-slate-500 group-hover:text-blue-600 transition-colors text-left text-slate-900">
                                    <History size={18} className={cn("transition-transform duration-500", isHistoryOpen && "rotate-180")} />
                                    <span className="text-sm font-black uppercase tracking-tight text-left text-slate-900">ประวัติการเปลี่ยนสถานะ</span>
                                </div>
                                <ChevronDown size={20} className={cn("text-slate-300 transition-transform", isHistoryOpen && "rotate-180")} />
                            </button>

                            {isHistoryOpen && (
                                <div className="mt-8 space-y-8 pl-4 border-l-2 border-slate-100 relative animate-in slide-in-from-top-4 duration-500 text-left text-slate-900">
                                    {((progressData as any)?.history || []).length > 0 ? (
                                        ((progressData as any).history as any[]).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).map((item, idx) => (
                                            <div key={idx} className="relative text-left text-slate-900">
                                                <div className={cn(
                                                    "absolute -left-[25px] top-1 w-4 h-4 rounded-full bg-white border-4 shadow-sm",
                                                    item.type === 'New' ? "border-blue-400" : item.type === 'Renew' ? "border-emerald-400" : "border-orange-400"
                                                )} />
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left text-slate-900">
                                                    <div className="flex items-center gap-3 text-left text-slate-900">
                                                        <Badge className={cn(
                                                            "border-none font-black text-[9px] uppercase h-5 px-2 text-center",
                                                            item.type === 'New' ? "bg-blue-100 text-blue-600" : 
                                                            item.type === 'Renew' ? "bg-emerald-100 text-emerald-600" : 
                                                            "bg-orange-100 text-orange-600"
                                                        )}>
                                                            {item.type}
                                                        </Badge>
                                                        <p className="text-[13px] font-bold text-slate-800 text-left">{item.title}</p>
                                                    </div>
                                                    <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap text-right">
                                                        {format(new Date(item.timestamp), 'dd MMM yyyy • HH:mm')}
                                                    </span>
                                                </div>
                                                <div className="mt-1 flex items-center gap-4 text-[10px] font-bold text-slate-400 text-left text-slate-900">
                                                    <span>เริ่ม: {item.startDate ? format(new Date(item.startDate), 'dd MMM yyyy') : '-'}</span>
                                                    <div className="w-1 h-1 rounded-full bg-slate-200" />
                                                    <span>หมดอายุ: {item.endDate ? format(new Date(item.endDate), 'dd MMM yyyy') : '-'}</span>
                                                </div>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="py-4 text-center text-slate-300 italic text-xs text-center text-slate-900">ไม่พบข้อมูลประวัติ</div>
                                    )}
                                </div>
                            )}
                        </div>
                    </Card>

                    <Card className="w-full overflow-hidden rounded-[2rem] border-slate-200 shadow-lg bg-white text-left text-slate-900">
                        <CardHeader className="p-8 bg-slate-50/50 border-b">
                            <div className="flex items-center gap-3">
                                <div className="bg-purple-100 p-2 rounded-lg text-purple-600 flex items-center justify-center"><CalendarDays size={20} strokeWidth={2.5} /></div>
                                <div className="text-left text-slate-900">
                                    <CardTitle className="text-xl font-black text-slate-900 uppercase tracking-tight text-left">ข้อมูลการนัดหมาย</CardTitle>
                                    <CardDescription className="text-slate-400 font-bold uppercase tracking-widest text-[10px] mt-0.5 text-left">Appointment Schedule</CardDescription>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="p-0 text-left text-slate-900 text-slate-900">
                            <ScrollArea className="w-full h-[400px]">
                                {isLoadingAppts ? (
                                    <div className="flex flex-col items-center justify-center p-20 gap-3">
                                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                        <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest text-center">Loading Schedule...</p>
                                    </div>
                                ) : memberAppointments.length > 0 ? (
                                    <Table className="text-left text-slate-900">
                                        <TableHeader className="bg-white sticky top-0 z-10 border-b text-left text-slate-900">
                                            <TableRow className="border-none text-[10px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                                                <TableHead className="pl-8 py-4 uppercase text-left text-slate-900">Title</TableHead>
                                                <TableHead className="py-4 text-center uppercase text-slate-900">Date & Time</TableHead>
                                                <TableHead className="pr-8 py-4 text-right uppercase text-slate-900">Status</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody className="text-left text-slate-900">
                                            {memberAppointments.map((app) => (
                                                <TableRow key={app.id} className="hover:bg-slate-50/50 transition-colors border-b border-slate-50 text-slate-900">
                                                    <TableCell className="pl-8 py-4 text-left text-slate-900"><span className="font-bold text-slate-800 text-sm uppercase">{app.title || 'Training Session'}</span></TableCell>
                                                    <TableCell className="py-4 text-center">
                                                        <div className="flex flex-col text-center">
                                                            <span className="text-[11px] font-black text-slate-700">{app.startTime ? format(new Date(app.startTime), 'dd MMM yyyy') : '-'}</span>
                                                            <span className="text-[10px] text-slate-400 font-bold">{app.startTime ? format(new Date(app.startTime), 'HH:mm') : '-'}</span>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="pr-8 py-4 text-right">
                                                        <Badge variant="outline" className="uppercase text-[9px] font-black h-5 border-slate-200">{(app.appointmentStatus || app.status)}</Badge>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                ) : (
                                    <div className="p-24 text-center flex flex-col items-center justify-center gap-4 text-slate-300">
                                        <Calendar size={48} strokeWidth={1.5} className="opacity-20 text-center" />
                                        <p className="font-black uppercase text-xs tracking-[0.2em] text-center text-slate-900">No appointments found</p>
                                    </div>
                                )}
                            </ScrollArea>
                        </CardContent>
                    </Card>
                </div>

                {/* 3. Sidebar Right: Documents & Billing */}
                <div className="lg:col-span-1 space-y-6 text-left text-slate-900">
                    <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900 text-slate-900">
                        <CardHeader className="bg-slate-50/50 border-b pb-4 text-left">
                            <div className="flex items-center gap-2 text-left">
                                <Activity className="text-primary h-5 w-5" />
                                <CardTitle className="text-base font-bold text-slate-900 text-left">ข้อมูลสุขภาพ</CardTitle>
                            </div>
                            <CardDescription className="text-[10px] uppercase font-black tracking-widest text-slate-400 text-left">MEMBER HEALTH INFO</CardDescription>
                        </CardHeader>
                        <CardContent className="p-6 space-y-4 text-left">
                            {progressData?.linkedHealthInfoId ? (
                                <div className="space-y-3">
                                    <Button asChild className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 font-bold gap-2 text-white border-none shadow-md text-center">
                                        <Link href={`/space-gym-form/admin/info/${progressData.linkedHealthInfoId}`}>
                                            <Activity className="h-4 w-4" /> View Health Info
                                        </Link>
                                    </Button>
                                    <Button variant="ghost" className="w-full text-rose-500 text-[10px] font-black uppercase tracking-widest h-9 text-center" onClick={() => handleUnlinkDoc('linkedHealthInfoId')}>
                                        <Unlink className="h-3.5 w-3.5 mr-1.5" /> Unlink
                                    </Button>
                                </div>
                            ) : (
                                <div className="grid gap-2">
                                    <Button onClick={() => setIsCreateHealthInfoOpen(true)} className="w-full h-12 rounded-xl font-bold bg-[#5C2B83] text-white hover:bg-purple-900 shadow-lg shadow-purple-200 border-none text-center">
                                        <Plus className="h-4 w-4 mr-2" /> Create New
                                    </Button>
                                    <Button variant="outline" className="w-full h-12 rounded-xl border-dashed border-primary/30 text-primary font-bold hover:bg-primary/5 text-center" onClick={() => { setIsLinkHealthInfoDialogOpen(true); loadAvailableHealthInfos(); }}>
                                        <Link2 className="h-4 w-4 mr-2" /> Link Existing
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900">
                        <CardHeader className="bg-slate-50/50 border-b pb-4 text-left">
                            <div className="flex items-center gap-2 text-left">
                                <ShieldCheck className="text-primary h-5 w-5" />
                                <CardTitle className="text-base font-bold text-slate-900 text-left">ใบสัญญาสมาชิก</CardTitle>
                            </div>
                            <CardDescription className="text-[10px] uppercase font-black tracking-widest text-slate-400 text-left">MEMBERSHIP AGREEMENT</CardDescription>
                        </CardHeader>
                        <CardContent className="p-6 space-y-4 text-left">
                            {progressData?.linkedAgreementId ? (
                                <div className="space-y-3">
                                    <Button asChild className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 font-bold gap-2 text-white border-none shadow-md text-center">
                                        <Link href={`/space-gym-form/admin/${progressData.linkedAgreementId}`}>
                                            <FileText className="h-4 w-4" /> View Agreement
                                        </Link>
                                    </Button>
                                    <Button variant="ghost" className="w-full text-rose-500 text-[10px] font-black uppercase tracking-widest h-9 text-center" onClick={() => handleUnlinkDoc('linkedAgreementId')}>
                                        <Unlink className="h-3.5 w-3.5 mr-1.5" /> Unlink
                                    </Button>
                                </div>
                            ) : (
                                <div className="grid gap-2">
                                    <Button onClick={() => setIsCreateAgreementOpen(true)} className="w-full h-12 rounded-xl font-bold bg-[#5C2B83] text-white hover:bg-purple-900 shadow-lg shadow-purple-200 border-none text-center">
                                        <Plus className="h-4 w-4 mr-2" /> Create New
                                    </Button>
                                    <Button variant="outline" className="w-full h-12 rounded-xl border-dashed border-primary/30 text-primary font-bold hover:bg-primary/5 text-center" onClick={() => { setIsLinkAgreementDialogOpen(true); loadAvailableAgreements(); }}>
                                        <Link2 className="h-4 w-4 mr-2" /> Link Existing
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900">
                        <CardHeader className="bg-slate-50/50 border-b pb-4 text-left">
                            <div className="flex items-center justify-between gap-2 text-left">
                                <div className="flex items-center gap-2 text-left">
                                    <Paperclip className="text-slate-400 h-5 w-5" />
                                    <CardTitle className="text-base font-bold text-slate-900 text-left">Output Documents</CardTitle>
                                </div>
                                <input type="file" ref={outputFileInputRef} className="hidden" multiple onChange={(e) => handleFileUpload(e, 'output')} />
                                <div className="flex items-center gap-2">
                                    {isUploading === 'output' && uploadProgress && (
                                        <span className="text-[10px] font-bold text-primary uppercase tracking-wider whitespace-nowrap">
                                            {uploadProgress.current}/{uploadProgress.total}
                                        </span>
                                    )}
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-primary"
                                        onClick={() => outputFileInputRef.current?.click()}
                                        disabled={isUploading === 'output'}
                                        title="เลือกไฟล์ได้หลายไฟล์พร้อมกัน"
                                    >
                                        {isUploading === 'output' ? <Loader2 className="h-4 w-4 animate-spin text-center" /> : <Plus size={20} className="text-center" />}
                                    </Button>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="p-4 text-left">
                            <div className="space-y-2 text-left">
                                {opportunity?.outputAttachments && opportunity.outputAttachments.length > 0 ? (
                                    opportunity.outputAttachments.map((file, idx) => (
                                        <div key={`output-${idx}`} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100 group transition-all text-left">
                                            <div className="flex items-center gap-3 overflow-hidden text-left">
                                                <FileIcon className="h-4 w-4 text-purple-500 shrink-0" />
                                                <div className="flex flex-col overflow-hidden text-left">
                                                    <span className="text-[11px] font-bold text-slate-700 truncate">{file.name}</span>
                                                    <span className="text-[9px] text-slate-400 font-bold uppercase">{formatBytes(file.size)}</span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <Button asChild variant="ghost" size="icon" className="h-7 w-7 text-blue-500 text-center"><a href={file.url} target="_blank"><Download size={14}/></a></Button>
                                                <Button variant="ghost" size="icon" className="h-7 w-7 text-rose-500 text-center" onClick={() => handleDeleteFile(file, 'output')}><Trash2 size={14}/></Button>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-10 border-2 border-dashed border-slate-100 rounded-2xl bg-slate-50/30 text-center text-slate-900">
                                        <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest text-center">No Documents</p>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900">
                        <CardHeader className="bg-slate-50/50 border-b pb-4 text-left text-slate-900">
                            <div className="flex items-center gap-2 text-left text-slate-900">
                                <Receipt className="text-primary h-5 w-5" />
                                <CardTitle className="text-base font-bold text-slate-900 text-left">Invoice Member</CardTitle>
                            </div>
                            <CardDescription className="text-[10px] uppercase font-black tracking-widest text-slate-400 text-left">BILLING HISTORY</CardDescription>
                        </CardHeader>
                        <CardContent className="p-4 text-left text-slate-900">
                            <div className="space-y-2 text-left">
                                {isLoadingInvoicesList ? (
                                    <div className="py-10 text-center flex flex-col items-center gap-2 text-slate-900">
                                        <Loader2 className="h-6 w-6 animate-spin text-primary text-center" />
                                        <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest text-center">Fetching Invoices...</p>
                                    </div>
                                ) : memberInvoices && memberInvoices.length > 0 ? (
                                    memberInvoices.map((inv) => (
                                        <div 
                                            key={inv.id} 
                                            onClick={() => { setSelectedInvoice(inv); setIsInvoiceVisualOpen(true); }}
                                            className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100 group hover:border-primary/30 cursor-pointer transition-all active:scale-[0.98] text-left"
                                        >
                                            <div className="flex flex-col text-left">
                                                <span className="text-[11px] font-black text-slate-900 uppercase">#{inv.invoiceNumber}</span>
                                                <span className="text-[10px] text-slate-400 font-bold">{inv.createdAt ? format(new Date(inv.createdAt), 'dd MMM yyyy') : '-'}</span>
                                            </div>
                                            <div className="flex flex-col items-end text-left">
                                                <span className="text-[12px] font-black text-blue-600">฿{(inv.total || 0).toLocaleString()}</span>
                                                <div className="mt-1 text-left">
                                                    <Badge variant="outline" className={cn(
                                                        "text-[8px] h-4 px-1.5 font-black uppercase tracking-tighter border-none text-center",
                                                        inv.status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-500'
                                                    )}>
                                                        {inv.status}
                                                    </Badge>
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="py-10 text-center flex flex-col items-center justify-center gap-4 text-slate-300 border-2 border-dashed border-slate-100 rounded-2xl bg-slate-50/30 text-center">
                                        <Receipt size={32} className="opacity-10 text-center" />
                                        <p className="text-[10px] font-black uppercase tracking-widest text-center">No Invoices Found</p>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>

            {/* --- Dialogs --- */}
            {branchId && contactId && (
                <React.Fragment>
                    <CreateAgreementPopup isOpen={isCreateAgreementOpen} onOpenChange={setIsCreateAgreementOpen} branchId={branchId} contactId={contactId} initialData={{ memberName: contactName, phone: contact?.phone }} onSuccess={fetchAppointments} />
                    <CreateHealthInfoPopup isOpen={isCreateHealthInfoOpen} onOpenChange={setIsCreateHealthInfoOpen} branchId={branchId} contactId={contactId} initialData={{ fullName: contactName, phone: contact?.phone, email: contact?.email }} onSuccess={fetchAppointments} />
                </React.Fragment>
            )}

            <Dialog open={isLinkAgreementDialogOpen} onOpenChange={setIsLinkAgreementDialogOpen}>
                <DialogContent className="max-w-2xl rounded-[2.5rem] p-0 overflow-hidden text-left bg-white text-slate-900">
                    <DialogHeader className="p-8 pb-4 bg-slate-50 border-b text-left">
                        <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">Link Membership Agreement</DialogTitle>
                        <div className="mt-4 relative text-left">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input placeholder="ค้นหาด้วยชื่อ หรือ เบอร์โทรศัพท์..." value={agreementSearch} onChange={e => setAgreementSearch(e.target.value)} className="pl-10 rounded-xl bg-white border-slate-200 h-11 text-slate-900" />
                        </div>
                    </DialogHeader>
                    <ScrollArea className="h-[450px] p-8 bg-white text-slate-900">
                        <div className="space-y-3 text-left">
                            {availableAgreements.filter(doc => (doc.memberName || '').toLowerCase().includes(agreementSearch.toLowerCase()) || (doc.phone || '').includes(agreementSearch)).map(doc => (
                                <div key={doc.id} className="p-5 rounded-2xl border border-slate-100 flex justify-between items-center hover:bg-slate-50 transition-all group shadow-sm bg-white cursor-pointer" onClick={() => handleLinkAgreement(doc.id)}>
                                    <div className="text-left text-slate-900"><p className="font-black text-slate-800 uppercase tracking-tight">{doc.memberName}</p><p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-widest">{doc.phone} • {doc.createdAt ? format(doc.createdAt.toDate(), 'dd MMM yyyy') : '-'}</p></div>
                                    <Button size="sm" className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4 bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-200 border-none h-8 text-white text-center">Link Now</Button>
                                </div>
                            ))}
                        </div>
                    </ScrollArea>
                </DialogContent>
            </Dialog>

            <Dialog open={showFoodSummary} onOpenChange={setShowFoodSummary}>
                <DialogContent className="max-w-[95vw] w-[1100px] h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="text-left">
                            <DialogTitle className="text-xl font-black text-slate-900 tracking-tight uppercase">Food Summary Table</DialogTitle>
                            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">สรุปข้อมูลการทานอาหารของ {linkedSocialSummary?.userName}</DialogDescription>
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
                                    {socialLogs.filter(log => log.type === 'food').map((log) => {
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
                            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">สรุปข้อมูล Health / Smartwatch ของ {linkedSocialSummary?.userName}</DialogDescription>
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
                                    {socialLogs.filter(log => log.type === 'smartwatch').map((log) => {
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

            <Dialog open={isLinkHealthInfoDialogOpen} onOpenChange={setIsLinkHealthInfoDialogOpen}>
              <DialogContent className="max-w-2xl rounded-[2.5rem] p-0 overflow-hidden text-left bg-white text-slate-900">
                  <DialogHeader className="p-8 pb-4 bg-slate-50 border-b text-left">
                      <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">Link Member Health Info</DialogTitle>
                      <div className="mt-4 relative text-left">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <Input placeholder="ค้นหาด้วยชื่อ หรือ เบอร์โทรศัพท์..." value={healthInfoSearch} onChange={e => setHealthInfoSearch(e.target.value)} className="pl-10 rounded-xl bg-white border-slate-200 h-11 text-slate-900" />
                      </div>
                  </DialogHeader>
                  <ScrollArea className="h-[450px] p-8 bg-white text-slate-900">
                      <div className="space-y-3 text-left">
                          {availableHealthInfos.filter(doc => (doc.fullName || '').toLowerCase().includes(healthInfoSearch.toLowerCase()) || (doc.phone || '').includes(healthInfoSearch)).map(doc => (
                              <div key={doc.id} className="p-5 rounded-2xl border border-slate-100 flex justify-between items-center hover:bg-slate-50 transition-all group shadow-sm bg-white cursor-pointer" onClick={() => handleLinkHealthInfo(doc.id)}>
                                  <div className="text-left text-slate-900"><p className="font-black text-slate-800 uppercase tracking-tight">{doc.fullName}</p><p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-widest">{doc.phone} • {doc.createdAt ? format(doc.createdAt.toDate(), 'dd MMM yyyy') : '-'}</p></div>
                                  <Button size="sm" className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4 bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-200 border-none h-8 text-white text-center">Link Now</Button>
                              </div>
                          ))}
                      </div>
                  </ScrollArea>
              </DialogContent>
            </Dialog>

            <Dialog open={isLinkSocialChatOpen} onOpenChange={setIsLinkSocialChatOpen}>
                <DialogContent className="max-w-2xl h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50 border-b shrink-0 text-left">
                        <div className="flex gap-4 items-center text-left">
                            <div className="bg-primary/10 p-2 rounded-lg text-primary text-center"><Link2 size={24} /></div>
                            <div className="text-left text-slate-900">
                                <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">Link Social Conversation</DialogTitle>
                                <DialogDescription className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1 text-left">ผูกบัญชี LINE/Facebook เข้ากับสมาชิกคนนี้</DialogDescription>
                            </div>
                        </div>
                        <div className="mt-6 relative text-left">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input placeholder="ค้นหาด้วยชื่อโซเชียล..." value={socialSearch} onChange={e => setSocialSearch(e.target.value)} className="pl-10 rounded-xl bg-white border-slate-200 h-11 text-slate-900 text-slate-900" />
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-hidden flex flex-col text-slate-900 text-left">
                        <ScrollArea className="flex-1 p-8 pt-6">
                            <div className="space-y-3 text-left">
                                {availableSocialChats.filter(c => !c.linkedContactId).filter(c => c.userName.toLowerCase().includes(socialSearch.toLowerCase())).map(convo => (
                                    <div key={convo.socialUserId} onClick={() => handleLinkSocialChat(convo)} className="p-4 rounded-2xl border border-slate-100 flex items-center gap-4 hover:bg-slate-50 transition-all cursor-pointer group bg-white shadow-sm">
                                        <Avatar className="h-12 w-12 border-2 border-white shadow-sm"><AvatarImage src={convo.avatarUrl} /><AvatarFallback className="bg-slate-100 text-slate-400 font-bold text-center">{convo.userName.charAt(0)}</AvatarFallback></Avatar>
                                        <div className="flex-1 text-left"><p className="font-black text-slate-800 uppercase tracking-tight leading-tight">{convo.userName}</p><p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1 flex items-center gap-1.5">{convo.platform === 'line' ? <Smartphone size={10} className="text-green-500" /> : <Facebook size={10} className="text-blue-600" />}{convo.platform}</p></div>
                                        <Button size="sm" className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4 h-9 gap-2 shadow-md hover:scale-105 transition-transform text-white border-none text-center">Link Now</Button>
                                    </div>
                                ))}
                            </div>
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isSocialDetailOpen} onOpenChange={setIsSocialDetailOpen}>
                <DialogContent className="max-w-4xl h-[85vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left text-slate-900">
                    <DialogHeader className="p-10 pb-6 bg-slate-50/50 border-b flex flex-row items-center justify-between text-left text-slate-900">
                        <div className="flex items-center gap-4 text-left text-slate-900">
                            <Avatar className="h-14 w-14 border-4 border-white shadow-lg"><AvatarImage src={linkedSocialSummary?.avatarUrl} /><AvatarFallback className="bg-slate-200 text-slate-400 font-bold text-xl text-center text-slate-900">{linkedSocialSummary?.userName?.charAt(0) || 'U'}</AvatarFallback></Avatar>
                            <div className="text-left text-slate-900">
                                <DialogTitle className="text-2xl font-black text-slate-900 tracking-tight uppercase text-left">{linkedSocialSummary?.userName}</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1 text-left">SOCIAL HISTORY: {progressData?.socialUserId}</DialogDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            {socialActiveTab === 'inbody' && socialLogs.filter(log => log.type === 'inbody').length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowInbodySummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-blue-600 border-blue-200 hover:bg-blue-50"
                                    >
                                        <TableIcon size={12} className="mr-1.5" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportInbodyCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-1.5" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {socialActiveTab === 'food' && socialLogs.filter(log => log.type === 'food').length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowFoodSummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-orange-600 border-orange-200 hover:bg-orange-50"
                                    >
                                        <TableIcon size={12} className="mr-1.5" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportFoodCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-1.5" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {socialActiveTab === 'smartwatch' && socialLogs.filter(log => log.type === 'smartwatch').length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowHealthSummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-blue-600 border-blue-200 hover:bg-blue-50"
                                    >
                                        <TableIcon size={12} className="mr-1.5" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportHealthCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-1.5" /> Export CSV
                                    </Button>
                                </>
                            )}
                            {socialActiveTab === 'bloodtest' && socialLogs.filter(log => log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc').length > 0 && (
                                <>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={() => setShowBloodTestSummary(true)}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-rose-600 border-rose-200 hover:bg-rose-50"
                                    >
                                        <TableIcon size={12} className="mr-1.5" /> Summary Table
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        onClick={handleExportBloodTestCSV}
                                        className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 text-green-600 border-green-200 hover:bg-green-50"
                                    >
                                        <Download size={12} className="mr-1.5" /> Export CSV
                                    </Button>
                                </>
                            )}
                            <Button
                                size="sm"
                                onClick={() => setShowAnalyticsDialog(true)}
                                className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-9 px-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white border-none shadow-md gap-1.5"
                            >
                                <BrainCircuit size={12} /> AI วิเคราะห์
                            </Button>
                            <Button variant="outline" size="icon" onClick={() => handleRefreshSocialDetails(progressData?.socialUserId!, socialActiveTab)} className="h-10 w-10 rounded-xl text-center" disabled={isLoadingSocialDetails}><RefreshCw className={cn("h-4 w-4", isLoadingSocialDetails && "animate-spin")} /></Button>
                        </div>
                    </DialogHeader>
                    <Tabs value={socialActiveTab} onValueChange={handleSocialTabChange} className="flex-1 flex flex-col min-h-0 text-slate-900 text-left">
                        <div className="px-10 py-4 bg-white border-b flex items-center justify-center text-center"><TabsList className="bg-slate-100/50 p-1 rounded-2xl h-12 w-full max-w-2xl"><TabsTrigger value="chat" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Chat History</TabsTrigger><TabsTrigger value="inbody" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Inbody</TabsTrigger><TabsTrigger value="food" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Food</TabsTrigger><TabsTrigger value="smartwatch" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Health</TabsTrigger><TabsTrigger value="bloodtest" className="rounded-xl font-black text-[10px] uppercase data-[state=active]:bg-white data-[state=active]:shadow-sm">Chem + CBC</TabsTrigger></TabsList></div>
                        <div className="flex-1 overflow-hidden p-10 pt-6 flex flex-col text-left text-slate-900">
                            {isLoadingSocialDetails ? (<div className="h-full flex flex-col items-center justify-center gap-4 text-slate-400 uppercase font-black text-[10px] tracking-widest text-center"><Loader2 className="h-10 w-10 animate-spin text-primary" /><p>Synchronizing Records...</p></div>) : (
                                <>
                                    <TabsContent value="chat" className="m-0 flex-1 flex flex-col min-h-0 focus-visible:outline-none text-left text-slate-900">
                                        <ScrollArea className="flex-1 pr-4 text-left text-slate-900">
                                            {socialMessages.length === 0 ? (<div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-center text-slate-900">No chat messages found</div>) : (
                                                <div className="space-y-2 text-left text-slate-900">
                                                    {socialMessages.map((msg, index) => {
                                                        const prevMsg = socialMessages[index - 1];
                                                        const showDateSeparator = !prevMsg || !isSameDay(new Date(msg.timestamp), new Date(prevMsg.timestamp));
                                                        return (<React.Fragment key={msg.id}>{showDateSeparator && (<div className="flex items-center gap-4 py-6 text-center text-slate-900"><Separator className="flex-1 opacity-10" /><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 px-3 py-1 rounded-full border border-slate-100">{format(new Date(msg.timestamp), 'EEEE, d MMMM yyyy')}</span><Separator className="flex-1 opacity-10" /></div>)}<MessageBubble message={msg} /></React.Fragment>);
                                                    })}
                                                    <div ref={messagesEndRef} className="h-px w-full" />
                                                </div>
                                            )}
                                        </ScrollArea>
                                        <div className="pt-4 border-t border-slate-100 mt-2">
                                            <form onSubmit={handleSendSocialReply} className="flex items-center gap-3">
                                                <Button 
                                                    type="button"
                                                    variant="outline"
                                                    onClick={handleAskAISuggestion}
                                                    disabled={isGeneratingAI || isSending}
                                                    className="shrink-0 h-12 w-12 rounded-2xl bg-purple-50 text-purple-600 hover:bg-purple-100 border-purple-200"
                                                    title="Ask AI to suggest a reply"
                                                >
                                                    {isGeneratingAI ? <Loader2 className="h-5 w-5 animate-spin" /> : <Bot className="h-5 w-5" />}
                                                </Button>
                                                <div className="relative flex-1">
                                                    <Input 
                                                        value={newMessage} 
                                                        onChange={(e) => setNewMessage(e.target.value)} 
                                                        placeholder="พิมพ์ข้อความตอบกลับลูกค้า..." 
                                                        className="w-full bg-slate-50 border-slate-200 rounded-2xl px-6 h-12 text-sm focus-visible:ring-2 focus-visible:ring-primary/20 transition-all text-slate-900 placeholder:text-slate-400 shadow-inner border-none text-left" 
                                                        disabled={isSending || isGeneratingAI} 
                                                    />
                                                </div>
                                                <Button 
                                                    type="submit" 
                                                    className="bg-primary text-white h-12 w-12 rounded-2xl shadow-lg shadow-primary/20 shrink-0 p-0 flex items-center justify-center border-none" 
                                                    disabled={isSending || !newMessage.trim()}
                                                >
                                                    {isSending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send size={20} className="ml-0.5" />}
                                                </Button>
                                            </form>
                                        </div>
                                    </TabsContent>
                                    <TabsContent value="inbody" className="m-0 focus-visible:outline-none space-y-4 h-full text-left text-slate-900">
                                        <ScrollArea className="h-full pr-4 text-left text-slate-900">
                                            {socialLogs.length === 0 ? (<div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-center text-slate-900">No Inbody records found</div>) : (socialLogs.filter(log => log.type === 'inbody').map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparseLog} isReparsing={isReparsingLogId === log.id} />))}
                                        </ScrollArea>
                                    </TabsContent>
                                    <TabsContent value="food" className="m-0 focus-visible:outline-none space-y-4 h-full text-left text-slate-900">
                                        <ScrollArea className="h-full pr-4 text-left text-slate-900">
                                            {socialLogs.length === 0 ? (<div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-center text-slate-900">No food records found</div>) : (socialLogs.filter(log => log.type === 'food').map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparseLog} isReparsing={isReparsingLogId === log.id} />))}
                                        </ScrollArea>
                                    </TabsContent>
                                    <TabsContent value="smartwatch" className="m-0 focus-visible:outline-none space-y-4 h-full text-left text-slate-900">
                                        <ScrollArea className="h-full pr-4 text-left text-slate-900">
                                            {socialLogs.length === 0 ? (<div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-center text-slate-900">No smartwatch records found</div>) : (socialLogs.filter(log => log.type === 'smartwatch').map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparseLog} isReparsing={isReparsingLogId === log.id} />))}
                                        </ScrollArea>
                                    </TabsContent>
                                    <TabsContent value="bloodtest" className="m-0 focus-visible:outline-none space-y-4 h-full text-left text-slate-900">
                                        <ScrollArea className="h-full pr-4 text-left text-slate-900">
                                            {socialLogs.filter(log => log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc').length === 0 ? (<div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 text-center text-slate-900">No blood test (Chemistry/CBC) records found</div>) : (socialLogs.filter(log => log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc').map(log => <LogItem key={log.id} log={log} onImageClick={setFullScreenImage} onReparse={handleReparseLog} isReparsing={isReparsingLogId === log.id} />))}
                                        </ScrollArea>
                                    </TabsContent>
                                </>
                            )}
                        </div>
                    </Tabs>
                </DialogContent>
            </Dialog>

            <VisualInvoiceDialog 
                isOpen={isInvoiceVisualOpen}
                onOpenChange={setIsInvoiceVisualOpen}
                invoice={selectedInvoice}
                branch={branch}
            />

            <Dialog open={isJsonViewerOpen} onOpenChange={setIsJsonViewerOpen}>
                <DialogContent className="max-w-2xl text-slate-900 text-left">
                <DialogHeader className='text-left text-slate-900'>
                    <DialogTitle className='text-left text-slate-900'>Raw JSON Data</DialogTitle>
                </DialogHeader>
                {selectedInvoice && (
                    <div className="mt-4 bg-gray-900 text-white rounded-lg p-4 max-h-[70vh] overflow-auto text-left">
                        <pre className="text-sm font-mono whitespace-pre-wrap text-slate-900">{JSON.stringify(selectedInvoice, null, 2)}</pre>
                    </div>
                )}
                </DialogContent>
            </Dialog>

            <Dialog open={!!fullScreenImage} onOpenChange={(open) => !open && setFullScreenImage(null)}>
                <DialogContent className="p-0 border-0 max-w-4xl bg-transparent shadow-none flex items-center justify-center text-slate-900">
                    <div className="relative w-full h-[80vh] flex items-center justify-center text-center">
                        <Image src={fullScreenImage!} alt="Full" fill className="object-contain rounded-3xl" />
                        <button className="absolute top-4 right-4 bg-black/50 text-white hover:bg-black/70 rounded-full h-8 w-8 flex items-center justify-center text-slate-900" onClick={() => setFullScreenImage(null)}><X className="h-6 w-6" /></button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showInbodySummary} onOpenChange={setShowInbodySummary}>
                <DialogContent className="max-w-[95vw] w-[1200px] h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body text-left">
                    <DialogHeader className="p-8 pb-4 bg-slate-50/50 border-b flex flex-row items-center justify-between">
                        <div className="text-left">
                            <DialogTitle className="text-xl font-black text-slate-900 tracking-tight uppercase">Inbody Summary Table</DialogTitle>
                            <DialogDescription className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-1">สรุปข้อมูล Inbody ทั้งหมดของ {linkedSocialSummary?.userName}</DialogDescription>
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
                                    {socialLogs.filter(log => log.type === 'inbody').map((log) => {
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
                                {linkedSocialSummary?.userName} • {socialLogs.filter(log => log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc').length} records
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
                                    {socialLogs.filter(log => log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc').map(log => {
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

            {progressData?.socialUserId && (
                <HealthAnalyticsDialog
                    open={showAnalyticsDialog}
                    onOpenChange={setShowAnalyticsDialog}
                    socialUserId={progressData.socialUserId}
                    userName={linkedSocialSummary?.userName || contactName || 'Member'}
                    contactId={contactId}
                />
            )}

            {/* Slip Analytics — Financial slips (NOT health) */}
            {slipType && (
                <SlipAnalyticsDialog
                    open={!!slipType}
                    onOpenChange={(open) => { if (!open) setSlipType(null); }}
                    slipType={slipType}
                    socialUserId={progressData?.socialUserId || null}
                    userName={linkedSocialSummary?.userName || contactName || 'Member'}
                    contactId={contactId}
                    source="member-progress"
                />
            )}
        </div>
    );
}
