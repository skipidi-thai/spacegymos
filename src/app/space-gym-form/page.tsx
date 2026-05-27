'use client';

import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, addDoc, serverTimestamp, query, orderBy, doc, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SignaturePad } from '@/components/space-gym-form/signature-pad'; 
import { MainNav } from '@/components/space-gym-form/main-nav';
import { CheckCircle, Loader2, Info, Shirt, CreditCard, FlaskConical, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useSearchParams } from 'next/navigation';
import type { Branch } from '@/lib/types';

const MEMBERSHIP_PROGRAMS = [
  { id: 'flexi', name: 'Flexi', price: '18,000', duration: '8 สัปดาห์', weekly: '2,250', color: 'border-[#5C2B83]' },
  { id: 'silver', name: 'Silver', price: '30,000', duration: '15 สัปดาห์', weekly: '2,000', color: 'border-[#5C2B83]' },
  { id: 'gold', name: 'Gold', price: '78,000', duration: '52 สัปดาห์', weekly: '1,500', color: 'border-yellow-500' },
  { id: 'platinum', name: 'Platinum', price: '124,800', duration: '104 สัปดาห์', weekly: '1,200', color: 'border-slate-800' },
];

const TEST_DATA_SETS = [
  {
    memberName: 'สมชาย รักสุขภาพ',
    nickname: 'ชาย',
    occupation: 'วิศวกรซอฟต์แวร์',
    phone: '081-111-2222',
    lineId: 'somchai_health',
    address: '456/78 คอนโดหรู ถ.พหลโยธิน แขวงจตุจักร เขตจตุจักร กรุงเทพฯ 10900',
    apparelType: 'personal',
    paymentMethod: 'credit',
    programId: 'gold'
  },
  {
    memberName: 'วิภาดา รุ่งเรือง',
    nickname: 'วิ',
    occupation: 'พนักงานบริษัท',
    phone: '089-888-7777',
    lineId: 'wi_space',
    address: '12/3 หมู่บ้านกรีนวิลล์ ถ.กาญจนาภิเษก เขตบางแค กรุงเทพฯ 10160',
    apparelType: 'rental',
    paymentMethod: 'cash',
    programId: 'platinum'
  },
  {
    memberName: 'ก้องเกียรติ มุ่งมั่น',
    nickname: 'ก้อง',
    occupation: 'เจ้าของธุรกิจ',
    phone: '062-555-4444',
    lineId: 'kong_strong',
    address: '99/9 ถ.สุขุมวิท แขวงคลองเตย เขตวัฒนา กรุงเทพฯ 10110',
    apparelType: 'personal',
    paymentMethod: 'cash',
    programId: 'silver'
  }
];

const formSchema = z.object({
  branchId: z.string().min(1, 'กรุณาเลือกสาขา'),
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
  termsAccepted: z.literal(true, {
    errorMap: () => ({ message: "กรุณายอมรับเงื่อนไขและข้อตกลง" })
  }),
});

type FormData = z.infer<typeof formSchema>;

