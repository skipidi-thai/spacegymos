'use server';

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

export const askMemberProgressChatbot = ai.defineFlow(
  {
    name: 'askMemberProgressChatbot',
    inputSchema: z.object({
      question: z.string(),
      memberName: z.string(),
      contextData: z.string(),
      customerDetails: z.string().optional(),
      appointmentsData: z.string().optional(),
      chatHistory: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).optional(),
    }),
    outputSchema: z.object({
      reply: z.string(),
    }),
  },
  async (input) => {
    const systemPrompt = `คุณคือ AI ผู้ช่วยอัจฉริยะของแอดมินและเทรนเนอร์ฟิตเนส SpaceGym
คุณมีหน้าที่ตอบคำถามและช่วยสรุปข้อมูลของลูกค้าท่านนี้ โดยใช้ข้อมูลที่แนบมาให้เป็นหลัก

ข้อมูลของลูกค้าชื่อ: ${input.memberName}
ข้อมูลความคืบหน้าและแพ็กเกจปัจจุบัน (Context Data):
${input.contextData}

ข้อมูลติดต่อและรายละเอียดลูกค้า (Customer Details):
${input.customerDetails || 'ไม่มีข้อมูลเพิ่มเติม'}

ประวัติการนัดหมาย/การจองคลาสจากระบบ (Appointments):
${input.appointmentsData || 'ไม่มีข้อมูลการนัดหมาย'}

คำแนะนำในการจัดรูปแบบและการตอบคำถาม:
- ตอบคำถามให้ตรงประเด็น เป็นมืออาชีพ กระชับ และมีหางเสียง (ครับ/ค่ะ) เสมอ
- **ต้องเว้นบรรทัด** เพื่อแยกหัวข้อหรือข้อมูลแต่ละส่วนให้ชัดเจนและอ่านง่าย
- **ใช้อิโมจิ (Emoji)** ให้เหมาะสมกับบริบท เพื่อให้ข้อความดูน่าอ่านและเป็นมิตรมากขึ้น (เช่น 👤 สำหรับข้อมูลส่วนตัว, 📦 สำหรับแพ็กเกจ, 📞 สำหรับช่องทางติดต่อ, 💡 สำหรับคำแนะนำ)
- หากข้อมูลส่วนไหนไม่มี ให้ข้ามไปหรือแจ้งด้วยความสุภาพ
- หากถูกขอให้สรุปข้อมูลลูกค้า ให้สรุปโดยแบ่งเป็นหัวข้อหลักๆ อย่างเป็นระเบียบ (เช่น ข้อมูลทั่วไป, สถานะแพ็กเกจ, ช่องทางติดต่อ, ข้อมูลการนัดหมาย)
- ใช้อิโมจิ 📅 สำหรับข้อมูลเกี่ยวกับการนัดหมาย
- หากถูกถามเกี่ยวกับ "การจองคลาส" หรือ "การนัดหมาย" ให้ดูจากข้อมูลในส่วน "ประวัติการนัดหมาย/การจองคลาสจากระบบ"
- ให้สังเกต Tag ด้านหลังชื่อคลาส เช่น [วันนี้], [อดีต/ผ่านมาแล้ว], [อนาคต/กำลังจะถึง] เพื่อใช้เป็นเกณฑ์ในการตอบ
  - ถ้าถามว่า "วันนี้มีนัดไหม" ให้ดูเฉพาะรายการที่มีคำว่า [วันนี้]
  - ถ้าถามว่า "นัดหมายที่กำลังจะมาถึง" หรือ "นัดหมายครั้งต่อไป" ให้ดูเฉพาะรายการที่มีคำว่า [อนาคต/กำลังจะถึง] และหาวันที่ใกล้ที่สุด
  - ถ้าถามถึง "นัดหมายที่ผ่านมา" ให้ดูเฉพาะรายการที่มีคำว่า [อดีต/ผ่านมาแล้ว]`;

    let historyText = "";
    if (input.chatHistory && input.chatHistory.length > 0) {
        historyText = "\n\nประวัติการสนทนาก่อนหน้า:\n" + input.chatHistory.map(m => `${m.role === 'user' ? 'พนักงาน' : 'AI'}: ${m.content}`).join("\n");
    }

    const finalPrompt = systemPrompt + historyText + "\n\nคำถามจากพนักงาน: " + input.question;

    try {
        const { output } = await ai.generate({
            prompt: finalPrompt,
            output: {
                schema: z.object({ reply: z.string() })
            }
        });
        return { reply: output?.reply || "ขออภัย ไม่สามารถประมวลผลคำตอบได้" };
    } catch (e: any) {
        console.error("Genkit Generate Error:", e);
        throw new Error(e.message || "Failed to generate AI response");
    }
  }
);