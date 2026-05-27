# AI Health Analytics Module — Design Specification

> โมดูลวิเคราะห์ข้อมูลสุขภาพย้อนหลังด้วย AI สำหรับ SpaceGym OS
> Version 1.0 — 24 พฤษภาคม 2026
> ต่อยอดจาก LINE System (health_logs ที่มีอยู่แล้วใน Firestore)

---

## 1. ภาพรวม (Overview)

โมดูลนี้ดึงข้อมูล `health_logs` (Food / InBody / Smartwatch / Bloodtest) ที่ระบบ LINE Webhook บันทึกไว้แล้ว มาวิเคราะห์เชิงลึกด้วย AI โดยผู้ใช้สามารถ:

1. **เลือกหมวดที่ต้องการ** — 1, 2, 3, หรือทั้ง 4 หมวด (multi-select)
2. **กำหนดช่วงเวลา** — preset (7/30/90 วัน, 6 เดือน, 1 ปี, ตั้งแต่เริ่มสมัคร) หรือ custom date range
3. **เปรียบเทียบ Before/After** — เลือก 2 ช่วงเวลา ระบบจะคำนวณ delta และให้ AI วิเคราะห์ความเปลี่ยนแปลง
4. **เลือกระดับการวิเคราะห์** — Member-only หรือ All members (สำหรับเทรนเนอร์/แอดมิน)

ผลลัพธ์เป็น Report ที่มี:
- Executive Summary (สรุปสุขภาพภาพรวม)
- Trend Analysis (กราฟ + ตัวเลขสำคัญ)
- Comparison Table (Before vs After + % change + สีเขียว/แดง)
- AI Insights & Recommendations (คำแนะนำเชิงปฏิบัติ)
- Red Flags (สิ่งที่ต้องระวัง เช่น HbA1c เพิ่มเร็ว, LDL สูงขึ้น)

---

## 2. สถาปัตยกรรม (Architecture)

```
[Frontend: /health-analytics/[memberId] or /health-analytics (ทุกคน)]
        │
        │ POST { categories, dateRange, compareMode }
        ▼
[Server Action: runHealthAnalytics()]
        │
        ├── 1. Validate filter & permissions (admin / member-link)
        ├── 2. Query Firestore: customer_progress/{id}/health_logs
        │      (where timestamp >= from && <= to, where type IN categories)
        ├── 3. Normalize + aggregate (group by week / month / period)
        ├── 4. Compute statistics (avg, min, max, trend slope, %change)
        ├── 5. Build AI prompt + call Genkit (Gemini 2.5 Flash)
        ├── 6. Validate AI output with Zod
        └── 7. Cache result ใน Firestore (analytics_reports/{reportId})
        ▼
[Return: AnalyticsReport]
        ▼
[Frontend: render charts (Recharts) + tables + AI text]
```

ใช้ infrastructure เดิมทั้งหมด:
- **Firestore** สำหรับ data source และ cache
- **Genkit + Gemini 2.5 Flash** ที่มีอยู่แล้ว
- **Next.js Server Actions** (ไม่ต้องสร้าง API route ใหม่)
- **Zod** สำหรับ schema validation

---

## 3. Data Model

### 3.1 Input Schema (ที่ส่งจาก Frontend)

```typescript
// src/lib/types/health-analytics.ts

import { z } from 'zod';

export const HealthCategorySchema = z.enum([
  'food',
  'inbody',
  'smartwatch',
  'bloodtest',
]);
export type HealthCategory = z.infer<typeof HealthCategorySchema>;

export const DateRangeSchema = z.object({
  from: z.string().datetime(),  // ISO 8601
  to: z.string().datetime(),
  label: z.string().optional(), // เช่น "30 วันล่าสุด"
});
export type DateRange = z.infer<typeof DateRangeSchema>;

export const AnalyticsRequestSchema = z.object({
  // ขอบเขตข้อมูล
  scope: z.discriminatedUnion('type', [
    z.object({ type: z.literal('member'), contactId: z.string() }),
    z.object({ type: z.literal('lineUser'), socialUserId: z.string() }),
    z.object({ type: z.literal('all'), branchId: z.string().optional() }),
  ]),

  // หมวดที่จะวิเคราะห์ (เลือกได้หลายอัน)
  categories: z.array(HealthCategorySchema).min(1).max(4),

  // ช่วงเวลาหลัก
  primaryRange: DateRangeSchema,

  // โหมดเปรียบเทียบ (optional)
  compareMode: z.discriminatedUnion('type', [
    z.object({ type: z.literal('none') }),
    z.object({
      type: z.literal('previous_period'),  // เทียบกับช่วงเดียวกันก่อนหน้า (auto)
    }),
    z.object({
      type: z.literal('custom'),
      compareRange: DateRangeSchema,  // ผู้ใช้กำหนดเอง
    }),
  ]).default({ type: 'none' }),

  // ความละเอียดของการ aggregate
  granularity: z.enum(['day', 'week', 'month']).default('week'),

  // ภาษาของรายงาน
  language: z.enum(['th', 'en']).default('th'),
});

export type AnalyticsRequest = z.infer<typeof AnalyticsRequestSchema>;
```

