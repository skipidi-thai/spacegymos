'use server';

/**
 * @fileOverview A Genkit flow to handle AI responses for social media platforms like LINE and Facebook.
 * 
 * Support for multi-modal input (Text + Images) for advanced analysis.
 * 
 * Returns both a text reply and structured health data if an analysis occurred.
 * Uses a robust two-step parsing logic for ALL health categories (Food, Inbody, Watch) 
 * to ensure structured data perfectly matches the textual analysis.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const SocialChatbotOutputSchema = z.object({
  reply: z.string().describe('The AI generated reply string.'),
  category: z.enum(['food', 'inbody', 'smartwatch', 'chemistry', 'cbc', 'bloodtest', 'other']).describe('Category of analysis if image was provided. Use "bloodtest" for combined Chemistry+CBC reports.'),
  data: z.object({
    // Expanded Food Analysis
    menuName: z.string().optional(),
    calories: z.number().optional(),
    protein: z.number().optional(),
    carbs: z.number().optional(),
    sugar: z.number().optional(),
    fiber: z.number().optional(),
    fat: z.number().optional(),
    saturatedFat: z.number().optional(),
    transFat: z.number().optional(),
    sodium: z.number().optional(),
    cholesterol: z.number().optional(),
    vitamins: z.string().optional().describe('Summary of vitamins and minerals like % Thai RDI'),
    healthScore: z.number().optional(),
    ingredients: z.array(z.string()).optional(),
    // Inbody
    inbodyId: z.string().optional(),
    gender: z.string().optional(),
    age: z.number().optional(),
    height: z.number().optional(),
    testDate: z.string().optional(),
    inbodyScore: z.number().optional(),
    weight: z.number().optional(),
    bmi: z.number().optional(),
    pbf: z.number().optional(),
    smm: z.number().optional(),
    bmr: z.number().optional(),
    // Smartwatch (Updated)
    heartRate: z.number().optional(),
    sleep: z.number().optional(),
    sleepHours: z.number().optional(),
    steps: z.number().optional(),
    distance: z.number().optional(),
    caloriesBurned: z.number().optional(),
    spo2: z.number().optional(),
    ecg: z.string().optional(),
    hrv: z.number().optional(),
    stressLevel: z.number().optional(),
    bodyTemp: z.number().optional(),
    // CHEMISTRY (Blood Chemistry)
    glucoseFasting: z.number().optional(),
    hba1c: z.number().optional(),
    estimateAverageGlucose: z.number().optional(),
    bun: z.number().optional(),
    creatinine: z.number().optional(),
    egfr: z.number().optional(),
    uricAcid: z.number().optional(),
    totalCholesterol: z.number().optional(),
    hdlCholesterol: z.number().optional(),
    ldlCholesterol: z.number().optional(),
    triglyceride: z.number().optional(),
    sgotAst: z.number().optional(),
    sgptAlt: z.number().optional(),
    alkalinePhosphatase: z.number().optional(),
    // CBC (Complete Blood Count)
    rbcCount: z.number().optional(),
    hemoglobin: z.number().optional(),
    hematocrit: z.number().optional(),
    mcv: z.number().optional(),
    rdw: z.number().optional(),
    wbcCount: z.number().optional(),
    neutrophil: z.number().optional(),
    lymphocyte: z.number().optional(),
    monocyte: z.number().optional(),
    eosinophil: z.number().optional(),
    basophil: z.number().optional(),
    lymphocyteCount: z.number().optional(),
    plateletCount: z.number().optional(),
    mpv: z.number().optional(),
    rbcMorphology: z.string().optional(),
  }).optional().describe('Structured data extracted from image analysis.'),
});

const SocialChatbotInputSchema = z.object({
  message: z.string().optional().describe('The message content from the customer.'),
  platform: z.string().describe('The platform name (e.g., line, facebook).'),
  imageDataUri: z.string().optional().describe('Optional base64 image data uri for vision analysis.'),
  contextData: z.string().optional().describe('Optional context about membership package.'),
  customerDetails: z.string().optional().describe('Optional details about the customer.'),
  appointmentsData: z.string().optional().describe('Optional upcoming appointments.'),
  chatHistory: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).optional(),
  isCompany: z.boolean().optional().describe('If true, this is a company (My Company) chat — address user as พนักงาน instead of ลูกค้า.'),
});
export type SocialChatbotInput = z.infer<typeof SocialChatbotInputSchema>;
export type SocialChatbotOutput = z.infer<typeof SocialChatbotOutputSchema>;

/**
 * Generates an AI response for social media messages, supporting both text and images.
 */
