'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useUser, useAuth, useFirestore, useDoc, useCollection, useMemoFirebase } from '@/firebase';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Loader2, LogIn, Mail, Key, ShieldAlert } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { collection, doc } from 'firebase/firestore';
import type { UserProfile, Role } from '@/lib/types';

// ใช้ State เพื่อควบคุมว่าตอนนี้ควรโชว์หน้าจอไหน
type ScreenState = 'LOADING' | 'LOGIN' | 'DENIED' | 'CONTENT';

export function AdminGate({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const { toast } = useToast();
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  
  // กำหนดสถานะเริ่มต้นเป็น LOADING เสมอ
  const [screenState, setScreenState] = useState<ScreenState>('LOADING');

  // ดึงข้อมูลที่เกี่ยวข้องกับสิทธิ์
  const userProfileQuery = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'employees', user.uid) : null, [firestore, user]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  
  const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  // คำนวณ Role และ Permissions
  const userRole = useMemo(() => {
    if (!userProfile || !roles) return null;
    return roles.find(role => role.id === userProfile.roleId);
  }, [userProfile, roles]);

  const permissions = useMemo(() => {
    if (!userRole?.permissions) return {};
    if (typeof userRole.permissions === 'object') return userRole.permissions;
    try { 
      return JSON.parse(userRole.permissions); 
    } catch { 
      return typeof userRole.permissions === 'string' ? userRole.permissions : {}; 
    }
  }, [userRole]);

  // Logic ตรวจสอบสิทธิ์แบบเบ็ดเสร็จ
  useEffect(() => {
    // 1. เช็คว่ายังโหลดข้อมูลอะไรอยู่ไหม (Hook ของ Firebase มักจะคืนค่า isLoading เป็น true ตอนเริ่มต้น)
    // การใช้ setTimeout ช่วยลดการกระพริบในกรณีที่ Hook ทำงานไวเกินไปจน State สับสน
    const checkTimer = setTimeout(() => {
      const isAnyDataLoading = isUserLoading || (user && (isProfileLoading || isRolesLoading));
      
      if (isAnyDataLoading) {
        setScreenState('LOADING');
        return;
      }

      // 2. ข้อมูลโหลดเสร็จแล้ว เช็คว่ามี user ไหม
      if (!user) {
        setScreenState('LOGIN');
        return;
      }

      // 3. มี user แล้ว เริ่มกระบวนการตรวจสอบสิทธิ์
      const isSuperadmin = user.email === 'admin@skipidi.com' || userRole?.name?.toLowerCase() === 'superadmin';
      
      let hasGlobalAccess = false;
      let hasBranchAccess = false;
      
      if (Array.isArray(permissions)) {
        hasGlobalAccess = permissions.includes('view_space_gym_form');
      } else if (typeof permissions === 'object' && permissions !== null) {
        hasGlobalAccess = permissions.view_space_gym_form === true;
        hasBranchAccess = !!permissions.branches && Object.values(permissions.branches).some((branchPerms: any) => branchPerms.view_space_gym_form);
      } else if (typeof permissions === 'string') {
        hasGlobalAccess = permissions.includes('view_space_gym_form');
      }

      const isAuthorized = isSuperadmin || hasGlobalAccess || hasBranchAccess;

      // 4. อัปเดตสถานะหน้าจอตามผลการตรวจสอบ
      if (isAuthorized) {
        setScreenState('CONTENT');
      } else {
        setScreenState('DENIED');
      }
    }, 100); // หน่วงเวลาไว้ 100ms เพื่อให้ State นิ่งก่อนตัดสินใจ

    return () => clearTimeout(checkTimer);
  }, [user, isUserLoading, isProfileLoading, isRolesLoading, userRole, permissions]);

  // ฟังก์ชันล็อกอิน
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    
    setIsLoggingIn(true);
    setScreenState('LOADING'); // โชว์ Loading ทันทีที่กดล็อกอิน ป้องกันหน้าจอกระพริบ
    
    try {
      await signInWithEmailAndPassword(auth, email, password);
      // ถ้ารหัสถูก Firebase จะไปอัปเดตตัวแปร `user` อัตโนมัติ 
      // แล้ว `useEffect` ด้านบนจะทำงานเพื่อพาไปหน้า CONTENT เอง
    } catch (error: any) {
      let message = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
      if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
        message = 'ไม่พบผู้ใช้งานนี้หรือข้อมูลประจำตัวไม่ถูกต้อง';
      } else if (error.code === 'auth/wrong-password') {
        message = 'รหัสผ่านไม่ถูกต้อง';
      }
      toast({
        variant: "destructive",
        title: "การเข้าสู่ระบบล้มเหลว",
        description: message,
      });
      setScreenState('LOGIN'); // กลับมาหน้า Login ถ้ารหัสผิด
    } finally {
      setIsLoggingIn(false);
    }
  };

  // --- Rendering ตามสถานะหน้าจอ ---

  if (screenState === 'LOADING') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50/50">
        <Loader2 className="w-12 h-12 animate-spin text-[#5C2B83] mb-4" />
        <p className="text-slate-400 font-medium animate-pulse tracking-widest text-sm uppercase">Verifying Access...</p>
      </div>
    );
  }

  if (screenState === 'LOGIN') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50/80">
        <Card className="max-w-md w-full shadow-2xl border-none rounded-[2.5rem] overflow-hidden animate-in fade-in zoom-in-95 duration-300 bg-white">
          <CardHeader className="text-center space-y-4 pt-12 pb-8 bg-purple-50/50 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-purple-400 via-[#5C2B83] to-purple-400"></div>
            <div className="mx-auto w-20 h-20 bg-white shadow-md rounded-2xl flex items-center justify-center border border-purple-100">
              <Lock className="w-8 h-8 text-[#5C2B83]" />
            </div>
            <div className="space-y-2">
              <CardTitle className="text-3xl font-headline font-black uppercase tracking-tight text-slate-800">
                Staff Login
              </CardTitle>
              <CardDescription className="text-sm font-medium px-6 text-slate-500">
                กรุณาเข้าสู่ระบบเพื่อเข้าถึงส่วนจัดการ <br/>ใบสัญญาสมาชิก Space Gym
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-8">
            <form onSubmit={handleLogin} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1">Email (อีเมล)</Label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input 
                    id="email"
                    type="email" 
                    placeholder="admin@spacegym.com" 
                    className="pl-11 h-14 bg-slate-50 border-none focus:ring-2 focus:ring-[#5C2B83]/20 transition-all rounded-2xl font-medium"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1">Password (รหัสผ่าน)</Label>
                <div className="relative">
                  <Key className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input 
                    id="password"
                    type="password" 
                    placeholder="••••••••" 
                    className="pl-11 h-14 bg-slate-50 border-none focus:ring-2 focus:ring-[#5C2B83]/20 transition-all rounded-2xl font-medium tracking-widest"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="pt-4 space-y-4">
                <Button 
                  type="submit" 
                  className="w-full h-14 rounded-2xl text-lg font-black uppercase tracking-widest gap-2 bg-[#5C2B83] hover:bg-purple-900 text-white shadow-xl shadow-purple-900/20 transition-all active:scale-[0.98]"
                  disabled={isLoggingIn || !email || !password}
                >
                  {isLoggingIn ? <Loader2 className="w-5 h-5 animate-spin" /> : <LogIn className="w-5 h-5" />}
                  {isLoggingIn ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
                </Button>
                <div className="text-center">
                  <Button asChild variant="ghost" className="text-slate-400 hover:text-slate-600 font-bold text-xs tracking-widest uppercase">
                    <Link href="/">กลับไปยังหน้าฟอร์มลูกค้า</Link>
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (screenState === 'DENIED') {
    return (
       <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-red-50 text-red-900">
          <Card className="max-w-md w-full shadow-2xl border-none rounded-3xl overflow-hidden bg-white">
            <CardHeader className="text-center space-y-4 py-10 bg-red-500 text-white">
               <ShieldAlert className="w-16 h-16 mx-auto" />
               <CardTitle className="text-3xl font-black uppercase tracking-tight">Access Denied</CardTitle>
            </CardHeader>
            <CardContent className="p-8 text-center space-y-6">
                <p className="font-medium">บัญชีของคุณ (<span className="font-bold">{user?.email}</span>) ไม่มีสิทธิ์เข้าถึงส่วนจัดการนี้</p>
                <p className="text-sm text-slate-500">กรุณาติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์ (ต้องมีสิทธิ์ view_space_gym_form)</p>
                <div className="flex gap-3 justify-center">
                   <Button onClick={() => { setScreenState('LOADING'); auth.signOut(); }} variant="secondary" className="rounded-full font-bold">ออกจากระบบ</Button>
                   <Button asChild className="bg-[#5C2B83] hover:bg-purple-900 text-white rounded-full font-bold">
                        <Link href="/">กลับหน้าหลัก</Link>
                   </Button>
                </div>
            </CardContent>
          </Card>
       </div>
    );
  }

  // screenState === 'CONTENT'
  return <>{children}</>;
}