### 3.2 Output Schema (Report ที่ส่งกลับ Frontend)

```typescript
export const MetricStatSchema = z.object({
  field: z.string(),                  // เช่น 'weight', 'hba1c'
  label: z.string(),                  // ป้ายแสดงผล "น้ำหนัก (kg)"
  unit: z.string().optional(),

  primary: z.object({
    count: z.number(),                // จำนวน records ในช่วง
    avg: z.number().nullable(),
    min: z.number().nullable(),
    max: z.number().nullable(),
    latest: z.number().nullable(),
    earliest: z.number().nullable(),
    trendSlope: z.number().nullable(),  // ค่า slope ของ linear regression
  }),

  compare: z.object({
    avg: z.number().nullable(),
    latest: z.number().nullable(),
  }).nullable(),

  // ผลต่าง (เฉพาะกรณี compareMode != 'none')
  delta: z.object({
    absolute: z.number(),             // เช่น +2.5
    percent: z.number(),              // เช่น +3.2 (= 3.2%)
    direction: z.enum(['up', 'down', 'flat']),
    isImprovement: z.boolean(),       // กำหนดตามทิศทางที่ดีของแต่ละ field
  }).nullable(),
});

export const TimeSeriesPointSchema = z.object({
  bucket: z.string(),                 // 'YYYY-MM-DD' หรือ 'YYYY-Wxx' หรือ 'YYYY-MM'
  values: z.record(z.string(), z.number().nullable()),
});

export const RedFlagSchema = z.object({
  severity: z.enum(['critical', 'warning', 'info']),
  field: z.string(),
  message: z.string(),
  evidence: z.object({
    value: z.number(),
    threshold: z.number().optional(),
    referenceRange: z.string().optional(),
  }).optional(),
});

export const AnalyticsReportSchema = z.object({
  reportId: z.string(),
  generatedAt: z.string().datetime(),
  request: AnalyticsRequestSchema,

  dataAvailability: z.object({
    food: z.number(),
    inbody: z.number(),
    smartwatch: z.number(),
    bloodtest: z.number(),
  }),

  metrics: z.array(MetricStatSchema),
  timeSeries: z.array(TimeSeriesPointSchema),

  aiAnalysis: z.object({
    executiveSummary: z.string(),
    perCategory: z.record(HealthCategorySchema, z.string()),
    insights: z.array(z.string()),
    recommendations: z.array(z.object({
      area: z.string(),
      action: z.string(),
      priority: z.enum(['high', 'medium', 'low']),
    })),
    healthScore: z.number().min(0).max(100).nullable(), // คะแนนรวม 0-100
  }),

  redFlags: z.array(RedFlagSchema),
});

export type AnalyticsReport = z.infer<typeof AnalyticsReportSchema>;
```

### 3.3 Firestore Collection ใหม่

```
/analytics_reports/{reportId}
   {
     ...AnalyticsReport,
     ownerType: 'member' | 'lineUser' | 'all',
     ownerId: string,
     ttl: Timestamp     // ลบอัตโนมัติหลัง 30 วัน (ผ่าน TTL policy)
   }
```

**เหตุผลที่ cache**: AI call แพง + ช้า, ถ้าผู้ใช้รีโหลดในช่วงเวลาสั้นๆ ดึง cache มาแสดงทันที (ใช้ key = hash ของ request)

---

## 4. Field Definitions (Reference Ranges + ทิศทางที่ดี)

ตารางนี้ใช้สำหรับคำนวณ `isImprovement` และตรวจจับ Red Flags

### 4.1 InBody Fields

| Field | Unit | Direction | Warning Threshold |
|---|---|---|---|
| weight | kg | depends on goal | — |
| bmi | — | toward 18.5–24.9 | <18.5 or >25 |
| pbf (% body fat) | % | ลดลงดี (M: 10-20, F: 18-28) | M >25, F >32 |
| smm (skeletal muscle) | kg | เพิ่มดี | — |
| bmr | kcal | เพิ่มดี | — |
| inbodyScore | — | เพิ่มดี (เต็ม 100) | <70 |

### 4.2 Smartwatch Fields

| Field | Unit | Direction | Warning Threshold |
|---|---|---|---|
| heartRate (resting) | bpm | ลดลงดี (60-100 ปกติ) | >100 ตอนพัก |
| sleepHours | ชม. | 7-9 ดีที่สุด | <6 |
| steps | ก้าว/วัน | >7,000 ดี | <3,000 |
| spo2 | % | ≥95 ปกติ | <92 |
| hrv | ms | สูงดี | — |
| stressLevel | 0-100 | ต่ำดี | >70 |

