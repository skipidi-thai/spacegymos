'use server';

import { db } from '@/lib/firebase-admin';
import { computeSmoothedComparison, type DataPoint } from '@/lib/health-analytics/math-utils';
import { runHealthAnalyticsFlow } from '@/ai/flows/health-analytics-flow';

/**
 * Reference ranges for "isImprovement" calculation and Red Flag detection.
 */
const HEALTH_REFERENCE: Record<string, {
    label: string;
    unit?: string;
    betterDirection: 'lower' | 'higher' | 'target';
    target?: [number, number];
    warningLow?: number;
    warningHigh?: number;
    criticalLow?: number;
    criticalHigh?: number;
}> = {
    // InBody
    weight: { label: 'น้ำหนัก', unit: 'kg', betterDirection: 'target', target: [55, 75] },
    bmi: { label: 'BMI', unit: '', betterDirection: 'target', target: [18.5, 24.9], warningHigh: 25, criticalHigh: 30 },
    pbf: { label: 'ไขมันร่างกาย (PBF)', unit: '%', betterDirection: 'lower', warningHigh: 25, criticalHigh: 32 },
    smm: { label: 'มวลกล้ามเนื้อ (SMM)', unit: 'kg', betterDirection: 'higher' },
    bmr: { label: 'BMR', unit: 'kcal', betterDirection: 'higher' },
    inbodyScore: { label: 'InBody Score', unit: '', betterDirection: 'higher', warningLow: 70 },
    // Food (จากแต่ละมื้อ - per meal)
    calories: { label: 'แคลอรี่ (ต่อมื้อ)', unit: 'kcal', betterDirection: 'target', target: [400, 800] },
    protein: { label: 'โปรตีน', unit: 'g', betterDirection: 'higher' },
    carbs: { label: 'คาร์โบไฮเดรต', unit: 'g', betterDirection: 'target', target: [30, 80] },
    sugar: { label: 'น้ำตาล', unit: 'g', betterDirection: 'lower', warningHigh: 25 },
    fiber: { label: 'ใยอาหาร', unit: 'g', betterDirection: 'higher' },
    fat: { label: 'ไขมัน', unit: 'g', betterDirection: 'target', target: [10, 30] },
    saturatedFat: { label: 'ไขมันอิ่มตัว', unit: 'g', betterDirection: 'lower', warningHigh: 20 },
    transFat: { label: 'ไขมันทรานส์', unit: 'g', betterDirection: 'lower', warningHigh: 1 },
    sodium: { label: 'โซเดียม', unit: 'mg', betterDirection: 'lower', warningHigh: 2000 },
    cholesterol: { label: 'คอเลสเตอรอล (อาหาร)', unit: 'mg', betterDirection: 'lower', warningHigh: 300 },
    healthScore: { label: 'Health Score (อาหาร)', unit: '/10', betterDirection: 'higher' },
    // Smartwatch
    heartRate: { label: 'Heart Rate', unit: 'BPM', betterDirection: 'target', target: [60, 90], warningHigh: 100 },
    sleep: { label: 'Sleep Quality', unit: '%', betterDirection: 'higher', warningLow: 60 },
    sleepHours: { label: 'การนอน', unit: 'ชม.', betterDirection: 'target', target: [7, 9], warningLow: 6 },
    steps: { label: 'จำนวนก้าว', unit: 'ก้าว', betterDirection: 'higher', warningLow: 3000 },
    distance: { label: 'ระยะทาง', unit: 'km', betterDirection: 'higher' },
    caloriesBurned: { label: 'แคลอรี่ที่เผาผลาญ', unit: 'kcal', betterDirection: 'higher' },
    spo2: { label: 'SpO2', unit: '%', betterDirection: 'higher', warningLow: 95, criticalLow: 92 },
    hrv: { label: 'HRV', unit: 'ms', betterDirection: 'higher' },
    stressLevel: { label: 'Stress Level', unit: '', betterDirection: 'lower', warningHigh: 70 },
    bodyTemp: { label: 'อุณหภูมิร่างกาย', unit: '°C', betterDirection: 'target', target: [36, 37.2], warningHigh: 37.5 },
    // Bloodtest Chemistry
    glucoseFasting: { label: 'น้ำตาลในเลือด (Fasting)', unit: 'mg/dL', betterDirection: 'target', target: [70, 99], warningHigh: 100, criticalHigh: 126 },
    hba1c: { label: 'น้ำตาลสะสม (HbA1c)', unit: '%', betterDirection: 'lower', warningHigh: 5.7, criticalHigh: 6.5 },
    estimateAverageGlucose: { label: 'Avg Glucose (eAG)', unit: 'mg/dL', betterDirection: 'target', target: [70, 140] },
    bun: { label: 'BUN', unit: 'mg/dL', betterDirection: 'target', target: [7, 20], warningHigh: 25 },
    creatinine: { label: 'Creatinine', unit: 'mg/dL', betterDirection: 'target', target: [0.6, 1.3], warningHigh: 1.4 },
    egfr: { label: 'eGFR', unit: 'mL/min', betterDirection: 'higher', warningLow: 60 },
    uricAcid: { label: 'Uric Acid', unit: 'mg/dL', betterDirection: 'lower', warningHigh: 7 },
    totalCholesterol: { label: 'Total Cholesterol', unit: 'mg/dL', betterDirection: 'lower', warningHigh: 200, criticalHigh: 240 },
    hdlCholesterol: { label: 'HDL Cholesterol', unit: 'mg/dL', betterDirection: 'higher', warningLow: 40 },
    ldlCholesterol: { label: 'LDL Cholesterol', unit: 'mg/dL', betterDirection: 'lower', warningHigh: 130, criticalHigh: 160 },
    triglyceride: { label: 'Triglyceride', unit: 'mg/dL', betterDirection: 'lower', warningHigh: 150, criticalHigh: 200 },
    sgotAst: { label: 'SGOT (AST)', unit: 'U/L', betterDirection: 'lower', warningHigh: 40, criticalHigh: 80 },
    sgptAlt: { label: 'SGPT (ALT)', unit: 'U/L', betterDirection: 'lower', warningHigh: 45, criticalHigh: 90 },
    alkalinePhosphatase: { label: 'Alkaline Phosphatase', unit: 'U/L', betterDirection: 'lower', warningHigh: 130 },
    // Bloodtest CBC
    rbcCount: { label: 'RBC Count', unit: '×10⁶/uL', betterDirection: 'target', target: [4, 5.5] },
    hemoglobin: { label: 'Hemoglobin', unit: 'g/dL', betterDirection: 'target', target: [12, 17], warningLow: 12, criticalLow: 9 },
    hematocrit: { label: 'Hematocrit', unit: '%', betterDirection: 'target', target: [36, 50] },
    mcv: { label: 'MCV', unit: 'fL', betterDirection: 'target', target: [80, 100] },
    rdw: { label: 'RDW', unit: '%', betterDirection: 'target', target: [11.5, 14.5], warningHigh: 16 },
    wbcCount: { label: 'WBC Count', unit: '/uL', betterDirection: 'target', target: [4000, 10000], warningHigh: 12000 },
    neutrophil: { label: 'Neutrophil', unit: '%', betterDirection: 'target', target: [40, 70] },
    lymphocyte: { label: 'Lymphocyte', unit: '%', betterDirection: 'target', target: [20, 45] },
    monocyte: { label: 'Monocyte', unit: '%', betterDirection: 'target', target: [2, 10] },
    eosinophil: { label: 'Eosinophil', unit: '%', betterDirection: 'target', target: [0, 6], warningHigh: 7 },
    basophil: { label: 'Basophil', unit: '%', betterDirection: 'target', target: [0, 2] },
    lymphocyteCount: { label: 'Lymphocyte Count', unit: '×10³/uL', betterDirection: 'target', target: [1, 4.8] },
    plateletCount: { label: 'Platelet Count', unit: '/uL', betterDirection: 'target', target: [150000, 450000] },
    mpv: { label: 'MPV', unit: 'fL', betterDirection: 'target', target: [7.5, 11.5] },
};

