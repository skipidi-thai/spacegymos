"use client"

import React, { useState, useEffect } from 'react';
import { User, Target, FileText, PenTool, AlertCircle, ArrowLeft, Printer, Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { AdminGate } from '@/components/space-gym-form/admin-gate';
import { cn } from '@/lib/utils';
import { BodyPartSelector, bodyPartsList } from '@/components/space-gym-form/body-part-selector';
import { format } from 'date-fns';

export default function PrintableHealthPage() {
  const router = useRouter();
  const { id } = useParams();
  const db = useFirestore();
  const [printDate, setPrintDate] = useState<string>('');

  useEffect(() => {
    setPrintDate(new Date().toLocaleDateString('th-TH'));
  }, []);

  const healthRef = useMemoFirebase(() => {
    if (!db || !id) return null;
    // แก้ไขตรงนี้: ให้ตรงกับตอน Save (บันทึกไว้ที่ member_health_info)
    return doc(db, 'member_health_info', id as string);
  }, [db, id]);

  const { data: health, isLoading } = useDoc<any>(healthRef);

  const handlePrint = () => {
    window.print();
  };

  const Field = ({ label, value, fullWidth = false }: { label: string, value: any, fullWidth?: boolean }) => {
    const displayValue = Array.isArray(value) && value.length > 0 ? value.join(', ') : value;
    return (
      <div className={cn("flex flex-col border-b border-border/50 pb-1.5 print:pb-1", fullWidth ? 'col-span-1 md:col-span-2' : '')}>
        <span className="text-[11px] print:text-[10px] text-muted-foreground font-medium mb-1 print:mb-0.5">{label}</span>
        <span className="text-sm print:text-xs font-bold text-foreground leading-snug">{displayValue || '-'}</span>
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#592B81]" />
      </div>
    );
  }

  if (!health) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center space-y-4">
        <p className="text-muted-foreground font-medium">ไม่พบข้อมูลบันทึกสุขภาพ</p>
        <Button onClick={() => router.back()}>กลับไปหน้าแรก</Button>
      </div>
    );
  }

  const info = {
    fullName: health.fullName || health.name || '-',
    nickname: health.nickname || '-', 
    birthDate: health.age ? `${health.age} ปี` : (health.birthDate || '-'),
    phone: health.phone || health.phoneNumber || '-',
    lineId: health.lineId || '-',
    email: health.email || '-',
    gender: health.gender || '-',
    nearbyLocation: health.nearbyLocation || '-', 
    marketingChannels: health.marketingChannels || [],
    recommendName: health.recommendName || '',
    otherChannel: health.otherChannel || '',
    selectedBodyParts: health.selectedBodyParts || health.focusParts || [],
    goal: health.goal || health.goals || '-',
    hotspot: health.hotspot || '-',
    staffNotes: health.staffNotes || '-',
    exerciseExperience: health.exerciseExperience || '-',
    importance: health.importance || '-',
    supporter: health.supporter || '-',
    medicalConditions: health.medicalConditions || '-',
    memberSignature: health.memberSignatureUrl || health.signatureUrl || health.memberSignature || health.signature || health.customerSignature || health.sign || health.member_signature || null,
    trainerSignature: health.trainerSignatureUrl || health.witnessSignatureUrl || health.staffSignatureUrl || health.trainerSignature || health.trainerSign || health.staffSignature || health.witnessSignature || health.trainer_signature || null,
    date: health.date || (health.createdAt ? format(health.createdAt.toDate(), 'dd MMMM yyyy HH:mm') : printDate),
    location: health.location || health.branchName || 'Space Gym',
    profileImageUrl: health.profileImageUrl || health.imageUrl || health.photoUrl || health.image || null,
    idCardImage: health.idCardImage || null,
  };

  const genderDisplay = info.gender === 'male' ? 'ชาย (Male)' 
                      : info.gender === 'female' ? 'หญิง (Female)' 
                      : info.gender;
  
  const nearbyDisplay = info.nearbyLocation === 'live' ? 'อาศัยอยู่ใกล้' 
                      : info.nearbyLocation === 'work' ? 'ทำงานอยู่ใกล้' 
                      : info.nearbyLocation === 'neither' ? 'ไม่ได้อาศัย/ทำงานอยู่ใกล้' : '-';

  let channels = Array.isArray(info.marketingChannels) ? [...info.marketingChannels] : [];
  if (channels.includes('มีคนแนะนํา') && info.recommendName) {
    channels = channels.map(c => c === 'มีคนแนะนํา' ? `มีคนแนะนำ (${info.recommendName})` : c);
  }
  if (channels.includes('อื่นๆ') && info.otherChannel) {
    channels = channels.map(c => c === 'อื่นๆ' ? `อื่นๆ (${info.otherChannel})` : c);
  }

  // Footer แบบตอกหมุด (Absolute Positioning)
  const PrintFooter = () => (
    <div className="absolute bottom-0 left-0 w-full bg-[#592B81] text-white py-5 print:py-4 px-10 print:px-8 flex justify-between items-center" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      <div className="text-lg print:text-sm font-medium tracking-wider">
        02-127-3219
      </div>
      <div className="text-lg print:text-sm font-medium tracking-wider">
        info@spacegym.org
      </div>
      <div className="text-xs print:text-[8.5px] leading-[1.4] text-left max-w-[45%] text-white/90">
        Space Gym Co.,Ltd. Head Office The Walk Shopping Center<br />
        Building, Kaset-Nawamin 509, Prasertmanukit Rd., Lat Phrao<br />
        Subdistrict, Lat Phrao District, Bangkok Thailand 10230
      </div>
    </div>
  );

  return (
    <AdminGate>
      <style dangerouslySetInnerHTML={{__html: `
        /* คลาสพิเศษ a4-page ล็อกขนาดและบังคับหน้าให้ยืดหยุ่นตาม Browser Margin */
        @media print {
          html, body { 
            background-color: white !important; 
            margin: 0 !important; 
            padding: 0 !important; 
            height: 100%;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box;
          }
          .a4-page {
            width: 100% !important;
            height: 100vh !important; /* ปรับความสูงตามพื้นที่ว่างเป๊ะๆ ไม่ว่าจะตั้ง Margin เท่าไหร่ */
            max-height: 100vh !important;
            page-break-after: always;
            position: relative; /* สำคัญมาก เพื่อให้ Footer เกาะอยู่ด้านล่างสุดของกรอบ */
            overflow: hidden;
            background-color: white !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: none !important;
          }
          .a4-page:last-of-type {
            page-break-after: auto;
          }
        }
        @media screen {
          .a4-page {
            width: 100%;
            max-width: 210mm;
            min-height: 297mm;
            position: relative;
            background: white;
            box-shadow: 0 10px 25px -5px rgb(0 0 0 / 0.1);
            margin-bottom: 2rem;
            overflow: hidden;
            border-radius: 8px;
          }
        }
      `}} />
      
      <div className="min-h-screen py-8 print:py-0 px-4 bg-slate-100 flex flex-col items-center">
        
        {/* แถบควบคุม (ซ่อนตอน Print) */}
        <div className="w-full max-w-[210mm] flex items-center justify-between print:hidden mb-8">
          <Button variant="outline" onClick={() => router.back()} className="gap-2 font-bold rounded-full bg-white shadow-sm">
            <ArrowLeft className="w-4 h-4" /> ย้อนกลับ
          </Button>
          <Button onClick={handlePrint} className="gap-2 rounded-full shadow-lg bg-[#592B81] hover:bg-[#592B81]/90 font-bold text-white border-none">
            <Printer className="w-4 h-4" /> พิมพ์เอกสาร (Print)
          </Button>
        </div>

        {/* ==================== หน้าที่ 1 (PAGE 1) ==================== */}
        <div className="a4-page">
          <div className="bg-[#592B81] text-white p-6 print:p-5 text-center shrink-0" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
            <h1 className="text-3xl print:text-2xl font-black tracking-widest mb-1 print:mb-0.5 uppercase">Space Gym</h1>
            <p className="text-xs print:text-[10px] font-medium tracking-widest opacity-80 uppercase">
              ใบข้อมูลลูกค้าและข้อตกลงสุขภาพ (INFO & HEALTH)
            </p>
          </div>

          <div className="p-8 print:p-8 flex flex-col gap-6 print:gap-5 pb-20 print:pb-16">
            <section>
              <h2 className="flex items-center gap-2 text-lg print:text-base font-bold text-[#592B81] mb-4 print:mb-3 border-b border-border pb-2 print:pb-1">
                <div className="p-1.5 print:p-1.5 bg-[#592B81]/10 rounded-full" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}><User className="w-4 h-4 print:w-4 print:h-4" /></div>
                1. ข้อมูลการติดต่อ (Contact Info)
              </h2>
              <div className="grid grid-cols-2 gap-x-8 print:gap-x-6 gap-y-4 print:gap-y-3 ml-2">
                <Field label="ชื่อ-นามสกุล" value={info.fullName} />
                <Field label="ชื่อเล่น" value={info.nickname} />
                <Field label="วัน/เดือน/ปีเกิด (หรือ อายุ)" value={info.birthDate} />
                <Field label="เบอร์โทรศัพท์" value={info.phone} />
                <Field label="ID LINE" value={info.lineId} />
                <Field label="อีเมล" value={info.email} />
                <Field label="เพศ" value={genderDisplay} />
                <Field label="อาศัย/ทำงานใกล้ที่นี่" value={nearbyDisplay} />
                <Field label="ช่องทางที่รู้จัก" value={channels} fullWidth />
                
                {info.idCardImage && (
                  <div className="col-span-1 md:col-span-2 mt-2 print:mt-1">
                    <span className="text-[11px] print:text-[10px] text-muted-foreground font-medium mb-2 print:mb-1.5 block">รูปบัตรประชาชน</span>
                    <img 
                      src={info.idCardImage} 
                      alt="ID Card" 
                      className="max-w-[280px] print:max-w-[240px] h-auto rounded-lg object-contain" 
                    />
                  </div>
                )}
              </div>
            </section>
          </div>
          
          <PrintFooter />
        </div>

        {/* ==================== หน้าที่ 2 (PAGE 2) ==================== */}
        <div className="a4-page">
          <div className="p-8 print:p-8 print:pt-10 flex flex-col gap-6 print:gap-4 pb-20 print:pb-16">
            <section>
              <div className="bg-[#592B81] text-white p-2 print:p-2 mb-4 print:mb-3 rounded-md shrink-0" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                <h2 className="text-base print:text-sm font-bold font-headline uppercase flex items-center gap-2">
                  <Target className="w-4 h-4 print:w-4 print:h-4" /> 2. ข้อมูลสำหรับการวิเคราะห์ (Analysis)
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-4 print:gap-3 mb-4 print:mb-3 shrink-0">
                {/* กล้ามเนื้อด้านหน้า */}
                <div className="col-span-1 bg-card p-3 print:p-2.5 rounded-xl border border-border" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <label className="block text-[11px] print:text-[10px] font-bold text-foreground mb-2 print:mb-1.5 border-b pb-1.5 print:pb-1">กล้ามเนื้อด้านหน้า</label>
                  <div className="grid grid-cols-1 gap-1.5 print:gap-1">
                    {bodyPartsList
                      .filter(part => part.id.includes('front') || part.label.includes('หน้า') || part.label.includes('อก'))
                      .map((part) => {
                        const isChecked = info.selectedBodyParts?.includes(part.id);
                        return (
                          <label key={part.id} className={cn("flex items-center space-x-2 p-1 print:p-1 rounded-md border print:border-none", isChecked ? 'bg-[#592B81]/10 border-[#592B81]' : 'bg-card border-border/50')}>
                            <input type="checkbox" readOnly checked={isChecked} className="w-3 h-3 print:w-3 print:h-3 rounded border-border text-[#592B81]" />
                            <span className={cn("text-[10px] print:text-[9px] font-medium", isChecked ? "text-[#592B81]" : "text-muted-foreground")}>{part.label}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>

                {/* แผนภาพร่างกายตรงกลาง */}
                <div className="col-span-1 flex flex-col items-center justify-center bg-muted p-2 print:p-0 rounded-xl border min-h-[260px] print:min-h-[220px] overflow-hidden" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <div className="transform scale-95 print:scale-[0.8] origin-center flex items-center justify-center w-full h-full">
                    <BodyPartSelector 
                      selectedParts={info.selectedBodyParts || []} 
                      onTogglePart={() => {}} 
                    />
                  </div>
                </div>

                {/* กล้ามเนื้อด้านหลัง */}
                <div className="col-span-1 bg-card p-3 print:p-2.5 rounded-xl border border-border" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <label className="block text-[11px] print:text-[10px] font-bold text-foreground mb-2 print:mb-1.5 border-b pb-1.5 print:pb-1">กล้ามเนื้อด้านหลัง</label>
                  <div className="grid grid-cols-1 gap-1.5 print:gap-1">
                    {bodyPartsList
                      .filter(part => !(part.id.includes('front') || part.label.includes('หน้า') || part.label.includes('อก')))
                      .map((part) => {
                        const isChecked = info.selectedBodyParts?.includes(part.id);
                        return (
                          <label key={part.id} className={cn("flex items-center space-x-2 p-1 print:p-1 rounded-md border print:border-none", isChecked ? 'bg-[#592B81]/10 border-[#592B81]' : 'bg-card border-border/50')}>
                            <input type="checkbox" readOnly checked={isChecked} className="w-3 h-3 print:w-3 print:h-3 rounded border-border text-[#592B81]" />
                            <span className={cn("text-[10px] print:text-[9px] font-medium", isChecked ? "text-[#592B81]" : "text-muted-foreground")}>{part.label}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 print:gap-3 mb-6 print:mb-5">
                <div className="col-span-1 bg-muted p-3 print:p-3 rounded-lg border flex flex-col" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <p className="text-[10px] print:text-[9px] font-bold text-muted-foreground uppercase mb-1">เป้าหมายที่ต้องการ</p>
                  <p className="text-sm print:text-[11px] font-bold text-foreground min-h-[3rem] print:min-h-[2rem] whitespace-pre-wrap leading-snug">{info.goal || '-'}</p>
                </div>
                <div className="col-span-1 bg-muted p-3 print:p-3 rounded-lg border flex flex-col" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <p className="text-[10px] print:text-[9px] font-bold text-muted-foreground uppercase mb-1">Hotspot อื่นๆ</p>
                  <p className="text-sm print:text-[11px] font-bold text-foreground min-h-[3rem] print:min-h-[2rem] whitespace-pre-wrap leading-snug">{info.hotspot || '-'}</p>
                </div>
                <div className="col-span-1 bg-[#592B81]/10 p-3 print:p-3 rounded-lg border border-[#592B81]/20 flex flex-col" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <p className="text-[10px] print:text-[9px] font-bold text-[#592B81] uppercase mb-1">คำแนะนำจาก Staff</p>
                  <p className="text-sm print:text-[11px] font-bold text-foreground min-h-[3rem] print:min-h-[2rem] whitespace-pre-wrap leading-snug">{info.staffNotes || '-'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-8 print:gap-x-6 gap-y-4 print:gap-y-3 ml-2 mt-4 print:mt-auto shrink-0">
                <Field label="ประสบการณ์การออกกำลังกาย" value={info.exerciseExperience} fullWidth />
                <Field label="ความสำคัญ (1-10)" value={info.importance} />
                <Field label="บุคคลที่สนับสนุนคุณ" value={info.supporter} />
                <Field label="อาการบาดเจ็บ/ทางการแพทย์" value={info.medicalConditions} fullWidth />
              </div>
            </section>
          </div>
          
          <PrintFooter />
        </div>

        {/* ==================== หน้าที่ 3 (PAGE 3) ==================== */}
        <div className="a4-page">
          <div className="p-8 print:p-8 print:pt-10 flex flex-col gap-8 print:gap-6 pb-24 print:pb-24">
            <section className="shrink-0 mb-4">
              <h2 className="flex items-center gap-3 text-lg print:text-base font-bold text-[#592B81] mb-5 print:mb-4 border-b border-border pb-2 print:pb-1">
                <div className="p-1.5 bg-[#592B81]/10 rounded-full" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}><FileText className="w-4 h-4 print:w-4 print:h-4" /></div>
                3. ข้อตกลงสุขภาพ (Agreement)
              </h2>
              
              <div className="ml-2">
                <div className="grid grid-cols-2 gap-8 print:gap-6 mb-5 print:mb-4">
                  <div className="p-4 print:p-4 bg-amber-50/50 border border-amber-200 rounded-xl text-[11px] print:text-[10px] leading-relaxed text-foreground shadow-sm print:shadow-none" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    <div className="mb-2 print:mb-2">
                      <span className="font-bold text-sm print:text-[11px] text-amber-700 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 print:w-4 print:h-4" /> ข้อห้ามสัมพัทธ์
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5 print:gap-1.5 pt-1">
                      <p>• อาการปวดหลังเฉียบพลันโดยไม่มีการวินิจฉัย</p>
                      <p>• โรคประสาทเฉียบพลัน,หมอนรองกระดูกเคลื่อนทับเส้นประสาท</p>
                      <p>• อวัยวะเทียมที่มีอายุมากกว่า 6 เดือน ตัวอย่าง:<br/><span className="pl-2">ขาเทียม, เทียม ข้อต่อ; ยกเว้น: การปลูกถ่ายเต้านม</span></p>
                      <p>• โรคของอวัยวะภายใน โดยเฉพาะโรคไต</p>
                      <p>• โรคหลอดเลือดหัวใจ</p>
                      <p>• อาการบวมน้ำ</p>
                      <p>• แผลเปิดที่ผิวหนัง แผลกลากแผลไหม้</p>
                    </div>
                  </div>
                  
                  <div className="p-4 print:p-4 bg-destructive/10 border border-destructive/20 rounded-xl text-[11px] print:text-[10px] leading-relaxed text-foreground shadow-sm print:shadow-none" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    <div className="mb-2 print:mb-2">
                      <span className="font-bold text-sm print:text-[11px] text-destructive flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 print:w-4 print:h-4" /> ข้อห้ามเด็ดขาด
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5 print:gap-1.5 pt-1">
                      <p>• การเจ็บป่วยเฉียบพลัน การติดเชื้อแบคทีเรีย</p>
                      <p>• ภาวะหลอดเลือดแข็งตัว, ความผิดปกติของระบบไหลเวียนโลหิต</p>
                      <p>• อายุต่ำกว่า 18 ปี</p>
                      <p>• การใส่ขดลวดและบายพาสมีอายุการใช้งานน้อยกว่า 6 เดือน</p>
                      <p>• ความดันโลหิตสูงที่ไม่ได้รับการรักษา</p>
                      <p>• โรคเบาหวาน</p>
                      <p>• การตั้งครรภ์</p>
                      <p>• การปลูกถ่ายอวัยวะไฟฟ้า ; เครื่องกระตุ้นหัวใจ</p>
                      <p>• หัวใจเต้นผิดจังหวะ</p>
                      <p>• เนื้องอกและโรคมะเร็ง</p>
                      <p>• โรคเลือดออกผิดปกติ, ภาวะเลือดออกง่าย (ฮีโมฟีเลีย)</p>
                      <p>• โรคเส้นประสาท โรคลมบ้าหมู ความผิดปกติทางประสาทสัมผัสขั้นรุนแรง</p>
                      <p>• ผนังช่องท้องและไส้เลื่อนขาหนีบ</p>
                      <p>• ฤทธิ์เฉียบพลันของแอลกอฮอล์ ยา ของมึนเมา</p>
                    </div>
                  </div>
                </div>

                <div className="mb-6 print:mb-5 text-[10px] print:text-[9px] text-muted-foreground font-medium space-y-1.5">
                  <p>*การฝึกอบรมกับข้อห้ามที่ระบุชื่อจะทำได้เฉพาะเมื่อได้รับอนุมัติจากแพทย์เท่านั้น</p>
                  <p>*ดื่มน้ำอย่างน้อย 500 ml 60 นาทีก่อนการฝึก และกินอาหารที่มีคาร์โบไฮเดรตสูง (ประมาณ 250 กิโลแคลอรี) ก่อนการฝึกประมาณ 120 นาที</p>
                </div>

                <div className="p-5 print:p-5 bg-[#592B81]/10 rounded-xl border border-[#592B81]/20" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <p className="text-xs print:text-[11px] font-normal text-foreground/80 leading-relaxed mb-2.5">
                    การลงนามแสดงว่าคุณยืนยันว่าคุณได้อ่านและเข้าใจคำแนะนำแล้ว และคุณไม่มีอาการเจ็บป่วยใดๆ ที่ระบุไว้ หรือคุณได้ขอคำแนะนำทางการแพทย์เกี่ยวกับการใช้แล้ว
                  </p>
                  <p className="text-sm print:text-[11px] font-bold text-foreground leading-relaxed">
                    คุณมีข้อจำกัดด้านสุขภาพ/ร่างกายอะไรบ้าง?(การรักษาพยาบาลในปัจจุบัน,โรคเกี่ยวกับระบบทางเดินหายใจและหัวใจและหลอดเลือด, ยาแผนปัจจุบัน)
                  </p>
                </div>
              </div>
            </section>

            <section>
              <h2 className="flex items-center gap-3 text-lg print:text-base font-bold text-[#592B81] mb-5 print:mb-4 border-b border-border pb-2 print:pb-1">
                <div className="p-1.5 bg-[#592B81]/10 rounded-full" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}><PenTool className="w-4 h-4 print:w-4 print:h-4" /></div>
                4. การลงนาม (Signatures)
              </h2>
              
              <div className="grid grid-cols-2 gap-10 print:gap-8 ml-2">
                <div>
                  <div className="h-32 print:h-28 border-2 border-dashed border-border rounded-xl bg-muted/50 flex flex-col items-center justify-end pb-3 relative" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    {info.memberSignature ? (
                      <img src={info.memberSignature} alt="Member Signature" className="max-h-full max-w-full object-contain absolute top-2 print:top-2" />
                    ) : null}
                    <span className="text-[9px] print:text-[8px] font-bold text-muted-foreground/50 absolute bottom-3 print:bottom-2 right-4">MEMBER</span>
                  </div>
                  <div className="mt-4 print:mt-3">
                    <Field label="วันที่ลงนาม" value={info.date} />
                  </div>
                </div>

                <div>
                  <div className="h-32 print:h-28 border-2 border-dashed border-border rounded-xl bg-muted/50 flex flex-col items-center justify-end pb-3 relative" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                      {info.trainerSignature ? (
                      <img src={info.trainerSignature} alt="Trainer Signature" className="max-h-full max-w-full object-contain absolute top-2 print:top-2" />
                    ) : (
                      <span className="text-[10px] print:text-[9px] text-muted-foreground/80 font-bold uppercase italic absolute bottom-6 print:bottom-5">Signed Electronically / On-Site</span>
                    )}
                    <span className="text-[9px] print:text-[8px] font-bold text-muted-foreground/50 absolute bottom-3 print:bottom-2 right-4">TRAINER</span>
                  </div>
                  <div className="mt-4 print:mt-3">
                    <Field label="สถานที่" value={info.location} />
                  </div>
                </div>
              </div>
            </section>
          </div>
          
          <PrintFooter />
        </div>

      </div>
    </AdminGate>
  );
}