### 4.3 Bloodtest Fields (สำคัญ)

| Field | Unit | Normal Range | Warning |
|---|---|---|---|
| glucoseFasting | mg/dL | 70-99 | ≥126 (DM) |
| hba1c | % | <5.7 | ≥6.5 (DM) |
| ldlCholesterol | mg/dL | <100 | ≥160 |
| hdlCholesterol | mg/dL | M ≥40, F ≥50 | M <40, F <50 |
| triglyceride | mg/dL | <150 | ≥200 |
| totalCholesterol | mg/dL | <200 | ≥240 |
| creatinine | mg/dL | M 0.7-1.3, F 0.6-1.1 | >1.5 |
| egfr | mL/min/1.73m² | ≥90 | <60 |
| uricAcid | mg/dL | M 3.4-7.0, F 2.4-6.0 | M >7, F >6 |
| sgotAst | U/L | <40 | ≥80 |
| sgptAlt | U/L | <45 | ≥90 |
| hemoglobin | g/dL | M 13-17, F 12-15 | M <12, F <11 |
| wbcCount | /μL | 4,000-10,000 | <3,500 or >12,000 |
| plateletCount | /μL | 150k-450k | <100k |

แนะนำสร้าง constant file:

```typescript
// src/lib/constants/health-reference.ts
export const HEALTH_REFERENCE: Record<string, {
  unit: string;
  category: HealthCategory;
  betterDirection: 'lower' | 'higher' | 'target';
  target?: [number, number];
  warningLow?: number;
  warningHigh?: number;
  criticalLow?: number;
  criticalHigh?: number;
  label_th: string;
  label_en: string;
}> = {
  hba1c: {
    unit: '%', category: 'bloodtest', betterDirection: 'lower',
    warningHigh: 5.7, criticalHigh: 6.5,
    label_th: 'น้ำตาลสะสม (HbA1c)', label_en: 'HbA1c',
  },
  // ... ตามตาราง
};
```

---

## 5. Backend: Query + Aggregate Logic

### 5.1 Firestore Query

```typescript
// src/lib/health-analytics/fetch-logs.ts

import { getFirestore, Timestamp } from 'firebase-admin/firestore';

export async function fetchHealthLogs(params: {
  scope: AnalyticsRequest['scope'];
  categories: HealthCategory[];
  from: Date;
  to: Date;
}): Promise<HealthLog[]> {
  const db = getFirestore();
  let collectionRef;

  if (params.scope.type === 'member') {
    collectionRef = db
      .collection('customer_progress')
      .doc(params.scope.contactId)
      .collection('health_logs');
  } else if (params.scope.type === 'lineUser') {
    collectionRef = db
      .collection('users')
      .doc(params.scope.socialUserId)
      .collection('health_logs');
  } else {
    // 'all' — collectionGroup
    collectionRef = db.collectionGroup('health_logs');
  }

  // หมายเหตุ: ระบบ "ไม่ใช้ composite index" (ตามที่ Dev Notes ระบุ)
  // ใช้ where เดียว + in-memory filter
  const snap = await collectionRef
    .where('timestamp', '>=', Timestamp.fromDate(params.from))
    .where('timestamp', '<=', Timestamp.fromDate(params.to))
    .orderBy('timestamp', 'asc')
    .get();

  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }) as HealthLog)
    .filter(log => params.categories.includes(log.type));
}
```

### 5.2 Aggregation

```typescript
// src/lib/health-analytics/aggregate.ts

import { linearRegression } from 'simple-statistics'; // หรือเขียน util เอง

export function aggregateLogs(
  logs: HealthLog[],
  granularity: 'day' | 'week' | 'month',
): { metrics: MetricStat[]; timeSeries: TimeSeriesPoint[] } {
  // 1. Group by field — flatten ทุก log.data เป็น { field: [values, ...] }
  const fieldSeries: Record<string, Array<{ ts: Date; value: number }>> = {};

  for (const log of logs) {
    const ts = log.timestamp.toDate();
    for (const [field, value] of Object.entries(log.data ?? {})) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        (fieldSeries[field] ??= []).push({ ts, value });
      }
    }
  }

  // 2. คำนวณสถิติแต่ละ field
  const metrics: MetricStat[] = Object.entries(fieldSeries).map(([field, points]) => {
    const ref = HEALTH_REFERENCE[field];
    const values = points.map(p => p.value);
    const sorted = [...points].sort((a, b) => a.ts.getTime() - b.ts.getTime());

    // Linear regression สำหรับ trend slope
    const slope = points.length >= 2
      ? linearRegression(points.map((p, i) => [i, p.value])).m
      : null;

    return {
      field,
      label: ref?.label_th ?? field,
      unit: ref?.unit,
      primary: {
        count: values.length,
        avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
        min: values.length ? Math.min(...values) : null,
        max: values.length ? Math.max(...values) : null,
        latest: sorted.at(-1)?.value ?? null,
        earliest: sorted[0]?.value ?? null,
        trendSlope: slope,
      },
      compare: null, // เติมตอน compare
      delta: null,
    };
  });

  // 3. Time series — bucketize ตาม granularity
  const timeSeries = bucketize(logs, granularity);

  return { metrics, timeSeries };
}
```