export interface HealthAnalyticsRequest {
    socialUserId: string;
    userName?: string;
    contactId?: string | null;
    categories: ('food' | 'inbody' | 'smartwatch' | 'bloodtest')[];
    // Either preset (daysBack) OR custom range (customFrom/customTo - ISO strings)
    daysBack?: number;
    customFrom?: string;
    customTo?: string;
    compareMode: 'none' | 'previous_period';
}

export interface MetricRow {
    field: string;
    label: string;
    unit?: string;
    primaryAvg: number | null;
    primaryLatest: number | null;
    compareAvg: number | null;
    deltaPercent: number | null;
    isImprovement: boolean | null;
    // Statistical enrichment (n >= 2)
    count: number;                  // number of records used for primary
    baselineSmoothed: number | null; // smoothed average of FIRST ~30% of records in primary
    latestSmoothed: number | null;   // smoothed average of LAST ~30% of records in primary
    weeklySlope: number | null;      // linear regression slope (value per week)
    dailySlope: number | null;       // slope per day
    isVolatile: boolean;             // CV > 15% — values fluctuate too much for confident trend
    baselineGroupSize: number;       // how many records used for baseline group
    latestGroupSize: number;         // how many records used for latest group
    method: 'single' | 'pair' | 'smoothed';
}

export interface TimeSeriesPoint {
    bucket: string;
    values: Record<string, number | null>;
}

export interface RedFlagItem {
    severity: 'critical' | 'warning' | 'info';
    field: string;
    label: string;
    message: string;
}

export interface InsightItem {
    text: string;
    reference?: string;
}

export interface RecommendationItem {
    area: string;
    action: string;
    priority: 'high' | 'medium' | 'low';
    reference?: string;
}

export interface ScientificBasisItem {
    topic: string;
    standard: string;
    summary: string;
}

export interface EmsRecommendation {
    shouldUse: boolean;
    priority: 'high' | 'medium' | 'low' | 'optional';
    reasoning: string;
    protocol: string;
    targetMuscles: string[];
    expectedBenefits: string[];
    cautions: string[];
    combineWith: string;
    reference?: string;
}

export interface MuscleAnalysisItem {
    currentStatus: string;
    strengths: string[];
    weaknesses: string[];
    muscleGrowthPlan: {
        training: Array<{ action: string; reference?: string }>;
        nutrition: Array<{ action: string; reference?: string }>;
        recovery: Array<{ action: string; reference?: string }>;
    };
    emsRecommendation?: EmsRecommendation;
    expectedTimeline: string;
    keyMetricsToTrack: string[];
}

export interface HealthAnalyticsReport {
    reportId?: string;
    generatedAt: string;
    socialUserId?: string;
    contactId?: string | null;
    userName?: string;
    primaryRangeLabel: string;
    compareRangeLabel: string | null;
    primaryFrom?: string; // ISO
    primaryTo?: string;
    categoriesUsed?: string[];
    dataAvailability: { food: number; inbody: number; smartwatch: number; bloodtest: number };
    metrics: MetricRow[];
    timeSeries: TimeSeriesPoint[];
    redFlags: RedFlagItem[];
    aiAnalysis: {
        executiveSummary: string;
        insights: InsightItem[];
        recommendations: RecommendationItem[];
        healthScore: number;
        healthScoreDelta: number;
        scientificBasis?: ScientificBasisItem[];
        muscleAnalysis?: MuscleAnalysisItem;
    };
}

function getDateRange(daysBack: number): { from: Date; to: Date; label: string } {
    const now = new Date();
    const from = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
    return {
        from,
        to: now,
        label: `${daysBack} วันล่าสุด`
    };
}

