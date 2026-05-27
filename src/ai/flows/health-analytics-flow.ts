'use server';

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const HealthAnalyticsInputSchema = z.object({
  userName: z.string(),
  categories: z.array(z.string()),
  primaryRangeLabel: z.string(),
  compareRangeLabel: z.string().nullable().optional(),
  metrics: z.array(z.object({
    field: z.string(),
    label: z.string(),
    unit: z.string().optional(),
    primaryAvg: z.number().nullable(),
    primaryLatest: z.number().nullable(),
    compareAvg: z.number().nullable().optional(),
    deltaPercent: z.number().nullable().optional(),
    isImprovement: z.boolean().nullable().optional(),
    // Enriched statistical fields:
    count: z.number().optional().describe('Number of records used for primary period'),
    baselineSmoothed: z.number().nullable().optional().describe('Smoothed baseline (avg of first ~30% records)'),
    latestSmoothed: z.number().nullable().optional().describe('Smoothed latest (avg of last ~30% records)'),
    weeklySlope: z.number().nullable().optional().describe('Linear regression slope per week — true trend'),
    isVolatile: z.boolean().optional().describe('True if CV > 15% — values fluctuate, trend less reliable'),
    method: z.enum(['single', 'pair', 'smoothed']).optional(),
  })),
  redFlags: z.array(z.object({
    severity: z.string(),
    message: z.string(),
  })),
  dataAvailability: z.object({
    food: z.number(),
    inbody: z.number(),
    smartwatch: z.number(),
    bloodtest: z.number(),
  }),
});