### 5.3 Compute Delta (Before vs After)

```typescript
// src/lib/health-analytics/compare.ts

export function attachComparison(
  primary: MetricStat[],
  compareLogs: HealthLog[],
): MetricStat[] {
  const compareAgg = aggregateLogs(compareLogs, 'day').metrics;
  const compareMap = new Map(compareAgg.map(m => [m.field, m]));

  return primary.map(m => {
    const cmp = compareMap.get(m.field);
    if (!cmp || cmp.primary.avg === null || m.primary.avg === null) {
      return m;
    }

    const ref = HEALTH_REFERENCE[m.field];
    const absolute = m.primary.avg - cmp.primary.avg;
    const percent = (absolute / cmp.primary.avg) * 100;

    let direction: 'up' | 'down' | 'flat' = 'flat';
    if (Math.abs(percent) > 1) direction = absolute > 0 ? 'up' : 'down';

    let isImprovement = false;
    if (ref) {
      if (ref.betterDirection === 'lower') isImprovement = direction === 'down';
      else if (ref.betterDirection === 'higher') isImprovement = direction === 'up';
      else if (ref.target) {
        const [lo, hi] = ref.target;
        const distBefore = Math.min(Math.abs(cmp.primary.avg - lo), Math.abs(cmp.primary.avg - hi));
        const distAfter = Math.min(Math.abs(m.primary.avg - lo), Math.abs(m.primary.avg - hi));
        isImprovement = distAfter < distBefore;
      }
    }

    return {
      ...m,
      compare: { avg: cmp.primary.avg, latest: cmp.primary.latest },
      delta: { absolute, percent, direction, isImprovement },
    };
  });
}
```

### 5.4 Red Flag Detector

```typescript
// src/lib/health-analytics/red-flags.ts

export function detectRedFlags(metrics: MetricStat[]): RedFlag[] {
  const flags: RedFlag[] = [];

  for (const m of metrics) {
    const ref = HEALTH_REFERENCE[m.field];
    if (!ref || m.primary.latest === null) continue;

    const v = m.primary.latest;

    if (ref.criticalHigh !== undefined && v >= ref.criticalHigh) {
      flags.push({
        severity: 'critical', field: m.field,
        message: `${ref.label_th} = ${v} ${ref.unit} อยู่ในระดับวิกฤต (≥${ref.criticalHigh})`,
        evidence: { value: v, threshold: ref.criticalHigh },
      });
    } else if (ref.warningHigh !== undefined && v >= ref.warningHigh) {
      flags.push({
        severity: 'warning', field: m.field,
        message: `${ref.label_th} = ${v} ${ref.unit} เกินเกณฑ์ปกติ`,
        evidence: { value: v, threshold: ref.warningHigh },
      });
    }
    // เช็ค trend ที่แย่ลงเร็ว
    if (m.delta && !m.delta.isImprovement && Math.abs(m.delta.percent) > 15) {
      flags.push({
        severity: 'warning', field: m.field,
        message: `${ref.label_th} แย่ลง ${m.delta.percent.toFixed(1)}% ภายในช่วงที่เลือก`,
      });
    }
  }

  return flags;
}
```

---

## 6. AI Flow (Genkit + Gemini)

### 6.1 Flow Definition

```typescript
// src/ai/flows/health-analytics-flow.ts

import { defineFlow } from '@genkit-ai/flow';
import { gemini15Flash } from '@genkit-ai/googleai'; // หรือ gemini2Flash
import { z } from 'zod';

const HealthAnalyticsInputSchema = z.object({
  language: z.enum(['th', 'en']),
  categories: z.array(z.string()),
  primaryRangeLabel: z.string(),
  compareRangeLabel: z.string().nullable(),

  // ข้อมูลสรุปที่คำนวณแล้ว (ไม่ส่ง raw logs ไปทั้งหมด — เปลือง token)
  metrics: z.array(z.object({
    field: z.string(),
    label: z.string(),
    unit: z.string().optional(),
    primary: z.object({ avg: z.number().nullable(), latest: z.number().nullable(), count: z.number() }),
    compare: z.object({ avg: z.number().nullable() }).nullable(),
    delta: z.object({ percent: z.number(), isImprovement: z.boolean() }).nullable(),
  })),
  redFlags: z.array(z.object({ severity: z.string(), message: z.string() })),
  dataAvailability: z.record(z.string(), z.number()),

  // optional context ของสมาชิก
  memberContext: z.object({
    age: z.number().optional(),
    gender: z.string().optional(),
    goal: z.string().optional(),  // จาก customer_progress
  }).optional(),
});

const HealthAnalyticsOutputSchema = z.object({
  executiveSummary: z.string().max(800),
  perCategory: z.record(z.string(), z.string()),
  insights: z.array(z.string()).min(3).max(8),
  recommendations: z.array(z.object({
    area: z.string(),
    action: z.string(),
    priority: z.enum(['high', 'medium', 'low']),
  })).min(2).max(6),
  healthScore: z.number().min(0).max(100).nullable(),
});

export const healthAnalyticsFlow = defineFlow(
  {
    name: 'healthAnalyticsFlow',
    inputSchema: HealthAnalyticsInputSchema,
    outputSchema: HealthAnalyticsOutputSchema,
  },
  async (input) => {
    const prompt = buildPrompt(input);
    const { output } = await ai.generate({
      model: gemini15Flash,
      prompt,
      output: { schema: HealthAnalyticsOutputSchema },
      config: { temperature: 0.3 },  // ค่อนข้างต่ำ ให้แม่นยำ
    });
    return output!;
  },
);
```