function getCustomRange(fromIso: string, toIso: string): { from: Date; to: Date; label: string } {
    const from = new Date(fromIso);
    const to = new Date(toIso);
    const days = Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
    const fmt = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    return { from, to, label: `${fmt(from)} - ${fmt(to)} (${days} วัน)` };
}

function getPreviousPeriod(daysBack: number): { from: Date; to: Date; label: string } {
    const now = new Date();
    const to = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
    const from = new Date(to.getTime() - daysBack * 24 * 60 * 60 * 1000);
    return {
        from,
        to,
        label: `${daysBack} วันก่อนหน้านั้น`
    };
}

async function fetchLogsInRange(
    socialUserId: string,
    categories: string[],
    from: Date,
    to: Date,
    contactId?: string | null,
): Promise<{ filtered: any[]; allInRange: any[] }> {
    // Fetch from BOTH sources and merge:
    //   1) /users/{socialUserId}/health_logs  (primary, comes directly from LINE webhook)
    //   2) /customer_progress/{contactId}/health_logs  (mirrored for linked members)
    // Dedupe by (type, timestamp) so the same event isn't counted twice.
    const refs: any[] = [];
    refs.push(db.collection('users').doc(socialUserId).collection('health_logs'));
    if (contactId) {
        refs.push(db.collection('customer_progress').doc(contactId).collection('health_logs'));
    }

    const snaps = await Promise.all(refs.map(r => r.get()));
    const combined: any[] = [];
    for (const snap of snaps) {
        snap.forEach((d: any) => combined.push({ id: d.id, ...d.data() }));
    }

    const acceptedTypes = new Set(categories);
    // Bloodtest also accepts legacy chemistry/cbc
    if (acceptedTypes.has('bloodtest')) {
        acceptedTypes.add('chemistry');
        acceptedTypes.add('cbc');
    }

    // Normalize timestamp + dedupe
    const allInRangeMap = new Map<string, any>();
    for (const log of combined) {
        let ts: Date | null = null;
        if (log.timestamp) {
            if (typeof log.timestamp.toDate === 'function') ts = log.timestamp.toDate();
            else if (typeof log.timestamp === 'string') ts = new Date(log.timestamp);
            else if (log.timestamp instanceof Date) ts = log.timestamp;
        }
        if (!ts) continue;
        if (ts < from || ts > to) continue;
        // Dedupe key: type + timestamp rounded to second
        const key = `${log.type}_${Math.floor(ts.getTime() / 1000)}`;
        if (!allInRangeMap.has(key)) {
            allInRangeMap.set(key, { ...log, _ts: ts });
        }
    }
    const allInRange = Array.from(allInRangeMap.values());
    const filtered = allInRange.filter((log: any) => acceptedTypes.has(log.type));

    return { filtered, allInRange };
}

function aggregateMetrics(logs: any[]): { fieldsMap: Record<string, { values: number[]; sortedByTs: Array<{ ts: Date; value: number }> }>; bucketize: TimeSeriesPoint[] } {
    const fieldsMap: Record<string, { values: number[]; sortedByTs: Array<{ ts: Date; value: number }> }> = {};
    const weekBuckets: Record<string, Record<string, number[]>> = {};

    for (const log of logs) {
        // Use pre-normalized _ts if available
        let ts: Date | null = log._ts ?? null;
        if (!ts && log.timestamp) {
            if (typeof log.timestamp.toDate === 'function') ts = log.timestamp.toDate();
            else if (typeof log.timestamp === 'string') ts = new Date(log.timestamp);
            else if (log.timestamp instanceof Date) ts = log.timestamp;
        }
        if (!ts) continue;

        // Week bucket key (YYYY-WW)
        const year = ts.getFullYear();
        const startOfYear = new Date(year, 0, 1);
        const weekNum = Math.ceil((((ts.getTime() - startOfYear.getTime()) / 86400000) + startOfYear.getDay() + 1) / 7);
        const bucketKey = `${year}-W${String(weekNum).padStart(2, '0')}`;

        for (const [field, value] of Object.entries(log.data ?? {})) {
            // Accept all finite numbers including 0 — 0 can be a valid measurement
            if (typeof value !== 'number' || !Number.isFinite(value)) continue;
            (fieldsMap[field] ??= { values: [], sortedByTs: [] }).values.push(value);
            fieldsMap[field].sortedByTs.push({ ts, value });
            ((weekBuckets[bucketKey] ??= {})[field] ??= []).push(value);
        }
    }

    // Sort each field by timestamp
    Object.values(fieldsMap).forEach(f => f.sortedByTs.sort((a, b) => a.ts.getTime() - b.ts.getTime()));

    // Bucketize into TimeSeriesPoint[]
    const bucketize: TimeSeriesPoint[] = Object.entries(weekBuckets)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([bucket, fields]) => {
            const values: Record<string, number | null> = {};
            for (const [k, arr] of Object.entries(fields)) {
                values[k] = arr.reduce((s, v) => s + v, 0) / arr.length;
            }
            return { bucket, values };
        });

    return { fieldsMap, bucketize };
}

