'use client';

import React, { useState, useEffect } from 'react';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer
} from 'recharts';
import {
    X, Activity, Droplet, Utensils, Watch, CheckCircle2, XCircle,
    AlertTriangle, BrainCircuit, Lightbulb, Download, ArrowUpRight, ArrowDownRight,
    Wand2, PieChart, Loader2, Sparkles, History, Send, BookOpen, Calendar as CalendarIcon, Trash2,
    Dumbbell, Apple, Bed, Target, TrendingUp, Zap, ShieldAlert, Link2, ExternalLink, Copy, Volume2
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { runHealthAnalytics, getAnalyticsReportsHistory, getAnalyticsReportById, sendReportToLine, type HealthAnalyticsReport } from '@/actions/health-analytics-actions';
import {
    generateHealthAnalyticsTTS,
    getTTSAudioUrl,
    regenerateHealthAnalyticsTTS,
    sendTTSAudioToLine,
    getTTSShareInfo,
} from '@/actions/tts-health-analytics-actions';
import { AudioPlayer } from './AudioPlayer';
import { format } from 'date-fns';

interface HealthAnalyticsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    socialUserId: string;
    userName: string;
    contactId?: string | null;
}

const CATEGORIES = [
    { id: 'food', label: 'โภชนาการ (Food)', icon: Utensils },
    { id: 'inbody', label: 'ร่างกาย (InBody)', icon: Activity },
    { id: 'smartwatch', label: 'กิจกรรม (Smartwatch)', icon: Watch },
    { id: 'bloodtest', label: 'ผลเลือด (Bloodtest)', icon: Droplet },
] as const;

const DAYS_OPTIONS = [
    { value: 7, label: '7 วันล่าสุด' },
    { value: 30, label: '30 วันล่าสุด' },
    { value: 90, label: '90 วันล่าสุด' },
    { value: 180, label: '6 เดือน' },
    { value: 365, label: '1 ปี' },
];