### 6.2 Prompt Template (ภาษาไทย)

```typescript
function buildPrompt(input: HealthAnalyticsInput): string {
  const langInstr = input.language === 'th'
    ? 'ตอบเป็นภาษาไทยทั้งหมด ใช้ภาษาที่เข้าใจง่ายแบบเทรนเนอร์มืออาชีพ'
    : 'Respond in English, professional trainer tone.';

  return `
คุณคือ AI Health Coach ที่ทำหน้าที่วิเคราะห์ข้อมูลสุขภาพของสมาชิกฟิตเนส

${langInstr}

## ขอบเขตการวิเคราะห์
- หมวด: ${input.categories.join(', ')}
- ช่วงเวลาหลัก: ${input.primaryRangeLabel}
${input.compareRangeLabel ? `- เปรียบเทียบกับ: ${input.compareRangeLabel}` : ''}

## ข้อมูลที่มี
จำนวน records ในแต่ละหมวด:
${Object.entries(input.dataAvailability).map(([k, v]) => `- ${k}: ${v} records`).join('\n')}

## ตัวชี้วัดสำคัญ (สรุปแล้ว)
${input.metrics.map(m => {
  const delta = m.delta
    ? ` | เปลี่ยนแปลง: ${m.delta.percent > 0 ? '+' : ''}${m.delta.percent.toFixed(1)}% ${m.delta.isImprovement ? '(ดีขึ้น ✓)' : '(แย่ลง ✗)'}`
    : '';
  return `- ${m.label}: ค่าล่าสุด=${m.primary.latest ?? 'N/A'} | ค่าเฉลี่ย=${m.primary.avg?.toFixed(2) ?? 'N/A'} ${m.unit ?? ''}${delta}`;
}).join('\n')}

## สัญญาณเตือน
${input.redFlags.length > 0 ? input.redFlags.map(f => `- [${f.severity.toUpperCase()}] ${f.message}`).join('\n') : 'ไม่มี'}

${input.memberContext ? `## ข้อมูลสมาชิก
- เพศ: ${input.memberContext.gender ?? '-'}
- อายุ: ${input.memberContext.age ?? '-'}
- เป้าหมาย: ${input.memberContext.goal ?? '-'}` : ''}

## งานของคุณ

ส่งกลับเป็น JSON ที่ตรงกับ schema ตามนี้:

1. **executiveSummary** (สั้น ๆ 3-5 ประโยค) — สรุปภาพรวมสุขภาพในช่วงนี้
2. **perCategory** — สรุปแยกตามหมวด (key เป็น food/inbody/smartwatch/bloodtest เท่าที่มีข้อมูล)
3. **insights** (3-8 ข้อ) — ข้อสังเกตเชิงลึก เช่น "น้ำหนักลดแต่ % muscle ก็ลดด้วย บ่งชี้การลดน้ำหนักที่ไม่สมดุล"
4. **recommendations** (2-6 ข้อ) — คำแนะนำที่ปฏิบัติได้จริง พร้อม priority
5. **healthScore** (0-100) — คะแนนรวมโดยพิจารณาจาก red flags + การ improvement

ข้อห้าม:
- ห้ามให้คำวินิจฉัยทางการแพทย์ (ใช้คำว่า "อาจ", "ควรปรึกษาแพทย์" แทน)
- ห้ามแต่งข้อมูลที่ไม่มีใน input
- ถ้าข้อมูลน้อยเกินไป (เช่น <3 records) ให้ระบุไว้ใน insight
`;
}
```

---

## 7. Server Action