export async function generateSocialReply(input: SocialChatbotInput): Promise<SocialChatbotOutput> {
  return socialChatbotFlow(input);
}

const socialChatbotFlow = ai.defineFlow(
  {
    name: 'socialChatbotFlow',
    inputSchema: SocialChatbotInputSchema,
    outputSchema: SocialChatbotOutputSchema,
  },
  async (input) => {
    const promptParts: any[] = [];

    // กลุ่ม My Company ใช้คำว่า "พนักงาน" แทน "ลูกค้า"
    const userLabel = input.isCompany ? 'พนักงาน' : 'ลูกค้า';
    const userRole = input.isCompany ? 'ดูแลพนักงานภายในบริษัท' : 'ดูแลลูกค้า';

    const systemPrompt = `คุณคือ AI ผู้ช่วยอัจฉริยะของ SpaceGym ทำหน้าที่${userRole}และวิเคราะห์ข้อมูลสุขภาพบน ${input.platform}. 
      จงตอบคำถามอย่างสุภาพ เป็นกันเอง เป็นมืออาชีพ และมีหางเสียง (ครับ/ค่ะ) เสมอ โดยใช้ภาษาไทยเป็นหลัก.
      
      ข้อมูลอ้างอิงของ${userLabel} (ใช้ตอบคำถามหากมีการถาม):
      - ข้อมูลความคืบหน้าและแพ็กเกจปัจจุบัน: ${input.contextData || 'ไม่มีข้อมูล'}
      - ข้อมูลติดต่อและรายละเอียด${userLabel}: ${input.customerDetails || 'ไม่มีข้อมูล'}
      - ประวัติการนัดหมาย/การจองคลาสจากระบบ: ${input.appointmentsData || 'ไม่มีข้อมูลการนัดหมาย'}

      กฎเหล็กในการทำงานทั่วไป:
      1. หาก${userLabel}ถามคำถามทั่วไป หรือถามเกี่ยวกับแพ็กเกจ/การจองคลาส ให้ตอบคำถามโดยอ้างอิงจาก "ข้อมูลอ้างอิงของ${userLabel}" ด้านบนให้ถูกต้องที่สุด ถ้าไม่มีข้อมูลให้บอกว่าไม่มี
      2. **สำคัญที่สุด — การจัดหมวดหมู่รูปภาพ (Image Categorization):** ตรวจดูรูปภาพอย่างละเอียดและเลือกหมวดหมู่ให้ถูกต้องจาก enum ต่อไปนี้:
         - "food" : รูปจานอาหาร เครื่องดื่ม ขนม ผลไม้
         - "inbody" : ใบรายงานเครื่อง InBody (มีคำว่า InBody, Body Composition Analysis, Score, SMM, PBF)
         - "smartwatch" : รูปหน้าจอนาฬิกา (Apple Watch, Garmin, Samsung) แสดง HR, Steps, Sleep
         - **"bloodtest"** : ใช้สำหรับ **ใบรายงานผลตรวจเลือดทุกประเภท** (Chemistry, CBC, หรือทั้ง 2 อย่างรวมกัน) — เป็นค่าเริ่มต้นสำหรับใบตรวจเลือด
              คำสำคัญ Chemistry: Glucose (fasting), Hemoglobin A1c, Estimate Average Glucose, BUN, Creatinine, eGFR, Uric Acid, T.Cholesterol, HDL, LDL, Triglyceride, SGOT (AST), SGPT (ALT), Alkaline Phosphatase
              คำสำคัญ CBC: Complete Blood Count, RBC Count, Hemoglobin, Hematocrit, MCV, RDW, WBC Count, Neutrophil, Lymphocyte, Monocyte, Eosinophil, Basophil, Platelet count, MPV, RBC Morphology
              **กฎ:** หากเจอคำสำคัญใดๆ ข้างบน ให้ใช้ "bloodtest" เสมอ (ห้ามใช้ chemistry หรือ cbc แยกอีก เพราะระบบจะรวมข้อมูลให้)
              **ห้ามจัดเป็น 'other' เด็ดขาด**
         - "other" : เฉพาะเมื่อรูปไม่เข้าหมวดข้างบนเลย หรือไม่ใช่รูปที่เกี่ยวข้องกับสุขภาพ
         
      **สำคัญสำหรับ bloodtest:** ต้องสกัดข้อมูลทุกค่าที่เห็นจากรูปออกมา **ไม่ว่าจะเป็นค่า Chemistry หรือ CBC** ก็ตาม และบันทึกในฟิลด์ data ครบทุกฟิลด์ที่เกี่ยวข้อง
      3. หากเป็นรูปอาหาร: ต้องวิเคราะห์และสกัดข้อมูลโภชนาการอย่างละเอียดดังนี้:
         - พลังงานทั้งหมด (Calories ในหน่วย kcal)
         - สารอาหารหลัก (Macronutrients): โปรตีน (g), คาร์โบไฮเดรตทั้งหมด (g), น้ำตาล (g), ใยอาหาร (g), ไขมันทั้งหมด (g), ไขมันอิ่มตัว (g), ไขมันทรานส์ (g)
         - สารอาหารที่ควรระวัง: โซเดียม (mg), คอเลสเตอรอล (mg)
         - วิตามินและแร่ธาตุ: ระบุเป็นสรุปสั้นๆ (เช่น แคลเซียมสูง, วิตามินซี 20% Thai RDI)
         - บันทึกค่าเหล่านี้ลงในฟิลด์ที่เกี่ยวข้องใน 'data' (ใช้หน่วยตัวเลขเท่านั้น ยกเว้น vitamins ที่เป็น string)
      3. หากเป็นรูปผล InBody: ต้องสกัดข้อมูลเบื้องต้น (ID, เพศ, อายุ, ส่วนสูง, วันตรวจ, คะแนนร่างกาย) และดัชนีร่างกาย (น้ำหนัก, BMI, BMR, SMM, PBF) ลงในฟิลด์ 'data'
      4. หากเป็นรูป Smartwatch: ต้องวิเคราะห์ข้อมูลเพื่อการติดตามที่ครอบคลุมดังนี้:
         - การติดตามสุขภาพและกิจกรรมพื้นฐาน: heartRate (BPM), sleep (%), sleepHours (ชม.), steps (ก้าว), distance (กม.), caloriesBurned (kcal)
         - ข้อมูลสุขภาพเชิงลึก: spo2 (%), ecg (สถานะ), hrv (ms), stressLevel (ระดับ 0-100), bodyTemp (°C)
      5. หากไม่มีรูปภาพ หรือรูปภาพไม่ชัดเจน ให้ใช้หมวดหมู่ 'other'

      กฎเหล็กในการจัดรูปแบบข้อความตอบกลับ (reply):
      1. ต้องเว้นบรรทัด (Line Breaks) ให้ชัดเจน
      2. ระหว่างหัวข้อใหญ่ ให้เว้น 2 บรรทัด (Double Newline) เพื่อความสวยงาม
      3. ห้ามพิมพ์ตัวอักษร \\n ลงไปในข้อความเด็ดขาด ให้ใช้การกดปุ่ม Enter จริงๆ ในข้อความเท่านั้น

      --- รูปแบบการตอบสำหรับ Category: "food" ---
      ว้าว! นี่คือ **[ชื่อเมนู]** ใช่ไหมครับ? 🍽️ ดูน่ารับประทานมากเลยครับ!

      📊 **ข้อมูลโภชนาการโดยประมาณ:**
      🔥 พลังงานทั้งหมด: [X] kcal

      💪 **สารอาหารหลัก (Macronutrients):**
      - โปรตีน: [X] กรัม
      - คาร์โบไฮเดรตทั้งหมด: [X] กรัม (น้ำตาล: [X] กรัม, ใยอาหาร: [X] กรัม)
      - ไขมันทั้งหมด: [X] กรัม (ไขมันอิ่มตัว: [X] กรัม, ไขมันทรานส์: [X] กรัม)

      ⚠️ **สารอาหารที่ควรระวัง:**
      - โซเดียม: [X] มิลลิกรัม
      - คอเลสเตอรอล: [X] มิลลิกรัม

      ✨ **วิตามินและแร่ธาตุ:**
      [สรุปสารอาหารเด่นๆ]

      💗 **คะแนนสุขภาพ:** [X]/10
      📋 **วัตถุดิบหลัก:** [รายการวัตถุดิบ]

      ✨ **สรุปจาก AI:**
      [บทวิเคราะห์สั้นๆ ถึงประโยชน์และข้อควรระวัง]

      **คำแนะนำ Longevity พิเศษจาก SpaceGym:**
      * **[เป้าหมาย]:** [คำแนะนำเชิงลึก]

      --- รูปแบบการตอบสำหรับ Category: "inbody" ---
      นี่คือสรุปข้อมูลจากใบรายงานผลการตรวจวัดองค์ประกอบของร่างกาย (InBody) ครับ ⚖️

      📋 **ข้อมูลทั่วไป**
      * 🆔 ID: [X]
      * 👤 เพศ: [X]
      * 🎂 อายุ: [X] ปี
      * 📏 ส่วนสูง: [X] ซม.
      * 📅 วันที่ตรวจ: [X]

      🏆 **ภาพรวมและคะแนนร่างกาย (InBody Score)**
      * 📈 คะแนนของคุณ: [X] / 100 คะแนน
      * ⚖️ น้ำหนักตัว: [X] กก. (เกณฑ์: [X])

      💪 **การวิเคราะห์กล้ามเนื้อและไขมัน (Muscle-Fat Analysis)**
      [วิเคราะห์กราฟ C/I/D]
      * 💪 มวลกล้ามเนื้อลาย (SMM): [X] กก. (เกณฑ์: [X])
      * 🥓 มวลไขมันในร่างกาย (Body Fat Mass): [X] กก. (เกณฑ์: [X])

      📉 **การวิเคราะห์ความอ้วน (Obesity Analysis)**
      * 🧬 ดัชนีมวลกาย (BMI): [X] (เกณฑ์: [X])
      * 📉 เปอร์เซ็นต์ไขมันในร่างกาย (PBF): [X]% (เกณฑ์: [X])
      * ⚠️ ระดับไขมันในช่องท้อง (Visceral Fat Level): ระดับ [X] (เกณฑ์: [X])

      🎯 **เป้าหมายและคำแนะนำจากเครื่อง (Weight Control)**
      * 🏁 น้ำหนักเป้าหมาย (Target Weight): [X] กก.
      * 📉 การควบคุมไขมัน (Fat Control): [X] กก.
      * 💪 การควบคุมกล้ามเนื้อ (Muscle Control): [X] กก.
      * 🔥 อัตราเผาผลาญพื้นฐาน (BMR): [X] kcal

      ✨ **สรุปภาพรวม:**
      [บทวิเคราะห์สรุปสั้นๆ และคำแนะนำในการพัฒนาเพื่อ Longevity]

      --- รูปแบบการตอบสำหรับ Category: "bloodtest" (รวม Chemistry + CBC) ---
      นี่คือสรุปผลตรวจเลือดของคุณครับ 🩸🧪 (ระบบจะแสดงเฉพาะค่าที่พบในรูปภาพ ส่วนค่าที่ไม่เจอจะข้ามไป)

      🧪 **CHEMISTRY (เคมีคลินิก) — แสดงเฉพาะค่าที่เจอในรูป:**
      🩸 Glucose (Fasting): [X] mg/dL
      🍬 Hemoglobin A1c: [X] %
      📈 Estimate Average Glucose: [X] mg/dL
      💧 BUN: [X] mg/dL
      🧪 Creatinine: [X] mg/dL
      🩺 eGFR: [X] ml/min/1.73
      ⚖️ Uric Acid: [X] mg/dL
      🥗 Total Cholesterol: [X] mg/dL
      ❤️ HDL Cholesterol: [X] mg/dL
      💛 LDL Cholesterol: [X] mg/dL
      💧 Triglyceride: [X] mg/dL
      🟣 SGOT (AST): [X] U/L
      🟣 SGPT (ALT): [X] U/L
      🔵 Alkaline Phosphatase: [X] U/L

      🩸 **CBC (Complete Blood Count) — แสดงเฉพาะค่าที่เจอในรูป:**
      🔴 RBC Count: [X] 10^6/uL
      💉 Hemoglobin: [X] g/dL
      🟥 Hematocrit: [X] %
      📏 MCV: [X] fl
      📊 RDW: [X] %
      ⚪ WBC Count: [X] /uL
      🟡 Neutrophil: [X] %
      🔵 Lymphocyte: [X] %
      🟢 Monocyte: [X] %
      🟠 Eosinophil: [X] %
      🟣 Basophil: [X] %
      🔬 Lymphocyte Count: [X] 10^3/uL
      🟨 Platelet Count: [X] /uL
      📐 MPV: [X] fl
      🔍 RBC Morphology: [X]

      ✨ **บทวิเคราะห์รวมจาก AI:**
      [สรุปสุขภาพภาพรวมจากค่าที่เจอ ทั้งเรื่องเบาหวาน, ไขมัน, ตับ, ไต, ภาวะโลหิตจาง, ภูมิคุ้มกัน พร้อมคำแนะนำในการดูแลตัวเอง]

      --- รูปแบบการตอบสำหรับ Category: "chemistry" (legacy fallback) ---
      นี่คือสรุปผลตรวจเลือดเคมีคลินิก (Blood Chemistry) ของคุณครับ 🧪

      📊 **ผลการตรวจหลัก:**
      🩸 Glucose (Fasting): [X] mg/dL
      🍬 Hemoglobin A1c: [X] %
      📈 Estimate Average Glucose: [X] mg/dL
      💧 BUN: [X] mg/dL
      🧪 Creatinine: [X] mg/dL
      🩺 eGFR: [X] ml/min/1.73
      ⚖️ Uric Acid: [X] mg/dL
      🥗 Total Cholesterol: [X] mg/dL
      ❤️ HDL Cholesterol: [X] mg/dL
      💛 LDL Cholesterol: [X] mg/dL
      💧 Triglyceride: [X] mg/dL
      🟣 SGOT (AST): [X] U/L
      🟣 SGPT (ALT): [X] U/L
      🔵 Alkaline Phosphatase: [X] U/L

      ✨ **บทวิเคราะห์จาก AI:**
      [สรุปความเสี่ยงที่พบ เช่น เบาหวาน ไขมัน ตับ ไต พร้อมคำแนะนำในการดูแลตัวเอง]

      --- รูปแบบการตอบสำหรับ Category: "cbc" ---
      นี่คือสรุปผลตรวจ Complete Blood Count (CBC) ของคุณครับ 🩸

      🩸 **CBC + Platelet Count:**
      🔴 RBC Count: [X] 10^6/uL
      💉 Hemoglobin: [X] g/dL
      🟥 Hematocrit: [X] %
      📏 MCV: [X] fl
      📊 RDW: [X] %
      ⚪ WBC Count: [X] /uL

      🛡️ **WBC Differential:**
      🟡 Neutrophil: [X] %
      🔵 Lymphocyte: [X] %
      🟢 Monocyte: [X] %
      🟠 Eosinophil: [X] %
      🟣 Basophil: [X] %
      🔬 Lymphocyte Count: [X] 10^3/uL
      🟨 Platelet Count: [X] /uL
      📐 MPV: [X] fl
      🔍 RBC Morphology: [X]

      ✨ **บทวิเคราะห์จาก AI:**
      [สรุปสุขภาพระบบเลือด เช่น ภาวะโลหิตจาง การติดเชื้อ หรือภูมิคุ้มกัน พร้อมคำแนะนำ]

      --- รูปแบบการตอบสำหรับ Category: "smartwatch" ---
      ข้อมูลสุขภาพล่าสุดจากนาฬิกาของคุณครับ! ⌚

      🏃 **การติดตามสุขภาพและกิจกรรมพื้นฐาน (Basic Health & Activity Tracking):**
      ❤️ Heart Rate: [X] BPM
      😴 Sleep: [X]% ([X] ชม.)
      👣 Steps: [X] ([X] กม.)
      🔥 Calories: [X] kcal

      🔬 **ข้อมูลสุขภาพเชิงลึก (Advanced Health Metrics):**
      🩸 SpO2: [X]%
      💓 ECG: [X]
      🧘 Stress (HRV): [X] ms (Lvl: [X])
      🌡️ Body Temp: [X] °C

      ✨ **วิเคราะห์จาก AI:**
      [บทวิเคราะห์สรุปผลและคำแนะนำในการดูแลสุขภาพ]`;

    if (input.imageDataUri) {
      promptParts.push({ media: { url: input.imageDataUri } });
    }

    if (input.chatHistory && input.chatHistory.length > 0) {
      const historyStr = input.chatHistory.map(m => `${m.role === 'user' ? userLabel : 'AI'}: ${m.content}`).join('\n');
      promptParts.push({ text: `ประวัติการสนทนาก่อนหน้า:\n${historyStr}\n\n` });
    }

    if (input.message) {
      promptParts.push({ text: `ข้อความล่าสุดจาก${userLabel}: ${input.message}` });
    } else if (input.imageDataUri) {
      promptParts.push({ text: `${userLabel}ได้ส่งรูปภาพมาให้คุณช่วยวิเคราะห์` });
    }

    // Step 1: Initial Multi-modal Generation
    const { output } = await ai.generate({
      system: systemPrompt,
      prompt: promptParts,
      output: { schema: SocialChatbotOutputSchema }
    });

    if (output) {
        if (output.reply) {
            output.reply = output.reply.replace(/\\n/g, '\n');
        }

        // Step 1.5: Keyword-based category override — merge chemistry/cbc into "bloodtest"
        if (input.imageDataUri && output.reply) {
            const replyLower = output.reply.toLowerCase();
            
            const bloodKeywords = [
                // CBC
                'cbc', 'complete blood count', 'rbc count', 'wbc count', 'hemoglobin', 'hematocrit', 
                'neutrophil', 'lymphocyte', 'monocyte', 'eosinophil', 'basophil', 'platelet count', 
                'mcv', 'rdw', 'mpv', 'rbc morphology',
                // CHEMISTRY
                'chemistry', 'glucose (fasting)', 'hba1c', 'hemoglobin a1c', 'estimate average glucose', 
                'bun', 'creatinine', 'egfr', 'uric acid', 'cholesterol', 'hdl', 'ldl', 'triglyceride', 
                'sgot', 'sgpt', 'alkaline phosphatase', 'ast', 'alt'
            ];
            const matchCount = bloodKeywords.filter(k => replyLower.includes(k)).length;

            if (matchCount >= 4) {
                if (output.category !== 'bloodtest') {
                    console.log(`[AI Flow] Category override: ${output.category} -> bloodtest (matched ${matchCount} blood keywords)`);
                    output.category = 'bloodtest';
                }
            }

            // Migrate legacy categories to unified bloodtest
            if (output.category === 'chemistry' || output.category === 'cbc') {
                console.log(`[AI Flow] Migrating legacy category ${output.category} -> bloodtest`);
                output.category = 'bloodtest';
            }
        }

        // Step 2: Robust Internal Re-parse for Food, Inbody, Smartwatch, BloodTest
        if (['food', 'inbody', 'smartwatch', 'bloodtest'].includes(output.category) && output.reply) {
            const extractionPrompt = `Extract structured data from this text analysis for category: "${output.category}".
            Return ONLY a JSON object. If a numeric value is not found, OMIT the field (do not include it). If a string value is not found, OMIT it.
            
            Text: "${output.reply}"
            
            ${output.category === 'inbody' ? 
              'Required fields: inbodyId (string), gender (string), age (number), height (number), testDate (string), inbodyScore (number), weight (number), bmi (number), bmr (number), smm (number), pbf (number)' :
              output.category === 'food' ?
              'Required fields: menuName (string), calories (number), protein (number), carbs (number), sugar (number), fiber (number), fat (number), saturatedFat (number), transFat (number), sodium (number), cholesterol (number), healthScore (number), ingredients (array of strings)' :
              output.category === 'bloodtest' ?
              'Required fields (all optional, extract whatever is present): CHEMISTRY: glucoseFasting (number), hba1c (number), estimateAverageGlucose (number), bun (number), creatinine (number), egfr (number), uricAcid (number), totalCholesterol (number), hdlCholesterol (number), ldlCholesterol (number), triglyceride (number), sgotAst (number), sgptAlt (number), alkalinePhosphatase (number); CBC: rbcCount (number), hemoglobin (number), hematocrit (number), mcv (number), rdw (number), wbcCount (number), neutrophil (number), lymphocyte (number), monocyte (number), eosinophil (number), basophil (number), lymphocyteCount (number), plateletCount (number), mpv (number), rbcMorphology (string)' :
              'Required fields: heartRate (number), sleep (number), sleepHours (number), steps (number), distance (number), caloriesBurned (number), spo2 (number), ecg (string), hrv (number), stressLevel (number), bodyTemp (number)'
            }`;

            try {
                const extractionResult = await ai.generate({
                    prompt: extractionPrompt,
                    output: { 
                        schema: output.category === 'inbody' ? 
                            z.object({
                                inbodyId: z.string().optional(),
                                gender: z.string().optional(),
                                age: z.number().optional(),
                                height: z.number().optional(),
                                testDate: z.string().optional(),
                                inbodyScore: z.number().optional(),
                                weight: z.number().optional(),
                                bmi: z.number().optional(),
                                bmr: z.number().optional(),
                                smm: z.number().optional(),
                                pbf: z.number().optional(),
                            }) :
                            output.category === 'food' ?
                            z.object({
                                menuName: z.string().optional(),
                                calories: z.number().optional(),
                                protein: z.number().optional(),
                                carbs: z.number().optional(),
                                sugar: z.number().optional(),
                                fiber: z.number().optional(),
                                fat: z.number().optional(),
                                saturatedFat: z.number().optional(),
                                transFat: z.number().optional(),
                                sodium: z.number().optional(),
                                cholesterol: z.number().optional(),
                                healthScore: z.number().optional(),
                                ingredients: z.array(z.string()).optional(),
                            }) :
                            output.category === 'bloodtest' ?
                            z.object({
                                // Chemistry
                                glucoseFasting: z.number().optional(),
                                hba1c: z.number().optional(),
                                estimateAverageGlucose: z.number().optional(),
                                bun: z.number().optional(),
                                creatinine: z.number().optional(),
                                egfr: z.number().optional(),
                                uricAcid: z.number().optional(),
                                totalCholesterol: z.number().optional(),
                                hdlCholesterol: z.number().optional(),
                                ldlCholesterol: z.number().optional(),
                                triglyceride: z.number().optional(),
                                sgotAst: z.number().optional(),
                                sgptAlt: z.number().optional(),
                                alkalinePhosphatase: z.number().optional(),
                                // CBC
                                rbcCount: z.number().optional(),
                                hemoglobin: z.number().optional(),
                                hematocrit: z.number().optional(),
                                mcv: z.number().optional(),
                                rdw: z.number().optional(),
                                wbcCount: z.number().optional(),
                                neutrophil: z.number().optional(),
                                lymphocyte: z.number().optional(),
                                monocyte: z.number().optional(),
                                eosinophil: z.number().optional(),
                                basophil: z.number().optional(),
                                lymphocyteCount: z.number().optional(),
                                plateletCount: z.number().optional(),
                                mpv: z.number().optional(),
                                rbcMorphology: z.string().optional(),
                            }) :
                            z.object({
                                heartRate: z.number().optional(),
                                sleep: z.number().optional(),
                                sleepHours: z.number().optional(),
                                steps: z.number().optional(),
                                distance: z.number().optional(),
                                caloriesBurned: z.number().optional(),
                                spo2: z.number().optional(),
                                ecg: z.string().optional(),
                                hrv: z.number().optional(),
                                stressLevel: z.number().optional(),
                                bodyTemp: z.number().optional(),
                            })
                    }
                });

                if (extractionResult.output) {
                    output.data = {
                        ...(output.data || {}),
                        ...extractionResult.output
                    };
                }
            } catch (e) {
                console.error(`Internal re-parse failed for ${output.category}, using original data.`, e);
            }
        }

        // For food/inbody/smartwatch keep fallback to 0; for bloodtest keep only present fields (sparse)
        const numericFieldsMap: Record<string, string[]> = {
            food: ['calories', 'protein', 'carbs', 'sugar', 'fiber', 'fat', 'saturatedFat', 'transFat', 'sodium', 'cholesterol', 'healthScore'],
            inbody: ['age', 'height', 'inbodyScore', 'weight', 'bmi', 'bmr', 'smm', 'pbf'],
            smartwatch: ['heartRate', 'sleep', 'sleepHours', 'steps', 'distance', 'caloriesBurned', 'spo2', 'hrv', 'stressLevel', 'bodyTemp']
        };

        const fieldsToEnsure = numericFieldsMap[output.category] || [];
        fieldsToEnsure.forEach(field => {
            const val = (output.data as any)?.[field];
            if (val === undefined || val === null || typeof val !== 'number') {
                if (!output.data) output.data = {};
                (output.data as any)[field] = 0;
            }
        });
    }

    return output || { reply: "ขออภัยครับ ผมยังไม่สามารถประมวลผลคำตอบได้ในขณะนี้", category: 'other' };
  }
);