export function HealthAnalyticsDialog({ open, onOpenChange, socialUserId, userName, contactId }: HealthAnalyticsDialogProps) {
    const { toast } = useToast();
    const [selectedCategories, setSelectedCategories] = useState<string[]>(['food', 'inbody', 'smartwatch', 'bloodtest']);
    const [rangeMode, setRangeMode] = useState<'preset' | 'custom'>('preset');
    const [daysBack, setDaysBack] = useState(90);
    const [customFrom, setCustomFrom] = useState<string>(() => {
        const d = new Date();
        d.setDate(d.getDate() - 90);
        return d.toISOString().slice(0, 10);
    });
    const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [compareMode, setCompareMode] = useState<'none' | 'previous_period'>('previous_period');
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [report, setReport] = useState<HealthAnalyticsReport | null>(null);
    const [activeChartTab, setActiveChartTab] = useState<string>('');

    // History tab states
    const [showHistory, setShowHistory] = useState(false);
    const [history, setHistory] = useState<any[]>([]);
    const [isLoadingHistory, setIsLoadingHistory] = useState(false);

    // Send to LINE
    const [isSendingToLine, setIsSendingToLine] = useState(false);

    // Audio/TTS states
    const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
    const [isTTSLoading, setIsTTSLoading] = useState(false);
    const [ttsError, setTtsError] = useState<string | null>(null);
    const [isRegenTTS, setIsRegenTTS] = useState(false);
    const [isSendingAudioLine, setIsSendingAudioLine] = useState(false);

    const loadHistory = async () => {
        setIsLoadingHistory(true);
        try {
            const data = await getAnalyticsReportsHistory({ socialUserId, contactId, limit: 20 });
            setHistory(data);
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'โหลดประวัติไม่สำเร็จ', description: err.message });
        } finally {
            setIsLoadingHistory(false);
        }
    };

    useEffect(() => {
        if (open && showHistory) loadHistory();
    }, [open, showHistory]);

    // Auto-load any previously generated audio when a report is shown.
    useEffect(() => {
        let cancelled = false;
        const reportId = report?.reportId;
        // Reset audio whenever the displayed report changes.
        setTtsAudioUrl(null);
        setTtsError(null);
        if (!reportId) return;
        (async () => {
            try {
                const res = await getTTSAudioUrl(reportId);
                if (cancelled) return;
                if (res.status === 'ready' && res.audioUrl) {
                    setTtsAudioUrl(res.audioUrl);
                } else if (res.status === 'failed') {
                    setTtsError(res.error || null);
                }
            } catch {
                /* ignore — user can still click generate */
            }
        })();
        return () => { cancelled = true; };
    }, [report?.reportId]);

    const handleLoadOldReport = async (id: string) => {
        setIsAnalyzing(true);
        try {
            const r = await getAnalyticsReportById(id);
            if (r) {
                setReport(r);
                setShowHistory(false);
                if (r.metrics.length > 0) setActiveChartTab(r.metrics[0].field);
                toast({ title: 'โหลดรายงานเก่าสำเร็จ' });
            } else {
                toast({ variant: 'destructive', title: 'ไม่พบรายงาน' });
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'ผิดพลาด', description: err.message });
        } finally {
            setIsAnalyzing(false);
        }
    };

    const getPublicReportUrl = (reportId: string) => {
        if (typeof window === 'undefined') return '';
        return `${window.location.origin}/r/${reportId}`;
    };

    const handleCopyLink = async () => {
        if (!report?.reportId) {
            toast({ variant: 'destructive', title: 'ต้องบันทึกรายงานก่อน' });
            return;
        }
        const url = getPublicReportUrl(report.reportId);
        try {
            await navigator.clipboard.writeText(url);
            toast({ title: '📋 คัดลอกลิงก์แล้ว', description: url });
        } catch {
            toast({ variant: 'destructive', title: 'คัดลอกไม่สำเร็จ', description: url });
        }
    };

    const handleOpenLink = () => {
        if (!report?.reportId) return;
        const url = getPublicReportUrl(report.reportId);
        window.open(url, '_blank');
    };

    const handleSendToLine = async () => {
        if (!report?.reportId) {
            toast({ variant: 'destructive', title: 'ต้องบันทึกรายงานก่อน', description: 'รายงานนี้ยังไม่ได้บันทึก' });
            return;
        }
        if (!confirm(`ต้องการส่งรายงานนี้ให้ ${userName} ทาง LINE หรือไม่?`)) return;
        setIsSendingToLine(true);
        try {
            const res = await sendReportToLine({
                reportId: report.reportId,
                socialUserId,
                senderName: 'AI Health Coach',
            });
            if (res.success) {
                toast({ title: '📤 ส่ง LINE สำเร็จ', description: `ส่งรายงานให้ ${userName} เรียบร้อย` });
            } else {
                toast({ variant: 'destructive', title: 'ส่งไม่สำเร็จ', description: res.error });
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'ผิดพลาด', description: err.message });
        } finally {
            setIsSendingToLine(false);
        }
    };

    const handleGenerateTTS = async () => {
        if (!report?.reportId) {
            toast({ variant: 'destructive', title: 'ต้องบันทึกรายงานก่อน' });
            return;
        }

        setIsTTSLoading(true);
        setTtsError(null);

        try {
            const existingAudio = await getTTSAudioUrl(report.reportId);
            if (existingAudio.status === 'ready' && existingAudio.audioUrl) {
                setTtsAudioUrl(existingAudio.audioUrl);
                toast({ title: 'เสียงพูดพร้อม', description: 'โหลดเสียงที่บันทึกไว้' });
                return;
            }

            const result = await generateHealthAnalyticsTTS(report.reportId);
            if (result.success && result.audioUrl) {
                setTtsAudioUrl(result.audioUrl);
                toast({ title: '🔊 สร้างเสียงพูดสำเร็จ' });
            } else {
                setTtsError(result.error || 'ไม่สามารถสร้างเสียงพูดได้');
                toast({ variant: 'destructive', title: 'สร้างเสียงพูดไม่สำเร็จ', description: result.error });
            }
        } catch (err: any) {
            const errorMsg = err.message || 'เกิดข้อผิดพลาด';
            setTtsError(errorMsg);
            toast({ variant: 'destructive', title: 'ผิดพลาด', description: errorMsg });
        } finally {
            setIsTTSLoading(false);
        }
    };

    const handleRegenerateTTS = async () => {
        if (!report?.reportId) {
            toast({ variant: 'destructive', title: 'ต้องบันทึกรายงานก่อน' });
            return;
        }
        if (!confirm('ต้องการสร้างเสียงใหม่หรือไม่? (ใช้การตั้งค่า ElevenLabs ปัจจุบัน)')) return;
        setIsRegenTTS(true);
        setTtsError(null);
        try {
            const result = await regenerateHealthAnalyticsTTS(report.reportId);
            if (result.success && result.audioUrl) {
                // Bust browser cache by appending a timestamp
                setTtsAudioUrl(`${result.audioUrl}?t=${Date.now()}`);
                toast({ title: '🔁 สร้างเสียงใหม่สำเร็จ' });
            } else {
                setTtsError(result.error || 'สร้างเสียงใหม่ไม่สำเร็จ');
                toast({ variant: 'destructive', title: 'รีเจนไม่สำเร็จ', description: result.error });
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'ผิดพลาด', description: err.message });
        } finally {
            setIsRegenTTS(false);
        }
    };

    const handleSendAudioToLine = async () => {
        if (!report?.reportId) {
            toast({ variant: 'destructive', title: 'ต้องบันทึกรายงานก่อน' });
            return;
        }
        if (!ttsAudioUrl) {
            toast({ variant: 'destructive', title: 'ยังไม่มีเสียง', description: 'กรุณาสร้างเสียงก่อน' });
            return;
        }
        if (!confirm(`ต้องการส่งเสียงรายงานสุขภาพให้ ${userName} ทาง LINE หรือไม่?`)) return;
        setIsSendingAudioLine(true);
        try {
            const res = await sendTTSAudioToLine({
                reportId: report.reportId,
                socialUserId,
                includeReportLink: true,
            });
            if (res.success) {
                toast({ title: '📤 ส่งเสียงเข้า LINE สำเร็จ', description: `ส่งให้ ${userName} เรียบร้อย` });
            } else {
                toast({ variant: 'destructive', title: 'ส่งไม่สำเร็จ', description: res.error });
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'ผิดพลาด', description: err.message });
        } finally {
            setIsSendingAudioLine(false);
        }
    };

    const handleCopyAudioLink = async (): Promise<string> => {
        if (!report?.reportId) return ttsAudioUrl || '';
        const res = await getTTSShareInfo(report.reportId);
        // Prefer the public report URL (richer experience) but fall back to direct audio URL.
        return res.reportUrl || res.audioUrl || ttsAudioUrl || '';
    };

    const toggleCategory = (cat: string) => {
        setSelectedCategories(prev =>
            prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
        );
    };

    const handleAnalyze = async () => {
        if (selectedCategories.length === 0) {
            toast({ variant: 'destructive', title: 'กรุณาเลือกอย่างน้อย 1 หมวด' });
            return;
        }
        if (rangeMode === 'custom') {
            if (!customFrom || !customTo) {
                toast({ variant: 'destructive', title: 'กรุณาเลือกวันที่ครบ' });
                return;
            }
            if (new Date(customFrom) > new Date(customTo)) {
                toast({ variant: 'destructive', title: 'วันเริ่มต้องน้อยกว่าวันสิ้นสุด' });
                return;
            }
        }
        setIsAnalyzing(true);
        try {
            const payload: any = {
                socialUserId,
                userName,
                contactId,
                categories: selectedCategories,
                compareMode,
            };
            if (rangeMode === 'custom') {
                payload.customFrom = new Date(customFrom + 'T00:00:00').toISOString();
                payload.customTo = new Date(customTo + 'T23:59:59').toISOString();
            } else {
                payload.daysBack = daysBack;
            }
            const result = await runHealthAnalytics(payload);
            setReport(result);
            if (result.metrics.length > 0) {
                setActiveChartTab(result.metrics[0].field);
            }
            toast({ title: 'วิเคราะห์สำเร็จ', description: `พบข้อมูล ${result.metrics.length} ตัวชี้วัด • บันทึกแล้ว` });
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'วิเคราะห์ไม่สำเร็จ', description: err.message });
        } finally {
            setIsAnalyzing(false);
        }
    };

    const handleExportCSV = () => {
        if (!report) return;
        const headers = ['Metric', 'Latest', 'Average', 'Compare Avg', 'Δ %', 'Status'];
        const rows = report.metrics.map(m => [
            `"${m.label}"`,
            `"${m.primaryLatest ?? '-'} ${m.unit ?? ''}"`,
            `"${m.primaryAvg?.toFixed(2) ?? '-'} ${m.unit ?? ''}"`,
            `"${m.compareAvg?.toFixed(2) ?? '-'}"`,
            `"${m.deltaPercent !== null ? (m.deltaPercent > 0 ? '+' : '') + m.deltaPercent.toFixed(1) + '%' : '-'}"`,
            `"${m.isImprovement === null ? '-' : m.isImprovement ? 'ดีขึ้น' : 'แย่ลง'}"`,
        ].join(','));

        const BOM = '\uFEFF';
        const csv = BOM + headers.join(',') + '\n' + rows.join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `HealthAnalytics_${userName}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({ title: 'Export Successful' });
    };

    const handleReset = () => {
        setReport(null);
        setActiveChartTab('');
    };

    // Prepare chart data for active metric, with trendline (linear regression)
    const rawChartData = report?.timeSeries.map(p => ({
        name: p.bucket,
        value: p.values[activeChartTab] ?? null,
    })).filter(d => d.value !== null) || [];

    // Compute trendline (least squares) over rawChartData
    const chartData = (() => {
        if (rawChartData.length < 2) return rawChartData.map(d => ({ ...d, trend: d.value }));
        const n = rawChartData.length;
        const xs = rawChartData.map((_, i) => i);
        const ys = rawChartData.map(d => d.value as number);
        const sumX = xs.reduce((a, b) => a + b, 0);
        const sumY = ys.reduce((a, b) => a + b, 0);
        const sumXY = xs.reduce((acc, x, i) => acc + x * ys[i], 0);
        const sumXX = xs.reduce((acc, x) => acc + x * x, 0);
        const denom = n * sumXX - sumX * sumX;
        const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
        const intercept = (sumY - slope * sumX) / n;
        return rawChartData.map((d, i) => ({
            ...d,
            trend: parseFloat((slope * i + intercept).toFixed(3)),
        }));
    })();

    // Active metric info for chart subtitle
    const activeMetric = report?.metrics.find(m => m.field === activeChartTab);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-[98vw] w-[1500px] h-[92vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 font-body">
                <DialogHeader className="p-6 pb-4 bg-white border-b border-slate-100 flex flex-row items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
                            <BrainCircuit size={20} />
                        </div>
                        <div>
                            <DialogTitle className="text-lg font-black text-slate-900">AI Health Analytics</DialogTitle>
                            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider mt-0.5">วิเคราะห์ข้อมูลสุขภาพของ {userName}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => { setShowHistory(!showHistory); setReport(null); }}
                            className="rounded-xl text-xs font-bold"
                        >
                            <History size={12} className="mr-1.5" /> {showHistory ? 'ปิดประวัติ' : 'รายงานเก่า'}
                        </Button>
                        {report && (
                            <Button variant="outline" size="sm" onClick={handleReset} className="rounded-xl text-xs font-bold">
                                <Wand2 size={12} className="mr-1.5" /> วิเคราะห์ใหม่
                            </Button>
                        )}
                    </div>
                </DialogHeader>

                <div className="flex-1 flex overflow-hidden">
                    {/* Sidebar */}
                    {!report && !showHistory && (
                        <aside className="w-[320px] border-r border-slate-100 bg-slate-50/50 p-6 overflow-y-auto">
                            {/* STEP 1 */}
                            <section className="mb-6">
                                <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2">
                                    <span className="bg-slate-200 w-5 h-5 rounded flex items-center justify-center text-slate-700 text-[10px]">1</span> เลือกหมวด
                                </h3>
                                <div className="space-y-2">
                                    {CATEGORIES.map(cat => {
                                        const Icon = cat.icon;
                                        const selected = selectedCategories.includes(cat.id);
                                        return (
                                            <label key={cat.id} className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all ${selected ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                                                <input type="checkbox" checked={selected} onChange={() => toggleCategory(cat.id)} className="w-4 h-4 text-blue-600 rounded" />
                                                <Icon size={14} className={selected ? 'text-blue-600' : 'text-slate-400'} />
                                                <span className={`text-xs font-bold ${selected ? 'text-slate-900' : 'text-slate-600'}`}>{cat.label}</span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </section>

                            {/* STEP 2 */}
                            <section className="mb-6">
                                <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2">
                                    <span className="bg-slate-200 w-5 h-5 rounded flex items-center justify-center text-slate-700 text-[10px]">2</span> ช่วงเวลา
                                </h3>
                                <div className="grid grid-cols-2 gap-2 mb-3">
                                    <button
                                        onClick={() => setRangeMode('preset')}
                                        className={`text-[11px] font-bold py-2 rounded-lg transition-all ${rangeMode === 'preset' ? 'bg-blue-600 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                                    >
                                        ⚡ Preset
                                    </button>
                                    <button
                                        onClick={() => setRangeMode('custom')}
                                        className={`text-[11px] font-bold py-2 rounded-lg transition-all flex items-center justify-center gap-1 ${rangeMode === 'custom' ? 'bg-blue-600 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                                    >
                                        <CalendarIcon size={12} /> เลือกเอง
                                    </button>
                                </div>
                                {rangeMode === 'preset' ? (
                                    <select
                                        value={daysBack}
                                        onChange={e => setDaysBack(Number(e.target.value))}
                                        className="w-full text-xs font-bold bg-white border border-slate-200 rounded-xl p-3 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                                    >
                                        {DAYS_OPTIONS.map(opt => (
                                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                                        ))}
                                    </select>
                                ) : (
                                    <div className="space-y-2">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 block mb-1">จาก:</label>
                                            <input
                                                type="date"
                                                value={customFrom}
                                                onChange={e => setCustomFrom(e.target.value)}
                                                className="w-full text-xs font-bold bg-white border border-slate-200 rounded-xl p-2.5 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 block mb-1">ถึง:</label>
                                            <input
                                                type="date"
                                                value={customTo}
                                                onChange={e => setCustomTo(e.target.value)}
                                                className="w-full text-xs font-bold bg-white border border-slate-200 rounded-xl p-2.5 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                                            />
                                        </div>
                                    </div>
                                )}
                            </section>

                            {/* STEP 3 */}
                            <section className="mb-8">
                                <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2">
                                    <span className="bg-slate-200 w-5 h-5 rounded flex items-center justify-center text-slate-700 text-[10px]">3</span> เปรียบเทียบ
                                </h3>
                                <div className="space-y-2">
                                    <label className="flex items-center gap-2 cursor-pointer text-xs">
                                        <input type="radio" name="compare" checked={compareMode === 'none'} onChange={() => setCompareMode('none')} className="text-blue-600" />
                                        <span className={compareMode === 'none' ? 'text-slate-900 font-bold' : 'text-slate-600'}>ไม่เปรียบเทียบ</span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer text-xs">
                                        <input type="radio" name="compare" checked={compareMode === 'previous_period'} onChange={() => setCompareMode('previous_period')} className="text-blue-600" />
                                        <span className={compareMode === 'previous_period' ? 'text-slate-900 font-bold' : 'text-slate-600'}>เทียบกับช่วงก่อนหน้า</span>
                                    </label>
                                </div>
                            </section>

                            <Button
                                onClick={handleAnalyze}
                                disabled={isAnalyzing}
                                className="w-full bg-slate-900 hover:bg-black text-white h-12 rounded-xl font-bold shadow-lg gap-2"
                            >
                                {isAnalyzing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} className="text-blue-300" />}
                                <span className="text-xs uppercase tracking-widest">{isAnalyzing ? 'กำลังวิเคราะห์...' : 'เริ่มวิเคราะห์'}</span>
                            </Button>
                        </aside>
                    )}

                    {/* Main */}
                    <main className="flex-1 overflow-y-auto bg-slate-50/30 p-6 lg:p-8">
                        {!report && !isAnalyzing && !showHistory && (
                            <div className="h-full flex flex-col items-center justify-center text-center">
                                <div className="w-24 h-24 bg-white rounded-full shadow-md flex items-center justify-center mb-4 text-blue-500 border border-slate-100">
                                    <PieChart size={48} />
                                </div>
                                <h2 className="text-2xl font-black text-slate-900 mb-2">พร้อมสำหรับการวิเคราะห์</h2>
                                <p className="text-sm text-slate-500 max-w-md">เลือกหมวด ช่วงเวลา และโหมดเปรียบเทียบจากด้านซ้าย<br />จากนั้นกด "เริ่มวิเคราะห์" เพื่อให้ AI สร้างรายงานเชิงลึก</p>
                            </div>
                        )}

                        {isAnalyzing && (
                            <div className="h-full flex flex-col items-center justify-center text-center">
                                <Loader2 size={48} className="text-blue-600 animate-spin mb-6" />
                                <h2 className="text-xl font-black text-slate-900 mb-2">AI กำลังประมวลผล...</h2>
                                <p className="text-sm text-slate-500 animate-pulse">รวบรวมข้อมูล → คำนวณตัวชี้วัด → Gemini วิเคราะห์</p>
                            </div>
                        )}

                        {report && !isAnalyzing && (
                            <div className="max-w-6xl mx-auto space-y-6">
                                {/* Header */}
                                <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                                    <div>
                                        <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold mb-2">
                                            <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded uppercase tracking-wider font-black">AI Generated</span>
                                            <span>{format(new Date(report.generatedAt), 'dd MMM yyyy, HH:mm')}</span>
                                        </div>
                                        <h1 className="text-2xl font-black text-slate-900 leading-tight">ผลการวิเคราะห์ — {report.primaryRangeLabel}</h1>
                                        {report.compareRangeLabel && (
                                            <p className="text-xs text-slate-500 mt-1">เทียบกับ {report.compareRangeLabel}</p>
                                        )}
                                    </div>
                                    <div className="flex gap-2 flex-wrap">
                                        <Button variant="outline" size="sm" onClick={handleExportCSV} className="rounded-xl text-xs font-bold gap-2">
                                            <Download size={14} className="text-emerald-600" /> Export CSV
                                        </Button>
                                        {report.reportId && (
                                            <>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleCopyLink}
                                                    title="คัดลิงก์รายงานสำหรับแชร์"
                                                    className="rounded-xl text-xs font-bold gap-2 border-blue-200 hover:bg-blue-50"
                                                >
                                                    <Copy size={14} className="text-blue-600" /> คัดลิงก์
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleOpenLink}
                                                    title="เปิดหน้ารายงานสำหรับลูกค้าในแท็บใหม่"
                                                    className="rounded-xl text-xs font-bold gap-2 border-purple-200 hover:bg-purple-50"
                                                >
                                                    <ExternalLink size={14} className="text-purple-600" /> เปิดลิงก์
                                                </Button>
                                            </>
                                        )}
                                        <Button
                                            size="sm"
                                            onClick={handleSendToLine}
                                            disabled={isSendingToLine}
                                            title={report.reportId ? 'ส่งรายงานนี้ไป LINE พร้อมลิงก์สำหรับดูบนมือถือ' : 'รายงานนี้ยังไม่ได้บันทึก — กรุณาวิเคราะห์ใหม่'}
                                            className="rounded-xl text-xs font-bold gap-2 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white border-none shadow-md"
                                        >
                                            {isSendingToLine ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                            ส่งให้ LINE ลูกค้า
                                        </Button>
                                    </div>
                                </header>

                                {/* Top KPI Row */}
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                    {/* Health Score */}
                                    <div className="lg:col-span-3 bg-gradient-to-br from-white to-slate-50 border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col items-center justify-center text-center">
                                        <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">Health Score</h3>
                                        <div className="flex items-baseline justify-center gap-2">
                                            <span className="text-5xl font-black text-slate-800">{report.aiAnalysis.healthScore}</span>
                                            <span className="text-lg font-medium text-slate-400">/100</span>
                                        </div>
                                        {report.aiAnalysis.healthScoreDelta !== 0 && (
                                            <div className={`mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${report.aiAnalysis.healthScoreDelta > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                                                {report.aiAnalysis.healthScoreDelta > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                                                {report.aiAnalysis.healthScoreDelta > 0 ? 'ดีขึ้น' : 'แย่ลง'} {report.aiAnalysis.healthScoreDelta > 0 ? '+' : ''}{report.aiAnalysis.healthScoreDelta}
                                            </div>
                                        )}
                                    </div>

                                    {/* Executive Summary */}
                                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm relative overflow-hidden">
                                        <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
                                        <h3 className="text-xs font-bold text-slate-800 mb-3 flex items-center gap-2">
                                            <BrainCircuit size={16} className="text-blue-500" /> Executive Summary
                                        </h3>
                                        <p className="text-sm text-slate-600 leading-relaxed">{report.aiAnalysis.executiveSummary}</p>
                                    </div>

                                    {/* Audio Player */}
                                    <div className="lg:col-span-4 bg-white border border-amber-100 rounded-2xl p-4 shadow-sm">
                                        <div className="flex items-center justify-between mb-3">
                                            <h3 className="text-xs font-bold text-amber-700 flex items-center gap-2">
                                                <Volume2 size={16} /> เสียงพูด
                                            </h3>
                                            <Button
                                                size="sm"
                                                variant={ttsAudioUrl ? 'default' : 'outline'}
                                                onClick={handleGenerateTTS}
                                                disabled={isTTSLoading}
                                                className="text-xs font-bold h-7"
                                            >
                                                {isTTSLoading ? (
                                                    <>
                                                        <Loader2 size={12} className="mr-1 animate-spin" /> สร้างเสียง...
                                                    </>
                                                ) : ttsAudioUrl ? (
                                                    <>
                                                        <Volume2 size={12} className="mr-1" /> เล่น
                                                    </>
                                                ) : (
                                                    <>
                                                        <Sparkles size={12} className="mr-1" /> สร้างเสียง
                                                    </>
                                                )}
                                            </Button>
                                        </div>
                                        {ttsAudioUrl && !isTTSLoading && !ttsError && (
                                            <AudioPlayer
                                                audioUrl={ttsAudioUrl}
                                                onRetry={handleGenerateTTS}
                                                onRegenerate={handleRegenerateTTS}
                                                onSendToLine={handleSendAudioToLine}
                                                onCopyLink={handleCopyAudioLink}
                                                isSendingToLine={isSendingAudioLine}
                                                isRegenerating={isRegenTTS}
                                                downloadName={`health-report-${report.reportId}.mp3`}
                                            />
                                        )}
                                        {isTTSLoading && (
                                            <AudioPlayer isLoading={true} audioUrl="" />
                                        )}
                                        {ttsError && (
                                            <AudioPlayer audioUrl="" error={ttsError} onRetry={handleGenerateTTS} />
                                        )}
                                        {!ttsAudioUrl && !isTTSLoading && !ttsError && (
                                            <p className="text-xs text-slate-500 italic">คลิกสร้างเสียงเพื่อฟังการวิเคราะห์สุขภาพ</p>
                                        )}
                                    </div>

                                    {/* Red Flags */}
                                    <div className="lg:col-span-4 bg-white border border-rose-100 rounded-2xl p-6 shadow-sm">
                                        <h3 className="text-xs font-bold text-rose-600 mb-3 flex items-center gap-2">
                                            <AlertTriangle size={16} /> สัญญาณเตือน ({report.redFlags.length})
                                        </h3>
                                        {report.redFlags.length === 0 ? (
                                            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 flex gap-2 items-center">
                                                <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                                                <p className="text-xs text-emerald-700 font-bold">ไม่พบสัญญาณเตือน</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-2 max-h-[140px] overflow-y-auto">
                                                {report.redFlags.slice(0, 4).map((f, i) => (
                                                    <div key={i} className={`${f.severity === 'critical' ? 'bg-rose-50 border-rose-100' : 'bg-amber-50 border-amber-100'} border rounded-xl p-2.5 flex gap-2 items-start`}>
                                                        <AlertTriangle size={12} className={`${f.severity === 'critical' ? 'text-rose-500' : 'text-amber-500'} mt-0.5 shrink-0`} />
                                                        <p className={`text-[11px] font-medium ${f.severity === 'critical' ? 'text-rose-700' : 'text-amber-700'}`}>{f.message}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Data Availability */}
                                <div className="grid grid-cols-4 gap-3">
                                    {Object.entries(report.dataAvailability).map(([key, count]) => {
                                        const cat = CATEGORIES.find(c => c.id === key);
                                        const Icon = cat?.icon || Activity;
                                        return (
                                            <div key={key} className="bg-white border border-slate-100 rounded-xl p-3 flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-500">
                                                    <Icon size={14} />
                                                </div>
                                                <div>
                                                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{cat?.label.split(' ')[0]}</p>
                                                    <p className="text-sm font-black text-slate-900">{count} records</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Comparison Table */}
                                {report.metrics.length > 0 && (
                                    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                                            <h3 className="text-sm font-black text-slate-800">📋 ตารางตัวชี้วัด ({report.metrics.length} รายการ)</h3>
                                            <div className="text-[10px] text-slate-400 font-medium flex items-center gap-2 flex-wrap">
                                                <span>📊 Smoothing + Linear Regression + Outlier Filtering</span>
                                            </div>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-xs min-w-[860px]">
                                                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                                                    <tr>
                                                        <th className="px-4 py-3 font-bold text-left">ตัวชี้วัด</th>
                                                        <th className="px-4 py-3 font-bold text-center">n</th>
                                                        <th className="px-4 py-3 font-bold text-right">
                                                            Baseline
                                                            <div className="text-[9px] font-medium text-slate-400">(ค่าเฉลี่ยช่วงต้น)</div>
                                                        </th>
                                                        <th className="px-4 py-3 font-bold text-right">
                                                            Latest
                                                            <div className="text-[9px] font-medium text-slate-400">(ค่าเฉลี่ยช่วงท้าย)</div>
                                                        </th>
                                                        <th className="px-4 py-3 font-bold text-right">
                                                            แนวโน้ม
                                                            <div className="text-[9px] font-medium text-slate-400">(Linear Regression /สัปดาห์)</div>
                                                        </th>
                                                        <th className="px-4 py-3 font-bold text-right">Δ %</th>
                                                        <th className="px-4 py-3 font-bold text-center">สถานะ</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {report.metrics.map((m, i) => {
                                                        const displayBaseline = m.baselineSmoothed ?? m.compareAvg;
                                                        const displayLatest = m.latestSmoothed ?? m.primaryLatest;
                                                        const baselineLabel = m.method === 'smoothed' && m.baselineGroupSize
                                                            ? `(${m.baselineGroupSize} ครั้ง)`
                                                            : (m.method === 'pair' ? '(ครั้งแรก)' : '');
                                                        const latestLabel = m.method === 'smoothed' && m.latestGroupSize
                                                            ? `(${m.latestGroupSize} ครั้งล่าสุด)`
                                                            : (m.method === 'pair' ? '(ครั้งสุดท้าย)' : '(ครั้งเดียว)');
                                                        return (
                                                            <tr key={i} className="hover:bg-slate-50/50">
                                                                <td className="px-4 py-3 font-bold text-slate-800">
                                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                                        {m.label}
                                                                        {m.isVolatile && (
                                                                            <span className="inline-flex items-center gap-0.5 bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded text-[9px] font-bold" title="ค่าผันผวนสูง (CV>15%)">
                                                                                ⚠ ผันผวน
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                                <td className="px-4 py-3 text-center text-slate-500 font-mono">{m.count ?? 1}</td>
                                                                <td className="px-4 py-3 text-right text-slate-600">
                                                                    <div className="font-bold">{displayBaseline !== null && displayBaseline !== undefined ? `${displayBaseline.toFixed(2)} ${m.unit ?? ''}` : '-'}</div>
                                                                    {baselineLabel && <div className="text-[9px] text-slate-400 font-medium">{baselineLabel}</div>}
                                                                </td>
                                                                <td className="px-4 py-3 text-right text-slate-900">
                                                                    <div className="font-black">{displayLatest !== null && displayLatest !== undefined ? `${typeof displayLatest === 'number' ? displayLatest.toFixed(2) : displayLatest} ${m.unit ?? ''}` : '-'}</div>
                                                                    <div className="text-[9px] text-slate-400 font-medium">{latestLabel}</div>
                                                                </td>
                                                                <td className="px-4 py-3 text-right">
                                                                    {m.weeklySlope !== null && m.weeklySlope !== undefined ? (
                                                                        <span className={`font-bold ${m.weeklySlope > 0 ? 'text-blue-600' : m.weeklySlope < 0 ? 'text-purple-600' : 'text-slate-400'}`}>
                                                                            {m.weeklySlope > 0 ? '+' : ''}{m.weeklySlope.toFixed(3)}
                                                                            <span className="text-[9px] text-slate-400 ml-0.5">{m.unit ?? ''}/wk</span>
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-[10px] text-slate-300">ข้อมูลไม่พอ</span>
                                                                    )}
                                                                </td>
                                                                <td className={`px-4 py-3 text-right font-black ${m.isImprovement === null ? 'text-slate-400' : m.isImprovement ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                                    {m.deltaPercent !== null ? `${m.deltaPercent > 0 ? '+' : ''}${m.deltaPercent.toFixed(1)}%` : '-'}
                                                                </td>
                                                                <td className="px-4 py-3 text-center">
                                                                    {m.isImprovement === null ? (
                                                                        <span className="text-[10px] text-slate-300">-</span>
                                                                    ) : m.isImprovement ? (
                                                                        <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-600 px-2 py-0.5 rounded-md text-[10px] font-bold"><CheckCircle2 size={10} /> ดีขึ้น</span>
                                                                    ) : (
                                                                        <span className="inline-flex items-center gap-1 bg-rose-50 text-rose-600 px-2 py-0.5 rounded-md text-[10px] font-bold"><XCircle size={10} /> แย่ลง</span>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* Charts + AI Insights */}
                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                    {/* Chart */}
                                    {report.metrics.length > 0 && report.timeSeries.length > 0 && (
                                        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                                            <div className="flex justify-between items-start mb-4 gap-3">
                                                <div>
                                                    <h3 className="text-sm font-black text-slate-800">📈 แนวโน้ม (Trend + Linear Regression)</h3>
                                                    {activeMetric && activeMetric.weeklySlope !== null && activeMetric.weeklySlope !== undefined && (
                                                        <p className="text-[10px] text-slate-500 mt-1">
                                                            ความชัน: <span className={`font-bold ${activeMetric.weeklySlope > 0 ? 'text-blue-600' : 'text-purple-600'}`}>
                                                                {activeMetric.weeklySlope > 0 ? '+' : ''}{activeMetric.weeklySlope.toFixed(3)} {activeMetric.unit ?? ''}/สัปดาห์
                                                            </span>
                                                            {activeMetric.isVolatile && <span className="ml-2 text-amber-600 font-bold">⚠ ผันผวน</span>}
                                                        </p>
                                                    )}
                                                </div>
                                                <select
                                                    value={activeChartTab}
                                                    onChange={e => setActiveChartTab(e.target.value)}
                                                    className="text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg p-2 outline-none"
                                                >
                                                    {report.metrics.map(m => (
                                                        <option key={m.field} value={m.field}>{m.label}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="h-[280px]">
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <LineChart data={chartData}>
                                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                                        <XAxis dataKey="name" stroke="#94a3b8" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} />
                                                        <YAxis stroke="#94a3b8" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} domain={['auto', 'auto']} />
                                                        <RechartsTooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', fontSize: '12px' }} />
                                                        <Legend wrapperStyle={{ paddingTop: '12px', fontSize: '11px' }} />
                                                        <Line type="monotone" dataKey="value" name={report.metrics.find(m => m.field === activeChartTab)?.label || activeChartTab} stroke="#2563eb" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} />
                                                        <Line type="linear" dataKey="trend" name="แนวโน้ม (Linear Regression)" stroke="#a855f7" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} />
                                                    </LineChart>
                                                </ResponsiveContainer>
                                            </div>
                                        </div>
                                    )}

                                    {/* AI Insights */}
                                    <div className="bg-slate-900 rounded-2xl p-6 shadow-lg text-white relative overflow-hidden">
                                        <BrainCircuit className="absolute -right-8 -top-8 text-blue-500 opacity-10 w-40 h-40" />
                                        <h3 className="text-sm font-black text-white mb-5 flex items-center gap-2 relative z-10">
                                            <Lightbulb className="text-blue-400" size={16} /> AI Insights & Action Plan
                                        </h3>
                                        <div className="space-y-5 relative z-10">
                                            {report.aiAnalysis.insights.length > 0 && (
                                                <div>
                                                    <h4 className="text-[9px] font-bold tracking-widest text-slate-400 uppercase mb-2">ข้อสังเกตเชิงลึก</h4>
                                                    <ul className="space-y-2.5">
                                                        {report.aiAnalysis.insights.map((ins: any, i) => {
                                                            const text = typeof ins === 'string' ? ins : ins.text;
                                                            const ref = typeof ins === 'string' ? undefined : ins.reference;
                                                            return (
                                                                <li key={i} className="text-xs text-slate-300 flex gap-2 items-start">
                                                                    <span className="text-blue-400 mt-0.5">•</span>
                                                                    <div className="flex-1">
                                                                        <span>{text}</span>
                                                                        {ref && (
                                                                            <div className="mt-1 inline-flex items-center gap-1 bg-blue-500/15 border border-blue-400/30 text-blue-200 px-2 py-0.5 rounded text-[9px] font-bold">
                                                                                <BookOpen size={9} /> {ref}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                </div>
                                            )}
                                            {report.aiAnalysis.recommendations.length > 0 && (
                                                <div>
                                                    <h4 className="text-[9px] font-bold tracking-widest text-slate-400 uppercase mb-2">คำแนะนำ (Action Plan)</h4>
                                                    <div className="space-y-2">
                                                        {report.aiAnalysis.recommendations.map((rec, i) => (
                                                            <div key={i} className="bg-white/10 rounded-xl p-3 border border-white/5">
                                                                <div className="flex gap-3 items-center">
                                                                    <span className={`text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shrink-0 text-white ${rec.priority === 'high' ? 'bg-rose-500' : rec.priority === 'medium' ? 'bg-amber-500' : 'bg-emerald-500'}`}>
                                                                        {rec.priority === 'high' ? 'High' : rec.priority === 'medium' ? 'Med' : 'Low'}
                                                                    </span>
                                                                    <div className="text-xs leading-tight flex-1">
                                                                        <span className="font-bold text-white block mb-0.5">{rec.area}</span>
                                                                        <span className="text-slate-300 text-[11px]">{rec.action}</span>
                                                                    </div>
                                                                </div>
                                                                {rec.reference && (
                                                                    <div className="mt-2 ml-12 inline-flex items-center gap-1 bg-blue-500/15 border border-blue-400/30 text-blue-200 px-2 py-0.5 rounded text-[9px] font-bold">
                                                                        <BookOpen size={9} /> {rec.reference}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {report.aiAnalysis.insights.length === 0 && report.aiAnalysis.recommendations.length === 0 && (
                                                <p className="text-xs text-slate-400 italic">AI ไม่สามารถสร้าง insights ในขณะนี้ (ข้อมูลอาจไม่เพียงพอ)</p>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Muscle Building Analysis */}
                                {report.aiAnalysis.muscleAnalysis && (
                                    <div className="bg-gradient-to-br from-orange-50 via-amber-50 to-rose-50 border-2 border-orange-200 rounded-2xl p-6 shadow-sm">
                                        <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
                                            <div className="flex items-center gap-3">
                                                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-orange-500 to-rose-500 flex items-center justify-center text-white shadow-md">
                                                    <Dumbbell size={22} />
                                                </div>
                                                <div>
                                                    <h3 className="text-sm font-black text-slate-800">💪 Muscle Building Analysis</h3>
                                                    <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mt-0.5">วิเคราะห์การสร้างกล้ามเนื้อ — เฉพาะเจาะจง + อ้างอิงวิทยาศาสตร์</p>
                                                </div>
                                            </div>
                                            <span className="text-[10px] font-bold text-orange-700 bg-orange-100 px-2.5 py-1 rounded-md uppercase tracking-widest">ACSM / ISSN / Schoenfeld</span>
                                        </div>

                                        {/* Current Status */}
                                        <div className="bg-white/70 backdrop-blur rounded-xl p-4 mb-4 border border-orange-100">
                                            <h4 className="text-[10px] font-black tracking-widest text-orange-700 uppercase mb-2 flex items-center gap-1.5">
                                                <Target size={11} /> สถานะกล้ามเนื้อปัจจุบัน
                                            </h4>
                                            <p className="text-sm text-slate-700 leading-relaxed">{report.aiAnalysis.muscleAnalysis.currentStatus}</p>
                                        </div>

                                        {/* Strengths + Weaknesses */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                                            {report.aiAnalysis.muscleAnalysis.strengths.length > 0 && (
                                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                                                    <h4 className="text-[10px] font-black tracking-widest text-emerald-700 uppercase mb-2 flex items-center gap-1.5">
                                                        <CheckCircle2 size={11} /> ค่าที่ดี ({report.aiAnalysis.muscleAnalysis.strengths.length})
                                                    </h4>
                                                    <ul className="space-y-1.5">
                                                        {report.aiAnalysis.muscleAnalysis.strengths.map((s, i) => (
                                                            <li key={i} className="text-xs text-emerald-900 leading-relaxed flex gap-2">
                                                                <span className="text-emerald-500 font-black flex-shrink-0">✓</span>
                                                                <span>{s}</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                            {report.aiAnalysis.muscleAnalysis.weaknesses.length > 0 && (
                                                <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
                                                    <h4 className="text-[10px] font-black tracking-widest text-rose-700 uppercase mb-2 flex items-center gap-1.5">
                                                        <AlertTriangle size={11} /> ต้องปรับปรุง ({report.aiAnalysis.muscleAnalysis.weaknesses.length})
                                                    </h4>
                                                    <ul className="space-y-1.5">
                                                        {report.aiAnalysis.muscleAnalysis.weaknesses.map((w, i) => (
                                                            <li key={i} className="text-xs text-rose-900 leading-relaxed flex gap-2">
                                                                <span className="text-rose-500 font-black flex-shrink-0">!</span>
                                                                <span>{w}</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                        </div>

                                        {/* Muscle Growth Plan: Training / Nutrition / Recovery */}
                                        <div className="space-y-3 mb-4">
                                            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                                <TrendingUp size={13} className="text-orange-600" /> แผนสร้างกล้ามเนื้อ (Muscle Growth Plan)
                                            </h4>
                                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                                {/* Training */}
                                                <div className="bg-white border border-blue-200 rounded-xl p-4">
                                                    <h5 className="text-[11px] font-black text-blue-700 mb-2.5 flex items-center gap-1.5">
                                                        <Dumbbell size={12} /> เทรนนิ่ง
                                                    </h5>
                                                    <ul className="space-y-2.5">
                                                        {report.aiAnalysis.muscleAnalysis.muscleGrowthPlan.training.map((t, i) => (
                                                            <li key={i} className="text-[11px] text-slate-700 leading-relaxed">
                                                                <p>{t.action}</p>
                                                                {t.reference && (
                                                                    <p className="mt-1 text-[9px] text-blue-600 font-bold italic">📚 {t.reference}</p>
                                                                )}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                                {/* Nutrition */}
                                                <div className="bg-white border border-green-200 rounded-xl p-4">
                                                    <h5 className="text-[11px] font-black text-green-700 mb-2.5 flex items-center gap-1.5">
                                                        <Apple size={12} /> โภชนาการ
                                                    </h5>
                                                    <ul className="space-y-2.5">
                                                        {report.aiAnalysis.muscleAnalysis.muscleGrowthPlan.nutrition.map((n, i) => (
                                                            <li key={i} className="text-[11px] text-slate-700 leading-relaxed">
                                                                <p>{n.action}</p>
                                                                {n.reference && (
                                                                    <p className="mt-1 text-[9px] text-green-600 font-bold italic">📚 {n.reference}</p>
                                                                )}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                                {/* Recovery */}
                                                <div className="bg-white border border-purple-200 rounded-xl p-4">
                                                    <h5 className="text-[11px] font-black text-purple-700 mb-2.5 flex items-center gap-1.5">
                                                        <Bed size={12} /> พักฟื้น
                                                    </h5>
                                                    <ul className="space-y-2.5">
                                                        {report.aiAnalysis.muscleAnalysis.muscleGrowthPlan.recovery.map((r, i) => (
                                                            <li key={i} className="text-[11px] text-slate-700 leading-relaxed">
                                                                <p>{r.action}</p>
                                                                {r.reference && (
                                                                    <p className="mt-1 text-[9px] text-purple-600 font-bold italic">📚 {r.reference}</p>
                                                                )}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            </div>
                                        </div>

                                        {/* EMS (Electrical Muscle Stimulation) Recommendation */}
                                        {report.aiAnalysis.muscleAnalysis.emsRecommendation && (() => {
                                            const ems = report.aiAnalysis.muscleAnalysis.emsRecommendation!;
                                            const priorityColors: Record<string, string> = {
                                                high: 'from-yellow-400 via-orange-500 to-red-500',
                                                medium: 'from-orange-400 via-amber-500 to-yellow-500',
                                                low: 'from-slate-400 via-slate-500 to-slate-600',
                                                optional: 'from-slate-300 via-slate-400 to-slate-500',
                                            };
                                            const priorityLabel: Record<string, string> = {
                                                high: '🔥 แนะนำอย่างยิ่ง',
                                                medium: '⚡ แนะนำเสริม',
                                                low: 'ตัวเลือก',
                                                optional: 'ไม่จำเป็น',
                                            };
                                            return (
                                                <div className="relative mb-4 rounded-2xl overflow-hidden shadow-md">
                                                    {/* Header with gradient based on priority */}
                                                    <div className={`bg-gradient-to-r ${priorityColors[ems.priority] || priorityColors.low} p-4 text-white relative overflow-hidden`}>
                                                        <Zap className="absolute -right-4 -top-4 opacity-20 w-24 h-24" />
                                                        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-10 h-10 rounded-lg bg-white/20 backdrop-blur flex items-center justify-center">
                                                                    <Zap size={22} className="text-white" />
                                                                </div>
                                                                <div>
                                                                    <h4 className="text-sm font-black text-white">⚡ EMS Technology — Electrical Muscle Stimulation</h4>
                                                                    <p className="text-[10px] font-bold text-white/90 uppercase tracking-wider mt-0.5">เทคโนโลยีกระตุ้นกล้ามเนื้อด้วยกระแสไฟฟ้า • 20 นาที = หลายชั่วโมง</p>
                                                                </div>
                                                            </div>
                                                            <span className="bg-white/25 backdrop-blur text-white text-[11px] font-black px-3 py-1.5 rounded-lg border border-white/30">
                                                                {priorityLabel[ems.priority] || ems.priority}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Body */}
                                                    <div className="bg-white border-x-2 border-b-2 border-amber-200 p-5 space-y-4">
                                                        {/* Reasoning */}
                                                        <div className="bg-amber-50 border-l-4 border-amber-500 rounded-r-lg p-3">
                                                            <h5 className="text-[10px] font-black tracking-widest text-amber-800 uppercase mb-1.5">เหตุผลที่แนะนำ</h5>
                                                            <p className="text-xs text-slate-800 leading-relaxed">{ems.reasoning}</p>
                                                        </div>

                                                        {/* Protocol + Combine With */}
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                            <div className="bg-orange-50 border border-orange-200 rounded-lg p-3">
                                                                <h5 className="text-[10px] font-black tracking-widest text-orange-700 uppercase mb-1.5 flex items-center gap-1"><Activity size={11} /> โปรโตคอลที่แนะนำ</h5>
                                                                <p className="text-xs text-slate-700 leading-relaxed">{ems.protocol}</p>
                                                            </div>
                                                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                                                                <h5 className="text-[10px] font-black tracking-widest text-blue-700 uppercase mb-1.5 flex items-center gap-1"><TrendingUp size={11} /> ผสานกับแผนปกติ</h5>
                                                                <p className="text-xs text-slate-700 leading-relaxed">{ems.combineWith}</p>
                                                            </div>
                                                        </div>

                                                        {/* Target Muscles */}
                                                        {ems.targetMuscles.length > 0 && (
                                                            <div>
                                                                <h5 className="text-[10px] font-black tracking-widest text-slate-600 uppercase mb-2 flex items-center gap-1"><Target size={11} /> กลุ่มกล้ามเนื้อที่เน้น</h5>
                                                                <div className="flex flex-wrap gap-1.5">
                                                                    {ems.targetMuscles.map((m, i) => (
                                                                        <span key={i} className="text-[10px] bg-gradient-to-br from-orange-100 to-amber-100 text-orange-800 px-2.5 py-1 rounded-md font-bold border border-orange-200">
                                                                            💪 {m}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}

                                                        {/* Benefits */}
                                                        {ems.expectedBenefits.length > 0 && (
                                                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                                                                <h5 className="text-[10px] font-black tracking-widest text-emerald-700 uppercase mb-2 flex items-center gap-1"><Sparkles size={11} /> ประโยชน์ที่คาดหวัง</h5>
                                                                <ul className="space-y-1">
                                                                    {ems.expectedBenefits.map((b, i) => (
                                                                        <li key={i} className="text-xs text-emerald-900 leading-relaxed flex gap-2">
                                                                            <span className="text-emerald-500 font-black flex-shrink-0">✓</span>
                                                                            <span>{b}</span>
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        )}

                                                        {/* Cautions */}
                                                        {ems.cautions.length > 0 && (
                                                            <div className="bg-rose-50 border border-rose-200 rounded-lg p-3">
                                                                <h5 className="text-[10px] font-black tracking-widest text-rose-700 uppercase mb-2 flex items-center gap-1"><ShieldAlert size={11} /> ข้อควรระวัง</h5>
                                                                <ul className="space-y-1">
                                                                    {ems.cautions.map((c, i) => (
                                                                        <li key={i} className="text-xs text-rose-900 leading-relaxed flex gap-2">
                                                                            <span className="text-rose-500 font-black flex-shrink-0">⚠</span>
                                                                            <span>{c}</span>
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        )}

                                                        {/* Reference */}
                                                        {ems.reference && (
                                                            <p className="text-[10px] text-slate-500 italic border-t border-slate-100 pt-3">📚 อ้างอิง: <span className="font-bold text-slate-700">{ems.reference}</span></p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        {/* Expected Timeline + Key Metrics */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            <div className="bg-gradient-to-br from-amber-100 to-orange-100 border border-amber-200 rounded-xl p-4">
                                                <h4 className="text-[10px] font-black tracking-widest text-amber-800 uppercase mb-2 flex items-center gap-1.5">
                                                    <CalendarIcon size={11} /> คาดการณ์ผลลัพธ์
                                                </h4>
                                                <p className="text-xs text-slate-800 font-medium leading-relaxed">{report.aiAnalysis.muscleAnalysis.expectedTimeline}</p>
                                            </div>
                                            <div className="bg-white border border-slate-200 rounded-xl p-4">
                                                <h4 className="text-[10px] font-black tracking-widest text-slate-600 uppercase mb-2 flex items-center gap-1.5">
                                                    <Target size={11} /> ตัวชี้วัดที่ควรติดตาม
                                                </h4>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {report.aiAnalysis.muscleAnalysis.keyMetricsToTrack.map((m, i) => (
                                                        <span key={i} className="text-[10px] bg-slate-100 text-slate-700 px-2 py-1 rounded-md font-bold border border-slate-200">
                                                            {m}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        <p className="text-[10px] text-orange-700/70 mt-4 italic">💪 อ้างอิงหลัก: ACSM Position Stand on Resistance Training, ISSN Protein Position Stand, Schoenfeld BJ Hypertrophy Research, NSCA Essentials of Strength Training</p>
                                    </div>
                                )}

                                {/* Scientific Basis */}
                                {report.aiAnalysis.scientificBasis && report.aiAnalysis.scientificBasis.length > 0 && (
                                    <div className="bg-white border-2 border-blue-100 rounded-2xl p-6 shadow-sm">
                                        <h3 className="text-sm font-black text-slate-800 mb-4 flex items-center gap-2">
                                            <BookOpen size={16} className="text-blue-600" /> หลักการ/มาตรฐานทางการแพทย์ที่ใช้
                                            <span className="ml-auto text-[10px] font-bold text-slate-400 uppercase tracking-widest">Scientific Basis</span>
                                        </h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {report.aiAnalysis.scientificBasis.map((sb, i) => (
                                                <div key={i} className="bg-blue-50/40 border border-blue-100 rounded-xl p-4">
                                                    <div className="flex items-center gap-2 mb-2">
                                                        <span className="bg-blue-600 text-white px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider">Ref #{i + 1}</span>
                                                        <h4 className="text-xs font-black text-slate-800">{sb.topic}</h4>
                                                    </div>
                                                    <p className="text-[11px] font-bold text-blue-700 mb-1.5">{sb.standard}</p>
                                                    <p className="text-[11px] text-slate-600 leading-relaxed">{sb.summary}</p>
                                                </div>
                                            ))}
                                        </div>
                                        <p className="text-[10px] text-slate-400 mt-3 italic">📌 หลักการเหล่านี้ใช้เป็นเกณฑ์อ้างอิงในการแปลผล — ไม่ใช่การวินิจฉัยทางการแพทย์ กรุณาปรึกษาแพทย์เฉพาะทางสำหรับการรักษา</p>
                                    </div>
                                )}

                                {/* Saved indicator */}
                                {report.reportId && (
                                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-xs text-emerald-700 font-bold">
                                        <CheckCircle2 size={14} />
                                        <span>รายงานนี้ถูกบันทึกเรียบร้อยแล้ว (ID: <code className="font-mono">{report.reportId.slice(0, 12)}...</code>)</span>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* History Panel */}
                        {showHistory && !report && (
                            <div className="max-w-3xl mx-auto">
                                <header className="mb-6">
                                    <h2 className="text-xl font-black text-slate-900 mb-1 flex items-center gap-2">
                                        <History size={20} className="text-slate-600" /> ประวัติการวิเคราะห์ของ {userName}
                                    </h2>
                                    <p className="text-xs text-slate-500">รายงานทั้งหมดที่เคยวิเคราะห์ไว้ — คลิกเพื่อดูซ้ำ</p>
                                </header>
                                {isLoadingHistory ? (
                                    <div className="flex flex-col items-center justify-center py-20">
                                        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-3" />
                                        <p className="text-sm text-slate-500">กำลังโหลดประวัติ...</p>
                                    </div>
                                ) : history.length === 0 ? (
                                    <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl p-12 text-center">
                                        <History size={40} className="text-slate-300 mx-auto mb-3" />
                                        <p className="text-sm text-slate-500 font-bold">ยังไม่มีรายงานเก่า</p>
                                        <p className="text-xs text-slate-400 mt-1">เมื่อคุณวิเคราะห์ครั้งแรก ผลจะถูกบันทึกไว้ที่นี่</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {history.map((h) => (
                                            <div
                                                key={h.id}
                                                className="w-full text-left bg-white border border-slate-200 hover:border-blue-400 hover:shadow-md transition-all rounded-2xl p-5 group"
                                            >
                                                <div className="flex justify-between items-start mb-3">
                                                    <button
                                                        onClick={() => handleLoadOldReport(h.id)}
                                                        className="flex-1 text-left cursor-pointer"
                                                    >
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider">
                                                                {h.primaryRangeLabel}
                                                            </span>
                                                            <span className="text-[10px] text-slate-400 font-bold">
                                                                {format(new Date(h.generatedAt), 'dd MMM yyyy, HH:mm')}
                                                            </span>
                                                        </div>
                                                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{h.executiveSummary}</p>
                                                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                                                            <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-bold">
                                                                📊 {h.recordCount} records
                                                            </span>
                                                            {h.categoriesUsed.map((c: string) => (
                                                                <span key={c} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-bold uppercase">
                                                                    {c}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </button>
                                                    <div className="text-center ml-4 shrink-0">
                                                        <div className="text-2xl font-black text-blue-600">{h.healthScore}</div>
                                                        <div className="text-[9px] text-slate-400 font-bold uppercase">Score</div>
                                                    </div>
                                                </div>
                                                {/* Inline actions: Copy Link / Open Link */}
                                                <div className="flex gap-2 pt-2 border-t border-slate-100">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={async (e) => {
                                                            e.stopPropagation();
                                                            const url = `${window.location.origin}/r/${h.id}`;
                                                            try {
                                                                await navigator.clipboard.writeText(url);
                                                                toast({ title: '📋 คัดลอกลิงก์แล้ว', description: url });
                                                            } catch {
                                                                toast({ variant: 'destructive', title: 'คัดลอกไม่สำเร็จ', description: url });
                                                            }
                                                        }}
                                                        className="text-[11px] font-bold gap-1.5 h-7 px-2 text-blue-600 hover:bg-blue-50"
                                                    >
                                                        <Copy size={12} /> คัดลอกลิงก์
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            window.open(`${window.location.origin}/r/${h.id}`, '_blank');
                                                        }}
                                                        className="text-[11px] font-bold gap-1.5 h-7 px-2 text-purple-600 hover:bg-purple-50"
                                                    >
                                                        <ExternalLink size={12} /> เปิดลิงก์
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleLoadOldReport(h.id);
                                                        }}
                                                        className="ml-auto text-[11px] font-bold gap-1.5 h-7 px-2 text-slate-600 hover:bg-slate-100"
                                                    >
                                                        ดูรายงาน →
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </main>
                </div>
            </DialogContent>
        </Dialog>
    );
}