function computeMetricsRows(
    primary: Record<string, { values: number[]; sortedByTs: Array<{ ts: Date; value: number }> }>,
    compare: Record<string, { values: number[]; sortedByTs: Array<{ ts: Date; value: number }> }> | null,
): MetricRow[] {
    const rows: MetricRow[] = [];
    for (const [field, agg] of Object.entries(primary)) {
        const ref = HEALTH_REFERENCE[field];
        const count = agg.values.length;
        const primaryAvg = count ? agg.values.reduce((s, v) => s + v, 0) / count : null;

        // Convert to DataPoint[] for smoothing
        const dataPoints: DataPoint[] = agg.sortedByTs.map(p => ({
            timestamp: p.ts.getTime(),
            value: p.value,
        }));

        // Apply smoothing + slope analysis
        const smoothed = computeSmoothedComparison(dataPoints);

        // primaryLatest = last actual value (for transparency)
        const primaryLatest = agg.sortedByTs.length ? agg.sortedByTs.at(-1)!.value : null;

        // For the visible "delta" we PREFER the smoothed comparison (when primary has enough data)
        // Otherwise fall back to the old compare-vs-primary logic
        let compareAvg: number | null = null;
        let deltaPercent: number | null = null;
        let isImprovement: boolean | null = null;

        const useInternalSmoothing = smoothed.method === 'smoothed';

        if (useInternalSmoothing) {
            // Use baseline vs latest within the primary period itself
            compareAvg = smoothed.baseline;
            if (smoothed.baseline !== 0) {
                deltaPercent = ((smoothed.latest - smoothed.baseline) / smoothed.baseline) * 100;
            }
        } else if (compare && compare[field]) {
            // Original logic for compare period
            const cmpVals = compare[field].values;
            compareAvg = cmpVals.length ? cmpVals.reduce((s, v) => s + v, 0) / cmpVals.length : null;
            if (compareAvg !== null && primaryAvg !== null && compareAvg !== 0) {
                deltaPercent = ((primaryAvg - compareAvg) / compareAvg) * 100;
            }
        }

        if (deltaPercent !== null && ref) {
            if (ref.betterDirection === 'lower') isImprovement = deltaPercent < 0;
            else if (ref.betterDirection === 'higher') isImprovement = deltaPercent > 0;
            else if (ref.target) {
                const [lo, hi] = ref.target;
                const baseVal = useInternalSmoothing ? smoothed.baseline : (compareAvg ?? 0);
                const afterVal = useInternalSmoothing ? smoothed.latest : (primaryAvg ?? 0);
                const distBefore = Math.min(Math.abs(baseVal - lo), Math.abs(baseVal - hi));
                const distAfter = Math.min(Math.abs(afterVal - lo), Math.abs(afterVal - hi));
                const inRangeBefore = baseVal >= lo && baseVal <= hi;
                const inRangeAfter = afterVal >= lo && afterVal <= hi;
                isImprovement = inRangeAfter && !inRangeBefore ? true : (distAfter < distBefore);
            }
        }

        rows.push({
            field,
            label: ref?.label ?? field,
            unit: ref?.unit,
            primaryAvg,
            primaryLatest,
            compareAvg,
            deltaPercent,
            isImprovement,
            count,
            baselineSmoothed: smoothed.method === 'single' ? null : smoothed.baseline,
            latestSmoothed: smoothed.method === 'single' ? null : smoothed.latest,
            weeklySlope: smoothed.method === 'smoothed' ? smoothed.weeklySlope : null,
            dailySlope: smoothed.method === 'smoothed' ? smoothed.dailySlope : null,
            isVolatile: smoothed.volatile,
            baselineGroupSize: smoothed.baselineCount,
            latestGroupSize: smoothed.latestCount,
            method: smoothed.method,
        });
    }
    // Sort: prefer rows with deltaPercent + more data points
    return rows
        .filter(r => r.primaryAvg !== null)
        .sort((a, b) => {
            // Priority 1: has delta
            const aHasDelta = a.deltaPercent !== null ? 1 : 0;
            const bHasDelta = b.deltaPercent !== null ? 1 : 0;
            if (aHasDelta !== bHasDelta) return bHasDelta - aHasDelta;
            // Priority 2: more data points (better quality)
            return b.count - a.count;
        });
}

function detectRedFlags(rows: MetricRow[]): RedFlagItem[] {
    const flags: RedFlagItem[] = [];
    for (const m of rows) {
        const ref = HEALTH_REFERENCE[m.field];
        if (!ref || m.primaryLatest === null) continue;
        const v = m.primaryLatest;

        if (ref.criticalHigh !== undefined && v >= ref.criticalHigh) {
            flags.push({
                severity: 'critical', field: m.field, label: m.label,
                message: `${m.label} = ${v} ${m.unit ?? ''} อยู่ในระดับวิกฤต (≥${ref.criticalHigh})`,
            });
        } else if (ref.warningHigh !== undefined && v >= ref.warningHigh) {
            flags.push({
                severity: 'warning', field: m.field, label: m.label,
                message: `${m.label} = ${v} ${m.unit ?? ''} เกินเกณฑ์ปกติ`,
            });
        }

        if (ref.criticalLow !== undefined && v <= ref.criticalLow) {
            flags.push({
                severity: 'critical', field: m.field, label: m.label,
                message: `${m.label} = ${v} ${m.unit ?? ''} ต่ำกว่าเกณฑ์วิกฤต (≤${ref.criticalLow})`,
            });
        } else if (ref.warningLow !== undefined && v <= ref.warningLow) {
            flags.push({
                severity: 'warning', field: m.field, label: m.label,
                message: `${m.label} = ${v} ${m.unit ?? ''} ต่ำกว่าเกณฑ์ปกติ`,
            });
        }

        // Trend-based
        if (m.deltaPercent !== null && m.isImprovement === false && Math.abs(m.deltaPercent) > 15) {
            flags.push({
                severity: 'warning', field: m.field, label: m.label,
                message: `${m.label} แย่ลง ${m.deltaPercent.toFixed(1)}% ภายในช่วงที่เลือก`,
            });
        }
    }
    return flags;
}

function countByCategory(logs: any[]): { food: number; inbody: number; smartwatch: number; bloodtest: number } {
    const counts = { food: 0, inbody: 0, smartwatch: 0, bloodtest: 0 };
    for (const log of logs) {
        if (log.type === 'food') counts.food++;
        else if (log.type === 'inbody') counts.inbody++;
        else if (log.type === 'smartwatch') counts.smartwatch++;
        else if (log.type === 'bloodtest' || log.type === 'chemistry' || log.type === 'cbc') counts.bloodtest++;
    }
    return counts;
}