```typescript
// src/actions/health-analytics-actions.ts
'use server';

import { AnalyticsRequestSchema, type AnalyticsReport } from '@/lib/types/health-analytics';
import { fetchHealthLogs } from '@/lib/health-analytics/fetch-logs';
import { aggregateLogs } from '@/lib/health-analytics/aggregate';
import { attachComparison } from '@/lib/health-analytics/compare';
import { detectRedFlags } from '@/lib/health-analytics/red-flags';
import { healthAnalyticsFlow } from '@/ai/flows/health-analytics-flow';
import { hashRequest, getCachedReport, saveReport } from '@/lib/health-analytics/cache';
import { getCurrentUser } from '@/lib/auth';
import crypto from 'crypto';

export async function runHealthAnalytics(
  rawInput: unknown,
): Promise<{ ok: true; report: AnalyticsReport } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'Unauthorized' };

  const parsed = AnalyticsRequestSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: parsed.error.message };
  const req = parsed.data;

  // 1. Check cache
  const cacheKey = hashRequest(req);
  const cached = await getCachedReport(cacheKey);
  if (cached) return { ok: true, report: cached };

  try {
    // 2. Fetch logs
    const primaryLogs = await fetchHealthLogs({
      scope: req.scope,
      categories: req.categories,
      from: new Date(req.primaryRange.from),
      to: new Date(req.primaryRange.to),
    });

    // 3. Resolve compare range
    let compareLogs: HealthLog[] = [];
    let compareLabel: string | null = null;
    if (req.compareMode.type !== 'none') {
      const compareRange = req.compareMode.type === 'custom'
        ? req.compareMode.compareRange
        : derivePreviousPeriod(req.primaryRange);  // util ที่คำนวณช่วงก่อนหน้า
      compareLogs = await fetchHealthLogs({
        scope: req.scope,
        categories: req.categories,
        from: new Date(compareRange.from),
        to: new Date(compareRange.to),
      });
      compareLabel = compareRange.label ?? `${compareRange.from} – ${compareRange.to}`;
    }

    // 4. Aggregate + compare
    const { metrics: rawMetrics, timeSeries } = aggregateLogs(primaryLogs, req.granularity);
    const metrics = compareLogs.length > 0
      ? attachComparison(rawMetrics, compareLogs)
      : rawMetrics;

    // 5. Red flags
    const redFlags = detectRedFlags(metrics);

    // 6. AI analysis
    const aiOut = await healthAnalyticsFlow({
      language: req.language,
      categories: req.categories,
      primaryRangeLabel: req.primaryRange.label ?? '',
      compareRangeLabel: compareLabel,
      metrics: metrics.map(m => ({
        field: m.field, label: m.label, unit: m.unit,
        primary: { avg: m.primary.avg, latest: m.primary.latest, count: m.primary.count },
        compare: m.compare,
        delta: m.delta,
      })),
      redFlags: redFlags.map(f => ({ severity: f.severity, message: f.message })),
      dataAvailability: countByCategory(primaryLogs),
      memberContext: await loadMemberContext(req.scope),
    });

    // 7. Build report
    const report: AnalyticsReport = {
      reportId: crypto.randomUUID(),
      generatedAt: new Date().toISOString(),
      request: req,
      dataAvailability: countByCategory(primaryLogs),
      metrics, timeSeries,
      aiAnalysis: aiOut,
      redFlags,
    };

    await saveReport(cacheKey, report);
    return { ok: true, report };
  } catch (err: any) {
    console.error('[health-analytics] error', err);
    return { ok: false, error: err.message ?? 'Internal error' };
  }
}
```

---

## 8. Frontend UI/UX

### 8.1 Route

```
/health-analytics                       ← เลือกสมาชิก หรือ "ทุกคน"
/health-analytics/[contactId]           ← เจาะจงสมาชิก
```

### 8.2 หน้าจอ (Wireframe)

