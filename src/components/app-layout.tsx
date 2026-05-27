'use client';

import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarInset,
  SidebarRail,
} from '@/components/ui/sidebar';
import { MainNav } from './main-nav';
import { Header } from './header';
import { Logo } from './logo';
import { useUser, useDoc, useFirestore, useMemoFirebase, useAuth, useCollection } from '@/firebase';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { UserProfile, Role, Branch } from '@/lib/types';
import { doc, collection, query, orderBy } from 'firebase/firestore';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();
  const pathname = usePathname();

  const userProfileQuery = useMemoFirebase(
    () => (firestore && user) ? doc(firestore, 'employees', user.uid) : null,
    [firestore, user]
  );
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);

  const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
  const { data: roles, isLoading: isRolesLoading } = useCollection<Role>(rolesQuery);

  const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
  const { data: branches, isLoading: isBranchesLoading } = useCollection<Branch>(branchesQuery);

  const userRole = useMemo(() => {
    if (!userProfile || !roles) return null;
    return roles.find(role => role.id === userProfile.roleId);
  }, [userProfile, roles]);

  const permissions = useMemo(() => {
    if (!userRole?.permissions) return {};
    try {
      return JSON.parse(userRole.permissions);
    } catch {
      return {};
    }
  }, [userRole]);

  const isSuperadmin = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') {
      return true;
    }
    if (!userRole) {
      return false;
    }
    return userRole.name?.toLowerCase() === 'superadmin';
  }, [user, userRole]);

  const hasAllBranchAccess = useMemo(() => {
    if (isSuperadmin) return true;
    return !!permissions.view_all_branches;
  }, [isSuperadmin, permissions]);

  const isLoading = isUserLoading || (user && (isProfileLoading || isRolesLoading || isBranchesLoading));

  useEffect(() => {
    if (isLoading) {
      return;
    }

    // 1. Handle Logout: If no user and not on login page, go to login
    // Whitelisted public paths: space-gym-form, /r/ (shared health analytics report)
    if (!user && !pathname.startsWith('/space-gym-form') && !pathname.startsWith('/r/') && pathname !== '/') {
      router.replace('/');
      return;
    }
    
    // 2. Handle Login Redirection on first access to root '/'
    if (user && pathname === '/') {
      let targetPath = permissions.redirect_path;

      // Handle custom path case if it was saved incorrectly as the string 'custom'
      if (targetPath === 'custom' && permissions.custom_redirect_path) {
          targetPath = permissions.custom_redirect_path;
      }

      // If redirect_path is 'default' or not set (or points to an empty string), use the priority list
      if (!targetPath || targetPath === 'default' || (typeof targetPath === 'string' && targetPath.trim() === '')) {
          targetPath = '';
          const checkGlobal = (pId: string) => {
            if (isSuperadmin) return true;
            if (permissions[pId] === true) return true;
            return false;
          };

          // Priority 1: Global Dashboards (Strict order as requested)
          if (checkGlobal('view_executive_dashboard')) targetPath = '/executive-dashboard/branches';
          else if (checkGlobal('view_company_dashboard')) targetPath = '/company-dashboard';
          else if (checkGlobal('view_marketing_dashboard_all')) targetPath = '/marketing-dashboard-all';
          else if (checkGlobal('view_telesales_dashboard_all')) targetPath = '/telesales-dashboard-all';
          
          // Fallback Global Dashboards (Other versions)
          else if (checkGlobal('view_company_dashboard_all')) targetPath = '/company-dashboard-all';
          else if (checkGlobal('view_trainer_dashboard_v2_all')) targetPath = '/trainer-dashboard-v2-all';
          else if (checkGlobal('view_trainer_dashboard_v3_all')) targetPath = '/trainer-dashboard-v3-all';
          else if (checkGlobal('view_member_progress_all')) targetPath = '/member-progress-all';
          else {
            // Priority 2: Branch specific dashboards
            const permittedBranchIds = new Set<string>();
            if (userProfile?.branchId) permittedBranchIds.add(userProfile.branchId);
            if (permissions.branches) {
              Object.entries(permissions.branches).forEach(([bId, perms]: [string, any]) => {
                if (perms && typeof perms === 'object' && Object.values(perms).some(v => v === true)) {
                  permittedBranchIds.add(bId);
                }
              });
            }

            const accessibleBranches = hasAllBranchAccess 
              ? (branches || []) 
              : (branches?.filter(b => permittedBranchIds.has(b.id)) || []);
            
            for (const branch of accessibleBranches) {
              const bp = permissions.branches?.[branch.id] || {};
              const bCheck = (p: string) => isSuperadmin || bp[p] === true;

              // Branch Dashboard Priority
              if (bCheck('view_dashboard')) { targetPath = `/dashboard?branchId=${branch.id}`; break; }
              if (bCheck('view_dashboard_all')) { targetPath = `/dashboard-all?branchId=${branch.id}`; break; }
              if (bCheck('view_dashboard_trainer')) { targetPath = `/dashboard-trainer?branchId=${branch.id}`; break; }
              if (bCheck('view_dashboard_trainer_v2')) { targetPath = `/trainer-dashboard-v2?branchId=${branch.id}`; break; }
              if (bCheck('view_dashboard_trainer_v3')) { targetPath = `/trainer-dashboard-v3/daily?branchId=${branch.id}`; break; }
              
              // Special case for MPB (Branch 3)
              const isBranch3 = branch.id === '3' || (branch.name?.includes('3') && !branch.name?.includes('13'));
              if (isBranch3 && bCheck('view_mpb')) { targetPath = `/mpb?branchId=${branch.id}`; break; }

              if (bCheck('view_member_progress')) { targetPath = `/member-progress?branchId=${branch.id}`; break; }
              if (bCheck('view_ghl_smart_calendar')) { targetPath = `/ghl-smart-calendar?branchId=${branch.id}`; break; }
              if (bCheck('view_marketing_dashboard')) { targetPath = `/marketing-dashboard?branchId=${branch.id}`; break; }
            }

            // Priority 3: Final fallbacks for management tools (First Menu)
            if (!targetPath) {
                if (checkGlobal('view_read_social_chatbot')) targetPath = '/read-social-chatbot';
                else if (checkGlobal('view_line_users')) targetPath = '/line-users';
                else if (checkGlobal('view_space_gym_form')) targetPath = '/space-gym-form/admin';
                else if (checkGlobal('manage_users')) targetPath = '/users';
                else if (checkGlobal('manage_roles')) targetPath = '/roles';
                else if (checkGlobal('manage_branches')) targetPath = '/branches';
                else targetPath = '/settings';
            }
          }
      }

      if (targetPath && typeof targetPath === 'string' && targetPath.startsWith('/')) {
        router.replace(targetPath);
      }
    }
  }, [user, isLoading, router, pathname, isSuperadmin, permissions, branches, hasAllBranchAccess, userProfile]);

  if (isLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#5C2B83]" />
      </div>
    );
  }

  const isFullscreenPage = pathname.startsWith('/space-gym-form') || pathname.startsWith('/member-progress/') || pathname.startsWith('/r/');

  if (isFullscreenPage) {
    return (
      <main className="min-h-screen w-full bg-background overflow-y-auto">
        {children}
      </main>
    );
  }

  if (!user) {
    return <>{children}</>;
  }
  
  return (
    <>
      <Sidebar variant="sidebar" collapsible="icon">
        <SidebarHeader>
          <Logo />
        </SidebarHeader>
        <SidebarContent>
          <MainNav 
            isSuperadmin={isSuperadmin} 
            userProfile={userProfile} 
            hasAllBranchAccess={hasAllBranchAccess} 
            roles={roles || []}
          />
        </SidebarContent>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="flex flex-col">
        <Header />
        <main className="flex-1 overflow-y-auto">{children}</main>
      </SidebarInset>
    </>
  );
}