export async function runHealthAnalytics(req: HealthAnalyticsRequest): Promise<HealthAnalyticsReport> {
    try {
        // Resolve date range: custom > preset
        let primaryRange: { from: Date; to: Date; label: string };
        let daysBackForCompare: number;
        if (req.customFrom && req.customTo) {
            primaryRange = getCustomRange(req.customFrom, req.customTo);
            daysBackForCompare = Math.round((primaryRange.to.getTime() - primaryRange.from.getTime()) / (24 * 60 * 60 * 1000));
        } else {
            const days = req.daysBack ?? 90;
            primaryRange = getDateRange(days);
            daysBackForCompare = days;
        }

        let compareRange: { from: Date; to: Date; label: string } | null = null;
        if (req.compareMode === 'previous_period') {
            const periodMs = primaryRange.to.getTime() - primaryRange.from.getTime();
            const compTo = new Date(primaryRange.from.getTime());
            const compFrom = new Date(primaryRange.from.getTime() - periodMs);
            compareRange = { from: compFrom, to: compTo, label: 'ช่วงก่อนหน้านั้น' };
        }

        const primaryFetch = await fetchLogsInRange(req.socialUserId, req.categories, primaryRange.from, primaryRange.to, req.contactId);
        const compareFetch = compareRange
            ? await fetchLogsInRange(req.socialUserId, req.categories, compareRange.from, compareRange.to, req.contactId)
            : { filtered: [], allInRange: [] };

        console.log(`[runHealthAnalytics] primary records: ${primaryFetch.filtered.length}/${primaryFetch.allInRange.length} (filtered/all in range)`);
        console.log(`[runHealthAnalytics] compare records: ${compareFetch.filtered.length}/${compareFetch.allInRange.length}`);
        console.log(`[runHealthAnalytics] requested categories: ${req.categories.join(', ')}`);

        const { fieldsMap: primaryFields, bucketize: primaryBuckets } = aggregateMetrics(primaryFetch.filtered);
        const { fieldsMap: compareFields } = compareRange ? aggregateMetrics(compareFetch.filtered) : { fieldsMap: null as any };

        const metrics = computeMetricsRows(primaryFields, compareFields);
        const redFlags = detectRedFlags(metrics);
        // Count ALL records in range — not just filtered ones — so user sees true availability
        const dataAvailability = countByCategory(primaryFetch.allInRange);
        console.log(`[runHealthAnalytics] dataAvailability:`, dataAvailability);

        // Build time series — merge primary + compare into bucketed points
        const compareBuckets = compareRange ? aggregateMetrics(compareFetch.filtered).bucketize : [];
        const allBuckets = [...compareBuckets, ...primaryBuckets];

        let aiAnalysis;
        try {
            aiAnalysis = await runHealthAnalyticsFlow({
                userName: req.userName || 'ลูกค้า',
                categories: req.categories,
                primaryRangeLabel: primaryRange.label,
                compareRangeLabel: compareRange?.label || null,
                metrics: metrics.slice(0, 20).map(m => ({
                    field: m.field,
                    label: m.label,
                    unit: m.unit,
                    primaryAvg: m.primaryAvg,
                    primaryLatest: m.primaryLatest,
                    compareAvg: m.compareAvg,
                    deltaPercent: m.deltaPercent,
                    isImprovement: m.isImprovement,
                    count: m.count,
                    baselineSmoothed: m.baselineSmoothed,
                    latestSmoothed: m.latestSmoothed,
                    weeklySlope: m.weeklySlope,
                    isVolatile: m.isVolatile,
                    method: m.method,
                })),
                redFlags: redFlags.map(f => ({ severity: f.severity, message: f.message })),
                dataAvailability,
            });
        } catch (aiErr) {
            console.error('[runHealthAnalytics] AI failed, fallback:', aiErr);
            aiAnalysis = {
                executiveSummary: metrics.length === 0
                    ? 'ยังไม่มีข้อมูลในช่วงเวลาที่เลือก กรุณาส่งข้อมูลผ่าน LINE เพื่อให้ระบบวิเคราะห์'
                    : 'AI วิเคราะห์ไม่สำเร็จในขณะนี้ แต่ข้อมูลตัวชี้วัดและสัญญาณเตือนพร้อมแสดงด้านล่าง',
                insights: [],
                recommendations: [],
                healthScore: 50,
                healthScoreDelta: 0,
                scientificBasis: [],
            };
        }

        const report: HealthAnalyticsReport = {
            generatedAt: new Date().toISOString(),
            socialUserId: req.socialUserId,
            contactId: req.contactId || null,
            userName: req.userName,
            primaryRangeLabel: primaryRange.label,
            compareRangeLabel: compareRange?.label || null,
            primaryFrom: primaryRange.from.toISOString(),
            primaryTo: primaryRange.to.toISOString(),
            categoriesUsed: req.categories,
            dataAvailability,
            metrics,
            timeSeries: allBuckets,
            redFlags,
            aiAnalysis,
        };

        // Persist to Firestore — analytics_reports collection
        // Sanitize the object: remove undefined values (Firestore Admin doesn't accept them)
        try {
            const sanitize = (obj: any): any => {
                if (obj === undefined) return null;
                if (obj === null) return null;
                if (Array.isArray(obj)) return obj.map(sanitize);
                if (typeof obj === 'object' && !(obj instanceof Date)) {
                    const out: any = {};
                    for (const [k, v] of Object.entries(obj)) {
                        if (v === undefined) continue;
                        out[k] = sanitize(v);
                    }
                    return out;
                }
                return obj;
            };

            const cleaned = sanitize({
                ...report,
                createdAt: new Date(),
            });
            const docRef = await db.collection('analytics_reports').add(cleaned);
            report.reportId = docRef.id;
            console.log(`[runHealthAnalytics] ✅ Saved report: ${docRef.id} for socialUserId=${req.socialUserId}`);
        } catch (saveErr: any) {
            console.error('[runHealthAnalytics] ❌ Failed to save report:', saveErr.message || saveErr);
            console.error('[runHealthAnalytics] Error stack:', saveErr.stack);
        }

        return report;
    } catch (err: any) {
        console.error('[runHealthAnalytics] error:', err);
        throw new Error(err.message || 'Failed to run health analytics');
    }
}