```
┌──────────────────────────────────────────────────────────────────┐
│  📊 AI Health Analytics                          [คุณ สมชาย ใจดี] │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  STEP 1 — เลือกหมวดที่จะวิเคราะห์                                  │
│   ☑ 🍱 Food    ☑ 📋 InBody    ☐ ⌚ Smartwatch    ☑ 🩸 Bloodtest │
│                                                                  │
│  STEP 2 — ช่วงเวลา                                                │
│   [ 7 วัน ] [ 30 วัน ] [ 90 วัน ] [ 6 เดือน ] [1 ปี] [กำหนดเอง]   │
│   จาก: [ 2026-02-24 ▼ ]   ถึง: [ 2026-05-24 ▼ ]                  │
│                                                                  │
│  STEP 3 — เปรียบเทียบ Before/After ?                              │
│   ( ) ไม่เปรียบเทียบ                                              │
│   (•) เทียบกับช่วงก่อนหน้าอัตโนมัติ                                │
│   ( ) กำหนดช่วงเปรียบเทียบเอง                                     │
│       └─ จาก [ ___ ]  ถึง [ ___ ]                                │
│                                                                  │
│  STEP 4 — ความละเอียด: ( ) วัน  (•) สัปดาห์  ( ) เดือน              │
│                                                                  │
│           [  🚀 วิเคราะห์ด้วย AI  ]                                │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

ผลลัพธ์ (หลังกดวิเคราะห์):

```
┌──────────────────────────────────────────────────────────────────┐
│  📊 ผลการวิเคราะห์ — 90 วันล่าสุด (เทียบกับ 90 วันก่อนหน้า)        │
│  สร้างเมื่อ: 24 พ.ค. 2026 14:32   [📥 PDF] [📥 CSV] [🔄 Refresh]   │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  🎯 Health Score: 78 / 100  (ดีขึ้น +6 จากช่วงก่อน)               │
│                                                                  │
│  📝 Executive Summary                                            │
│  ในช่วง 90 วันที่ผ่านมา สมชายมีน้ำหนักลดลง 3.2 kg (-4.1%)        │
│  มวลกล้ามเนื้อเพิ่ม 0.8 kg และ HbA1c ลดจาก 6.2% → 5.8%...        │
│                                                                  │
│  ⚠️ Red Flags (1)                                                │
│   • [WARNING] LDL = 165 mg/dL (เกินเกณฑ์ปกติ 100)                │
│                                                                  │
├──────────────────────────────────────────────────────────────────┤
│  📋 Comparison Table                                             │
│                                                                  │
│  Metric          Before    After    Change    Status            │
│  น้ำหนัก          78.5      75.3     -4.1%      🟢 ดีขึ้น          │
│  PBF             24.5      22.1     -9.8%      🟢 ดีขึ้น          │
│  SMM             32.0      32.8     +2.5%      🟢 ดีขึ้น          │
│  HbA1c           6.2       5.8      -6.5%      🟢 ดีขึ้น          │
│  LDL             142       165      +16.2%     🔴 แย่ลง          │
│  Resting HR      72        68       -5.6%      🟢 ดีขึ้น          │
│  Sleep (avg)     6.2 h     7.1 h    +14.5%     🟢 ดีขึ้น          │
│                                                                  │
├──────────────────────────────────────────────────────────────────┤
│  📈 Trend Charts  [Tabs: น้ำหนัก | HbA1c | LDL | Sleep | ...]    │
│  (Recharts line chart, before line สีเทาจาง, after สีน้ำเงิน)    │
├──────────────────────────────────────────────────────────────────┤
│  💡 AI Insights                                                  │
│   1. การลดน้ำหนักของคุณเป็นแบบสมดุล (ไขมันลด มวลกล้ามเพิ่ม)      │
│   2. ค่า HbA1c ลดลงสะท้อนการควบคุมน้ำตาลที่ดีขึ้น...                │
│   3. LDL ที่สูงขึ้นน่าเป็นห่วง อาจสัมพันธ์กับอาหารช่วงหลัง...        │
│                                                                  │
│  🎯 Recommendations                                              │
│   🔴 HIGH — โภชนาการ: ลดอาหารทอดและไขมันอิ่มตัว                  │
│   🟡 MED  — การออกกำลังกาย: เพิ่ม cardio 2 วัน/สัปดาห์            │
│   🟢 LOW  — การนอน: รักษาระดับ 7+ ชม. ต่อไป                        │
└──────────────────────────────────────────────────────────────────┘
```

### 8.3 Component Structure

```
src/app/health-analytics/
   page.tsx                              ← Selector (เลือก member / all)
   [contactId]/
      page.tsx                           ← Main page

src/components/health-analytics/
   AnalyticsFilterForm.tsx               ← STEP 1-4 form (controlled component)
   AnalyticsReportView.tsx               ← แสดงผล report
   ComparisonTable.tsx                   ← ตาราง Before/After
   TrendChartTabs.tsx                    ← Recharts + tabs
   RedFlagsList.tsx                      ← list สัญญาณเตือน
   InsightsPanel.tsx                     ← AI insights + recommendations
   HealthScoreCard.tsx                   ← Big number + delta arrow
   ExportButtons.tsx                     ← PDF / CSV
