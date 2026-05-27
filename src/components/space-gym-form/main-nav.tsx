'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { LayoutDashboard, PenLine, Sparkles, LogOut, User, FileText, ArrowLeft, LayoutGrid } from 'lucide-react';
import { useUser, useAuth } from '@/firebase';
import { signOut } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';

export function MainNav() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const branchId = searchParams.get('branchId');
  const returnMemberId = searchParams.get('returnMemberId');
  const { user } = useUser();
  const auth = useAuth();
  const { toast } = useToast();

  const handleLogout = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      toast({
        title: "ออกจากระบบแล้ว",
        description: "คุณได้ออกจากระบบจัดการเรียบร้อยแล้ว",
      });
      const target = branchId ? `/space-gym-form?branchId=${branchId}` : '/space-gym-form';
      router.push(target);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถออกจากระบบได้",
      });
    }
  };

  const buildHref = (baseHref: string) => {
    return branchId ? `${baseHref}?branchId=${branchId}` : baseHref;
  };

  const navItems = [
    {
      label: 'สัญญา',
      href: '/space-gym-form',
      icon: <PenLine className="w-4 h-4" />,
    },
    {
      label: 'ข้อมูลลูกค้า',
      href: '/space-gym-form/info',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      label: 'จัดการ',
      href: '/space-gym-form/admin',
      icon: <LayoutGrid className="w-4 h-4" />,
      requireAuth: true,
    },
  ];

  const backHref = returnMemberId 
    ? `/member-progress/${returnMemberId}?branchId=${branchId || ''}` 
    : (branchId ? `/executive-dashboard/branches?branchId=${branchId}` : '/executive-dashboard/branches');

  const backLabel = returnMemberId ? 'กลับหน้าสมาชิก' : 'กลับหน้า OS';

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-slate-100 bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/60 shadow-sm text-slate-900">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        
        <div className="flex items-center gap-4">
          {user && (
            <Button asChild variant="ghost" size="sm" className="rounded-full font-bold text-slate-500 hover:text-[#5C2B83] gap-2 hover:bg-purple-50 text-slate-900">
              <Link href={backHref}>
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden lg:inline">{backLabel}</span>
              </Link>
            </Button>
          )}

          <Link href={buildHref('/space-gym-form')} className="flex items-center gap-2.5 hover:opacity-80 transition-opacity group text-slate-900">
            <div className="bg-[#5C2B83] p-1.5 rounded-lg shadow-sm group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="font-headline font-black text-xl tracking-tight uppercase text-slate-800">
              Space <span className="text-[#5C2B83]">Gym</span>
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 text-slate-900">
          <div className="flex items-center gap-1 sm:gap-2 text-slate-900">
            {navItems.map((item) => {
              if (item.requireAuth && !user) return null;
              const isActive = pathname === item.href;
              
              return (
                <Link
                  key={item.href}
                  href={buildHref(item.href)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 sm:px-4 sm:py-2 rounded-full text-xs sm:text-sm font-bold transition-all text-slate-900",
                    isActive
                      ? "bg-purple-50 text-[#5C2B83] shadow-sm ring-1 ring-purple-100"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  )}
                >
                  {item.icon}
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              )
            })}
          </div>

          {user && (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-4 ml-1 sm:ml-2 text-slate-900">
              <div className="flex items-center gap-2 sm:gap-3 text-slate-900">
                <Avatar className="h-8 w-8 border-2 border-[#5C2B83]/10 text-slate-900">
                  <AvatarImage src={user.photoURL || ''} alt={user.email || 'Admin'} />
                  <AvatarFallback className="bg-purple-100 text-[#5C2B83] text-xs font-bold text-slate-900">
                    {user.email?.charAt(0).toUpperCase() || <User className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={handleLogout}
                  className="rounded-full text-slate-500 hover:text-red-600 hover:bg-red-50 gap-2 font-bold px-2 sm:px-3 text-slate-900"
                >
                  <LogOut className="h-4 h-4" />
                  <span className="hidden sm:inline">ออกจากระบบ</span>
                </Button>
              </div>
            </div>
          )}
        </div>

      </div>
    </nav>
  );
}
