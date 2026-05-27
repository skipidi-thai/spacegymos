'use client';

import React from 'react';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer,
} from 'recharts';
import {
    Activity, BrainCircuit, Lightbulb, BookOpen, CheckCircle2, XCircle, AlertTriangle,
    Dumbbell, Apple, Bed, Target, TrendingUp, Zap, ShieldAlert, Sparkles, Calendar as CalendarIcon,
} from 'lucide-react';
import type { HealthAnalyticsReport } from '@/actions/health-analytics-actions';

interface Props {
    report: HealthAnalyticsReport;
}

export default function PublicReportView({ report }: Props) {
    const [activeMetricField, setActiveMetricField] = React.useState<string>(
        report.metrics[0]?.field || ''
    );

    // Chart data with trendline
    const rawChartData = report.timeSeries
        .map((p) => ({
            name: p.bucket,
            value: p.values[activeMetricField] ?? null,
        }))
        .filter((d) => d.value !== null);

    const chartData = (() => {
        if (rawChartData.length < 2) return rawChartData.map((d) => ({ ...d, trend: d.value }));
        const n = rawChartData.length;
        const xs = rawChartData.map((_, i) => i);
        const ys = rawChartData.map((d) => d.value as number);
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

    const activeMetric = report.metrics.find((m) => m.field === activeMetricField);
    const scoreColor =
        report.aiAnalysis.healthScore >= 75
            ? 'from-emerald-500 to-green-600'
            : report.aiAnalysis.healthScore >= 50
                ? 'from-amber-500 to-orange-500'
                : 'from-rose-500 to-red-600';

    return (
        <main className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/30 py-6 px-4 sm:px-6 lg:px-8">
            <div className="max-w-4xl mx-auto">
                {/* Top Header — Branded */}
                <header className="mb-6 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white shadow-md">
                            <BrainCircuit size={24} />
                        </div>
                        <div>
                            <h1 className="text-xl font-black text-slate-900">AI Health Analytics</h1>
                            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">SpaceGym OS Health Coach</p>
                        </div>
                    </div>
                    <div className="text-[10px] text-slate-400 font-medium">
                        Report ID: <code className="font-mono text-slate-500">{report.reportId?.slice(0, 12)}</code>
                    </div>
                </header>

                {/* Title Card */}
                <div className="bg-white rounded-3xl shadow-md border border-slate-100 p-6 mb-5">
                    <p className="text-[11px] font-bold text-blue-600 uppercase tracking-widest mb-1">รายงานวิเคราะห์สุขภาพโดย AI</p>
                    <h2 className="text-3xl font-black text-slate-900 mb-2">{report.userName || 'ลูกค้า'}</h2>
                    <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                        <span className="bg-slate-100 px-3 py-1 rounded-full font-bold">📅 {report.primaryRangeLabel}</span>
                        {report.compareRangeLabel && (
                            <span className="bg-slate-100 px-3 py-1 rounded-full font-bold">🔄 เทียบกับ: {report.compareRangeLabel}</span>
                        )}
                        {report.categoriesUsed && report.categoriesUsed.map((c, i) => (
                            <span key={i} className="bg-blue-50 text-blue-700 px-3 py-1 rounded-full font-bold uppercase text-[10px]">{c}</span>
                        ))}
                    </div>
                </div>

                {/* Health Score Card + Executive Summary */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
                    <div className={`bg-gradient-to-br ${scoreColor} rounded-3xl p-6 text-white shadow-lg`}>
                        <p className="text-[10px] font-bold uppercase tracking-widest opacity-90 mb-2">Health Score</p>
                        <div className="flex items-baseline gap-1">
                            <span className="text-6xl font-black">{report.aiAnalysis.healthScore}</span>
                            <span className="text-2xl font-bold opacity-80">/100</span>
                        </div>
                        {report.aiAnalysis.healthScoreDelta !== 0 && (
                            <p className="text-xs font-bold mt-2 opacity-90">
                                {report.aiAnalysis.healthScoreDelta > 0 ? '↗️ +' : '↘️ '}
                                {report.aiAnalysis.healthScoreDelta} จากช่วงก่อนหน้า
                            </p>
                        )}
                    </div>
                    <div className="md:col-span-2 bg-white rounded-3xl p-6 shadow-md border border-slate-100">
                        <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-1.5">
                            <Sparkles size={14} className="text-blue-600" /> สรุปภาพรวม
                        </h3>
                        <p className="text-sm text-slate-700 leading-relaxed">{report.aiAnalysis.executiveSummary}</p>
                    </div>
                </div>

                {/* Red Flags */}
                {report.redFlags.length > 0 && (
                    <div className="bg-rose-50 border-2 border-rose-200 rounded-2xl p-5 mb-5">
                        <h3 className="text-sm font-black text-rose-700 mb-3 flex items-center gap-2">
                            <AlertTriangle size={16} /> สัญญาณเตือน ({report.redFlags.length})
                        </h3>
                        <ul className="space-y-2">
                            {report.redFlags.map((f, i) => (
                                <li key={i} className="text-sm text-rose-900 leading-relaxed flex gap-2">
                                    <span className="font-black flex-shrink-0">{f.severity === 'critical' ? '🚨' : '⚠️'}</span>
                                    <span>{f.message}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Metrics Table */}
                {report.metrics.length > 0 && (
                    <div className="bg-white rounded-2xl shadow-md border border-slate-100 overflow-hidden mb-5">
                        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                            <h3 className="text-sm font-black text-slate-800">📋 ตัวชี้วัด ({report.metrics.length})</h3>
                            <p className="text-[10px] text-slate-400 font-medium">Smoothing + Linear Regression</p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs min-w-[600px]">
                                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                                    <tr>
                                        <th className="px-4 py-3 font-bold text-left">ตัวชี้วัด</th>
                                        <th className="px-3 py-3 font-bold text-center">n</th>
                                        <th className="px-3 py-3 font-bold text-right">Baseline</th>
                                        <th className="px-3 py-3 font-bold text-right">Latest</th>
                                        <th className="px-3 py-3 font-bold text-right">แนวโน้ม/สัปดาห์</th>
                                        <th className="px-3 py-3 font-bold text-right">Δ %</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {report.metrics.map((m, i) => {
                                        const displayBaseline = m.baselineSmoothed ?? m.compareAvg;
                                        const displayLatest = m.latestSmoothed ?? m.primaryLatest;
                                        return (
                                            <tr key={i} className="hover:bg-slate-50/50">
                                                <td className="px-4 py-3 font-bold text-slate-800">
                                                    <div className="flex items-center gap-1 flex-wrap">
                                                        {m.label}
                                                        {m.isVolatile && (
                                                            <span className="inline-flex items-center bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded text-[9px] font-bold">⚠ ผันผวน</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-3 text-center text-slate-500 font-mono">{m.count ?? 1}</td>
                                                <td className="px-3 py-3 text-right text-slate-600 font-bold">
                                                    {displayBaseline !== null && displayBaseline !== undefined ? `${displayBaseline.toFixed(2)} ${m.unit ?? ''}` : '-'}
                                                </td>
                                                <td className="px-3 py-3 text-right text-slate-900 font-black">
                                                    {displayLatest !== null && displayLatest !== undefined
                                                        ? `${typeof displayLatest === 'number' ? displayLatest.toFixed(2) : displayLatest} ${m.unit ?? ''}`
                                                        : '-'}
                                                </td>
                                                <td className="px-3 py-3 text-right">
                                                    {m.weeklySlope !== null && m.weeklySlope !== undefined ? (
                                                        <span className={`font-bold ${m.weeklySlope > 0 ? 'text-blue-600' : m.weeklySlope < 0 ? 'text-purple-600' : 'text-slate-400'}`}>
                                                            {m.weeklySlope > 0 ? '+' : ''}{m.weeklySlope.toFixed(3)}
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-300">-</span>
                                                    )}
                                                </td>
                                                <td className={`px-3 py-3 text-right font-black ${m.isImprovement === null ? 'text-slate-400' : m.isImprovement ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                    {m.deltaPercent !== null ? (
                                                        <span className="inline-flex items-center gap-0.5">
                                                            {m.isImprovement === null ? null : m.isImprovement ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                                                            {m.deltaPercent > 0 ? '+' : ''}{m.deltaPercent.toFixed(1)}%
                                                        </span>
                                                    ) : '-'}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Chart */}
                {report.metrics.length > 0 && report.timeSeries.length > 0 && (
                    <div className="bg-white rounded-2xl shadow-md border border-slate-100 p-5 mb-5">
                        <div className="flex justify-between items-start mb-4 gap-3 flex-wrap">
                            <div>
                                <h3 className="text-sm font-black text-slate-800">📈 แนวโน้ม (Trend + Linear Regression)</h3>
                                {activeMetric?.weeklySlope !== null && activeMetric?.weeklySlope !== undefined && (
                                    <p className="text-[10px] text-slate-500 mt-1">
                                        ความชัน: <span className={`font-bold ${activeMetric.weeklySlope > 0 ? 'text-blue-600' : 'text-purple-600'}`}>
                                            {activeMetric.weeklySlope > 0 ? '+' : ''}{activeMetric.weeklySlope.toFixed(3)} {activeMetric.unit ?? ''}/สัปดาห์
                                        </span>
                                    </p>
                                )}
                            </div>
                            <select
                                value={activeMetricField}
                                onChange={(e) => setActiveMetricField(e.target.value)}
                                className="text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg p-2 outline-none"
                            >
                                {report.metrics.map((m) => (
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
                                    <Line type="monotone" dataKey="value" name={activeMetric?.label || activeMetricField} stroke="#2563eb" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} />
                                    <Line type="linear" dataKey="trend" name="แนวโน้ม" stroke="#a855f7" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                )}

                {/* AI Insights */}
                {report.aiAnalysis.insights.length > 0 && (
                    <div className="bg-slate-900 rounded-2xl p-6 shadow-lg text-white relative overflow-hidden mb-5">
                        <BrainCircuit className="absolute -right-8 -top-8 text-blue-500 opacity-10 w-40 h-40" />
                        <h3 className="text-sm font-black mb-4 flex items-center gap-2 relative z-10">
                            <Lightbulb className="text-blue-400" size={16} /> ข้อสังเกตเชิงลึกจาก AI
                        </h3>
                        <ul className="space-y-3 relative z-10">
                            {report.aiAnalysis.insights.map((ins, i) => (
                                <li key={i} className="bg-white/5 backdrop-blur rounded-xl p-3 border border-white/10">
                                    <p className="text-sm text-slate-100 leading-relaxed">{ins.text}</p>
                                    {ins.reference && (
                                        <p className="text-[10px] text-blue-300 font-bold mt-1.5 italic">📚 {ins.reference}</p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Recommendations */}
                {report.aiAnalysis.recommendations.length > 0 && (
                    <div className="bg-white rounded-2xl p-6 shadow-md border border-slate-100 mb-5">
                        <h3 className="text-sm font-black text-slate-800 mb-4 flex items-center gap-2">
                            <Target size={16} className="text-emerald-600" /> คำแนะนำที่ปฏิบัติได้
                        </h3>
                        <div className="space-y-3">
                            {report.aiAnalysis.recommendations.map((r, i) => {
                                const prioConfig = {
                                    high: { bg: 'bg-rose-50', border: 'border-rose-200', text: 'text-rose-700', emoji: '🔴' },
                                    medium: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', emoji: '🟡' },
                                    low: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', emoji: '🟢' },
                                }[r.priority];
                                return (
                                    <div key={i} className={`${prioConfig.bg} ${prioConfig.border} border rounded-xl p-4`}>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <h4 className={`text-xs font-black ${prioConfig.text} uppercase tracking-wider`}>{prioConfig.emoji} {r.area}</h4>
                                        </div>
                                        <p className="text-sm text-slate-800 leading-relaxed">{r.action}</p>
                                        {r.reference && (
                                            <p className="text-[10px] text-slate-500 font-bold mt-1.5 italic">📚 {r.reference}</p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Muscle Building Analysis */}
                {report.aiAnalysis.muscleAnalysis && (
                    <div className="bg-gradient-to-br from-orange-50 via-amber-50 to-rose-50 border-2 border-orange-200 rounded-2xl p-6 shadow-sm mb-5">
                        <div className="flex items-center gap-3 mb-4">
                            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-orange-500 to-rose-500 flex items-center justify-center text-white shadow-md">
                                <Dumbbell size={22} />
                            </div>
                            <div>
                                <h3 className="text-sm font-black text-slate-800">💪 Muscle Building Analysis</h3>
                                <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mt-0.5">ACSM / ISSN / Schoenfeld</p>
                            </div>
                        </div>

                        <div className="bg-white/70 backdrop-blur rounded-xl p-4 mb-3">
                            <h4 className="text-[10px] font-black tracking-widest text-orange-700 uppercase mb-2 flex items-center gap-1.5">
                                <Target size={11} /> สถานะปัจจุบัน
                            </h4>
                            <p className="text-sm text-slate-700 leading-relaxed">{report.aiAnalysis.muscleAnalysis.currentStatus}</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                            {report.aiAnalysis.muscleAnalysis.strengths.length > 0 && (
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                                    <h4 className="text-[10px] font-black tracking-widest text-emerald-700 uppercase mb-2 flex items-center gap-1.5">
                                        <CheckCircle2 size={11} /> ค่าที่ดี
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
                                        <AlertTriangle size={11} /> ต้องปรับปรุง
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

                        <h4 className="text-xs font-black text-slate-800 mb-2 flex items-center gap-1.5">
                            <TrendingUp size={13} className="text-orange-600" /> แผนสร้างกล้ามเนื้อ
                        </h4>
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-3">
                            <div className="bg-white border border-blue-200 rounded-xl p-4">
                                <h5 className="text-[11px] font-black text-blue-700 mb-2 flex items-center gap-1.5"><Dumbbell size={12} /> เทรนนิ่ง</h5>
                                <ul className="space-y-2">
                                    {report.aiAnalysis.muscleAnalysis.muscleGrowthPlan.training.map((t, i) => (
                                        <li key={i} className="text-[11px] text-slate-700 leading-relaxed">
                                            <p>{t.action}</p>
                                            {t.reference && <p className="mt-1 text-[9px] text-blue-600 font-bold italic">📚 {t.reference}</p>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="bg-white border border-green-200 rounded-xl p-4">
                                <h5 className="text-[11px] font-black text-green-700 mb-2 flex items-center gap-1.5"><Apple size={12} /> โภชนาการ</h5>
                                <ul className="space-y-2">
                                    {report.aiAnalysis.muscleAnalysis.muscleGrowthPlan.nutrition.map((n, i) => (
                                        <li key={i} className="text-[11px] text-slate-700 leading-relaxed">
                                            <p>{n.action}</p>
                                            {n.reference && <p className="mt-1 text-[9px] text-green-600 font-bold italic">📚 {n.reference}</p>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="bg-white border border-purple-200 rounded-xl p-4">
                                <h5 className="text-[11px] font-black text-purple-700 mb-2 flex items-center gap-1.5"><Bed size={12} /> พักฟื้น</h5>
                                <ul className="space-y-2">
                                    {report.aiAnalysis.muscleAnalysis.muscleGrowthPlan.recovery.map((r, i) => (
                                        <li key={i} className="text-[11px] text-slate-700 leading-relaxed">
                                            <p>{r.action}</p>
                                            {r.reference && <p className="mt-1 text-[9px] text-purple-600 font-bold italic">📚 {r.reference}</p>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>

                        {/* EMS Recommendation */}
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
                                <div className="rounded-2xl overflow-hidden shadow-md mb-3">
                                    <div className={`bg-gradient-to-r ${priorityColors[ems.priority]} p-4 text-white relative overflow-hidden`}>
                                        <Zap className="absolute -right-4 -top-4 opacity-20 w-24 h-24" />
                                        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
                                            <div className="flex items-center gap-3">
                                                <Zap size={22} className="text-white" />
                                                <div>
                                                    <h4 className="text-sm font-black">⚡ EMS Technology</h4>
                                                    <p className="text-[10px] font-bold opacity-90 uppercase tracking-wider mt-0.5">Electrical Muscle Stimulation — 20 นาที = หลายชั่วโมง</p>
                                                </div>
                                            </div>
                                            <span className="bg-white/25 backdrop-blur text-white text-[11px] font-black px-3 py-1.5 rounded-lg border border-white/30">{priorityLabel[ems.priority]}</span>
                                        </div>
                                    </div>
                                    <div className="bg-white border-x-2 border-b-2 border-amber-200 p-4 space-y-3">
                                        <div className="bg-amber-50 border-l-4 border-amber-500 rounded-r-lg p-3">
                                            <h5 className="text-[10px] font-black text-amber-800 uppercase mb-1">เหตุผล</h5>
                                            <p className="text-xs text-slate-800 leading-relaxed">{ems.reasoning}</p>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            <div className="bg-orange-50 border border-orange-200 rounded-lg p-3">
                                                <h5 className="text-[10px] font-black text-orange-700 uppercase mb-1">โปรโตคอล</h5>
                                                <p className="text-xs text-slate-700 leading-relaxed">{ems.protocol}</p>
                                            </div>
                                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                                                <h5 className="text-[10px] font-black text-blue-700 uppercase mb-1">ผสานกับแผน</h5>
                                                <p className="text-xs text-slate-700 leading-relaxed">{ems.combineWith}</p>
                                            </div>
                                        </div>
                                        {ems.targetMuscles.length > 0 && (
                                            <div>
                                                <h5 className="text-[10px] font-black text-slate-600 uppercase mb-2">กล้ามเนื้อเป้าหมาย</h5>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {ems.targetMuscles.map((m, i) => (
                                                        <span key={i} className="text-[10px] bg-gradient-to-br from-orange-100 to-amber-100 text-orange-800 px-2.5 py-1 rounded-md font-bold border border-orange-200">💪 {m}</span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {ems.expectedBenefits.length > 0 && (
                                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                                                <h5 className="text-[10px] font-black text-emerald-700 uppercase mb-1.5">ประโยชน์ที่คาดหวัง</h5>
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
                                        {ems.cautions.length > 0 && (
                                            <div className="bg-rose-50 border border-rose-200 rounded-lg p-3">
                                                <h5 className="text-[10px] font-black text-rose-700 uppercase mb-1.5 flex items-center gap-1"><ShieldAlert size={11} /> ข้อควรระวัง</h5>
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
                                        {ems.reference && (
                                            <p className="text-[10px] text-slate-500 italic border-t border-slate-100 pt-2">📚 {ems.reference}</p>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}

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
                                        <span key={i} className="text-[10px] bg-slate-100 text-slate-700 px-2 py-1 rounded-md font-bold border border-slate-200">{m}</span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Scientific Basis */}
                {report.aiAnalysis.scientificBasis && report.aiAnalysis.scientificBasis.length > 0 && (
                    <div className="bg-white border-2 border-blue-100 rounded-2xl p-6 shadow-sm mb-5">
                        <h3 className="text-sm font-black text-slate-800 mb-4 flex items-center gap-2">
                            <BookOpen size={16} className="text-blue-600" /> หลักการ/มาตรฐานทางการแพทย์ที่ใช้
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {report.aiAnalysis.scientificBasis.map((sb, i) => (
                                <div key={i} className="bg-blue-50/40 border border-blue-100 rounded-xl p-4">
                                    <h4 className="text-xs font-black text-slate-800 mb-1">{sb.topic}</h4>
                                    <p className="text-[11px] font-bold text-blue-700 mb-1.5">{sb.standard}</p>
                                    <p className="text-[11px] text-slate-600 leading-relaxed">{sb.summary}</p>
                                </div>
                            ))}
                        </div>
                        <p className="text-[10px] text-slate-400 mt-3 italic">📌 หลักการเหล่านี้ใช้เป็นเกณฑ์อ้างอิงในการแปลผล — ไม่ใช่การวินิจฉัยทางการแพทย์ กรุณาปรึกษาแพทย์เฉพาะทางสำหรับการรักษา</p>
                    </div>
                )}

                {/* Footer */}
                <footer className="text-center py-8 text-xs text-slate-500">
                    <p className="font-bold mb-1">🏋️ SpaceGym OS AI Health Coach</p>
                    <p>รายงานนี้สร้างโดย AI Health Analytics — Powered by Gemini AI</p>
                    <p className="mt-2 text-[10px] text-slate-400">📌 ข้อมูลในรายงานนี้ใช้เพื่อการอ้างอิงเท่านั้น ไม่ใช่การวินิจฉัยทางการแพทย์</p>
                </footer>
            </div>
        </main>
    );
}