/**
 * Fetch historical analytics reports for a user (latest first).
 */
export async function getAnalyticsReportsHistory(params: {
    socialUserId: string;
    contactId?: string | null;
    limit?: number;
}): Promise<Array<{
    id: string;
    generatedAt: string;
    primaryRangeLabel: string;
    categoriesUsed: string[];
    healthScore: number;
    executiveSummary: string;
    recordCount: number;
}>> {
    try {
        const snap = await db.collection('analytics_reports')
            .where('socialUserId', '==', params.socialUserId)
            .get();

        const reports = snap.docs.map(d => {
            const data = d.data();
            const recordCount = (data.dataAvailability?.food || 0)
                + (data.dataAvailability?.inbody || 0)
                + (data.dataAvailability?.smartwatch || 0)
                + (data.dataAvailability?.bloodtest || 0);
            return {
                id: d.id,
                generatedAt: data.generatedAt,
                primaryRangeLabel: data.primaryRangeLabel || '',
                categoriesUsed: data.categoriesUsed || [],
                healthScore: data.aiAnalysis?.healthScore || 0,
                executiveSummary: data.aiAnalysis?.executiveSummary || '',
                recordCount,
                _createdAt: data.createdAt?.toDate?.() || new Date(data.generatedAt),
            };
        });

        reports.sort((a: any, b: any) => b._createdAt.getTime() - a._createdAt.getTime());

        const limit = params.limit ?? 20;
        return reports.slice(0, limit).map(({ _createdAt, ...r }: any) => r);
    } catch (err: any) {
        console.error('[getAnalyticsReportsHistory] error:', err);
        return [];
    }
}

/**
 * Get a single saved report by ID.
 */
export async function getAnalyticsReportById(reportId: string): Promise<HealthAnalyticsReport | null> {
    try {
        const doc = await db.collection('analytics_reports').doc(reportId).get();
        if (!doc.exists) return null;
        const data: any = doc.data();
        // Convert any Firestore Timestamps to ISO strings for client serialization
        const convertTimestamps = (obj: any): any => {
            if (obj === null || obj === undefined) return obj;
            if (obj && typeof obj.toDate === 'function') return obj.toDate().toISOString();
            if (Array.isArray(obj)) return obj.map(convertTimestamps);
            if (typeof obj === 'object' && !(obj instanceof Date)) {
                const out: any = {};
                for (const [k, v] of Object.entries(obj)) out[k] = convertTimestamps(v);
                return out;
            }
            return obj;
        };
        const safe = convertTimestamps(data);
        return { ...safe, reportId: doc.id };
    } catch (err) {
        console.error('[getAnalyticsReportById] error:', err);
        return null;
    }
}

/**
 * Public-facing endpoint: fetch a report by ID for sharing via link.
 * Same as getAnalyticsReportById but explicitly intended for public access
 * (used in /r/[reportId] route — no auth required).
 * Reports stored in 'analytics_reports' contain only computed metrics + AI analysis,
 * no sensitive PII beyond userName/categoryUsage, so sharing is safe.
 */
export async function getPublicReport(reportId: string): Promise<HealthAnalyticsReport | null> {
    return getAnalyticsReportById(reportId);
}

/**
 * Send a formatted summary of the report to the customer's LINE.
 */
