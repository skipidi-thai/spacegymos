---
name: system-developer
description: 'Workflow and checklist for System Developers (นักพัฒนาระบบ) when implementing new features, integrating modules, or making architecture changes in SpaceGym OS. Use when planning or developing system-level changes.'
---

# System Developer Workflow (คู่มือสำหรับนักพัฒนาระบบ)

## เมื่อใดควรใช้ Skill นี้ (When to Use)
- เมื่อเริ่มต้นพัฒนาฟีเจอร์ใหม่หรือระบบย่อยในโปรเจกต์ SpaceGym OS
- เมื่อต้องการตรวจสอบและปรับปรุง System Architecture ให้สอดคล้องกับ Blueprint
- เมื่อต้องทำงานเชื่อมต่อกันระหว่าง Frontend (Next.js), Backend (Firebase Functions) และ External APIs (เช่น GHL, LINE)

## ขั้นตอนการทำงาน (Procedure)

### 1. วิเคราะห์และศึกษา Context (Analysis & Blueprint Verification)
- [ ] อ่านเอกสารระบบที่เกี่ยวข้องในโฟลเดอร์ `docs/` เช่น `docs/blueprint.md`, `docs/system-logic.txt` หรือ `docs/system-operation.txt`
- [ ] ตรวจสอบว่าฟีเจอร์ใหม่กระทบกับโมดูลเดิมหรือไม่ (เช่น กระทบ Firestore Rules หรือ Cloud Functions)
- [ ] สรุป Data Model และ API Contracts ก่อนเริ่มเขียนโค้ด

### 2. การพัฒนา (Implementation)
- **Frontend (Next.js)**: สร้าง Components ใน `src/components/` และ Views ในโฟลเดอร์ `app/` โดยอ้างอิง UI/UX guideline ของโปรเจกต์
- **Server Actions**: สร้างหรืออัปเดตไฟล์ใน `src/actions/` สำหรับการประมวลผลที่ต้องทำผ่าน Server-side
- **Backend (Firebase/Genkit)**: 
  - หากใช้ Firebase Functions ให้แก้ไขใน `functions/src/`
  - หากเกี่ยวข้องกับ AI ให้ตรวจสอบ/สร้าง Flow ใน `src/ai/flows/`
- **Database**: ตรวจสอบการสร้าง Index ใน `docs/firestore-indexes.txt` และอัปเดต `firestore.rules` หากมีการเปลี่ยนโครงสร้าง Security

### 3. ตรวจสอบและทดสอบ (Review & Testing)
- [ ] ทดสอบการทำงานร่วมกันระหว่าง Frontend และ Backend
- [ ] ตรวจสอบ Type Safety (TypeScript) ในทุกจุดที่มีการส่งข้อมูลข้าม Layer

### 4. การนำขึ้นใช้งานจริง (Deployment Steps)
- [ ] ตรวจสอบความพร้อมของระบบเทียบกับ Production (ตรวจสอบผ่าน `DEV_VS_PROD_GUIDE.md`)
- [ ] บันทึกการซิงค์และแจ้งเตือนการแก้ไขจาก Dev ไปยัง Prod ลงใน `DEV_PROD_SYNC_REPORT.md`
- [ ] นำการเปลี่ยนแปลงของ Firebase ขึ้นระบบ (เช่น Deploy Cloud Functions, อัปเดต Firestore Rules/Indexes ผ่าน `firebase deploy`)
- [ ] นำ Frontend ขึ้นสู่ Vercel หรือ Hosting ที่กำหนด และตรวจสอบ Build Logs

### 5. อัปเดตเอกสารระบบ (Documentation Update)
- [ ] อัปเดตไฟล์ `docs/` ที่เกี่ยวข้องเมื่อระบบถูกนำขึ้น Production เรียบร้อยแล้ว

## อ้างอิง (References)
- [System Blueprint](../../../docs/blueprint.md)
- [System Logic Manual](../../../docs/system-logic-manual.txt)
