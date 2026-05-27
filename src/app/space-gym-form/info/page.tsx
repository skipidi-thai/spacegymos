'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, addDoc, serverTimestamp, query, orderBy, doc, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { MainNav } from '@/components/space-gym-form/main-nav';
import { BodyPartSelector, BodyPartId, bodyPartsList } from '@/components/space-gym-form/body-part-selector';
import { SignaturePad } from '@/components/space-gym-form/signature-pad';
import { cn } from '@/lib/utils';
import { 
  User, FileText, PenTool, Loader2, FlaskConical, Upload, X, Camera, 
  TriangleAlert, OctagonAlert, CheckCircle, Target, Save
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import type { Branch, GHLUser } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const TEST_INFO_DATA_SETS = [
  {
    gender: 'female',
    fullName: 'นลินี สุขสวัสดิ์',
    nickname: 'นิ่ม',
    birthDate: '1992-08-20',
    phone: '081-222-3333',
    lineId: 'nim_health',
    email: 'nim@example.com',
    idCardImage: '',
    marketingChannels: ['Facebook', 'Instagram'],
    nearbyLocation: 'live',
    goal: 'ลดไขมันหน้าท้องและกระชับสัดส่วน',
    hotspot: 'หน้าท้องและต้นแขน',
    pastActions: 'คุมอาหารและวิ่งรอบหมู่บ้าน',
    pastSuccess: 'เคยลดได้ 3 กิโลกรัม',
    obstacles: 'ไม่มีเวลาและบาดเจ็บที่เข่า',
    exerciseExperience: 'เคยออกกำลังกายหนักเมื่อ 3 ปีก่อน',
    importance: '9',
    trainingDays: ['จันทร์', 'พุธ', 'ศุกร์'],
    supporter: 'เพื่อนสนิท',
    medicalConditions: 'ไม่มี',
    staffNotes: 'เน้นโปรแกรมคาร์ดิโอผสมเวทเทรนนิ่ง',
    selectedBodyParts: ['front_abs', 'front_left_arm', 'front_right_arm']
  },
  {
    gender: 'male',
    fullName: 'ธนากร แข็งแกร่ง',
    nickname: 'บาส',
    birthDate: '1988-03-12',
    phone: '095-444-5555',
    lineId: 'bas_strong',
    email: 'bas@example.com',
    idCardImage: '',
    marketingChannels: ['Tiktok', 'มีคนแนะนํา'],
    recommendName: 'คุณชัยวัฒน์',
    nearbyLocation: 'work',
    goal: 'เพิ่มมวลกล้ามเนื้อและพละกำลัง',
    hotspot: 'หน้าอกและไหล่',
    pastActions: 'ยกดัมเบลเองที่บ้าน',
    pastSuccess: 'ไม่เคยทำสำเร็จเลย',
    obstacles: 'ขาดวินัยและไม่รู้วิธีเล่นที่ถูกต้อง',
    exerciseExperience: 'มือใหม่',
    importance: '10',
    trainingDays: ['อังคาร', 'พฤหัส', 'เสาร์'],
    supporter: 'ภรรยา',
    medicalConditions: 'ปวดหลังส่วนล่างเล็กน้อย',
    staffNotes: 'ต้องระวังท่าเล่นหลัง เน้นฟอร์มที่ถูกต้อง',
    selectedBodyParts: ['front_abs', 'front_chest', 'back_upper', 'back_lower']
  }
];

export default function InfoPage() {
  const { toast } = useToast();
  const db = useFirestore();
  const { user } = useUser();
  const searchParams = useSearchParams();
  const urlBranchId = searchParams.get('branchId');
  const linkContactId = searchParams.get('linkContactId');
  const [isMounted, setIsMounted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [idCardPreview, setIdCardPreview] = useState<string | null>(null);
  const [isPreFilling, setIsPreFilling] = useState(false);

  // Signatures State
  const [memberSignature, setMemberSignature] = useState('');
  const [trainerSignature, setTrainerSignature] = useState('');
  const [sigErrors, setSigErrors] = useState({ member: false, trainer: false });

  // Fetch Branches from OS collection
  const branchesQuery = useMemoFirebase(() => (db ? query(collection(db, 'branches'), orderBy('order', 'asc')) : null), [db]);
  const { data: branches, isLoading: branchesLoading } = useCollection<Branch>(branchesQuery);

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
    date: new Date().toISOString().split('T')[0],
    branchId: '',
    branchName: '',
    trainerId: '',
    trainerName: '',
    selectedBodyParts: [] as string[]
  });

  // Fetch Trainers for the selected branch
  const ghlUsersQuery = useMemoFirebase(() => {
    if (!db || !formData.branchId) return null;
    return query(collection(db, 'branches', formData.branchId, 'ghl_users'), orderBy('name', 'asc'));
  }, [db, formData.branchId]);
  const { data: branchGhlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Lock branch if branchId is in URL
  useEffect(() => {
    if (urlBranchId && branches && branches.length > 0) {
      const b = branches.find(x => x.id === urlBranchId);
      if (b) {
        setFormData(prev => ({ 
          ...prev, 
          branchId: urlBranchId,
          branchName: b.name 
        }));
      }
    }
  }, [urlBranchId, branches]);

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
                                setFormData(prev => ({
                                    ...prev,
                                    fullName: `${c.firstName || ''} ${c.lastName || ''}`.trim(),
                                    phone: c.phone || '',
                                    email: c.email || ''
                                }));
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
  }, [linkContactId, urlBranchId, branches, isPreFilling, toast]);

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
    } else if (name === 'branchId') {
        const b = branches?.find(x => x.id === value);
        setFormData(prev => ({ ...prev, branchId: value, branchName: b?.name || '', trainerId: '', trainerName: '' }));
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
          const base64Length = compressedDataUrl.length - (compressedDataUrl.indexOf(',') + 1);
          const padding = (compressedDataUrl.charAt(compressedDataUrl.length - 2) === '=') ? 2 : ((compressedDataUrl.charAt(compressedDataUrl.length - 1) === '=') ? 1 : 0);
          const fileSize = (base64Length * 0.75) - padding;
          if (fileSize > 1048000) {
            toast({ title: "บีบอัดแล้วแต่ไฟล์ยังใหญ่เกินไป", description: "กรุณาใช้รูปภาพที่มีขนาดเล็กกว่านี้", variant: "destructive" });
            return;
          }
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
    const fileInput = document.getElementById('id-card-upload') as HTMLInputElement;
    const cameraInput = document.getElementById('id-card-camera') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
    if (cameraInput) cameraInput.value = '';
  };

  const handleAutoFill = () => {
    const randomSet = TEST_INFO_DATA_SETS[Math.floor(Math.random() * TEST_INFO_DATA_SETS.length)];
    const randomBranch = branches && branches.length > 0 
      ? branches[Math.floor(Math.random() * branches.length)] 
      : null;
    const today = new Date().toISOString().split('T')[0];
    
    setIdCardPreview(null); 
    setFormData({
      ...formData,
      ...randomSet,
      date: today,
      branchId: !urlBranchId && randomBranch ? randomBranch.id : formData.branchId,
      branchName: !urlBranchId && randomBranch ? randomBranch.name : formData.branchName,
    } as any);

    toast({
      title: "เติมข้อมูลอัตโนมัติเรียบร้อย",
      description: `สุ่มข้อมูลของคุณ ${randomSet.fullName} เรียบร้อยแล้ว`,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let hasError = false;
    const errors = { member: false, trainer: false };

    if (!memberSignature) { errors.member = true; hasError = true; }
    if (!trainerSignature) { errors.trainer = true; hasError = true; }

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
      const infoData = {
        ...formData,
        memberSignatureUrl: memberSignature,
        trainerSignatureUrl: trainerSignature,
        createdAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'member_health_info'), infoData);
      
      // Auto-link logic
      if (linkContactId) {
        await setDoc(doc(db, 'customer_progress', linkContactId), {
            linkedHealthInfoId: docRef.id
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
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <Loader2 className="w-8 h-8 animate-spin text-[#5C2B83]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 font-sans pb-24 text-slate-900" suppressHydrationWarning>
      
      <MainNav />

      <div className="max-w-4xl mx-auto p-4 md:p-8 mt-4 text-left">
        <div className="bg-white rounded-xl shadow-2xl overflow-hidden text-slate-900">
          
          <div className="bg-[#5C2B83] text-white text-center py-10 relative">
            <h1 className="text-4xl md:text-5xl font-bold tracking-wider relative z-10 mb-2 font-headline uppercase">
              SPACE <span className="font-light">GYM</span>
            </h1>
            <p className="mt-2 text-white/80 relative z-10 text-lg md:text-xl font-medium">ใบข้อมูลลูกค้าและข้อตกลงสุขภาพ</p>
            <p className="text-white/60 relative z-10 text-sm font-medium">(Info & Health Agreement Form)</p>

            {user && (
              <button 
                onClick={handleAutoFill}
                type="button"
                className="absolute top-4 right-4 bg-white/10 hover:bg-white/20 text-white/70 hover:text-white px-3 py-1 rounded-full text-xs font-bold transition-all flex items-center gap-2 border border-white/10"
              >
                <FlaskConical size={14} />
                Test Auto-fill
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-6 md:p-10 space-y-12 text-gray-800 text-left">
            
            {/* ======================= SECTION 1 ======================= */}
            <section className="text-left">
              <div className="flex items-center gap-3 border-b-2 border-purple-200 pb-3 mb-6 text-left">
                <div className="bg-purple-50 p-2 rounded-lg text-[#5C2B83]"><User size={24} /></div>
                <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">1. ข้อมูลการติดต่อ (Contact Info)</h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-left">
                <div className="md:col-span-2 mb-2 text-left">
                  <label className="block text-sm font-medium text-gray-700 mb-2 text-left">เพศ (Gender)</label>
                  <div className="flex gap-6">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="gender" value="male" checked={formData.gender === 'male'} onChange={handleInputChange} className="w-5 h-5 text-[#5C2B83]" required />
                      <span className="font-medium">ชาย (Male)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="gender" value="female" checked={formData.gender === 'female'} onChange={handleInputChange} className="w-5 h-5 text-[#5C2B83]" />
                      <span className="font-medium">หญิง (Female)</span>
                    </label>
                  </div>
                </div>

                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 text-left">ชื่อ-นามสกุล</label>
                  <input type="text" name="fullName" required value={formData.fullName} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none" placeholder="กรอกชื่อ-นามสกุล" />
                </div>
                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 text-left">ชื่อเล่น</label>
                  <input type="text" name="nickname" required value={formData.nickname} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none" placeholder="กรอกชื่อเล่น" />
                </div>
                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 text-left">วัน/เดือน/ปีเกิด</label>
                  <input type="date" name="birthDate" required value={formData.birthDate} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none" />
                </div>
                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 text-left">เบอร์โทรศัพท์</label>
                  <input type="tel" name="phone" required value={formData.phone} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none" placeholder="08X-XXX-XXXX" />
                </div>
                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 text-left">ID Line</label>
                  <input type="text" name="lineId" value={formData.lineId} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none" placeholder="Line ID" />
                </div>
                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 text-left">อีเมล</label>
                  <input type="email" name="email" value={formData.email} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none" placeholder="example@email.com" />
                </div>

                <div className="mt-4 md:col-span-2 text-left text-slate-900">
                  <label className="block text-sm font-bold text-gray-700 mb-2 text-left">รูปบัตรประชาชน</label>
                  
                  {idCardPreview ? (
                    <div className="relative w-fit max-w-sm rounded-lg overflow-hidden group">
                      <img src={idCardPreview} alt="ID Card Preview" className="max-w-full h-auto rounded-lg shadow-md" />
                      
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-lg">
                        <button 
                          type="button" 
                          onClick={removeImage} 
                          className="bg-red-500 hover:bg-red-600 text-white font-medium py-2 px-4 rounded-lg flex items-center gap-2 transition-transform transform scale-95 group-hover:scale-100 shadow-lg"
                        >
                          <X size={18} /> ลบรูปภาพ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-4 max-w-lg text-left text-slate-900">
                      <label htmlFor="id-card-upload" className="flex-1 flex flex-col items-center justify-center h-32 border-2 border-gray-300 border-dashed rounded-xl cursor-pointer bg-gray-50 hover:bg-purple-50 hover:border-[#5C2B83]/50 transition-colors group">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                          <Upload className="w-8 h-8 mb-2 text-gray-400 group-hover:text-[#5C2B83] transition-colors" />
                          <p className="text-sm font-bold text-[#5C2B83]">เลือกไฟล์รูปภาพ</p>
                        </div>
                        <input id="id-card-upload" type="file" className="hidden" accept="image/png, image/jpeg, image/jpg" onChange={handleImageUpload} />
                      </label>

                      <label htmlFor="id-card-camera" className="flex-1 flex flex-col items-center justify-center h-32 border-2 border-gray-300 border-dashed rounded-xl cursor-pointer bg-gray-50 hover:bg-purple-50 hover:border-[#5C2B83]/50 transition-colors group">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                          <Camera className="w-8 h-8 mb-2 text-gray-400 group-hover:text-[#5C2B83] transition-colors" />
                          <p className="text-sm font-bold text-[#5C2B83]">ถ่ายรูป</p>
                        </div>
                        <input id="id-card-camera" type="file" className="hidden" accept="image/*" capture="environment" onChange={handleImageUpload} />
                      </label>
                    </div>
                  )}
                  {!idCardPreview && <p className="text-xs text-gray-400 mt-2">รองรับไฟล์ PNG, JPG หรือถ่ายภาพจากกล้องโดยตรง</p>}
                </div>
              </div>

              <div className="mt-8 bg-gray-50 p-5 rounded-xl border border-gray-200 text-left text-slate-900">
                <label className="block text-sm font-medium text-gray-800 mb-3">คุณรู้จักเราผ่านช่องทางทางไหน</label>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6 text-left text-slate-900">
                  {['Facebook', 'Tiktok', 'Instagram'].map(ch => (
                    <label key={ch} className="flex items-center gap-2 cursor-pointer h-fit text-left text-slate-900">
                      <input type="checkbox" name="marketingChannels" value={ch} checked={formData.marketingChannels.includes(ch)} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83] rounded" />
                      <span className="text-sm font-medium">{ch}</span>
                    </label>
                  ))}
                  
                  <div className="flex flex-col gap-2 text-left text-slate-900">
                    <label className="flex items-center gap-2 cursor-pointer text-left text-slate-900">
                      <input type="checkbox" name="marketingChannels" value="มีคนแนะนํา" checked={formData.marketingChannels.includes('มีคนแนะนํา')} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83] rounded" />
                      <span className="text-sm font-medium">มีคนแนะนํา ชื่อ</span>
                    </label>
                    {formData.marketingChannels.includes('มีคนแนะนํา') && (
                      <input type="text" name="recommendName" value={formData.recommendName} onChange={handleInputChange} className="border border-gray-300 rounded-md p-2 text-sm focus:ring-2 focus:ring-[#5C2B83] outline-none w-full bg-white" placeholder="ระบุชื่อคนแนะนำ" />
                    )}
                  </div>

                  <div className="flex flex-col gap-2 text-left text-slate-900">
                    <label className="flex items-center gap-2 cursor-pointer text-left text-slate-900">
                      <input type="checkbox" name="marketingChannels" value="อื่นๆ" checked={formData.marketingChannels.includes('อื่นๆ')} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83] rounded" />
                      <span className="text-sm font-medium">อื่น ๆ โปรดระบุ</span>
                    </label>
                    {formData.marketingChannels.includes('อื่นๆ') && (
                      <input type="text" name="otherChannel" value={formData.otherChannel} onChange={handleInputChange} className="border border-gray-300 rounded-md p-2 text-sm focus:ring-2 focus:ring-[#5C2B83] outline-none w-full bg-white" placeholder="ระบุช่องทางอื่นๆ" />
                    )}
                  </div>
                </div>

                <label className="block text-sm font-medium text-gray-800 mb-3 text-left">คุณอาศัยหรือทํางานอยู่ใกล้ที่นี่หรือไม่</label>
                <div className="flex flex-col md:flex-row gap-4 text-left">
                  <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="nearbyLocation" value="live" checked={formData.nearbyLocation === 'live'} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83]" required /><span className="text-sm font-medium">ใช่, ฉันอาศัยอยู่ใกล้ที่นี่</span></label>
                  <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="nearbyLocation" value="work" checked={formData.nearbyLocation === 'work'} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83]" /><span className="text-sm font-medium">ใช่, ฉันทำงานอยู่ใกล้ที่นี่</span></label>
                  <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="nearbyLocation" value="neither" checked={formData.nearbyLocation === 'neither'} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83]" /><span className="text-sm font-medium">ไม่, ฉันไม่ได้อาศัยหรือทำงานอยู่ใกล้ที่นี่</span></label>
                </div>
              </div>
            </section>

            {/* ======================= SECTION 2 ======================= */}
            <section className="text-left text-slate-900">
              <div className="bg-[#5C2B83] text-white p-3 mb-6 rounded-md text-left">
                <h2 className="text-xl font-bold font-headline uppercase">2. ข้อมูลสำหรับการวิเคราะห์ (Analysis)</h2>
              </div>
              
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 mb-6 items-start text-left">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm text-left">
                  <label className="block text-sm font-bold text-gray-800 mb-4 border-b pb-2 text-left">กล้ามเนื้อด้านหน้า</label>
                  <div className="grid grid-cols-1 gap-2.5 text-left">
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

                <div className="flex flex-col items-center justify-center bg-white p-5 rounded-xl border border-gray-200 shadow-sm self-center text-left">
                  <BodyPartSelector 
                    selectedParts={formData.selectedBodyParts as string[]} 
                    onChange={handleBodyPartChange} 
                  />
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm text-left">
                  <label className="block text-sm font-bold text-gray-800 mb-4 border-b pb-2 text-left text-slate-900">กล้ามเนื้อด้านหลัง</label>
                  <div className="grid grid-cols-1 gap-2.5 text-left">
                    {bodyPartsList
                      .filter(part => part.view === 'back')
                      .map((part) => (
                      <label key={part.id} className={cn("flex items-center space-x-3 p-2.5 rounded-lg border cursor-pointer transition-all", formData.selectedBodyParts.includes(part.id) ? 'bg-purple-50 border-[#5C2B83]' : 'bg-white border-gray-200 hover:border-purple-200')}>
                        <input type="checkbox" name="selectedBodyParts" value={part.id} checked={formData.selectedBodyParts.includes(part.id)} onChange={handleInputChange} className="w-4 h-4 rounded border-gray-300 text-[#5C2B83] focus:ring-[#5C2B83]" />
                        <span className={cn("text-sm font-medium text-left text-slate-900", formData.selectedBodyParts.includes(part.id) ? "text-[#5C2B83]" : "text-gray-600")}>{part.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 mb-8 items-stretch text-left">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm transition-shadow hover:shadow-md flex flex-col text-left">
                  <label className="block text-sm font-bold text-gray-800 mb-2">เป้าหมายที่ต้องการ</label>
                  <textarea name="goal" required value={formData.goal} onChange={handleInputChange} className="flex-1 w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none bg-gray-50 text-sm text-slate-900" placeholder="ระบุเป้าหมายของคุณ" />
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm transition-shadow hover:shadow-md flex flex-col text-left">
                  <label className="block text-sm font-bold text-gray-800 mb-2 text-left">Hotspot อื่นๆ</label>
                  <textarea name="hotspot" value={formData.hotspot} onChange={handleInputChange} className="flex-1 w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none bg-gray-50 text-sm text-slate-900" placeholder="ระบุเพิ่มเติม เช่น ไหล่, น่อง" />
                </div>

                <div className="bg-purple-50 p-5 rounded-xl border border-purple-200 shadow-sm transition-shadow hover:shadow-md flex flex-col text-left">
                  <label className="flex items-center gap-2 text-sm font-bold text-[#5C2B83] mb-2 text-left">
                    <Target size={16} />
                    คำแนะนำจาก Staff
                  </label>
                  <textarea name="staffNotes" value={formData.staffNotes} onChange={handleInputChange} className="flex-1 w-full border border-purple-200 bg-white rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none text-sm text-slate-900" placeholder="ระบุคำแนะนำสำหรับลูกค้า" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white p-6 rounded-xl border border-gray-200 shadow-sm text-left">
                
                <div className="text-left">
                  <label className="block text-sm font-medium text-gray-700 mb-1 font-bold text-left text-slate-900">สิ่งที่เคยทำเพื่อบรรลุเป้าหมาย</label>
                  <input type="text" name="pastActions" value={formData.pastActions} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none bg-gray-50 text-slate-900" placeholder="ระบุสิ่งที่เคยทำ" />
                </div>
                
                <div className="text-left">
                  <label className="block text-sm font-medium text-gray-700 mb-1 font-bold text-left text-slate-900">เคยบรรลุเป้าหมายมาก่อนไหม</label>
                  <input type="text" name="pastSuccess" value={formData.pastSuccess} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none bg-gray-50 text-slate-900" placeholder="เช่น เคย/ไม่เคย" />
                </div>

                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 font-bold text-left text-slate-900">อะไรหยุดคุณ</label>
                  <input type="text" name="obstacles" value={formData.obstacles} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none bg-gray-50 text-slate-900" placeholder="ระบุอุปสรรค" />
                </div>

                <div className="text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 font-bold text-left text-slate-900">ประสบการณ์การออกกำลังกาย</label>
                  <input type="text" name="exerciseExperience" value={formData.exerciseExperience} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none bg-gray-50 text-slate-900" placeholder="ระบุประสบการณ์ของคุณ" />
                </div>
                
                <div className="md:col-span-2 mt-2 text-left">
                  <label className="block text-sm font-medium text-gray-700 mb-3 font-bold text-left text-slate-900">ความสำคัญของการออกกำลังครั้งนี้ (1-10)</label>
                  <div className="flex flex-wrap gap-2 text-left">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <label key={num} className="cursor-pointer relative text-left">
                        <input type="radio" name="importance" value={num} checked={formData.importance === num.toString()} onChange={handleInputChange} className="peer sr-only" required />
                        <div className="w-10 h-10 md:w-12 md:h-12 rounded-full border-2 border-gray-300 flex items-center justify-center font-bold text-gray-600 hover:bg-purple-50 peer-checked:border-[#5C2B83] peer-checked:bg-[#5C2B83] peer-checked:text-white transition-all text-lg shadow-sm">
                          {num}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-2 mt-2 text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-3 font-bold text-left text-slate-900">วันเข้ารับการฝึก</label>
                  <div className="flex flex-wrap gap-3 text-left">
                    {['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์', 'อาทิตย์'].map((day) => (
                      <label key={day} className="flex items-center gap-2 cursor-pointer bg-white px-4 py-2 rounded-full border border-gray-300 hover:bg-purple-50 shadow-sm transition text-left text-slate-900">
                        <input type="checkbox" name="trainingDays" value={day} checked={formData.trainingDays.includes(day)} onChange={handleInputChange} className="w-4 h-4 text-[#5C2B83] rounded" />
                        <span className="text-sm font-bold text-gray-700 text-left">{day}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-2 text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 font-bold text-left text-slate-900">บุคคลที่สนับสนุนการออกกำลังกายของคุณ</label>
                  <input type="text" name="supporter" value={formData.supporter} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none bg-gray-50 text-slate-900" placeholder="เช่น ครอบครัว, เพื่อน, แฟน" />
                </div>

                <div className="md:col-span-2 text-left text-slate-900">
                  <label className="block text-sm font-medium text-gray-700 mb-1 font-bold text-left text-slate-900">อาการบาดเจ็บ/ข้อบ่งชี้ทางการแพทย์</label>
                  <textarea name="medicalConditions" value={formData.medicalConditions} onChange={handleInputChange} rows={2} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none resize-none bg-gray-50 text-slate-900" placeholder="ระบุอาการบาดเจ็บ หรือโรคประจำตัว (ถ้ามี)"></textarea>
                </div>
              </div>
            </section>

            {/* ======================= SECTION 3 ======================= */}
            <section className="text-left text-slate-900">
              <div className="flex items-center gap-3 border-b-2 border-purple-200 pb-3 mb-6 text-left">
                <div className="bg-purple-50 p-2 rounded-lg text-[#5C2B83] text-left"><FileText size={24} /></div>
                <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">3. ข้อตกลงสุขภาพ (Agreement)</h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 text-left">
                <div className="bg-orange-50 rounded-xl p-5 border border-orange-200 text-left">
                  <div className="flex items-center gap-2 mb-3 border-b border-orange-200 pb-2 text-left">
                    <TriangleAlert className="text-orange-500 w-5 h-5" />
                    <h3 className="text-lg font-bold text-orange-800">ข้อห้ามสัมพัทธ์</h3>
                  </div>
                  <ul className="space-y-1.5 text-sm text-gray-700 font-medium text-left">
                    <li>• อาการปวดหลังเฉียบ髮ันโดยไม่มีการวินิจฉัย</li>
                    <li>• โรคประสาทเฉียบพลัน,หมอนรองกระดูกเคลื่อนทับเส้นประสาท</li>
                    <li>• อวัยวะเทียมที่มีอายุมากกว่า 6 เดือน ตัวอย่าง: ขาเทียม, เทียม ข้อต่อ; ยกเว้น: การปลูกถ่ายเต้านม</li>
                    <li>• โรคของอวัยวะภายใน โดยเฉพาะโรคไต</li>
                    <li>• โรคหลอดเลือดหัวใจ</li>
                    <li>• อาการบวมน้ำ</li>
                    <li>• แผลเปิดที่ผิวหนัง แผลกลากแผลไหม้</li>
                  </ul>
                </div>

                <div className="bg-red-50 rounded-xl p-5 border border-red-200 text-left">
                  <div className="flex items-center gap-2 mb-3 border-red-200 pb-2 text-left text-slate-900">
                    <OctagonAlert className="text-red-600 w-5 h-5" />
                    <h3 className="text-lg font-bold text-red-800 text-left text-slate-900">ข้อห้ามเด็ดขาด</h3>
                  </div>
                  <ul className="space-y-1.5 text-sm text-gray-700 font-medium text-left">
                    <li>• การเจ็บป่วยเฉียบพลัน การติดเชื้อแบคทีเรีย</li>
                    <li>• ภาวะหลอดเลือดแข็งตัว, ความผิดปกติของระบบไหลเวียนโลหิต</li>
                    <li>• อายุต่ำกว่า 18 ปี</li>
                    <li>• การใส่ขดลวดและบายพาสมีอายุการใช้งานน้อยกว่า 6 เดือน</li>
                    <li>• ความดันโลหิตสูงที่ไม่ได้รับการรักษา</li>
                    <li>• โรคเบาหวาน</li>
                    <li>• การตั้งครรภ์</li>
                    <li>• การปลูกถ่ายอวัยวะไฟฟ้า ; เครื่องกระตุ้นหัวใจ</li>
                    <li>• หัวใจเต้นผิดจังหวะ</li>
                    <li>• เนื้องอกและโรคมะเร็ง</li>
                    <li>• โรคเลือดออกผิดปกติ, ภาวะเลือดออกง่าย (ฮีโมฟีเลีย)</li>
                    <li>• โรคเส้นประสาท โรคลมบ้าหมู ความผิดปกติทางประสาทสัมผัสขั้นรุนแรง</li>
                    <li>• ผนังช่องท้องและไส้เลื่อนขาหนีบ</li>
                    <li>• ฤทธิ์เฉียบพลันของแอลกอฮอล์ ยา ของมึนเมา</li>
                  </ul>
                </div>
              </div>
              
              <div className="mb-4 text-xs text-gray-500 font-medium space-y-1 px-1 text-left">
                <p>*การฝึกอบรมกับข้อห้ามที่ระบุชื่อจะทำได้เฉพาะเมื่อได้รับอนุมัติจากแพทย์เท่านั้น</p>
                <p>*ดื่มน้ำอย่างน้อย 500 ml 60 นาทีก่อนการฝึก และกินอาหารที่มีคาร์โบไฮเดรตสูง (ประมาณ 250 กิโลแคลอรี) ก่อนการฝึกประมาณ 120 นาที</p>
              </div>

              <div className="p-6 bg-purple-50 rounded-xl border border-purple-100 text-left">
                <p className="text-sm font-normal text-gray-700 leading-relaxed mb-3 text-left">
                  การลงนามแสดงว่าคุณยืนยันว่าคุณได้อ่านและเข้าใจคำแนะนำแล้ว และคุณไม่มีอาการเจ็บป่วยใดๆ ที่ระบุไว้ หรือคุณได้ขอคำแนะนำทางการแพทย์เกี่ยวกับการใช้แล้ว
                </p>
                <p className="text-base md:lg font-bold text-gray-900 leading-relaxed text-left">
                  คุณมีข้อจำกัดด้านสุขภาพ/ร่างกายอะไรบ้าง?(การรักษาพยาบาลในปัจจุบัน,โรคเกี่ยวกับระบบทางเดินหายใจและหัวใจและหลอดเลือด, ยาแผนปัจจุบัน)
                </p>
              </div>
            </section>

            {/* ======================= SECTION 4 ======================= */}
            <section className="text-left">
              <div className="flex items-center gap-3 border-b-2 border-purple-200 pb-3 mb-6 text-left">
                <div className="bg-purple-50 p-2 rounded-lg text-[#5C2B83] text-left"><PenTool size={24} /></div>
                <h2 className="text-2xl font-bold text-[#5C2B83] font-headline text-left">4. การลงนาม (Signatures)</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 mb-2 text-left">
                  <div className="text-left">
                    <label className="block text-sm font-bold text-gray-700 mb-1 uppercase tracking-wider text-left">วันที่ (Date)</label>
                    <input type="date" name="date" required value={formData.date} onChange={handleInputChange} className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none font-bold text-slate-900" />
                  </div>
                  <div className="text-left">
                    <label className="block text-sm font-bold text-gray-700 mb-1 uppercase tracking-wider text-left">สถานที่ (Location)</label>
                    <select 
                      name="branchId" 
                      required
                      value={formData.branchId} 
                      onChange={handleInputChange} 
                      disabled={!!urlBranchId}
                      className="w-full border border-gray-300 rounded-md p-3 focus:ring-2 focus:ring-[#5C2B83] outline-none bg-white font-bold text-slate-900"
                    >
                      <option value="" disabled>เลือกสาขา Space Gym</option>
                      {branches?.map(b => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                    {urlBranchId && <p className="text-[10px] text-primary font-bold uppercase mt-1 ml-1 tracking-widest text-left">* ล็อคตามสาขาที่ระบุใน URL</p>}
                  </div>
                </div>

                <div className="space-y-3 text-left">
                  <SignaturePad label="สมาชิกลงนาม (Member Signature)" onSignatureChange={setMemberSignature} error={sigErrors.member} />
                </div>
                <div className="space-y-3 text-left">
                  <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">ผู้ฝึกสอน (Trainer)</Label>
                  <Select value={formData.trainerId} onValueChange={(val) => handleInputChange({ target: { name: 'trainerId', value: val } } as any)}>
                    <SelectTrigger className="h-12 rounded-xl border-slate-200 bg-white font-bold text-slate-700">
                      <SelectValue placeholder="เลือกเทรนเนอร์..." />
                    </SelectTrigger>
                    <SelectContent className="text-slate-900">
                      {branchGhlUsers?.map(u => (
                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <SignaturePad label="ผู้ฝึกสอนลงนาม (Trainer Signature)" onSignatureChange={setTrainerSignature} error={sigErrors.trainer} />
                </div>
              </div>
            </section>

            <div className="pt-8 flex justify-center border-t border-gray-200 text-left">
              <button type="submit" disabled={isSubmitting} className="bg-[#5C2B83] hover:bg-purple-900 text-white font-black py-4 px-12 rounded-full shadow-xl transform transition hover:-translate-y-1 text-xl w-full md:w-auto uppercase tracking-widest flex items-center justify-center gap-2 border-none">
                {isSubmitting && <Loader2 className="w-6 h-6 animate-spin" />}
                บันทึกข้อมูลใบ Info
              </button>
            </div>
          </form>

          {/* Footer ใหม่ แบบ Responsive */}
          <div className="bg-[#5C2B83] text-white py-6 md:py-8 px-6 md:px-10 flex flex-col md:flex-row justify-between items-center gap-6 rounded-b-xl">
            <div className="text-lg font-medium tracking-wider text-center md:text-left">
              02-127-3219
            </div>
            <div className="text-lg font-medium tracking-wider text-center md:text-left">
              info@spacegym.org
            </div>
            <div className="text-xs leading-[1.6] text-center md:text-left md:max-w-[45%] text-white/90">
              Space Gym Co.,Ltd. Head Office The Walk Shopping Center<br />
              Building, Kaset-Nawamin 509, Prasertmanukit Rd., Lat Phrao<br />
              Subdistrict, Lat Phrao District, Bangkok Thailand 10230
            </div>
          </div>
        </div>
      </div>

      {showSuccessModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm transition-opacity text-slate-900">
          <div className="bg-white rounded-2xl p-8 max-w-sm w-full text-center shadow-2xl transform transition-all scale-100 text-slate-900">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5">
              <CheckCircle className="w-10 h-10 text-green-500" />
            </div>
            <h2 className="text-2xl font-bold text-gray-800 mb-2 uppercase text-slate-900">สำเร็จ!</h2>
            <p className="text-gray-600 mb-8 font-medium text-slate-900 text-center">บันทึกข้อมูลลูกค้าและข้อตกลงสุขภาพเรียบร้อยแล้ว</p>
            <button onClick={() => window.location.reload()} className="bg-[#5C2B83] hover:bg-purple-900 text-white font-bold py-3 px-6 rounded-xl w-full transition shadow-lg uppercase border-none">ตกลง</button>
          </div>
        </div>
      )}
    </div>
  );
}
