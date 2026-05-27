'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, addDoc, serverTimestamp, doc, setDoc, query, orderBy } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { SignaturePad } from '@/components/space-gym-form/signature-pad';
import { CheckCircle, Loader2, Info, Shirt, CreditCard, Save, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { GHLUser } from '@/lib/types';

const MEMBERSHIP_PROGRAMS = [
  { id: 'flexi', name: 'Flexi', price: '18,000', duration: '8 สัปดาห์', weekly: '2,250', color: 'border-[#5C2B83]' },
  { id: 'silver', name: 'Silver', price: '30,000', duration: '15 สัปดาห์', weekly: '2,000', color: 'border-[#5C2B83]' },
  { id: 'gold', name: 'Gold', price: '78,000', duration: '52 สัปดาห์', weekly: '1,500', color: 'border-yellow-500' },
  { id: 'platinum', name: 'Platinum', price: '124,800', duration: '104 สัปดาห์', weekly: '1,200', color: 'border-slate-800' },
];

const formSchema = z.object({
  memberName: z.string().min(1, 'กรุณากรอกชื่อ-นามสกุล'),
  nickname: z.string().min(1, 'กรุณากรอกชื่อเล่น'),
  occupation: z.string().optional(),
  phone: z.string().min(10, 'เบอร์โทรศัพท์ไม่ถูกต้อง'),
  lineId: z.string().optional(),
  address: z.string().min(1, 'กรุณากรอกที่อยู่'),
  programId: z.string().min(1, 'กรุณาเลือกโปรแกรม'),
  apparelType: z.string().min(1, 'กรุณาเลือกบริการเครื่องแต่งกาย'),
  paymentMethod: z.string().min(1, 'กรุณาเลือกวิธีการชำระเงิน'),
  startDate: z.string().min(1, 'กรุณาระบุวันที่เริ่ม'),
  endDate: z.string().min(1, 'กรุณาระบุวันที่สิ้นสุด'),
  staffId: z.string().optional(),
  staffName: z.string().optional(),
  termsAccepted: z.literal(true, {
    errorMap: () => ({ message: "กรุณายอมรับเงื่อนไขและข้อตกลง" })
  }),
});

type FormData = z.infer<typeof formSchema>;

interface CreateAgreementPopupProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    branchId: string;
    contactId: string;
    initialData?: {
        memberName?: string;
        phone?: string;
    };
    onSuccess?: () => void;
}