export default function MembershipFormPage() {
  const { toast } = useToast();
  const db = useFirestore();
  const { user } = useUser();
  const searchParams = useSearchParams();
  const urlBranchId = searchParams.get('branchId');
  const linkContactId = searchParams.get('linkContactId');
  const [isMounted, setIsMounted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [isPreFilling, setIsPreFilling] = useState(false);
  
  // Signatures State
  const [memberSignature, setMemberSignature] = useState('');
  const [staffSignature, setStaffSignature] = useState('');
  const [sigErrors, setSigErrors] = useState({ member: false, staff: false });

  // Fetch Branches from OS collection
  const branchesQuery = useMemoFirebase(() => (db ? query(collection(db, 'branches'), orderBy('order', 'asc')) : null), [db]);
  const { data: branches, isLoading: branchesLoading } = useCollection<Branch>(branchesQuery);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      branchId: '',
      apparelType: 'personal',
      paymentMethod: 'cash',
      startDate: new Date().toISOString().split('T')[0],
      termsAccepted: false as any,
    }
  });

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Lock branch if branchId is in URL
  useEffect(() => {
    if (urlBranchId && branches && branches.length > 0) {
      const exists = branches.some(b => b.id === urlBranchId);
      if (exists) {
        form.setValue('branchId', urlBranchId);
      }
    }
  }, [urlBranchId, branches, form]);

  // Pre-fill logic for auto-link
  useEffect(() => {
    if (linkContactId && urlBranchId && branches && branches.length > 0 && !isPreFilling) {
      const activeBranch = branches.find(b => b.id === urlBranchId);
      if (activeBranch) {
        const fetchContact = async () => {
          setIsPreFilling(true);
          const v2Key = activeBranch.contactsV2ApiKey;
          const locId = activeBranch.contactsLocationId;
          const v1Key = activeBranch.contactsApiKey;
          
          const keyToUse = v2Key || v1Key;
          const versionToUse = v2Key ? 'v2' : 'v1';

          if (keyToUse) {
            try {
              const res = await fetch(`/api/ghl/contacts?contactId=${linkContactId}`, {
                headers: {
                  'x-ghl-api-key': keyToUse,
                  'x-ghl-api-version': versionToUse,
                  'x-ghl-location-id': locId || ''
                }
              });
              if (res.ok) {
                const data = await res.json();
                const c = data.contact;
                if (c) {
                  form.setValue('memberName', `${c.firstName || ''} ${c.lastName || ''}`.trim());
                  form.setValue('phone', c.phone || '');
                  toast({ title: "ข้อมูลลูกค้าถูกเติมอัตโนมัติเรียบร้อย" });
                }
              }
            } catch (e) {
              console.error("Failed to pre-fill contact", e);
            }
          }
        };
        fetchContact();
      }
    }
  }, [linkContactId, urlBranchId, branches, form, isPreFilling, toast]);

  // Watch values for dynamic UI updates
  const watchProgramId = form.watch('programId');
  const watchApparelType = form.watch('apparelType');
  const watchPaymentMethod = form.watch('paymentMethod');

  const handleAutoFill = () => {
    const randomSet = TEST_DATA_SETS[Math.floor(Math.random() * TEST_DATA_SETS.length)];
    const now = new Date();
    const startDate = now.toISOString().split('T')[0];
    const nextYear = new Date();
    nextYear.setFullYear(now.getFullYear() + 1);
    const endDate = nextYear.toISOString().split('T')[0];

    // Set values into react-hook-form
    form.setValue('memberName', randomSet.memberName);
    form.setValue('nickname', randomSet.nickname);
    form.setValue('occupation', randomSet.occupation);
    form.setValue('phone', randomSet.phone);
    form.setValue('lineId', randomSet.lineId);
    form.setValue('address', randomSet.address);
    form.setValue('apparelType', randomSet.apparelType);
    form.setValue('paymentMethod', randomSet.paymentMethod);
    form.setValue('programId', randomSet.programId);
    form.setValue('startDate', startDate);
    form.setValue('endDate', endDate);
    
    // Auto select branch if not locked
    if (!urlBranchId && branches && branches.length > 0) {
      form.setValue('branchId', branches[0].id);
    }

    toast({
      title: "เติมข้อมูลอัตโนมัติเรียบร้อย",
      description: `สุ่มข้อมูลของคุณ ${randomSet.memberName} เรียบร้อยแล้ว`,
    });
  };

  const onSubmit = async (values: FormData) => {
    let hasError = false;
    const errors = { member: false, staff: false };

    if (!memberSignature) {
      errors.member = true;
      hasError = true;
    }
    if (!staffSignature) {
      errors.staff = true;
      hasError = true;
    }

    setSigErrors(errors);

    if (hasError) {
      toast({
        title: "ข้อมูลไม่ครบถ้วน",
        description: "กรุณาลงลายมือชื่อให้ครบถ้วนทั้งสองฝ่าย",
        variant: "destructive"
      });
      return;
    }

    if (!db) return;

    setIsSubmitting(true);
    try {
      const contractData = {
        ...values,
        memberSignatureUrl: memberSignature,
        staffSignatureUrl: staffSignature,
        createdAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'membership_agreements'), contractData);
      
      // Auto-link logic
      if (linkContactId) {
        await setDoc(doc(db, 'customer_progress', linkContactId), {
          linkedAgreementId: docRef.id
        }, { merge: true });
      }

      setIsSubmitting(false);
      setShowSuccessModal(true);
    } catch (error: any) {
      setIsSubmitting(false);
      toast({
        variant: "destructive",
        title: "เกิดข้อผิดพลาด",
        description: error.message
      });
    }
  };

  if (!isMounted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-[#5C2B83]" />
      </div>
    );
  }

  if (showSuccessModal) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <Card className="max-w-md w-full rounded-[3rem] border-none shadow-2xl text-center p-12 bg-white text-slate-900">
          <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 animate-bounce">
            <CheckCircle className="w-12 h-12 text-green-600" />
          </div>
          <h2 className="text-3xl font-black text-[#5C2B83] uppercase tracking-tight mb-2">สำเร็จ!</h2>
          <p className="text-slate-500 font-medium mb-8 text-center">ระบบได้ทำการบันทึกข้อมูลสัญญาสมาชิกเรียบร้อยแล้ว ขอบคุณที่ร่วมเป็นส่วนหนึ่งของ Space Gym</p>
          <div className="space-y-3">
            <Button onClick={() => window.location.reload()} className="w-full h-14 rounded-full font-bold text-lg bg-[#5C2B83] hover:bg-purple-900 text-white border-none shadow-lg">
              ตกลง
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24 bg-slate-50 text-slate-900 font-body">
      
      <MainNav />

      <div className="py-8 px-4 sm:px-6 lg:px-8 text-slate-900">
        <div className="max-w-4xl mx-auto text-slate-900">
          
          <div className="bg-[#5C2B83] text-white rounded-t-2xl p-10 relative overflow-hidden text-center shadow-xl">
            <div className="relative z-10 text-center">
              <h1 className="text-5xl md:text-6xl font-bold tracking-tighter mb-2 font-headline uppercase">
                Space <span className="font-light opacity-80">Gym</span>
              </h1>
              <p className="text-white/80 font-medium tracking-widest uppercase text-sm">ใบสัญญาสมาชิก • Membership Agreement</p>
            </div>
            
            {user && (
              <Button 
                onClick={handleAutoFill}
                variant="secondary"
                size="sm"
                className="absolute top-4 right-4 rounded-full gap-2 opacity-80 hover:opacity-100 transition-opacity bg-white/20 text-white border-none hover:bg-white/30"
                type="button"
              >
                <FlaskConical className="w-4 h-4" />
                <span className="hidden sm:inline">Test Auto-fill</span>
              </Button>
            )}
          </div>

          <form onSubmit={form.handleSubmit(onSubmit)} className="bg-card shadow-2xl rounded-b-2xl border-x border-b overflow-hidden bg-white text-slate-900">
            <div className="p-8 md:p-12 space-y-12 text-left">
              
              <section className="space-y-6 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">01</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">ข้อมูลส่วนตัว (Personal Information)</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                  <div className="space-y-2 md:col-span-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">สาขาที่สมัคร (Location)</Label>
                    <Select 
                      onValueChange={(val) => form.setValue('branchId', val)} 
                      value={form.watch('branchId')}
                      disabled={!!urlBranchId}
                    >
                      <SelectTrigger className="h-11 bg-slate-50 border-slate-200 text-slate-900">
                        <SelectValue placeholder="เลือกสาขา..." />
                      </SelectTrigger>
                      <SelectContent className="text-slate-900">
                        {branches?.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {urlBranchId && <p className="text-[10px] text-primary font-bold uppercase mt-1 ml-1 tracking-widest">* ล็อคตามสาขาที่ระบุใน URL</p>}
                    {form.formState.errors.branchId && <p className="text-red-500 text-xs mt-1">{form.formState.errors.branchId.message}</p>}
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">ชื่อ-นามสกุล</Label>
                    <Input placeholder="ชื่อ-นามสกุล" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('memberName')} />
                    {form.formState.errors.memberName && <p className="text-red-500 text-xs mt-1">{form.formState.errors.memberName.message}</p>}
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">ชื่อเล่น</Label>
                    <Input placeholder="ชื่อเล่น" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('nickname')} />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">อาชีพ</Label>
                    <Input placeholder="อาชีพ" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('occupation')} />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">เบอร์โทรศัพท์</Label>
                    <Input type="tel" placeholder="08X-XXX-XXXX" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('phone')} />
                    {form.formState.errors.phone && <p className="text-red-500 text-xs mt-1">{form.formState.errors.phone.message}</p>}
                  </div>
                  <div className="md:col-span-2 space-y-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">ID LINE</Label>
                    <Input placeholder="กรอก Line ID" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('lineId')} />
                  </div>
                  <div className="md:col-span-2 space-y-2 text-left">
                    <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider">ที่อยู่ปัจจุบัน</Label>
                    <Textarea placeholder="กรอกที่อยู่ปัจจุบัน" className="bg-slate-50 border-slate-200 min-h-[100px] text-slate-900" {...form.register('address')} />
                    {form.formState.errors.address && <p className="text-red-500 text-xs mt-1">{form.formState.errors.address.message}</p>}
                  </div>
                </div>
              </section>

              <section className="space-y-6 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">01</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline">โปรแกรม (Programs)</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left">
                  {MEMBERSHIP_PROGRAMS.map((prog) => (
                    <label key={prog.id} className="cursor-pointer group">
                      <input 
                        type="radio" 
                        value={prog.id} 
                        className="peer sr-only" 
                        {...form.register('programId')}
                      />
                      <Card className={cn(
                        "h-full transition-all duration-300 border-2 peer-checked:bg-purple-50/50 peer-checked:shadow-lg peer-checked:ring-2 peer-checked:ring-[#5C2B83]/20 text-slate-900",
                        watchProgramId === prog.id ? prog.color : "border-slate-100"
                      )}>
                        <CardContent className="p-6 flex flex-col items-center text-center space-y-3">
                          <div className="flex items-center justify-between w-full mb-2">
                            <h3 className="font-bold text-lg text-slate-800">{prog.name}</h3>
                            <div className={cn(
                              "w-5 h-5 rounded-full border-2 border-slate-200 flex items-center justify-center transition-colors",
                              watchProgramId === prog.id && "bg-[#5C2B83] border-[#5C2B83]"
                            )}>
                              {watchProgramId === prog.id && <CheckCircle className="w-4 h-4 text-white" />}
                            </div>
                          </div>
                          <p className="text-[#5C2B83] font-black text-2xl tracking-tight leading-none">{prog.price} <span className="text-[10px] font-medium opacity-60">บาท</span></p>
                          <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">{prog.duration}</p>
                          <div className="pt-2 border-t w-full border-slate-100">
                            <p className="text-[10px] text-slate-400 font-bold"></p>
                            <p className="text-xs font-bold text-slate-700">{prog.weekly} บาท</p>
                          </div>
                        </CardContent>
                      </Card>
                    </label>
                  ))}
                </div>
                {form.formState.errors.programId && <p className="text-red-500 text-sm mt-1">{form.formState.errors.programId.message}</p>}
              </section>

              <section className="space-y-6 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">03</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline">Studio Membership</h2>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4 text-left">
                  <div className="flex items-center gap-4 text-left">
                    <div className="p-3 bg-white rounded-full text-[#5C2B83] shadow-sm">
                      <Info className="w-5 h-5" />
                    </div>
                    <p className="font-semibold text-slate-700 text-left">ค่าบริการคำแนะนำการวิเคราะห์ร่างกายและบัตรประจำตัวสมาชิก</p>
                  </div>
                  <div className="text-center md:text-right">
                    <span className="text-2xl font-black text-[#5C2B83]">3,000 บาท</span>
                    <p className="text-[10px] uppercase font-bold text-slate-400 tracking-widest">(ชำระครั้งเดียว / One-time)</p>
                  </div>
                </div>
              </section>

              <section className="space-y-6 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">04</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline">บริการเครื่องแต่งกาย (Apparel Services)</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                  <label className="cursor-pointer group text-left">
                    <input type="radio" value="personal" className="peer sr-only" {...form.register('apparelType')} />
                    <div className={cn(
                      "flex items-center justify-between p-5 border-2 rounded-xl transition-all",
                      watchApparelType === 'personal' ? "border-[#5C2B83] bg-purple-50/50" : "border-slate-100 bg-white"
                    )}>
                      <div className="flex items-center gap-4 text-left">
                        <div className="p-3 bg-white rounded-full text-[#5C2B83] shadow-sm border border-slate-100">
                          <Shirt className="w-5 h-5" />
                        </div>
                        <span className="font-bold text-slate-700 text-left">ชุดออกกำลังกายส่วนบุคคล</span>
                      </div>
                      <span className="text-xl font-black text-[#5C2B83]">2,500 บาท</span>
                    </div>
                  </label>
                  <label className="cursor-pointer group text-left">
                    <input type="radio" value="rental" className="peer sr-only" {...form.register('apparelType')} />
                    <div className={cn(
                      "flex items-center justify-between p-5 border-2 rounded-xl transition-all",
                      watchApparelType === 'rental' ? "border-[#5C2B83] bg-purple-50/50" : "border-slate-100 bg-white"
                    )}>
                      <div className="flex items-center gap-4 text-left">
                        <div className="p-3 bg-white rounded-full text-[#5C2B83] shadow-sm border border-slate-100">
                          <Shirt className="w-5 h-5" />
                        </div>
                        <span className="font-bold text-slate-700 text-left">ชุดออกกำลังกายแบบเช่า</span>
                      </div>
                      <span className="text-xl font-black text-[#5C2B83]">200 บาท</span>
                    </div>
                  </label>
                </div>
              </section>

              <section className="space-y-6 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">05</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">วิธีการชำระเงิน (Payment Method)</h2>
                </div>
                <div className="flex flex-col md:flex-row gap-8 px-4 text-left">
                  <label className="flex items-center space-x-3 cursor-pointer text-left">
                    <input type="radio" value="credit" className="w-5 h-5 accent-[#5C2B83]" {...form.register('paymentMethod')} />
                    <span className="text-lg font-bold text-slate-700 flex items-center gap-2"><CreditCard className="w-5 h-5 text-[#5C2B83]" /> บัตรเครดิต</span>
                  </label>
                  <label className="flex items-center space-x-3 cursor-pointer text-left">
                    <input type="radio" value="cash" className="w-5 h-5 accent-[#5C2B83]" {...form.register('paymentMethod')} />
                    <span className="text-lg font-bold text-slate-700 flex items-center gap-2"><Info className="w-5 h-5 text-[#5C2B83]" /> เงินสด / Mobile Banking</span>
                  </label>
                </div>
              </section>

              <section className="space-y-6 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">06</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">ข้อกำหนดและเงื่อนไขทั่วไป (Terms & Conditions)</h2>
                </div>
                
                <div className="bg-slate-50 border border-slate-200 p-6 rounded-xl h-96 overflow-y-auto custom-scrollbar text-sm leading-relaxed text-slate-600 space-y-6 text-left">
                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">A. คำศัพท์เฉพาะทาง</h3>
                    <p className="text-left">หากใช้แบบฟอร์มชายหรือหญิงในข้อบังคับตามสัญญา เพื่อให้เข้าใจง่ายทางภาษาเท่านั้น กฎระเบียบนี้ใช้กับสมาชิกทุกเพศอย่างเท่าเทียมกัน</p>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">B. คำอธิบายบริการของข้อเสนอที่สามารถเลือกได้ในหน้าแรก</h3>
                    <div className="space-y-3 text-left">
                      <div>
                        <strong className="block text-slate-800 text-left">อัตรา/ข้อกำหนดของการนัดหมาย</strong>
                        <p className="text-left">อัตราภาษี EMS ทั้งหมดที่แสดงอยู่ในหน้าแรก (Flexi , Silver, Gold, Platinum) ให้สิทธิแก่ลูกค้าในการเข้าร่วมการฝึก EMS (กระตุ้นกล้ามเนื้อด้วยไฟฟ้า) สัปดาห์ละครั้ง เป็นเวลา 20 นาที ภายใต้การดูแลของเจ้าหน้าที่ในสตูดิโอหลังจากสรุปสัญญาแล้ว การฝึกจะดำเนินการโดยการนัดหมายล่วงหน้า การนัดหมายเมื่อทำแล้วสามารถกำหนดเวลาใหม่ได้ล่วงหน้า 24 ชั่วโมง ก่อนวันทำการเข้ารับการฝึก หากคำขอของลูกค้าเพื่อกำหนดเวลาการนัดหมายใหม่ล่าช้าเกินไป ทาง Spacegym ขอสงวนสิทธิการให้บริการในเวลาดังกล่าวโดยไม่มีข้อแม้</p>
                      </div>
                      <div>
                        <strong className="block text-slate-800 text-left">ช่องค่าธรรมเนียมสตูดิโอ</strong>
                        <p className="text-left">ค่าธรรมเนียมสตูดิโอซึ่งจ่ายครั้งเดียวเมื่อสรุปสัญญา รวมถึงคำแนะนำเบื้องต้นที่ครอบคลุมเกี่ยวกับการฝึก EMS ตลอดจนสิทธิในการวิเคราะห์ร่างกายรายเดือน เดือนละ 1 ครั้ง และการ์ดการฝึกอบรมส่วนบุคคลสำหรับลูกค้า</p>
                      </div>
                      <div>
                        <strong className="block text-slate-800 text-left">บริการเครื่องแต่งกาย</strong>
                        <p className="text-left">ในการบริการ ลูกค้าสามารถเลือกได้ว่าพวกเขาต้องการซื้อชุดการฝึก EMS ที่จำเป็นต่อการฝึกหรือเสื้อผ้าชุดการฝึกแบบให้เช่า หากเลือกรูปแบบ "ชุดส่วนบุคคล" ลูกค้าจะซื้อเสื้อผ้า หากลูกค้าเลือกรูปแบบ "ชุดแบบให้เช่า" ลูกค้าจะได้รับเสื้อผ้า สำหรับการฝึกซ้อมแต่ละครั้งที่จัดเตรียมให้ระหว่างการฝึกซ้อม โดยทั้งสองตัวเลือกทางเราจะมีบริการผ้าเช็ดตัวรวมถึงอุปกรณ์อาบน้ำจาก space gym ไว้ให้บริการ</p>
                      </div>
                      <div>
                        <strong className="block text-slate-800 text-left">ช่องบันทึกย่อ</strong>
                        <p className="text-left">ในช่องหมายเหตุ การเพิ่มสัญญาแต่ละรายการหรือข้อตกลงสัญญาพิเศษอื่นๆ สามารถบันทึกเป็นลายลักษณ์อักษรได้เท่าที่ลูกค้าต้องการ</p>
                      </div>
                    </div>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">C. รูปแบบสัญญา ข้อกำหนด และการขยายเวลา</h3>
                    <div className="space-y-3 text-left">
                      <p className="text-left">หลักสูตรที่เปิดสอน ระยะเวลาของสัญญาที่สามารถเลือกได้ใน "ตัวเลือกโปรแกรมการฝึก" จะเริ่มต้นในวันที่เริ่มต้นสัญญาที่ระบุไว้ในหน้าแรกหากไม่ได้กรอกข้อมูลในช่องเริ่มต้นสัญญา สัญญาจะเริ่มต้นในวันที่สรุปสัญญา ในฐานะส่วนหนึ่งของอัตราค่าฝึก EMS. Spacegym เสนอทางเลือกแก่ลูกค้าระหว่าง 4 ตัวเลือก ซึ่งด้านหน้าชื่อ Flexi, Silver, Gold และ Platinum หากคุณเลือก Flexi สัญญาจะเริ่มดำเนินการตามระยะเวลาตั้งแต่เริ่มต้นสัญญาเป็นเวลา 3 เดือน จนถึงวันสิ้นสุดปกติที่เป็นไปได้ตามลำดับ ตัวเลือก Silver เริ่มใช้งานเป็นระยะเวลา 6 เดือนนับจากเริ่มต้นสัญญา ส่วนตัวเลือก Gold เริ่มใช้งานจนถึงสิ้นสุดเป็นระยะเวลา 1 ปี 3 เดือน และตัวเลือก Platinum จะเริ่มดำเนินการเป็นระยะเวลา 2 ปี 4 เดือน</p>
                      <p className="text-left">กรณีสมาชิกไม่มาใช้บริการครบตามเวลาหรือจำนวนครั้งที่กำหนด ไม่ว่าด้วยเหตุผลใด ๆ ก็ตาม ผู้สมัครสมาชิกเข้าใจและยอมรับในข้อตกลงดังต่อไปนี้</p>
                      <div className="ml-5 space-y-1 text-left">
                        <p>1. ผู้สมัครสมาชิกผูกพันตนชำระค่าสมัครเต็มจำนวนตามโปรแกรมที่สมัคร (รวมถึงที่ค้างชำระ)</p>
                        <p>2. Spacegym ไม่มีหน้าที่คืนเงินค่าสมัครสมาชิกหรือค่าบริการใด ๆ แก่ผู้สมัครสมาชิก</p>
                        <p>3. ในกรณีที่ Spacegym ไม่สามารถให้บริการได้ อันเกิดจากความผิดพลาดของตัวบริษัทเอง ทาง Spacegym ยินดีคืนเงินค่าสมัครสมาชิกตามสัดส่วนที่ผู้สมัครสมาชิกยังไม่ได้ใช้บริการ</p>
                      </div>
                    </div>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">D. การชำระเงิน</h3>
                    <p className="text-left">ค่าธรรมเนียมสตูดิโอและ - ค่าชุดฝึกซ้อม - ค่าโปรแกรมการฝึก จำนวนเงินตามที่ระบุไว้ที่ด้านหน้าสำหรับอัตราค่าฝึกอบรม EMS ที่เกี่ยวข้องและอื่นๆ จะมีการจ่ายจำนวนเงินทั้งหมดในวันที่มีการเริ่มสัญญาที่ระบุไว้ในหน้าแรก โดยจะมีการรับชำระในรูปแบบเงินสด ระบบโอนเงิน (mobile banking) และบัตรเครดิต</p>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">E. ภาษี</h3>
                    <p className="text-left">ราคาทั้งหมดระบุไว้ที่ด้านหน้าจำนวนเงินรวมภาษีการขายตามกฎหมายซึ่งปัจจุบันอยู่ที่ 7 เปอร์เซ็นต์</p>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">F. การเปลี่ยนแปลงรายละเอียดส่วนบุคคล</h3>
                    <p className="text-left">จะต้องแจ้งต่อ Space Gym ทันทีหากมีการเปลี่ยนแปลงชื่อ ที่อยู่</p>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">G. ความสามารถในการโอนสิทธิการใช้งาน</h3>
                    <p className="text-left">สิทธิของลูกค้าจากข้อตกลงนี้สามารถโอนได้เฉพาะเมื่อได้รับความยินยอมอย่างชัดแจ้งจาก Space Gym</p>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">H. การรับประกัน</h3>
                    <p className="text-left">กฎการรับประกันตามกฎหมายมีผลบังคับใช้</p>
                  </div>

                  <div className="text-left">
                    <h3 className="font-bold text-slate-800 mb-2 text-left">I. การระงับข้อพิพาท</h3>
                    <p className="text-left">สัญญาฉบับนี้มีผลบังคับใช้ตามบทบัญญัติทางกฎหมายแห่งราชอาณาจักรไทย</p>
                    <p className="text-left">ผลบังคับใช้ของสัญญาฉบับนี้ในกรณีที่บทบัญญัติข้อหนึ่งข้อใดในสัญญาฉบับนี้ไม่มีผลใช้บังคับโดยคำสั่งศาล หรือหน่วยงานรัฐบาลใด ให้บทบัญญัติที่เหลืออยู่ของสัญญาฉบับนี้ยังคงมีผลใช้บังคับอย่างสมบูรณ์ต่อไป</p>
                  </div>
                </div>

                <label className="flex items-center space-x-3 p-4 bg-purple-50/50 rounded-xl border border-purple-100 cursor-pointer text-left">
                  <input type="checkbox" className="w-5 h-5 accent-[#5C2B83] rounded-md cursor-pointer" {...form.register('termsAccepted')} />
                  <span className="text-sm font-semibold text-slate-800 text-left">
                    ฉันได้อ่านและยอมรับข้อกำหนดและเงื่อนไขทั้งหมดข้างต้น <span className="text-destructive">*</span>
                  </span>
                </label>
                {form.formState.errors.termsAccepted && <p className="text-red-500 text-sm mt-1">{form.formState.errors.termsAccepted.message as string}</p>}
              </section>

              <section className="space-y-8 text-left">
                <div className="flex items-center gap-3 border-b border-[#5C2B83]/20 pb-4 text-left">
                  <div className="bg-[#5C2B83] text-white p-2 rounded-lg">
                    <span className="font-bold text-lg">07</span>
                  </div>
                  <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">การลงทะเบียน (Registration)</h2>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-12 text-left">
                  <div className="space-y-6 text-left">
                    <div className="space-y-2 text-left">
                      <Label className="font-bold text-slate-700 text-left">ลายเซ็นสมาชิก (MEMBER SIGNATURE)</Label>
                      <SignaturePad onSignatureChange={setMemberSignature} className={sigErrors.member ? "border-2 border-red-500 rounded-xl" : "border-2 border-slate-200 rounded-xl"} />
                      {sigErrors.member && <p className="text-red-500 text-xs">กรุณาลงลายมือชื่อ</p>}
                    </div>
                    <div className="space-y-2 text-left">
                      <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider text-left">วันเริ่มต้นสัญญา</Label>
                      <Input type="date" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('startDate')} />
                    </div>
                  </div>

                  <div className="space-y-6 text-left">
                    <div className="space-y-2 text-left">
                      <Label className="font-bold text-slate-700 text-left">ลายเซ็นพนักงาน (STAFF SIGNATURE)</Label>
                      <SignaturePad onSignatureChange={setStaffSignature} className={sigErrors.staff ? "border-2 border-red-500 rounded-xl" : "border-2 border-slate-200 rounded-xl"} />
                      {sigErrors.staff && <p className="text-red-500 text-xs">กรุณาลงลายมือชื่อ</p>}
                    </div>
                    <div className="space-y-2 text-left">
                      <Label className="text-xs uppercase font-bold text-muted-foreground tracking-wider text-left">วันสิ้นสุดสัญญา</Label>
                      <Input type="date" className="h-11 bg-slate-50 border-slate-200 text-slate-900" suppressHydrationWarning {...form.register('endDate')} />
                    </div>
                  </div>
                </div>
              </section>

              <div className="pt-10 flex flex-col items-center text-center">
                <Button 
                  type="submit" 
                  size="lg" 
                  disabled={isSubmitting}
                  className="w-full md:w-auto min-w-[300px] h-14 rounded-full text-lg font-black uppercase tracking-widest shadow-xl hover:shadow-[#5C2B83]/20 transition-all hover:-translate-y-1 bg-[#5C2B83] hover:bg-purple-900 text-white border-none"
                  suppressHydrationWarning
                >
                  {isSubmitting ? <Loader2 className="w-6 h-6 animate-spin mr-2" /> : <ShieldCheck className="w-5 h-5 mr-2"/>}
                  บันทึกข้อมูลสัญญาสมาชิก
                </Button>
                <p className="mt-4 text-xs text-slate-400 font-medium">โดยการกดปุ่มนี้ คุณยืนยันว่าข้อมูลทั้งหมดเป็นความจริง</p>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
