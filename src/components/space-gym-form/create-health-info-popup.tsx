'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { collection, addDoc, serverTimestamp, doc, setDoc, query, orderBy } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { SignaturePad } from '@/components/space-gym-form/signature-pad';
import { BodyPartSelector, bodyPartsList } from '@/components/space-gym-form/body-part-selector';
import { 
  Loader2, 
  Save, 
  X, 
  Activity, 
  Target, 
  User, 
  AlertCircle, 
  TriangleAlert, 
  OctagonAlert, 
  PenTool, 
  Calendar, 
  ShieldCheck,
  Upload,
  Camera,
  Check
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { GHLUser } from '@/lib/types';

interface CreateHealthInfoPopupProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    branchId: string;
    contactId: string;
    initialData?: {
        fullName?: string;
        phone?: string;
        email?: string;
    };
    onSuccess?: () => void;
}

export function CreateHealthInfoPopup({
    isOpen,
    onOpenChange,
    branchId,
    contactId,
    initialData,
    onSuccess
}: CreateHealthInfoPopupProps) {
  const { toast } = useToast();
  const db = useFirestore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const hasInitializedRef = useRef(false);
  const [idCardPreview, setIdCardPreview] = useState<string | null>(null);
  
  const [memberSignature, setMemberSignature] = useState('');
  const [trainerSignature, setTrainerSignature] = useState('');
  const [sigErrors, setSigErrors] = useState({ member: false, trainer: false });

  // Fetch GHL Users for the current branch
  const ghlUsersQuery = useMemoFirebase(() => {
    if (!db || !branchId) return null;
    return query(collection(db, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
  }, [db, branchId]);
  const { data: branchGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const [formData, setFormData] = useState({
    gender: '',
    fullName: '',
    nickname: '',
    birthDate: '',
    phone: '',
    lineId: '',
    email: '',
    idCardImage: '',
    marketingChannels: [] as string[],
    recommendName: '',
    otherChannel: '',
    nearbyLocation: '',
    goal: '',
    hotspot: '',
    pastActions: '',
    pastSuccess: '',
    obstacles: '',
    exerciseExperience: '',
    importance: '',
    trainingDays: [] as string[],
    supporter: '',
    medicalConditions: '',
    staffNotes: '',
    selectedBodyParts: [] as string[],
    date: new Date().toISOString().split('T')[0],
    trainerId: '',
    trainerName: ''
  });

  useEffect(() => {
    if (isOpen && initialData && !hasInitializedRef.current) {
      setFormData(prev => ({
        ...prev,
        fullName: initialData.fullName || '',
        phone: initialData.phone || '',
        email: initialData.email || '',
        date: new Date().toISOString().split('T')[0]
      }));
      hasInitializedRef.current = true;
    }
    if (!isOpen) {
        hasInitializedRef.current = false;
        setIdCardPreview(null);
    }
  }, [isOpen, initialData]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checkbox = e.target as HTMLInputElement;
      if (name === 'marketingChannels') {
        const updated = checkbox.checked 
          ? [...formData.marketingChannels, value] 
          : formData.marketingChannels.filter(v => v !== value);
        setFormData(prev => ({ ...prev, marketingChannels: updated }));
      } else if (name === 'trainingDays') {
        const updated = checkbox.checked 
          ? [...formData.trainingDays, value] 
          : formData.trainingDays.filter(v => v !== value);
        setFormData(prev => ({ ...prev, trainingDays: updated }));
      } else if (name === 'selectedBodyParts') {
        const updated = checkbox.checked 
          ? [...formData.selectedBodyParts, value] 
          : formData.selectedBodyParts.filter(v => v !== value);
        setFormData(prev => ({ ...prev, selectedBodyParts: updated }));
      }
    } else if (name === 'trainerId') {
        const u = branchGhlUsers?.find(x => x.id === value);
        setFormData(prev => ({ ...prev, trainerId: value, trainerName: u?.name || '' }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleBodyPartChange = (parts: string[]) => {
    setFormData(prev => ({ ...prev, selectedBodyParts: parts }));
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = (event) => {
        const img = new (window as any).Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          const MAX_WIDTH = 1200;
          const MAX_HEIGHT = 1200;
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }
          canvas.width = width;
          canvas.height = height;
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.6);
          setIdCardPreview(compressedDataUrl);
          setFormData(prev => ({ ...prev, idCardImage: compressedDataUrl }));
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  const removeImage = () => {
    setIdCardPreview(null);
    setFormData(prev => ({ ...prev, idCardImage: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let hasError = false;
    const errors = { member: false, trainer: false };

    if (!memberSignature) { errors.member = true; hasError = true; }
    if (!trainerSignature) { errors.trainer = true; hasError = true; }
    setSigErrors(errors);

    if (hasError) {
      toast({ title: "ข้อมูลไม่ครบถ้วน", description: "กรุณาลงลายมือชื่อให้ครบถ้วนทั้งสองฝ่าย", variant: "destructive" });
      return;
    }

    if (!db) return;

    setIsSubmitting(true);
    try {
      const infoData = {
        ...formData,
        branchId,
        memberSignatureUrl: memberSignature,
        trainerSignatureUrl: trainerSignature,
        createdAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'member_health_info'), infoData);
      
      await setDoc(doc(db, 'customer_progress', contactId), {
          linkedHealthInfoId: docRef.id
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
      <DialogContent className="max-w-5xl h-[90vh] flex flex-col p-0 rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 overflow-hidden text-left">
        <DialogHeader className="p-8 border-b bg-[#5C2B83] text-white flex flex-row justify-between items-center text-left shrink-0">
            <div className="text-left">
                <DialogTitle className="text-2xl font-black uppercase tracking-tight text-white">Member Health Info</DialogTitle>
                <DialogDescription className="text-white/60 font-bold uppercase text-[10px] tracking-widest text-left">Questionnaire & Body Analysis Form</DialogDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="rounded-full text-white hover:bg-white/20">
                <X size={24} />
            </Button>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-0">
          <form onSubmit={handleSubmit} className="p-8 space-y-12 text-left">
            
            {/* ======================= SECTION 1 ======================= */}
            <section className="space-y-8 text-left">
              <div className="flex items-center gap-3 border-b-2 border-purple-200 pb-3 mb-6 text-left">
                <div className="bg-purple-50 p-2 rounded-lg text-[#5C2B83]"><User size={24} /></div>
                <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">1. ข้อมูลการติดต่อ (Contact Info)</h2>
              </div>
              
              <div className="space-y-6">
                {/* Gender */}
                <div className="space-y-3">
                  <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">เพศ (Gender)</Label>
                  <div className="flex gap-8">
                    <label className="flex items-center gap-2.5 cursor-pointer group">
                      <input 
                        type="radio" 
                        name="gender" 
                        value="male" 
                        checked={formData.gender === 'male'} 
                        onChange={handleInputChange} 
                        className="w-5 h-5 accent-[#5C2B83]" 
                        required 
                      />
                      <span className="text-sm font-bold text-slate-700 group-hover:text-[#5C2B83] transition-colors">ชาย (Male)</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer group">
                      <input 
                        type="radio" 
                        name="gender" 
                        value="female" 
                        checked={formData.gender === 'female'} 
                        onChange={handleInputChange} 
                        className="w-5 h-5 accent-[#5C2B83]" 
                      />
                      <span className="text-sm font-bold text-slate-700 group-hover:text-[#5C2B83] transition-colors">หญิง (Female)</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                  <div className="space-y-2 text-left">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">ชื่อ-นามสกุล</Label>
                    <Input name="fullName" required value={formData.fullName} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50/50" placeholder="กรอกชื่อ-นามสกุล" />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">ชื่อเล่น</Label>
                    <Input name="nickname" required value={formData.nickname} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50/50" placeholder="กรอกชื่อเล่น" />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">วัน/เดือน/ปีเกิด</Label>
                    <Input type="date" name="birthDate" required value={formData.birthDate} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50/50" />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">เบอร์โทรศัพท์</Label>
                    <Input type="tel" name="phone" required value={formData.phone} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50/50" placeholder="08X-XXX-XXXX" />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">ID Line</Label>
                    <Input name="lineId" value={formData.lineId} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50/50" placeholder="Line ID" />
                  </div>
                  <div className="space-y-2 text-left">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">อีเมล</Label>
                    <Input type="email" name="email" value={formData.email} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50/50" placeholder="example@email.com" />
                  </div>
                </div>

                {/* ID Card Image Upload */}
                <div className="space-y-3">
                  <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">รูปบัตรประชาชน</Label>
                  
                  {idCardPreview ? (
                    <div className="relative w-fit rounded-2xl overflow-hidden group shadow-lg border border-slate-200">
                      <img src={idCardPreview} alt="ID Card Preview" className="max-w-[300px] h-auto" />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Button type="button" variant="destructive" size="sm" onClick={removeImage} className="rounded-full gap-2">
                          <X size={16} /> ลบรูปภาพ
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 max-w-lg">
                      <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-slate-200 rounded-2xl cursor-pointer bg-slate-50 hover:bg-purple-50 hover:border-[#5C2B83]/30 transition-all group">
                        <Upload className="w-8 h-8 text-slate-300 group-hover:text-[#5C2B83] mb-2" />
                        <span className="text-xs font-black text-slate-400 group-hover:text-[#5C2B83] uppercase tracking-tighter">เลือกไฟล์รูปภาพ</span>
                        <input type="file" className="hidden" accept="image/*" onChange={handleImageUpload} />
                      </label>
                      <label className="flex flex-col items-center justify-center h-32 border-2 border-dashed border-slate-200 rounded-2xl cursor-pointer bg-slate-50 hover:bg-purple-50 hover:border-[#5C2B83]/30 transition-all group">
                        <Camera className="w-8 h-8 text-slate-300 group-hover:text-[#5C2B83] mb-2" />
                        <span className="text-xs font-black text-slate-400 group-hover:text-[#5C2B83] uppercase tracking-tighter">ถ่ายรูป</span>
                        <input type="file" className="hidden" accept="image/*" capture="environment" onChange={handleImageUpload} />
                      </label>
                    </div>
                  )}
                </div>

                {/* Marketing Box */}
                <div className="bg-slate-50 p-8 rounded-[2rem] border border-slate-100 space-y-8">
                  <div className="space-y-4">
                    <Label className="text-[11px] font-black text-slate-900 uppercase tracking-widest">คุณรู้จักเราผ่านช่องทางทางไหน</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-4">
                      {['Facebook', 'Tiktok', 'Instagram'].map(ch => (
                        <label className="flex items-center gap-3 cursor-pointer group w-fit" key={ch}>
                          <input 
                                type="checkbox" 
                                name="marketingChannels" 
                                value={ch} 
                                checked={formData.marketingChannels.includes(ch)} 
                                onChange={handleInputChange} 
                                className="w-5 h-5 rounded-md border-slate-300 text-[#5C2B83] focus:ring-[#5C2B83]/20" 
                            />
                          <span className="text-sm font-bold text-slate-600 group-hover:text-slate-900">{ch}</span>
                        </label>
                      ))}
                      
                      <div className="flex flex-col gap-2">
                        <label className="flex items-center gap-3 cursor-pointer group w-fit">
                          <input type="checkbox" name="marketingChannels" value="มีคนแนะนํา" checked={formData.marketingChannels.includes('มีคนแนะนํา')} onChange={handleInputChange} className="w-5 h-5 rounded-md border-slate-300 text-[#5C2B83]" />
                          <span className="text-sm font-bold text-slate-600 group-hover:text-slate-900">มีคนแนะนํา ชื่อ</span>
                        </label>
                        {formData.marketingChannels.includes('มีคนแนะนํา') && (
                          <Input name="recommendName" value={formData.recommendName} onChange={handleInputChange} className="h-9 rounded-xl bg-white border-slate-200" placeholder="ระบุชื่อคนแนะนำ" />
                        )}
                      </div>

                      <div className="flex flex-col gap-2">
                        <label className="flex items-center gap-3 cursor-pointer group w-fit">
                          <input type="checkbox" name="marketingChannels" value="อื่นๆ" checked={formData.marketingChannels.includes('อื่นๆ')} onChange={handleInputChange} className="w-5 h-5 rounded-md border-slate-300 text-[#5C2B83]" />
                          <span className="text-sm font-bold text-slate-600 group-hover:text-slate-900">อื่น ๆ โปรดระบุ</span>
                        </label>
                        {formData.marketingChannels.includes('อื่นๆ') && (
                          <Input name="otherChannel" value={formData.otherChannel} onChange={handleInputChange} className="h-9 rounded-xl bg-white border-slate-200" placeholder="ระบุช่องทางอื่นๆ" />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-slate-200/50">
                    <Label className="text-[11px] font-black text-slate-900 uppercase tracking-widest">คุณอาศัยหรือทํางานอยู่ใกล้ที่นี่หรือไม่</Label>
                    <div className="flex flex-col md:flex-row gap-6">
                      <label className="flex items-center gap-3 cursor-pointer group">
                        <input type="radio" name="nearbyLocation" value="live" checked={formData.nearbyLocation === 'live'} onChange={handleInputChange} className="w-5 h-5 accent-[#5C2B83]" required />
                        <span className="text-sm font-bold text-slate-600 group-hover:text-slate-900">ใช่, ฉันอาศัยอยู่ใกล้ที่นี่</span>
                      </label>
                      <label className="flex items-center gap-3 cursor-pointer group">
                        <input type="radio" name="nearbyLocation" value="work" checked={formData.nearbyLocation === 'work'} onChange={handleInputChange} className="w-5 h-5 accent-[#5C2B83]" />
                        <span className="text-sm font-bold text-slate-600 group-hover:text-slate-900">ใช่, ฉันทำงานอยู่ใกล้ที่นี่</span>
                      </label>
                      <label className="flex items-center gap-3 cursor-pointer group">
                        <input type="radio" name="nearbyLocation" value="neither" checked={formData.nearbyLocation === 'neither'} onChange={handleInputChange} className="w-5 h-5 accent-[#5C2B83]" />
                        <span className="text-sm font-bold text-slate-600 group-hover:text-slate-900">ไม่, ฉันไม่ได้อาศัยหรือทำงานอยู่ใกล้ที่นี่</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ======================= SECTION 2 ======================= */}
            <section className="space-y-6 text-left">
              <div className="bg-[#5C2B83] text-white p-4 rounded-xl shadow-lg flex items-center gap-3">
                <Target size={24} />
                <h2 className="text-xl font-bold font-headline uppercase">2. ข้อมูลสำหรับการวิเคราะห์ (Analysis)</h2>
              </div>
              
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8 items-start">
                <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm text-left text-slate-900">
                  <Label className="block text-sm font-black text-slate-800 mb-4 border-b pb-2 uppercase tracking-tighter">กล้ามเนื้อด้านหน้า</Label>
                  <div className="grid grid-cols-1 gap-2">
                    {bodyPartsList
                      .filter(part => part.view === 'front')
                      .map((part) => (
                      <label key={part.id} className={cn("flex items-center space-x-3 p-2.5 rounded-lg border cursor-pointer transition-all", formData.selectedBodyParts.includes(part.id) ? 'bg-purple-50 border-[#5C2B83]' : 'bg-white border-gray-200 hover:border-purple-200')}>
                        <input type="checkbox" name="selectedBodyParts" value={part.id} checked={formData.selectedBodyParts.includes(part.id)} onChange={handleInputChange} className="w-4 h-4 rounded border-gray-300 text-[#5C2B83] focus:ring-[#5C2B83]" />
                        <span className={cn("text-sm font-medium text-left", formData.selectedBodyParts.includes(part.id) ? "text-[#5C2B83]" : "text-gray-600")}>{part.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center bg-slate-50 p-6 rounded-[2rem] border border-slate-100 shadow-inner">
                  <BodyPartSelector 
                    selectedParts={formData.selectedBodyParts} 
                    onChange={handleBodyPartChange} 
                  />
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm text-left text-slate-900">
                  <Label className="block text-sm font-black text-slate-800 mb-4 border-b pb-2 uppercase tracking-tighter">กล้ามเนื้อด้านหลัง</Label>
                  <div className="grid grid-cols-1 gap-2 text-left">
                    {bodyPartsList
                      .filter(part => part.view === 'back')
                      .map((part) => (
                      <label key={part.id} className={cn("flex items-center space-x-3 p-2.5 rounded-lg border cursor-pointer transition-all", formData.selectedBodyParts.includes(part.id) ? 'bg-purple-50 border-[#5C2B83]' : 'bg-white border-gray-200 hover:border-purple-200')}>
                        <input type="checkbox" name="selectedBodyParts" value={part.id} checked={formData.selectedBodyParts.includes(part.id)} onChange={handleInputChange} className="w-4 h-4 rounded border-gray-300 text-[#5C2B83] focus:ring-[#5C2B83]" />
                        <span className={cn("text-sm font-medium text-left", formData.selectedBodyParts.includes(part.id) ? "text-[#5C2B83]" : "text-gray-600")}>{part.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8 items-stretch text-left">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex flex-col text-left">
                  <Label className="block text-sm font-bold text-gray-800 mb-2">เป้าหมายที่ต้องการ</Label>
                  <textarea name="goal" required value={formData.goal} onChange={handleInputChange} className="flex-1 w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none bg-gray-50 text-sm" placeholder="ระบุเป้าหมายของคุณ" />
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex flex-col text-left">
                  <Label className="block text-sm font-bold text-gray-800 mb-2">Hotspot อื่นๆ</Label>
                  <textarea name="hotspot" value={formData.hotspot} onChange={handleInputChange} className="flex-1 w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none bg-gray-50 text-sm" placeholder="ระบุเพิ่มเติม เช่น ไหล่, น่อง" />
                </div>

                <div className="bg-purple-50 p-5 rounded-xl border border-purple-200 shadow-sm flex flex-col text-left">
                  <Label className="flex items-center gap-2 text-sm font-bold text-[#5C2B83] mb-2">
                    <Activity size={16} />
                    คำแนะนำจาก Staff
                  </Label>
                  <textarea name="staffNotes" value={formData.staffNotes} onChange={handleInputChange} className="flex-1 w-full border border-purple-200 bg-white rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none text-sm" placeholder="ระบุคำแนะนำสำหรับลูกค้า" />
                </div>
              </div>

              <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm space-y-8 text-left">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">สิ่งที่เคยทำเพื่อบรรลุเป้าหมาย</Label>
                    <Input name="pastActions" value={formData.pastActions} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50 border-none" placeholder="ระบุสิ่งที่เคยทำ" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">เคยบรรลุเป้าหมายมาก่อนไหม</Label>
                    <Input name="pastSuccess" value={formData.pastSuccess} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50 border-none" placeholder="เช่น เคย/ไม่เคย" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">อะไรหยุดคุณ</Label>
                    <Input name="obstacles" value={formData.obstacles} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50 border-none" placeholder="ระบุอุปสรรค" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">ประสบการณ์การออกกำลังกาย</Label>
                    <Input name="exerciseExperience" value={formData.exerciseExperience} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50 border-none" placeholder="ระบุประสบการณ์ของคุณ" />
                  </div>
                </div>

                <div className="space-y-4">
                  <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">ความสำคัญของการออกกำลังครั้งนี้ (1-10)</Label>
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <label key={num} className="cursor-pointer relative group">
                        <input type="radio" name="importance" value={num} checked={formData.importance === num.toString()} onChange={handleInputChange} className="peer sr-only" required />
                        <div className="w-10 h-10 rounded-full border-2 border-slate-100 flex items-center justify-center font-black text-slate-400 hover:bg-slate-50 peer-checked:border-[#5C2B83] peer-checked:bg-[#5C2B83] peer-checked:text-white transition-all text-sm shadow-sm group-active:scale-95">
                          {num}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">วันเข้ารับการฝึก</Label>
                  <div className="flex flex-wrap gap-3">
                    {['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์', 'อาทิตย์'].map((day) => (
                      <label key={day} className="flex items-center gap-2 bg-slate-50 px-5 py-2.5 rounded-full border border-slate-100 cursor-pointer hover:bg-purple-50 transition-all group">
                        <input type="checkbox" name="trainingDays" value={day} checked={formData.trainingDays.includes(day)} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83] rounded focus:ring-[#5C2B83] border-slate-300" />
                        <span className="text-xs font-bold text-slate-600 group-hover:text-[#5C2B83]">{day}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">บุคคลที่สนับสนุนการออกกำลังกายของคุณ</Label>
                  <Input name="supporter" value={formData.supporter} onChange={handleInputChange} className="h-11 rounded-xl bg-slate-50 border-none" placeholder="เช่น ครอบครัว, เพื่อน, แฟน" />
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">อาการบาดเจ็บ/ข้อบ่งชี้ทางการแพทย์</Label>
                  <Textarea name="medicalConditions" value={formData.medicalConditions} onChange={handleInputChange} rows={3} className="rounded-2xl bg-slate-50 border-none p-4 text-sm" placeholder="ระบุอาการบาดเจ็บ หรือโรคประจำตัว (ถ้ามี)" />
                </div>
              </div>
            </section>

            <section className="space-y-6 text-left">
              <div className="flex items-center gap-3 border-b-2 border-purple-200 pb-3 mb-6 text-left">
                <div className="bg-purple-50 p-2 rounded-lg text-[#5C2B83]"><Activity size={24} /></div>
                <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">3. ข้อตกลงสุขภาพ (Health Agreement)</h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-4 text-left text-slate-900">
                <div className="bg-orange-50/50 p-5 rounded-2xl border border-orange-200 text-left">
                  <h4 className="font-black text-orange-800 text-sm mb-3 flex items-center gap-2 uppercase tracking-tight text-left">
                    <TriangleAlert size={18} /> ข้อห้ามสัมพัทธ์ (Relative)
                  </h4>
                  <ul className="text-xs space-y-1.5 text-slate-600 font-medium text-left">
                    <li>• อาการปวดหลังเฉียบพลันโดยไม่มีการวินิจฉัย</li>
                    <li>• โรคประสาทเฉียบพลัน, หมอนรองกระดูกเคลื่อน</li>
                    <li>• อวัยวะเทียมเกิน 6 เดือน</li>
                    <li>• โรคของอวัยวะภายใน โดยเฉพาะโรคไต / หัวใจ</li>
                    <li>• อาการบวมน้ำ / แผลเปิดที่ผิวหนัง</li>
                  </ul>
                </div>
                <div className="bg-red-50/50 p-5 rounded-2xl border border-red-200 text-left text-slate-900">
                  <h4 className="font-black text-red-800 text-sm mb-3 flex items-center gap-2 uppercase tracking-tight text-left">
                    <OctagonAlert size={18} /> ข้อห้ามเด็ดขาด (Absolute)
                  </h4>
                  <ul className="text-xs space-y-1.5 text-slate-600 font-medium text-left">
                    <li>• การเจ็บป่วยเฉียบพลัน / ติดเชื้อแบคทีเรีย</li>
                    <li>• โรคมะเร็ง / โรคเบาหวาน / ภาวะหัวใจล้มเหลว</li>
                    <li>• การตั้งครรภ์ / ใส่เครื่องกระตุ้นหัวใจ</li>
                    <li>• ความดันโลหิตสูงที่ไม่ได้รับการรักษา</li>
                    <li>• โรคเส้นประสาท / โรคลมบ้าหมู</li>
                  </ul>
                </div>
              </div>

              <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 text-left text-slate-900">
                  <p className="text-sm font-normal text-slate-600 leading-relaxed mb-4 text-left">
                    การลงนามแสดงว่าคุณยืนยันว่าคุณได้อ่านและเข้าใจคำแนะนำแล้ว และคุณไม่มีอาการเจ็บป่วยใดๆ ที่ระบุไว้ หรือคุณได้ขอคำแนะนำทางการแพทย์เกี่ยวกับการใช้แล้ว
                  </p>
                  <p className="text-sm font-black text-slate-900 leading-relaxed italic text-left">
                    คุณมีข้อจำกัดด้านสุขภาพ/ร่างกายอะไรบ้าง? (การรักษาพยาบาลในปัจจุบัน, โรคเกี่ยวกับระบบทางเดินหายใจและหัวใจและหลอดเลือด, ยาแผนปัจจุบัน)
                  </p>
              </div>
            </section>

            <section className="space-y-8 text-left pb-12">
              <div className="flex items-center gap-3 border-b-2 border-purple-200 pb-3 mb-6 text-left">
                <div className="bg-purple-50 p-2 rounded-lg text-[#5C2B83]"><PenTool size={24} /></div>
                <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">4. การลงนาม (Signatures)</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-10 text-left">
                <div className="space-y-6 text-left text-slate-900">
                  <div className="space-y-2 text-left text-slate-900">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">วันที่ลงนาม (Date)</Label>
                    <Input type="date" name="date" value={formData.date} onChange={handleInputChange} className="rounded-xl h-11 font-bold text-slate-900" />
                  </div>
                  <SignaturePad label="สมาชิกลงนาม (Member Signature)" onSignatureChange={setMemberSignature} error={sigErrors.member} />
                </div>
                <div className="space-y-6 text-left flex flex-col justify-end text-slate-900">
                  <div className="space-y-2 text-left mb-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">ผู้ฝึกสอน (Trainer)</Label>
                    <Select value={formData.trainerId} onValueChange={(val) => handleInputChange({ target: { name: 'trainerId', value: val } } as any)}>
                        <SelectTrigger className="h-11 rounded-xl border-slate-200 font-bold text-slate-700 bg-white">
                            <SelectValue placeholder="เลือกเทรนเนอร์..." />
                        </SelectTrigger>
                        <SelectContent className="text-slate-900">
                            {branchGhlUsers?.map(u => (
                                <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                  </div>
                  <SignaturePad label="ผู้ฝึกสอนลงนาม (Trainer Signature)" onSignatureChange={setTrainerSignature} error={sigErrors.trainer} />
                </div>
              </div>
            </section>
          </form>
        </div>

        <DialogFooter className="p-6 bg-slate-50 border-t shrink-0 flex justify-end gap-3 text-slate-900">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest text-slate-900 h-11 px-6">Cancel</Button>
          <Button onClick={handleSubmit} disabled={isSubmitting} className="rounded-xl bg-[#5C2B83] hover:bg-purple-900 text-white font-black uppercase text-[10px] tracking-widest px-10 h-11 shadow-lg shadow-purple-200 border-none">
            {isSubmitting ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />} Save Health Info
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}