export function CreateAgreementPopup({
    isOpen,
    onOpenChange,
    branchId,
    contactId,
    initialData,
    onSuccess
}: CreateAgreementPopupProps) {
  const { toast } = useToast();
  const db = useFirestore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [memberSignature, setMemberSignature] = useState('');
  const [staffSignature, setStaffSignature] = useState('');
  const [sigErrors, setSigErrors] = useState({ member: false, staff: false });
  const hasInitializedRef = useRef(false);

  // Fetch GHL Users for the current branch
  const ghlUsersQuery = useMemoFirebase(() => {
    if (!db || !branchId) return null;
    return query(collection(db, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
  }, [db, branchId]);
  const { data: branchGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      apparelType: 'personal',
      paymentMethod: 'cash',
      startDate: new Date().toISOString().split('T')[0],
      termsAccepted: false as any,
      staffId: '',
      staffName: ''
    }
  });

  useEffect(() => {
    if (isOpen && initialData && !hasInitializedRef.current) {
        form.setValue('memberName', initialData.memberName || '');
        form.setValue('phone', initialData.phone || '');
        hasInitializedRef.current = true;
    }
    if (!isOpen) {
        hasInitializedRef.current = false;
    }
  }, [isOpen, initialData, form]);

  const watchProgramId = form.watch('programId');
  const watchApparelType = form.watch('apparelType');

  const onSubmit = async (values: FormData) => {
    let hasError = false;
    const errors = { member: false, staff: false };

    if (!memberSignature) { errors.member = true; hasError = true; }
    if (!staffSignature) { errors.staff = true; hasError = true; }
    setSigErrors(errors);

    if (hasError) {
      toast({ title: "ข้อมูลไม่ครบถ้วน", description: "กรุณาลงลายมือชื่อให้ครบถ้วนทั้งสองฝ่าย", variant: "destructive" });
      return;
    }

    if (!db) return;

    setIsSubmitting(true);
    try {
      const contractData = {
        ...values,
        branchId,
        memberSignatureUrl: memberSignature,
        staffSignatureUrl: staffSignature,
        createdAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'membership_agreements'), contractData);
      
      await setDoc(doc(db, 'customer_progress', contactId), {
          linkedAgreementId: docRef.id
      }, { merge: true });

      setIsSubmitting(false);
      onOpenChange(false);
      if (onSuccess) onSuccess();
    } catch (error: any) {
      setIsSubmitting(false);
      toast({ variant: "destructive", title: "เกิดข้อผิดพลาด", description: error.message });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[90vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden">
        <DialogHeader className="p-8 border-b bg-[#5C2B83] text-white flex flex-row justify-between items-center text-left shrink-0">
            <div className="text-left">
                <DialogTitle className="text-2xl font-black uppercase tracking-tight text-white">Create Membership Agreement</DialogTitle>
                <DialogDescription className="text-white/60 font-bold uppercase text-[10px] tracking-widest text-left">New agreement for linked member</DialogDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full text-white hover:bg-white/20">
                <X size={24} />
            </Button>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-0">
          <div className="p-8 space-y-12 text-left">
            
            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">01</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline text-left">ข้อมูลส่วนตัว (Personal Information)</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left text-slate-900">
                <div className="space-y-2 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400">ชื่อ-นามสกุล</Label>
                  <Input {...form.register('memberName')} className="rounded-xl h-11" placeholder="ชื่อ-นามสกุล" />
                  {form.formState.errors.memberName && <p className="text-red-500 text-[10px]">{form.formState.errors.memberName.message}</p>}
                </div>
                <div className="space-y-2 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400">ชื่อเล่น</Label>
                  <Input {...form.register('nickname')} className="rounded-xl h-11" placeholder="ชื่อเล่น" />
                </div>
                <div className="space-y-2 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400">อาชีพ</Label>
                  <Input {...form.register('occupation')} className="rounded-xl h-11" placeholder="อาชีพ" />
                </div>
                <div className="space-y-2 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400">เบอร์โทรศัพท์</Label>
                  <Input {...form.register('phone')} className="rounded-xl h-11" placeholder="08X-XXX-XXXX" />
                  {form.formState.errors.phone && <p className="text-red-500 text-[10px]">{form.formState.errors.phone.message}</p>}
                </div>
                <div className="space-y-2 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400">Line ID</Label>
                  <Input {...form.register('lineId')} className="rounded-xl h-11" placeholder="Line ID" />
                </div>
                <div className="md:col-span-2 space-y-2 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400">ที่อยู่ปัจจุบัน</Label>
                  <Textarea {...form.register('address')} className="rounded-xl min-h-[80px]" placeholder="ที่อยู่ปัจจุบัน" />
                  {form.formState.errors.address && <p className="text-red-500 text-[10px]">{form.formState.errors.address.message}</p>}
                </div>
              </div>
            </section>

            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">02</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline">โปรแกรม (Programs)</h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-left">
                {MEMBERSHIP_PROGRAMS.map((prog) => (
                  <label key={prog.id} className="cursor-pointer h-full">
                    <input type="radio" value={prog.id} className="peer sr-only" {...form.register('programId')} />
                    <div className={cn("p-4 rounded-xl border-2 h-full text-center flex flex-col items-center justify-center gap-1", watchProgramId === prog.id ? "bg-purple-50 border-[#5C2B83]" : "border-slate-100 hover:border-slate-200")}>
                        <span className="text-[10px] font-black uppercase text-slate-400">{prog.name}</span>
                        <span className="text-lg font-black text-[#5C2B83]">{prog.price}.-</span>
                        <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">{prog.duration}</span>
                    </div>
                  </label>
                ))}
              </div>
              {form.formState.errors.programId && <p className="text-red-500 text-[10px]">{form.formState.errors.programId.message}</p>}
            </section>

            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">03</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline">Studio Membership</h3>
              </div>
              <div className="bg-slate-50 border border-slate-100 p-5 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Info className="text-[#5C2B83] h-5 w-5" />
                    <p className="text-sm font-bold text-slate-600">Body Analysis & Membership Card Fee</p>
                </div>
                <span className="text-xl font-black text-[#5C2B83]">3,000.-</span>
              </div>
            </section>

            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">04</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline">บริการเครื่องแต่งกาย (Apparel Services)</h3>
              </div>
              <div className="px-4">
                <RadioGroup 
                  value={watchApparelType} 
                  onValueChange={(val) => form.setValue('apparelType', val)}
                  className="flex flex-col gap-4"
                >
                  <div className="flex items-center space-x-3 p-4 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors">
                    <RadioGroupItem value="personal" id="popup-apparel-personal" />
                    <Label htmlFor="popup-apparel-personal" className="flex flex-1 items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-3">
                        <Shirt size={18} className="text-slate-400" />
                        <span className="font-bold text-slate-700">ชุดส่วนบุคคล (Personal)</span>
                      </div>
                      <span className="font-black text-[#5C2B83]">2,500.-</span>
                    </Label>
                  </div>
                  <div className="flex items-center space-x-3 p-4 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors">
                    <RadioGroupItem value="rental" id="popup-apparel-rental" />
                    <Label htmlFor="popup-apparel-rental" className="flex flex-1 items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-3">
                        <Shirt size={18} className="text-slate-400" />
                        <span className="font-bold text-slate-700">ชุดเช่า (Rental)</span>
                      </div>
                      <span className="font-black text-[#5C2B83]">200.-</span>
                    </Label>
                  </div>
                </RadioGroup>
              </div>
            </section>

            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">05</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline">วิธีการชำระเงิน (Payment Method)</h3>
              </div>
              <div className="flex gap-8 px-4">
                <label className="flex items-center gap-3 cursor-pointer text-slate-900">
                  <input type="radio" value="cash" className="w-5 h-5 accent-[#5C2B83]" {...form.register('paymentMethod')} />
                  <span className="text-sm font-bold text-slate-700 flex items-center gap-2"><CreditCard size={16} /> เงินสด / โอนเงิน</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer text-slate-900">
                  <input type="radio" value="credit" className="w-5 h-5 accent-[#5C2B83]" {...form.register('paymentMethod')} />
                  <span className="text-sm font-bold text-slate-700 flex items-center gap-2"><CreditCard size={16} /> บัตรเครดิต</span>
                </label>
              </div>
            </section>

            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">06</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline">ข้อกำหนดและเงื่อนไข (Terms & Conditions)</h3>
              </div>
              
              <div className="bg-slate-50 border border-slate-200 p-6 rounded-2xl h-64 overflow-y-auto custom-scrollbar text-xs leading-relaxed text-slate-600 space-y-4">
                <p><b>A. คำศัพท์เฉพาะทาง:</b> ข้อบังคับตามสัญญานี้ใช้กับสมาชิกทุกเพศอย่างเท่าเทียมกัน</p>
                <p><b>B. คำอธิบายบริการ:</b> อัตราภาษี EMS (Flexi, Silver, Gold, Platinum) ให้สิทธิลูกค้าเข้าฝึกสัปดาละครั้ง ครั้งละ 20 นาที โดยต้องนัดหมายล่วงหน้าและสามารถเปลี่ยนนัดได้ก่อน 24 ชั่วโมง</p>
                <p><b>C. รูปแบบสัญญา:</b> ระยะเวลาสัญญาเริ่มต้นตามที่ระบุในหน้าแรก Flexi (3 เดือน), Silver (6 เดือน), Gold (1 ปี 3 เดือน), Platinum (2 ปี 4 เดือน)</p>
                <p><b>D. การชำระเงิน:</b> ชำระเงินล่วงหน้าเต็มจำนวนในวันเริ่มสัญญา</p>
                <p><b>E. ภาษี:</b> ราคาทั้งหมดรวมภาษีมูลค่าเพิ่ม 7% แล้ว</p>
              </div>

              <label className="flex items-center gap-3 p-4 bg-purple-50/50 rounded-xl border border-purple-100 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 accent-[#5C2B83]" {...form.register('termsAccepted')} />
                <span className="text-xs font-bold text-slate-700">ฉันได้อ่านและยอมรับข้อกำหนดและเงื่อนไขทั้งหมด <span className="text-red-500">*</span></span>
              </label>
              {form.formState.errors.termsAccepted && <p className="text-red-500 text-[10px]">{form.formState.errors.termsAccepted.message as string}</p>}
            </section>

            <section className="space-y-8 text-left pb-12">
              <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                  <span className="font-bold text-lg">07</span>
                </div>
                <h3 className="text-xl font-bold text-[#5C2B83] font-headline">การลงทะเบียน (Registration)</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400">วันเริ่มต้นสัญญา</Label>
                    <Input type="date" className="h-11 rounded-xl" {...form.register('startDate')} />
                  </div>
                  <SignaturePad label="ลายเซ็นสมาชิก (MEMBER SIGNATURE)" onSignatureChange={setMemberSignature} error={sigErrors.member} />
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400">วันสิ้นสุดสัญญา</Label>
                    <Input type="date" className="h-11 rounded-xl" {...form.register('endDate')} />
                  </div>
                  
                  <SignaturePad label="ลายเซ็นพนักงาน (STAFF SIGNATURE)" onSignatureChange={setStaffSignature} error={sigErrors.staff} />
                  
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1 text-left">พนักงานผู้ลงนาม (STAFF)</Label>
                    <Select 
                        onValueChange={(val) => {
                            const u = branchGhlUsers?.find(x => x.id === val);
                            form.setValue('staffId', val);
                            form.setValue('staffName', u?.name || '');
                        }}
                        value={form.watch('staffId')}
                    >
                      <SelectTrigger className="h-11 rounded-xl border-slate-200 font-bold text-slate-700 bg-white">
                        <SelectValue placeholder="เลือกพนักงาน..." />
                      </SelectTrigger>
                      <SelectContent className="text-slate-900">
                        {branchGhlUsers?.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>

        <DialogFooter className="p-6 bg-slate-50 border-t shrink-0 flex justify-end gap-3 text-slate-900">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest text-slate-900">Cancel</Button>
          <Button onClick={form.handleSubmit(onSubmit)} disabled={isSubmitting} className="rounded-xl bg-[#5C2B83] hover:bg-purple-900 text-white font-black uppercase text-[10px] tracking-widest px-10 h-11 shadow-lg shadow-purple-200 border-none">
            {isSubmitting ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />} Save Agreement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