const HealthAnalyticsOutputSchema = z.object({
  executiveSummary: z.string().describe('Summary of overall health 3-5 sentences in Thai'),
  insights: z.array(z.object({
    text: z.string().describe('The insight/observation in Thai'),
    reference: z.string().optional().describe('Scientific theory/guideline that supports this insight (e.g., "WHO 2020 Cholesterol Guidelines", "ADA 2024 Diabetes Standards", "ACSM Resistance Training")'),
  })).describe('3-6 deep insights, each with scientific reference'),
  recommendations: z.array(z.object({
    area: z.string(),
    action: z.string(),
    priority: z.enum(['high', 'medium', 'low']),
    reference: z.string().optional().describe('Scientific/clinical guideline reference for this recommendation'),
  })).describe('2-5 actionable recommendations with priority + reference'),
  healthScore: z.number().min(0).max(100).describe('Overall health score 0-100'),
  healthScoreDelta: z.number().describe('Change in health score vs compare period (e.g., +6 or -3)'),
  scientificBasis: z.array(z.object({
    topic: z.string().describe('e.g., "การวิเคราะห์ HbA1c"'),
    standard: z.string().describe('Reference standard, e.g., "ADA 2024 Standards of Medical Care in Diabetes"'),
    summary: z.string().describe('Brief explanation in Thai of what this standard says'),
  })).optional().describe('Scientific basis/citations used in this analysis (1-5 items)'),
  muscleAnalysis: z.object({
    currentStatus: z.string().describe('สถานะกล้ามเนื้อปัจจุบันแบบสรุป 2-3 ประโยค (เช่น "SMM 28.5 kg ต่ำกว่ามาตรฐาน 5%, LBM อยู่ในเกณฑ์ดี")'),
    strengths: z.array(z.string()).describe('จุดแข็งของกล้ามเนื้อ/ค่าที่ดี 1-4 ข้อ — ระบุค่าจริงและทำไมถึงดี'),
    weaknesses: z.array(z.string()).describe('จุดที่ต้องปรับปรุง 1-4 ข้อ — ระบุค่าจริงและผลกระทบ'),
    muscleGrowthPlan: z.object({
      training: z.array(z.object({
        action: z.string().describe('แผนการเทรน (เช่น "เพิ่ม Compound Lifts: Squat, Deadlift, Bench Press 3 ครั้ง/สัปดาห์, 4 set x 6-8 reps")'),
        reference: z.string().optional().describe('อ้างอิง เช่น "ACSM 2021 Position Stand: Progression Models in Resistance Training"'),
      })).describe('แผนเทรนนิ่ง 2-4 ข้อ'),
      nutrition: z.array(z.object({
        action: z.string().describe('แผนโภชนาการ (เช่น "เพิ่มโปรตีนเป็น 1.6-2.2 g/kg/วัน = 110-150 g, แบ่ง 4-5 มื้อ")'),
        reference: z.string().optional().describe('อ้างอิง เช่น "ISSN 2017 Protein Position Stand", "Morton et al. 2018 BJSM"'),
      })).describe('แผนโภชนาการ 2-4 ข้อ'),
      recovery: z.array(z.object({
        action: z.string().describe('แผนฟื้นฟู (เช่น "นอน 7-9 ชม./คืน, ทำ Deload ทุก 4-6 สัปดาห์")'),
        reference: z.string().optional(),
      })).describe('แผนพักฟื้น 1-3 ข้อ'),
    }),
    emsRecommendation: z.object({
      shouldUse: z.boolean().describe('แนะนำให้ใช้ EMS หรือไม่ (true = แนะนำ, false = ไม่จำเป็น/ไม่เหมาะ)'),
      priority: z.enum(['high', 'medium', 'low', 'optional']).describe('ระดับความสำคัญ: high=ควรใช้แน่นอน, medium=ใช้เสริม, low=ใช้เป็น option, optional=ไม่จำเป็น'),
      reasoning: z.string().describe('เหตุผลที่แนะนำ/ไม่แนะนำ (อ้างอิงค่าจริง เช่น "SMM ต่ำ + เวลาออกกำลังน้อย → EMS ช่วยกระตุ้นกล้ามเนื้อมัดลึกได้")'),
      protocol: z.string().describe('โปรโตคอลที่แนะนำ เช่น "20 นาที × 2 ครั้ง/สัปดาห์ ติดต่อกัน 8-12 สัปดาห์, ความถี่ 70-85 Hz สำหรับ hypertrophy"'),
      targetMuscles: z.array(z.string()).describe('กลุ่มกล้ามเนื้อที่ควรเน้น 3-6 ตัว เช่น ["Glutes", "Quadriceps", "Core", "Latissimus", "Pectorals"]'),
      expectedBenefits: z.array(z.string()).describe('ประโยชน์ที่คาดว่าจะได้ 2-4 ข้อ เช่น "เพิ่ม muscle fiber recruitment 30%, ประหยัดเวลา 70%"'),
      cautions: z.array(z.string()).describe('ข้อควรระวัง 1-3 ข้อ เช่น "ห้ามใช้ในผู้มี pacemaker, ผู้เป็นโรคหัวใจรุนแรง, ตั้งครรภ์"'),
      combineWith: z.string().describe('วิธีผสานกับแผนปกติ เช่น "ทำ EMS ในวันพัก resistance training, หรือเสริมท้าย session 15 นาที"'),
      reference: z.string().optional().describe('อ้างอิง เช่น "Kemmler W. et al. 2018 J Sports Sci & Med — WB-EMS shows comparable muscle gain to conventional training in 20 min/wk"'),
    }).optional().describe('คำแนะนำเรื่อง Electrical Muscle Stimulation (EMS) — ให้เสมอเมื่อมี muscleAnalysis'),
    expectedTimeline: z.string().describe('คาดการณ์เวลาเห็นผล เช่น "ภายใน 8-12 สัปดาห์ สามารถเพิ่ม SMM ได้ 0.5-1.5 kg ถ้าทำตามแผน"'),
    keyMetricsToTrack: z.array(z.string()).describe('ค่าที่ควรติดตามเพื่อวัดผล 3-5 ตัว เช่น "SMM, LBM, Body Fat %, Strength (1RM), Protein Intake"'),
  }).optional().describe('การวิเคราะห์กล้ามเนื้อแบบละเอียด — เน้นแนวทางสร้างกล้ามเนื้อ จะมีเสมอถ้ามี InBody/composition data'),
});