export async function sendReportToLine(params: {
    reportId: string;
    socialUserId: string;
    senderName?: string;
}): Promise<{ success: boolean; error?: string }> {
    try {
        const report = await getAnalyticsReportById(params.reportId);
        if (!report) return { success: false, error: 'ไม่พบรายงาน' };

        // Build public link to share
        const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL
            || process.env.VERCEL_PROJECT_PRODUCTION_URL
            || 'https://spacegymos.vercel.app';
        const normalizedBase = appBaseUrl.startsWith('http') ? appBaseUrl : `https://${appBaseUrl}`;
        const publicReportUrl = `${normalizedBase}/r/${params.reportId}`;

        // ────────────────────────────────────────────────────
        // Build LINE message as STRUCTURED SECTIONS (5 message limit per push)
        // Each section is a separate chat bubble — ensures nothing gets dropped
        // ────────────────────────────────────────────────────
        const sections: string[] = [];

        // ═══ SECTION 1: Header + Score + Executive Summary ═══
        const sec1: string[] = [];
        sec1.push(`📊 รายงานวิเคราะห์สุขภาพโดย AI`);
        sec1.push(`👤 ${report.userName || 'ลูกค้า'}`);
        sec1.push(`📅 ช่วงเวลา: ${report.primaryRangeLabel}`);
        if (report.compareRangeLabel) sec1.push(`🔄 เทียบกับ: ${report.compareRangeLabel}`);
        sec1.push('');
        sec1.push(`🔗 ดูรายงานเต็มแบบสวยงาม:`);
        sec1.push(publicReportUrl);
        sec1.push('');
        sec1.push(`━━━━━━━━━━━━━━━`);
        sec1.push(`🎯 Health Score: ${report.aiAnalysis.healthScore}/100`);
        if (report.aiAnalysis.healthScoreDelta !== 0) {
            const arrow = report.aiAnalysis.healthScoreDelta > 0 ? '↗️' : '↘️';
            const sign = report.aiAnalysis.healthScoreDelta > 0 ? '+' : '';
            sec1.push(`${arrow} เปลี่ยนแปลง ${sign}${report.aiAnalysis.healthScoreDelta} จากช่วงก่อนหน้า`);
        }
        sec1.push(`━━━━━━━━━━━━━━━`);
        sec1.push('');
        sec1.push(`📝 สรุปภาพรวม:`);
        sec1.push(report.aiAnalysis.executiveSummary);
        sec1.push('');
        if (report.metrics.length > 0) {
            sec1.push(`📈 ตัวชี้วัดสำคัญ:`);
            report.metrics.slice(0, 5).forEach(m => {
                const arrow = m.isImprovement === null ? '•' : m.isImprovement ? '🟢' : '🔴';
                const delta = m.deltaPercent !== null
                    ? ` (${m.deltaPercent > 0 ? '+' : ''}${m.deltaPercent.toFixed(1)}%)`
                    : '';
                sec1.push(`${arrow} ${m.label}: ${m.primaryLatest ?? '-'} ${m.unit ?? ''}${delta}`);
            });
        }
        if (report.redFlags.length > 0) {
            sec1.push('');
            sec1.push(`⚠️ สัญญาณเตือน (${report.redFlags.length}):`);
            report.redFlags.slice(0, 3).forEach(f => sec1.push(`• ${f.message}`));
        }
        sections.push(sec1.join('\n'));

        // ═══ SECTION 2: Insights + Recommendations ═══
        const sec2: string[] = [];
        sec2.push(`💡 ข้อสังเกตและคำแนะนำจาก AI`);
        sec2.push(`━━━━━━━━━━━━━━━`);
        if (report.aiAnalysis.insights.length > 0) {
            sec2.push('');
            sec2.push(`🔍 ข้อสังเกตเชิงลึก:`);
            report.aiAnalysis.insights.slice(0, 4).forEach((i, idx) => {
                sec2.push(`${idx + 1}. ${i.text}`);
                if (i.reference) sec2.push(`   📚 ${i.reference}`);
            });
        }
        if (report.aiAnalysis.recommendations.length > 0) {
            sec2.push('');
            sec2.push(`🎯 คำแนะนำที่ปฏิบัติได้:`);
            report.aiAnalysis.recommendations.slice(0, 4).forEach(r => {
                const prio = r.priority === 'high' ? '🔴' : r.priority === 'medium' ? '🟡' : '🟢';
                sec2.push(`${prio} [${r.area}]`);
                sec2.push(`   ${r.action}`);
                if (r.reference) sec2.push(`   📚 ${r.reference}`);
            });
        }
        if (sec2.length > 2) sections.push(sec2.join('\n'));

        // ═══ SECTION 3: Muscle Analysis (currentStatus + strengths + weaknesses + plans) ═══
        if (report.aiAnalysis.muscleAnalysis) {
            const ma = report.aiAnalysis.muscleAnalysis;
            const sec3: string[] = [];
            sec3.push(`💪 การวิเคราะห์กล้ามเนื้อ`);
            sec3.push(`━━━━━━━━━━━━━━━`);
            sec3.push('');
            sec3.push(`📋 สถานะปัจจุบัน:`);
            sec3.push(ma.currentStatus);
            if (ma.strengths.length > 0) {
                sec3.push('');
                sec3.push(`✅ จุดแข็ง:`);
                ma.strengths.slice(0, 3).forEach(s => sec3.push(`• ${s}`));
            }
            if (ma.weaknesses.length > 0) {
                sec3.push('');
                sec3.push(`⚠️ จุดที่ต้องปรับ:`);
                ma.weaknesses.slice(0, 3).forEach(w => sec3.push(`• ${w}`));
            }
            sec3.push('');
            sec3.push(`🏋️ แผนเทรน:`);
            ma.muscleGrowthPlan.training.slice(0, 3).forEach(t => sec3.push(`• ${t.action}`));
            sec3.push('');
            sec3.push(`🍗 แผนโภชนาการ:`);
            ma.muscleGrowthPlan.nutrition.slice(0, 3).forEach(n => sec3.push(`• ${n.action}`));
            sec3.push('');
            sec3.push(`😴 แผนพักฟื้น:`);
            ma.muscleGrowthPlan.recovery.slice(0, 2).forEach(r => sec3.push(`• ${r.action}`));
            sections.push(sec3.join('\n'));

            // ═══ SECTION 4: EMS + Timeline + Scientific Basis ═══
            const sec4: string[] = [];
            if (ma.emsRecommendation && ma.emsRecommendation.shouldUse) {
                const ems = ma.emsRecommendation;
                const prioEmoji = ems.priority === 'high' ? '🔥' : ems.priority === 'medium' ? '⚡' : '💡';
                sec4.push(`${prioEmoji} EMS Technology (กระตุ้นกล้ามเนื้อด้วยไฟฟ้า)`);
                sec4.push(`━━━━━━━━━━━━━━━`);
                sec4.push('');
                sec4.push(`💡 เหตุผล:`);
                sec4.push(ems.reasoning);
                sec4.push('');
                sec4.push(`📋 โปรโตคอล:`);
                sec4.push(ems.protocol);
                if (ems.targetMuscles.length > 0) {
                    sec4.push('');
                    sec4.push(`🎯 กล้ามเนื้อเป้าหมาย:`);
                    sec4.push(ems.targetMuscles.slice(0, 6).join(', '));
                }
                if (ems.expectedBenefits.length > 0) {
                    sec4.push('');
                    sec4.push(`✨ ประโยชน์ที่คาดหวัง:`);
                    ems.expectedBenefits.slice(0, 3).forEach(b => sec4.push(`• ${b}`));
                }
                if (ems.cautions.length > 0) {
                    sec4.push('');
                    sec4.push(`⚠️ ข้อควรระวัง:`);
                    ems.cautions.slice(0, 2).forEach(c => sec4.push(`• ${c}`));
                }
                if (ems.combineWith) {
                    sec4.push('');
                    sec4.push(`🔗 ผสานกับแผนปกติ:`);
                    sec4.push(ems.combineWith);
                }
                if (ems.reference) {
                    sec4.push('');
                    sec4.push(`📚 อ้างอิง: ${ems.reference}`);
                }
            }
            sec4.push('');
            sec4.push(`⏱ คาดการณ์ผลลัพธ์:`);
            sec4.push(ma.expectedTimeline);
            if (ma.keyMetricsToTrack.length > 0) {
                sec4.push('');
                sec4.push(`📊 ตัวชี้วัดที่ควรติดตาม:`);
                sec4.push(ma.keyMetricsToTrack.slice(0, 5).join(' • '));
            }
            if (report.aiAnalysis.scientificBasis && report.aiAnalysis.scientificBasis.length > 0) {
                sec4.push('');
                sec4.push(`📖 หลักการที่ใช้อ้างอิง:`);
                report.aiAnalysis.scientificBasis.slice(0, 3).forEach(s => sec4.push(`• ${s.standard}`));
            }
            sec4.push('');
            sec4.push(`━━━━━━━━━━━━━━━`);
            sec4.push(`🏋️ SpaceGym OS AI Health Coach`);
            sec4.push('');
            sec4.push(`🔗 ดูรายงานเต็ม:`);
            sec4.push(publicReportUrl);
            sections.push(sec4.join('\n'));
        } else {
            // No muscle analysis — just add scientific basis + footer to a final section
            const sec3: string[] = [];
            if (report.aiAnalysis.scientificBasis && report.aiAnalysis.scientificBasis.length > 0) {
                sec3.push(`📖 หลักการที่ใช้อ้างอิง:`);
                report.aiAnalysis.scientificBasis.slice(0, 3).forEach(s => sec3.push(`• ${s.standard}`));
                sec3.push('');
            }
            sec3.push(`━━━━━━━━━━━━━━━`);
            sec3.push(`🏋️ SpaceGym OS AI Health Coach`);
            sec3.push('');
            sec3.push(`🔗 ดูรายงานเต็ม:`);
            sec3.push(publicReportUrl);
            sections.push(sec3.join('\n'));
        }

        // Enforce LINE limits: max 5 messages per push, each ≤ 5000 chars
        // If any single section exceeds 5000 chars, split it safely
        const finalMessages: string[] = [];
        for (const sec of sections) {
            if (sec.length <= 4900) {
                finalMessages.push(sec);
            } else {
                // Safely split by lines, no character truncation
                const subLines = sec.split('\n');
                let buf = '';
                for (const ln of subLines) {
                    if ((buf + '\n' + ln).length > 4800 && buf) {
                        finalMessages.push(buf);
                        buf = ln;
                    } else {
                        buf += (buf ? '\n' : '') + ln;
                    }
                }
                if (buf) finalMessages.push(buf);
            }
        }

        // LINE allows max 5 messages per push call.
        // If we have more than 5, we'll need to send in multiple push calls.
        const messageBatches: string[][] = [];
        for (let i = 0; i < finalMessages.length; i += 5) {
            messageBatches.push(finalMessages.slice(i, i + 5));
        }

        // Get LINE token
        const settingsDoc = await db.collection('settings').doc('social_chatbot_config').get();
        const lineToken = settingsDoc.exists ? settingsDoc.data()?.socialChatbot?.lineToken : null;
        if (!lineToken) return { success: false, error: 'LINE token not configured' };

        // Extract LINE userId from socialUserId (remove "line_" prefix)
        const lineUserId = params.socialUserId.startsWith('line_')
            ? params.socialUserId.substring(5)
            : params.socialUserId;

        // Push all batches sequentially
        let totalSent = 0;
        for (let i = 0; i < messageBatches.length; i++) {
            const batch = messageBatches[i];
            const messages = batch.map(text => ({ type: 'text', text }));
            console.log(`[sendReportToLine] Pushing batch ${i + 1}/${messageBatches.length} with ${messages.length} messages (lengths: ${batch.map(b => b.length).join(', ')})`);

            const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${lineToken}`,
                },
                body: JSON.stringify({ to: lineUserId, messages }),
            });

            if (!lineRes.ok) {
                const errText = await lineRes.text();
                console.error(`[sendReportToLine] LINE API error in batch ${i + 1}:`, errText);
                return { success: false, error: `LINE API batch ${i + 1}: ${lineRes.status} - ${errText.slice(0, 200)}` };
            }
            totalSent += messages.length;

            // Small delay between batches to ensure correct delivery order in LINE app
            if (i < messageBatches.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 300));
            }
        }
        console.log(`[sendReportToLine] ✅ Sent ${totalSent} messages in ${messageBatches.length} batches successfully`);

        // Build a combined full message for chat history
        const fullMessage = finalMessages.join('\n\n────────────────\n\n');

        // Also save to chat history so admin can see it was sent
        const summaryRef = db.collection('social_chat_summaries').doc(`system_admin_${params.socialUserId}`);
        const messagesRef = db.collection('users').doc(params.socialUserId).collection('chatHistories').doc('system_admin').collection('messages');
        const ts = new Date();
        try {
            await messagesRef.add({
                role: 'assistant',
                content: fullMessage,
                timestamp: ts,
                type: 'text',
                isManual: true,
                senderName: params.senderName || 'AI Health Report',
            });
            await summaryRef.set({ lastMessage: fullMessage.slice(0, 200), updatedAt: ts }, { merge: true });
        } catch (e) {
            console.warn('[sendReportToLine] history save failed:', e);
        }

        return { success: true };
    } catch (err: any) {
        console.error('[sendReportToLine] error:', err);
        return { success: false, error: err.message || 'Failed to send' };
    }
}