```

---

## 9. Permissions

| Role | สิ่งที่ทำได้ |
|---|---|
| Member (self) | ดูของตัวเองเท่านั้น (`scope.contactId === self`) |
| Trainer | ดูสมาชิกที่ assigned ให้ตัวเอง |
| Admin / Manager | ดูทุกคนในสาขาตัวเอง + scope: 'all' (เฉพาะ branch) |
| Super Admin | ดูทุกอย่างได้ |

ตรวจสิทธิ์ใน `runHealthAnalytics()` ก่อนทุก query โดยใช้ pattern เดียวกับ `sendSocialReply`

---

## 10. Edge Cases & Error Handling

| กรณี | การจัดการ |
|---|---|
| ไม่มี record ในช่วงที่เลือก | คืน `dataAvailability` ที่เป็น 0 + AI ตอบ "ข้อมูลไม่เพียงพอ" + UI แสดง empty state |
| มีแค่ 1 record | ไม่คำนวณ trend slope, ไม่แสดง delta, AI ระบุ "ต้องการข้อมูลเพิ่ม" |
| Compare range ไม่มีข้อมูล | แสดงเฉพาะ primary, ปิด comparison columns |
| AI fail | คืน report ที่มี metrics + redFlags แต่ `aiAnalysis = { executiveSummary: 'AI วิเคราะห์ไม่สำเร็จ', ... }` |
| Firestore quota exceeded | Retry 1 ครั้ง + คืน error เป็น string ปกติ |
| Bloodtest record มี field ผสม Chemistry + CBC | aggregate รวมเลย — schema มัน flatten อยู่แล้วใน `log.data` |

---

## 11. Performance Considerations

1. **Lazy load AI** — query + aggregate ก่อน แสดง chart ทันที, แล้วค่อยเรียก AI (loading state แยก)
2. **Cache report 30 วัน** ตาม TTL policy ของ Firestore
3. **Limit fetch** — ถ้าเลือกช่วง >1 ปี เตือนผู้ใช้และ cap ที่ 1,000 records
4. **Down-sample time series** — ถ้า >100 buckets ให้ aggregate เป็น month
5. **Send to AI: summarized data only** — ไม่ส่ง raw logs (ประหยัด token ~80%)

---

## 12. ลำดับการพัฒนา (Implementation Order)

1. ✅ สร้าง `src/lib/types/health-analytics.ts` (schemas)
2. ✅ สร้าง `src/lib/constants/health-reference.ts` (reference ranges)
3. ✅ เขียน `fetchHealthLogs`, `aggregateLogs`, `attachComparison`, `detectRedFlags`
4. ✅ เขียน unit tests สำหรับ aggregation logic (สำคัญที่สุด ทดสอบง่าย)
5. ✅ สร้าง AI flow `healthAnalyticsFlow`
6. ✅ Server action `runHealthAnalytics`
7. ✅ Frontend: filter form + report view (mock data ก่อน)
8. ✅ เชื่อมต่อจริง + cache layer
9. ✅ Export PDF/CSV
10. ✅ Permissions + audit log

---

## 13. ตัวอย่าง JSON ที่ระบบส่งกลับ

```json
{
  "reportId": "rpt_01HXY...",
  "generatedAt": "2026-05-24T07:32:11Z",
  "dataAvailability": { "food": 47, "inbody": 6, "smartwatch": 0, "bloodtest": 2 },
  "metrics": [
    {
      "field": "weight",
      "label": "น้ำหนัก",
      "unit": "kg",
      "primary": { "count": 6, "avg": 76.2, "min": 75.3, "max": 77.8, "latest": 75.3, "earliest": 77.8, "trendSlope": -0.42 },
      "compare": { "avg": 78.9, "latest": 78.5 },
      "delta": { "absolute": -2.7, "percent": -3.42, "direction": "down", "isImprovement": true }
    }
  ],
  "timeSeries": [
    { "bucket": "2026-W08", "values": { "weight": 78.5, "calories": 1850 } }
  ],
  "aiAnalysis": {
    "executiveSummary": "ในช่วง 90 วันที่ผ่านมา...",
    "perCategory": {
      "food": "...",
      "inbody": "...",
      "bloodtest": "..."
    },
    "insights": [
      "น้ำหนักลดอย่างต่อเนื่อง (-3.4%) ในขณะที่มวลกล้ามเนื้อเพิ่ม +2.5%",
      "..."
    ],
    "recommendations": [
      { "area": "โภชนาการ", "action": "ลดไขมันอิ่มตัว", "priority": "high" }
    ],
    "healthScore": 78
  },
  "redFlags": [
    { "severity": "warning", "field": "ldlCholesterol", "message": "LDL = 165 mg/dL เกินเกณฑ์ปกติ" }
  ]
}
```

---

## 14. สิ่งที่ต้องตัดสินใจก่อนเขียนโค้ดจริง

1. **Health Score formula** — สูตรคิดคะแนน 0-100 อยากใช้แบบไหน? (ตัวอย่าง: deduct จาก red flags + bonus จาก improvements)
2. **PDF Export** — ใช้ react-pdf หรือ headless Chrome (Puppeteer)?
3. **เปรียบเทียบ "all members"** — เปรียบเทียบกับใคร? (ค่าเฉลี่ยทั้งระบบ / สาขา / กลุ่มเป้าหมาย?)
4. **Notification** — ถ้าเจอ red flag critical ส่ง LINE หาแอดมิน/เทรนเนอร์อัตโนมัติไหม?
5. **i18n** — รองรับแค่ TH/EN หรือเพิ่ม CN/JP?

---

**End of Design Document**