export const runHealthAnalyticsFlow = ai.defineFlow(
  {
    name: 'runHealthAnalyticsFlow',
    inputSchema: HealthAnalyticsInputSchema,
    outputSchema: HealthAnalyticsOutputSchema,
  },
  async (input) => {
    const metricsText = input.metrics.map(m => {
      const parts: string[] = [`- **${m.label}** (n=${m.count ?? 1})`];
      if (m.method === 'smoothed' && m.baselineSmoothed != null && m.latestSmoothed != null) {
        // Rich statistical info
        parts.push(`  • Baseline (avg ของช่วงต้น): ${m.baselineSmoothed.toFixed(2)} ${m.unit ?? ''}`);
        parts.push(`  • Latest (avg ของช่วงท้าย): ${m.latestSmoothed.toFixed(2)} ${m.unit ?? ''}`);
        if (m.weeklySlope != null) {
          const slopeText = m.weeklySlope > 0 ? '+' : '';
          parts.push(`  • แนวโน้ม (Linear Regression): ${slopeText}${m.weeklySlope.toFixed(3)} ${m.unit ?? ''}/สัปดาห์`);
        }
        if (m.isVolatile) {
          parts.push(`  • ⚠️ ค่าผันผวนสูง (volatility >15%) — แนวโน้มอาจไม่เสถียร`);
        }
      } else {
        // Limited data
        parts.push(`  • ค่าล่าสุด: ${m.primaryLatest ?? 'N/A'} ${m.unit ?? ''}`);
        parts.push(`  • เฉลี่ย: ${m.primaryAvg?.toFixed(2) ?? 'N/A'} ${m.unit ?? ''}`);
        parts.push(`  • ⚠️ ข้อมูลน้อย (${m.count ?? 1} records) — ไม่สามารถดูแนวโน้มได้`);
      }
      if (m.deltaPercent !== null && m.deltaPercent !== undefined) {
        parts.push(`  • Δ ${m.deltaPercent > 0 ? '+' : ''}${m.deltaPercent.toFixed(1)}% ${m.isImprovement ? '(ดีขึ้น ✓)' : '(แย่ลง ✗)'}`);
      }
      return parts.join('\n');
    }).join('\n\n');

    const flagsText = input.redFlags.length > 0
      ? input.redFlags.map(f => `- [${f.severity.toUpperCase()}] ${f.message}`).join('\n')
      : 'ไม่มี';

    const prompt = `คุณคือ AI Health Coach ของ SpaceGym มืออาชีพและเข้าใจง่าย ตอบเป็นภาษาไทยทั้งหมด

## ลูกค้า
${input.userName}

## ขอบเขตการวิเคราะห์
- หมวด: ${input.categories.join(', ')}
- ช่วงเวลาหลัก: ${input.primaryRangeLabel}
${input.compareRangeLabel ? `- เปรียบเทียบกับ: ${input.compareRangeLabel}` : ''}

## ข้อมูลที่มี
- Food: ${input.dataAvailability.food} records
- InBody: ${input.dataAvailability.inbody} records
- Smartwatch: ${input.dataAvailability.smartwatch} records
- Bloodtest: ${input.dataAvailability.bloodtest} records

## ตัวชี้วัด (สรุปแล้ว — ใช้เทคนิค Smoothing + Linear Regression + Outlier Filtering)
${metricsText || '- ไม่มีข้อมูล'}

**หมายเหตุการอ่านค่า:**
- *Baseline* = ค่าเฉลี่ยของบันทึกช่วงต้น (~30% แรก) หลังตัด outlier — เป็นจุดเริ่มต้นที่เชื่อถือได้
- *Latest* = ค่าเฉลี่ยของบันทึกช่วงท้าย (~30% สุดท้าย) — สะท้อนสถานะปัจจุบัน ไม่ใช่ค่าผันผวนชั่วคราว
- *แนวโน้ม (Linear Regression)* = ความชันต่อสัปดาห์จากเส้นถดถอย — ใช้สื่อสารแนวโน้มจริง เช่น "ลดลง 0.45 kg/สัปดาห์ ตลอด 12 ครั้ง"
- ถ้ามีเครื่องหมาย ⚠️ ค่าผันผวนสูง ให้แจ้งลูกค้าว่าแนวโน้มอาจไม่นิ่ง ควรติดตามต่อ

## สัญญาณเตือน
${flagsText}

## งานของคุณ
1. **executiveSummary**: สรุปสุขภาพภาพรวม 3-5 ประโยค กระชับ เข้าใจง่าย
2. **insights**: ข้อสังเกตเชิงลึก 3-6 ข้อ — แต่ละข้อต้องระบุ **reference** อ้างอิงทฤษฎี/แนวทางที่ใช้ เช่น:
   - "WHO 2020 Cardiovascular Disease Guidelines"
   - "ADA 2024 Standards of Medical Care in Diabetes" (สำหรับ HbA1c, Glucose)
   - "ACC/AHA 2018 Cholesterol Guidelines" (สำหรับ LDL, HDL, Triglyceride)
   - "ACSM Position Stand 2019" (สำหรับ Exercise, Body Composition)
   - "Mifflin-St Jeor Equation" (สำหรับ BMR)
   - "NIH NHLBI BMI Classification" (สำหรับ BMI/PBF)
   - "KDIGO 2024" (สำหรับ Kidney/eGFR)
   - "AASM Sleep Duration Recommendations" (สำหรับการนอน)
   - "Park Y. et al., 2020, J Nutr" (สำหรับ Macronutrient)
3. **recommendations**: คำแนะนำที่ปฏิบัติได้ 2-5 ข้อ พร้อม priority (high/medium/low) + reference อ้างอิง
4. **healthScore**: คะแนนสุขภาพรวม 0-100 (พิจารณาจาก red flags, การ improvement)
5. **healthScoreDelta**: ผลต่างคะแนนเทียบช่วงก่อนหน้า (ตัวเลข +/-)
6. **scientificBasis**: ระบุ 1-5 หลักการ/มาตรฐานทางการแพทย์ที่ใช้ในการวิเคราะห์รายงานนี้ (topic, standard, summary)
   ตัวอย่าง: { topic: "การวิเคราะห์น้ำตาลในเลือด", standard: "ADA 2024 Standards of Care", summary: "American Diabetes Association กำหนดเกณฑ์ HbA1c < 5.7% เป็นปกติ, 5.7-6.4% เสี่ยงเบาหวาน, ≥6.5% เป็นเบาหวาน" }

7. **muscleAnalysis** (สำคัญมาก — ให้เสมอถ้ามีข้อมูล InBody, น้ำหนัก, หรือ body composition):
   วิเคราะห์เรื่องกล้ามเนื้อโดยเฉพาะ ใช้ค่าต่อไปนี้ในการพิจารณา:
   - **SMM (Skeletal Muscle Mass)**: ค่ามวลกล้ามเนื้อโครงสร้าง — ผู้ชายควร ≥ 35 kg, ผู้หญิง ≥ 25 kg (ขึ้นกับความสูง)
   - **LBM (Lean Body Mass / Fat-Free Mass)**: น้ำหนักไม่รวมไขมัน — เป้าหมายคือเพิ่มขึ้น
   - **PBF (Percent Body Fat)**: ผู้ชาย 10-20% ดี, ผู้หญิง 18-28% ดี
   - **BMR**: bigger SMM → bigger BMR
   - **Protein Intake** (จาก Food): เป้า 1.6-2.2 g/kg/วัน สำหรับสร้างกล้ามเนื้อ (ISSN 2017, Morton BJSM 2018)
   - **Workout duration / Steps** (จาก Smartwatch): บ่งบอกการมี resistance training สม่ำเสมอหรือไม่
   - **Hemoglobin, Iron** (จาก Bloodtest): low Hb = แรงเทรนต่ำ
   - **Total Protein, Albumin** (จาก Bloodtest): สะท้อนภาวะโปรตีนรวม

   ต้องให้คำแนะนำที่ **เฉพาะเจาะจงเชิงปริมาณ** เช่น:
   - Training: "เพิ่ม Compound Lifts (Squat, Deadlift, Bench Press, Row) 3-4 ครั้ง/สัปดาห์, 3-5 set x 6-12 reps, RPE 7-9 — เพิ่มน้ำหนัก 2.5 kg/สัปดาห์ตามหลัก Progressive Overload" + ref "ACSM 2021 Progression Models in Resistance Training"
   - Nutrition: "เพิ่มโปรตีนจาก ~80 g เป็น 120-140 g/วัน (1.8 g/kg) แบ่ง 4 มื้อ ๆ ละ 30-40 g (อกไก่ 150 g = 35 g protein, ไข่ 3 ฟอง = 18 g)" + ref "Morton et al. 2018 BJSM Meta-analysis"
   - Recovery: "นอน 7-9 ชม./คืน เพื่อ growth hormone optimal release, Deload week ทุก 4-6 สัปดาห์" + ref "AASM 2015 Sleep Recommendations"
   - expectedTimeline: "ภายใน 8-12 สัปดาห์ คาดว่าจะเพิ่ม SMM 0.5-1.5 kg (rate ที่ realistic = 0.25-0.5% bodyweight/สัปดาห์ ตาม Schoenfeld 2017)"
   - keyMetricsToTrack: ["SMM (InBody)", "LBM", "Body Fat %", "1RM Squat/Bench", "Protein intake g/kg/day", "Workout volume sets/week"]

   **strengths** ต้องระบุค่าจริง เช่น "SMM 32 kg อยู่ในระดับ Athletic สำหรับชายไทยสูง 175 cm (มาตรฐาน 30-34 kg)"
   **weaknesses** ต้องระบุค่าจริง+ผลกระทบ เช่น "PBF 28% สูงกว่ามาตรฐาน — กระทบ insulin sensitivity และลด anabolic response (ตาม Hectorne et al. 2020)"

   **emsRecommendation (Electrical Muscle Stimulation) — สำคัญ ใส่เสมอเมื่อมี muscleAnalysis:**
   EMS = เทคโนโลยีกระตุ้นกล้ามเนื้อด้วยกระแสไฟฟ้าความถี่ต่ำ ทำให้กล้ามเนื้อหดตัว-คลายตัวเหมือนการออกกำลังกาย แต่กระตุ้นได้ลึกถึง deep muscle fibers ที่การเทรนปกติเข้าไม่ถึง — Whole-Body EMS (WB-EMS) 20 นาที 1-2 ครั้ง/สัปดาห์ ให้ผลเทียบเท่า resistance training หลายชั่วโมง (Kemmler 2018 JSSM, Filipovic 2012)
   
   **กรณีที่ควรแนะนำ EMS (priority=high/medium):**
   - SMM ต่ำกว่ามาตรฐาน หรือ LBM ลดลง → EMS เพิ่ม motor unit recruitment ได้ 30% มากกว่า voluntary contraction
   - PBF สูง + ต้องการ recomposition → EMS ช่วยเผาผลาญและสร้างกล้ามเนื้อพร้อมกัน
   - ลูกค้าเวลาน้อย (workout duration จาก smartwatch ต่ำ) → 20 นาที = ผลเท่าหลายชั่วโมง
   - ผู้สูงวัย/มีปัญหาข้อ → EMS โหลดข้อต่อน้อยกว่า resistance training
   - กล้ามเนื้อ Core/Glutes/Back อ่อนแอ → EMS เข้าถึงกล้ามเนื้อมัดลึกได้ดี
   - Plateau (น้ำหนักไม่ลด/กล้ามเนื้อไม่เพิ่ม) → EMS เป็น novel stimulus
   
   **กรณีที่ไม่แนะนำ EMS (priority=low/optional):**
   - SMM ปกติ + เทรนสม่ำเสมออยู่แล้ว → แค่เสริม optional
   - มี contraindication (pacemaker, โรคหัวใจรุนแรง, ลมชัก, ตั้งครรภ์, ผิวหนังอักเสบบริเวณติด electrode, fever)
   
   ตัวอย่าง emsRecommendation ที่ดี:
   {
     shouldUse: true,
     priority: "high",
     reasoning: "SMM 28 kg ต่ำกว่ามาตรฐาน 5% + Workout duration เฉลี่ย 25 นาที/วัน (ต่ำ) → EMS แก้ทั้งสองได้พร้อมกัน: เพิ่ม muscle activation และประหยัดเวลา",
     protocol: "WB-EMS 20 นาที × 2 ครั้ง/สัปดาห์, ใช้ความถี่ 70-85 Hz, pulse width 350-400 μs, on/off ratio 4:4 sec — ติดต่อกัน 8-12 สัปดาห์ ตาม Kemmler Protocol",
     targetMuscles: ["Glutes", "Quadriceps", "Hamstrings", "Core (Rectus Abdominis + Obliques)", "Latissimus Dorsi", "Pectorals"],
     expectedBenefits: ["เพิ่ม motor unit recruitment 30% มากกว่า voluntary", "ประหยัดเวลา 70% เทียบ resistance training", "กระตุ้น deep muscle fibers ที่เทรนปกติเข้าไม่ถึง", "เพิ่ม SMM 0.8-1.2 kg ใน 12 สัปดาห์ (Kemmler 2016)"],
     cautions: ["ห้ามใช้ในผู้มี pacemaker หรืออุปกรณ์ไฟฟ้าฝังในร่างกาย", "ห้ามใช้หากตั้งครรภ์/มีโรคลมชัก/ไข้สูง", "ดื่มน้ำมากก่อน-หลัง session เพื่อป้องกัน CK สูง (rhabdomyolysis risk)"],
     combineWith: "ทำ EMS วัน Pull (จันทร์-พฤหัส) สลับกับ Free-weight training วัน Push (อังคาร-ศุกร์) — รวม 4 sessions/สัปดาห์ + พัก 1-2 วัน",
     reference: "Kemmler W. et al. 2018 J Sports Sci & Med — WB-EMS effects on body composition and strength"
   }

   อ้างอิงหลักที่ใช้ได้: ACSM Position Stands, ISSN (Int'l Society of Sports Nutrition), Schoenfeld BJ research (Hypertrophy expert), Helms et al. (Pyramid of Muscle), NSCA Essentials of Strength Training, Morton et al. BJSM 2018 Meta-analysis on Protein, **Kemmler W. WB-EMS research (J Strength Cond Res, JSSM)**, **Filipovic A. 2012 J Strength Cond Res — Electromyostimulation review**
   
   ถ้าไม่มีข้อมูลกล้ามเนื้อเลย ให้ใส่ muscleAnalysis = undefined

**สำคัญมาก:** การอ้างอิงต้องเป็นชื่อจริงที่มีอยู่ของ guideline/journal/society เท่านั้น (WHO, ADA, ACC/AHA, ACSM, NIH, KDIGO, AASM, NCEP-ATP III, Cochrane, NEJM ฯลฯ) เพื่อให้ลูกค้าเชื่อถือได้

ข้อห้าม:
- ห้ามให้คำวินิจฉัยทางการแพทย์ (ใช้ "อาจ", "ควรปรึกษาแพทย์")
- ห้ามแต่งข้อมูลที่ไม่มี
- ห้ามแต่งชื่อ guideline ที่ไม่มีจริง
- ถ้าข้อมูลน้อย ให้ระบุใน insight`;

    try {
      const { output } = await ai.generate({
        prompt,
        output: { schema: HealthAnalyticsOutputSchema },
      });
      return output || {
        executiveSummary: 'ข้อมูลไม่เพียงพอสำหรับการวิเคราะห์เชิงลึก',
        insights: [{ text: 'กรุณาส่งข้อมูลเข้ามาเพิ่มเติมเพื่อให้ AI วิเคราะห์ได้แม่นยำขึ้น' }],
        recommendations: [],
        healthScore: 50,
        healthScoreDelta: 0,
        scientificBasis: [],
      };
    } catch (err: any) {
      console.error('[runHealthAnalyticsFlow] AI error:', err);
      throw new Error(err.message || 'AI analytics failed');
    }
  }
);
