"use client"

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { format } from 'date-fns';
import { Loader2, ArrowLeft, Printer, CheckCircle, CreditCard, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AdminGate } from '@/components/space-gym-form/admin-gate';
import { cn } from '@/lib/utils';
import Image from 'next/image';

const MEMBERSHIP_PROGRAMS = [
  { id: 'flexi', name: 'Flexi', price: '18,000', duration: '8 สัปดาห์', color: 'border-[#592B81]' },
  { id: 'silver', name: 'Silver', price: '30,000', duration: '15 สัปดาห์', color: 'border-[#592B81]' },
  { id: 'gold', name: 'Gold', price: '78,000', duration: '52 สัปดาห์', color: 'border-yellow-500' },
  { id: 'platinum', name: 'Platinum', price: '124,800', duration: '104 สัปดาห์', color: 'border-foreground' },
];

export default function ContractDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const db = useFirestore();
  const [printDate, setPrintDate] = useState<string>('');

  useEffect(() => {
    setPrintDate(`${new Date().toLocaleDateString('th-TH')} ${new Date().toLocaleTimeString('th-TH')}`);
  }, []);

  const contractDoc = useMemoFirebase(() => {
    if (!db || !id) return null;
    return doc(db, 'membership_agreements', id as string);
  }, [db, id]);

  const { data: contract, isLoading } = useDoc<any>(contractDoc);

  const branchQuery = useMemoFirebase(() => (db && contract?.branchId ? doc(db, 'branches', contract.branchId) : null), [db, contract]);
  const { data: branch } = useDoc<any>(branchQuery);

  const handlePrint = () => {
    window.print();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-10 h-10 animate-spin text-[#592B81]" />
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center space-y-4 bg-background">
        <p className="text-muted-foreground font-medium">ไม่พบข้อมูลสัญญา</p>
        <Button onClick={() => router.back()} className="bg-[#592B81] hover:bg-[#592B81]/90 rounded-full text-white">กลับไปหน้าแรก</Button>
      </div>
    );
  }

  // Footer กลับมาเป็นแบบ Absolute เหมือนเดิม เพื่อความชัวร์ในการปริ้นท์ 2 หน้า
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
            height: 100vh !important;
            max-height: 100vh !important;
            page-break-after: always;
            position: relative;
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

      <div className="min-h-screen py-8 print:py-0 px-4 bg-slate-100 print:bg-white flex flex-col items-center">
        
        <div className="w-full max-w-[210mm] flex items-center justify-between print:hidden mb-6">
          <Button variant="outline" onClick={() => router.back()} className="gap-2 font-bold rounded-full bg-white">
            <ArrowLeft className="w-4 h-4" /> ย้อนกลับ
          </Button>
          <Button onClick={handlePrint} className="gap-2 rounded-full shadow-lg bg-[#592B81] hover:bg-[#592B81]/90 font-bold text-white border-none">
            <Printer className="w-4 h-4" /> พิมพ์สัญญา (Print)
          </Button>
        </div>

        {/* ==================== หน้าที่ 1 ==================== */}
        <div className="a4-page">
          <div className="bg-[#592B81] text-white p-8 print:p-6 text-center relative shrink-0" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
            <h1 className="text-4xl print:text-3xl font-black font-headline uppercase tracking-tighter relative z-10">Space Gym</h1>
            <p className="opacity-80 font-bold text-sm print:text-xs mt-1 uppercase tracking-[0.3em] relative z-10">ใบสัญญาสมาชิก • Membership Agreement</p>
            <div className="absolute top-4 print:top-3 right-6 print:right-5 text-right opacity-80">
              <p className="text-[10px] print:text-[8px] uppercase tracking-widest font-black">Document No.</p>
              <p className="font-mono text-xs print:text-[10px] font-bold">AG-{contract.id.substring(0, 8).toUpperCase()}</p>
            </div>
          </div>

          <div className="p-8 print:p-8 pb-28 print:pb-24 flex flex-col gap-6 print:gap-5">
            <section className="text-left">
              <div className="flex items-center gap-3 mb-4 print:mb-3">
                <div className="bg-[#592B81] text-white w-7 h-7 print:w-6 print:h-6 rounded-full flex items-center justify-center font-bold text-sm print:text-xs" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>01</div>
                <h2 className="text-xl print:text-lg font-extrabold text-[#592B81] font-headline">ข้อมูลส่วนตัว (Personal Information)</h2>
              </div>
              <div className="grid grid-cols-2 gap-y-4 print:gap-y-3 gap-x-12 print:gap-x-8 ml-10 print:ml-8">
                <DetailRow label="สาขาที่สมัคร (Branch)" value={branch?.name || contract.branchName || contract.branchId} />
                <DetailRow label="ชื่อ-นามสกุล" value={contract.memberName} />
                <DetailRow label="ชื่อเล่น" value={contract.nickname} />
                <DetailRow label="อาชีพ" value={contract.occupation} />
                <DetailRow label="เบอร์โทรศัพท์" value={contract.phone} />
                <DetailRow label="Line ID" value={contract.lineId} />
                <div className="col-span-2">
                  <DetailRow label="ที่อยู่ปัจจุบัน" value={contract.address} fullWidth />
                </div>
              </div>
            </section>

            <section className="text-left mt-2">
              <div className="flex items-center gap-3 mb-4 print:mb-3">
                <div className="bg-[#592B81] text-white w-7 h-7 print:w-6 print:h-6 rounded-full flex items-center justify-center font-bold text-sm print:text-xs" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>02</div>
                <h2 className="text-xl print:text-lg font-extrabold text-[#592B81] font-headline">โปรแกรม (Programs)</h2>
              </div>
              <div className="grid grid-cols-4 gap-4 print:gap-2 ml-10 print:ml-8">
                {MEMBERSHIP_PROGRAMS.map((prog) => (
                  <Card key={prog.id} className={cn(
                    "h-full border-2 transition-all relative overflow-hidden",
                    contract.programId === prog.id ? "bg-[#592B81]/10" : "border-border/50 opacity-30",
                    prog.color
                  )} style={contract.programId === prog.id ? { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } : {}}>
                    <CardContent className="p-4 print:p-2.5 text-center space-y-1">
                      <div className="flex justify-between items-center mb-1">
                        <h3 className="font-bold text-[10px] print:text-[8px] uppercase text-muted-foreground">{prog.name}</h3>
                        {contract.programId === prog.id && <CheckCircle className="w-3 h-3 print:w-2.5 print:h-2.5 text-[#592B81]" />}
                      </div>
                      <p className="text-[#592B81] font-black text-lg print:text-base">{prog.price}.-</p>
                      <p className="text-[8px] print:text-[7px] font-bold text-muted-foreground uppercase tracking-widest">{prog.duration}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-3 gap-6 print:gap-4 ml-10 print:ml-8 mt-2">
              <section className="space-y-3 print:space-y-2">
                <div className="flex items-center gap-2">
                  <div className="bg-[#592B81] text-white w-6 h-6 print:w-5 print:h-5 rounded flex items-center justify-center font-bold text-xs print:text-[10px]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>03</div>
                  <h2 className="text-xs print:text-[11px] font-bold text-[#592B81] uppercase">Studio Membership</h2>
                </div>
                <div className="bg-muted p-3 print:p-2 rounded-xl border flex justify-between items-center h-14 print:h-12" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                  <span className="text-[10px] print:text-[9px] font-bold text-muted-foreground">Body Analysis Fee</span>
                  <span className="text-lg print:text-base font-black text-[#592B81]">3,000.-</span>
                </div>
              </section>

              <section className="space-y-3 print:space-y-2">
                <div className="flex items-center gap-2">
                  <div className="bg-[#592B81] text-white w-6 h-6 print:w-5 print:h-5 rounded flex items-center justify-center font-bold text-xs print:text-[10px]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>04</div>
                  <h2 className="text-xs print:text-[11px] font-bold text-[#592B81] uppercase">Apparel Services</h2>
                </div>
                <div className="flex gap-2 print:gap-1.5 h-14 print:h-12">
                  <div className={cn("border-2 rounded-xl p-2 flex-1 text-center flex flex-col items-center justify-center", contract.apparelType === 'personal' ? "border-[#592B81] bg-[#592B81]/10" : "border-border/50 opacity-20")} style={contract.apparelType === 'personal' ? { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } : {}}>
                    <span className="font-black text-[10px] print:text-[9px] text-[#592B81]">ชุดส่วนตัว</span>
                    <span className="text-[8px] print:text-[7px] opacity-60">2,500.-</span>
                  </div>
                  <div className={cn("border-2 rounded-xl p-2 flex-1 text-center flex flex-col items-center justify-center", contract.apparelType === 'rental' ? "border-[#592B81] bg-[#592B81]/10" : "border-border/50 opacity-20")} style={contract.apparelType === 'rental' ? { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } : {}}>
                    <span className="font-black text-[10px] print:text-[9px] text-[#592B81]">ชุดเช่า</span>
                    <span className="text-[8px] print:text-[7px] opacity-60">200.-</span>
                  </div>
                </div>
              </section>

              <section className="space-y-3 print:space-y-2">
                <div className="flex items-center gap-2">
                  <div className="bg-[#592B81] text-white w-6 h-6 print:w-5 print:h-5 rounded flex items-center justify-center font-bold text-xs print:text-[10px]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>05</div>
                  <h2 className="text-xs print:text-[11px] font-bold text-[#592B81] uppercase">Payment Method</h2>
                </div>
                <div className="grid grid-cols-2 gap-2 print:gap-1.5 h-14 print:h-12">
                  <div className={cn("border-2 rounded-xl flex flex-col items-center justify-center", contract.paymentMethod === 'credit' ? "border-[#592B81] bg-[#592B81]/10" : "border-border/50 opacity-20")} style={contract.paymentMethod === 'credit' ? { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } : {}}>
                    <CreditCard className={cn("w-4 h-4 print:w-3.5 print:h-3.5 mb-1", contract.paymentMethod === 'credit' ? "text-[#592B81]" : "text-slate-300")} />
                    <span className="font-black text-[8px] print:text-[7px] text-[#592B81]">บัตรเครดิต</span>
                  </div>
                  <div className={cn("border-2 rounded-xl flex flex-col items-center justify-center", contract.paymentMethod === 'cash' ? "border-[#592B81] bg-[#592B81]/10" : "border-border/50 opacity-20")} style={contract.paymentMethod === 'cash' ? { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } : {}}>
                    <Info className={cn("w-4 h-4 print:w-3.5 print:h-3.5 mb-1", contract.paymentMethod === 'cash' ? "text-[#592B81]" : "text-slate-300")} />
                    <span className="font-black text-[8px] print:text-[7px] text-[#592B81]">เงินสด/โอน</span>
                  </div>
                </div>
              </section>
            </div>
          </div>

          <PrintFooter />
        </div>

        {/* ==================== หน้าที่ 2 ==================== */}
        <div className="a4-page">
          <div className="p-8 print:p-10 pb-28 print:pb-24 space-y-8 print:space-y-6 flex flex-col">
            
            <section>
              <div className="flex items-center gap-3 mb-5 print:mb-4">
                <div className="bg-[#592B81] text-white w-7 h-7 print:w-6 print:h-6 rounded-full flex items-center justify-center font-bold text-sm print:text-xs" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>06</div>
                <h2 className="text-xl print:text-lg font-extrabold text-[#592B81] font-headline">ข้อกำหนดและเงื่อนไข (Terms & Conditions)</h2>
              </div>
              <div className="ml-10 print:ml-8 bg-muted border border-border p-5 print:p-4 rounded-xl text-[9px] print:text-[8.5px] leading-snug text-muted-foreground flex flex-col h-full" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                
                {/* ใช้ columns-2 แทน grid เพื่อให้ไหลต่อกันอัตโนมัติ ไม่เปลืองที่แนวตั้ง */}
                <div className="columns-1 print:columns-2 gap-10 print:gap-6 text-left">
                  
                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">A. คำศัพท์เฉพาะทาง</h3>
                    <p>หากใช้แบบฟอร์มชายหรือหญิงในข้อบังคับตามสัญญา เพื่อให้เข้าใจง่ายทางภาษาเท่านั้น กฎระเบียบนี้ใช้กับสมาชิกทุกเพศอย่างเท่าเทียมกัน</p>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">B. คำอธิบายบริการของข้อเสนอที่สามารถเลือกได้ในหน้าแรก</h3>
                    <div className="space-y-1.5 mt-1">
                      <div>
                        <strong className="text-slate-800 block">อัตรา/ข้อกำหนดของการนัดหมาย</strong>
                        <p>อัตราภาษี EMS ทั้งหมดที่แสดงอยู่ในหน้าแรก (Flexi , Silver, Gold, Platinum) ให้สิทธิแก่ลูกค้าในการเข้าร่วมการฝึก EMS (กระตุ้นกล้ามเนื้อด้วยไฟฟ้า) สัปดาห์ละครั้ง เป็นเวลา 20 นาที ภายใต้การดูแลของเจ้าหน้าที่ในสตูดิโอหลังจากสรุปสัญญาแล้ว การฝึกจะดำเนินการโดยการนัดหมายล่วงหน้า การนัดหมายเมื่อทำแล้วสามารถกำหนดเวลาใหม่ได้ล่วงหน้า 24 ชั่วโมง ก่อนวันทำการเข้ารับการฝึก หากคำขอของลูกค้าเพื่อกำหนดเวลาการนัดหมายใหม่ล่าช้าเกินไป ทาง Spacegym ขอสงวนสิทธิการให้บริการในเวลาดังกล่าวโดยไม่มีข้อแม้</p>
                      </div>
                      <div>
                        <strong className="text-slate-800 block">ช่องค่าธรรมเนียมสตูดิโอ</strong>
                        <p>ค่าธรรมเนียมสตูดิโอซึ่งจ่ายครั้งเดียวเมื่อสรุปสัญญา รวมถึงคำแนะนำเบื้องต้นที่ครอบคลุมเกี่ยวกับการฝึก EMS ตลอดจนสิทธิในการวิเคราะห์ร่างกายรายเดือน เดือนละ 1 ครั้ง และการ์ดการฝึกอบรมส่วนบุคคลสำหรับลูกค้า</p>
                      </div>
                      <div>
                        <strong className="text-slate-800 block">บริการเครื่องแต่งกาย</strong>
                        <p>ในการบริการ ลูกค้าสามารถเลือกได้ว่าพวกเขาต้องการซื้อชุดการฝึก EMS ที่จำเป็นต่อการฝึกหรือเสื้อผ้าชุดการฝึกแบบให้เช่า หากเลือกรูปแบบ "ชุดส่วนบุคคล" ลูกค้าจะซื้อเสื้อผ้า หากลูกค้าเลือกรูปแบบ "ชุดแบบให้เช่า" ลูกค้าจะได้รับเสื้อผ้า สำหรับการฝึกซ้อมแต่ละครั้งที่จัดเตรียมให้ระหว่างการฝึกซ้อม โดยทั้งสองตัวเลือกทางเราจะมีบริการผ้าเช็ดตัวรวมถึงอุปกรณ์อาบน้ำจาก space gym ไว้ให้บริการ</p>
                      </div>
                      <div>
                        <strong className="text-slate-800 block">ช่องบันทึกย่อ</strong>
                        <p>ในช่องหมายเหตุ การเพิ่มสัญญาแต่ละรายการหรือข้อตกลงสัญญาพิเศษอื่นๆ สามารถบันทึกเป็นลายลักษณ์อักษรได้เท่าที่ลูกค้าต้องการ</p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">C. รูปแบบสัญญา ข้อกำหนด และการขยายเวลา</h3>
                    <p>หลักสูตรที่เปิดสอน ระยะเวลาของสัญญาที่สามารถเลือกได้ใน "ตัวเลือกโปรแกรมการฝึก" จะเริ่มต้นในวันที่เริ่มต้นสัญญาที่ระบุไว้ในหน้าแรกหากไม่ได้กรอกข้อมูลในช่องเริ่มต้นสัญญา สัญญาจะเริ่มต้นในวันที่สรุปสัญญา ในฐานะส่วนหนึ่งของอัตราค่าฝึก EMS. Spacegym เสนอทางเลือกแก่ลูกค้าระหว่าง 4 ตัวเลือก ซึ่งด้านหน้าชื่อ Flexi, Silver, Gold และ Platinum หากคุณเลือก Flexi สัญญาจะเริ่มดำเนินการตามระยะเวลาตั้งแต่เริ่มต้นสัญญาเป็นเวลา 3 เดือน จนถึงวันสิ้นสุดปกติที่เป็นไปได้ตามลำดับ ตัวเลือก Silver เริ่มใช้งานเป็นระยะเวลา 6 เดือนนับจากเริ่มต้นสัญญา ส่วนตัวเลือก Gold เริ่มใช้งานจนถึงสิ้นสุดเป็นระยะเวลา 1 ปี 3 เดือน และตัวเลือก Platinum จะเริ่มดำเนินการเป็นระยะเวลา 2 ปี 4 เดือน</p>
                    <p className="mt-1">กรณีสมาชิกไม่มาใช้บริการครบตามเวลาหรือจำนวนครั้งที่กำหนด ไม่ว่าด้วยเหตุผลใด ๆ ก็ตาม ผู้สมัครสมาชิกเข้าใจและยอมรับในข้อตกลงดังต่อไปนี้</p>
                    <div className="ml-3 mt-0.5 space-y-0.5">
                      <p>1. ผู้สมัครสมาชิกผูกพันตนชำระค่าสมัครเต็มจำนวนตามโปรแกรมที่สมัคร (รวมถึงที่ค้างชำระ)</p>
                      <p>2. Spacegym ไม่มีหน้าที่คืนเงินค่าสมัครสมาชิกหรือค่าบริการใด ๆ แก่ผู้สมัครสมาชิก</p>
                      <p>3. ในกรณีที่ Spacegym ไม่สามารถให้บริการได้ อันเกิดจากความผิดพลาดของตัวบริษัทเอง ทาง Spacegym ยินดีคืนเงินค่าสมัครสมาชิกตามสัดส่วนที่ผู้สมัครสมาชิกยังไม่ได้ใช้บริการ</p>
                    </div>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">D. การชำระเงิน</h3>
                    <p>ค่าธรรมเนียมสตูดิโอและ - ค่าชุดฝึกซ้อม - ค่าโปรแกรมการฝึก จำนวนเงินตามที่ระบุไว้ที่ด้านหน้าสำหรับอัตราค่าฝึกอบรม EMS ที่เกี่ยวข้องและอื่นๆ จะมีการจ่ายจำนวนเงินทั้งหมดในวันที่มีการเริ่มสัญญาที่ระบุไว้ในหน้าแรก โดยจะมีการรับชำระในรูปแบบเงินสด ระบบโอนเงิน (mobile banking) และบัตรเครดิต</p>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">E. ภาษี</h3>
                    <p>ราคาทั้งหมดระบุไว้ที่ด้านหน้าจำนวนเงินรวมภาษีการขายตามกฎหมายซึ่งปัจจุบันอยู่ที่ 7 เปอร์เซ็นต์</p>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">F. การเปลี่ยนแปลงรายละเอียดส่วนบุคคล</h3>
                    <p>จะต้องแจ้งต่อ Space Gym ทันทีหากมีการเปลี่ยนแปลงชื่อ ที่อยู่</p>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">G. ความสามารถในการโอนสิทธิการใช้งาน</h3>
                    <p>สิทธิของลูกค้าจากข้อตกลงนี้สามารถโอนได้เฉพาะเมื่อได้รับความยินยอมอย่างชัดแจ้งจาก Space Gym</p>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">H. การรับประกัน</h3>
                    <p>กฎการรับประกันตามกฎหมายมีผลบังคับใช้</p>
                  </div>

                  <div className="break-inside-avoid mb-4 print:mb-3">
                    <h3 className="font-bold text-slate-800 text-[10px] print:text-[9.5px]">I. การระงับข้อพิพาท</h3>
                    <p>สัญญาฉบับนี้มีผลบังคับใช้ตามบทบัญญัติทางกฎหมายแห่งราชอาณาจักรไทย<br />ผลบังคับใช้ของสัญญาฉบับนี้ในกรณีที่บทบัญญัติข้อหนึ่งข้อใดในสัญญาฉบับนี้ไม่มีผลใช้บังคับโดยคำสั่งศาล หรือหน่วยงานรัฐบาลใด ให้บทบัญญัติที่เหลืออยู่ของสัญญาฉบับนี้ยังคงมีผลใช้บังคับอย่างสมบูรณ์ต่อไป</p>
                  </div>

                </div>

                <div className="flex items-center justify-center gap-2 mt-auto pt-4 border-t border-border/50">
                  <CheckCircle className="w-5 h-5 print:w-4 print:h-4 text-[#592B81]" />
                  <span className="font-bold text-sm print:text-[11px] text-[#592B81]">ลูกค้ายอมรับข้อกำหนดและเงื่อนไขทั้งหมดแล้ว (Accepted)</span>
                </div>

              </div>
            </section>

            <section className="mt-auto">
              <div className="flex items-center gap-3 mb-5 print:mb-4">
                <div className="bg-[#592B81] text-white w-7 h-7 print:w-6 print:h-6 rounded-full flex items-center justify-center font-bold text-sm print:text-xs" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>07</div>
                <h2 className="text-xl print:text-lg font-extrabold text-[#592B81] font-headline">การลงทะเบียนและลายมือชื่อ</h2>
              </div>
              <div className="grid grid-cols-2 gap-12 print:gap-8 ml-10 print:ml-8 mt-6 print:mt-4">
                <div className="space-y-4">
                  <div className="border-2 border-dashed border-border rounded-2xl bg-muted/50 p-2 h-36 print:h-28 flex items-center justify-center relative" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    {contract.memberSignatureUrl ? (
                      <img src={contract.memberSignatureUrl} alt="Member Signature" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span className="text-muted-foreground italic text-xs">ไม่มีลายเซ็น</span>
                    )}
                    <div className="absolute bottom-2 right-4 text-[10px] print:text-[8px] font-black text-muted-foreground/50 uppercase tracking-widest">Member Signature</div>
                  </div>
                  <DetailRow label="วันเริ่มสัญญา" value={contract.startDate} />
                </div>
                <div className="space-y-4">
                  <div className="border-2 border-dashed border-border rounded-2xl bg-muted/50 p-2 h-36 print:h-28 flex items-center justify-center relative" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    {contract.staffSignatureUrl ? (
                      <img src={contract.staffSignatureUrl} alt="Staff Signature" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span className="text-muted-foreground italic text-xs">ไม่มีลายเซ็น</span>
                    )}
                    <div className="absolute bottom-2 right-4 text-[10px] print:text-[8px] font-black text-muted-foreground/50 uppercase tracking-widest">Staff Signature</div>
                  </div>
                  <DetailRow label="วันสิ้นสุดสัญญา" value={contract.endDate} />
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

function DetailRow({ label, value, fullWidth }: { label: string, value: string, fullWidth?: boolean }) {
  return (
    <div className={cn("space-y-1.5", fullWidth ? 'col-span-2' : '')}>
      <p className="text-[10px] print:text-[8.5px] font-black uppercase text-muted-foreground tracking-[0.15em]">{label}</p>
      <p className="font-bold text-sm print:text-[11px] border-b-2 border-border/50 pb-1 print:pb-0.5 leading-tight min-h-[1.5rem] print:min-h-[1.2rem] text-foreground">
        {value || '-'}
      </p>
    </div>
  );
}