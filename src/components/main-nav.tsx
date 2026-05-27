'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import * as React from 'react';
import {
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarMenuSkeleton,
  SidebarSeparator,
  SidebarGroupLabel,
} from '@/components/ui/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Briefcase,
  Database,
  FileText,
  Calendar,
  KeyRound,
  Building,
  Users2,
  ChevronDown,
  Settings,
  ShieldCheck,
  LayoutDashboard,
  Users,
  Bot,
  Megaphone,
  Headset,
  Loader2,
  PieChart,
  Banknote,
  HeartPulse,
  Boxes,
  ClipboardCheck,
  Folder,
  Activity,
  LineChart,
  MessageSquare,
  Network,
  Inbox,
  MessageCircleCode,
  Webhook,
  Facebook,
  Target,
  ArrowLeft,
  LayoutGrid,
  Table as TableIcon,
  BarChart3,
  ClipboardList,
  TestTube,
  Zap,
  AudioLines,
  Building2,
} from 'lucide-react';
import { useUser, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { collection, query, orderBy, getDocs } from 'firebase/firestore';
import type { Branch, UserProfile, Role, GHLUser } from '@/lib/types';
import { format } from 'date-fns';
import { cn, sleep } from '@/lib/utils';

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

const ghlSubMenuItems = [
  { href: '/dashboard', label: 'Dashboard', permissionId: 'view_dashboard' },
  { href: '/dashboard-all', label: 'Dashboard All', permissionId: 'view_dashboard_all' },
  { href: '/dashboard-trainer', label: 'Dashboard Trainer', permissionId: 'view_dashboard_trainer' },
  { href: '/trainer-dashboard-v2', label: 'Dashboard Trainer V2', permissionId: 'view_dashboard_trainer_v2' },
  { href: '/trainer-dashboard-v3/daily', label: 'Dashboard Trainer V3', permissionId: 'view_dashboard_trainer_v3' },
  { itemType: 'my-trainer', label: 'My Trainer', permissionId: 'view_my_trainer' },
  { href: '/member-progress', label: 'Member Progress', permissionId: 'view_member_progress' },
  { href: '/space-gym-form', label: 'Space Gym Form', permissionId: 'view_space_gym_form' },
  { href: '/marketing-dashboard', label: 'Marketing Dashboard', permissionId: 'view_marketing_dashboard' },
  { href: '/gohighlevel', label: 'GHL Contacts', permissionId: 'view_ghl_contacts' },
  { href: '/gohighlevel-v2', label: 'GHL Contacts v.2', permissionId: 'view_ghl_contacts' },
  { href: '/my-staff', label: 'My Staff', permissionId: 'view_my_staff' },
  { href: '/my-staff-v2', label: 'My Staff V2', permissionId: 'view_my_staff_v2' },
  { href: '/ghl-opportunities', label: 'GHL Opportunities', permissionId: 'view_ghl_opportunities' },
  { href: '/ghl-invoices', label: 'GHL Invoices', permissionId: 'view_ghl_invoices' },
  { href: '/who-open-invoices', label: 'Who open Invoices', permissionId: 'view_who_open_invoices' },
  { href: '/ghl-contact-tasks', label: 'GHL Contact Tasks', permissionId: 'view_ghl_contact_tasks' },
  { href: '/ghl-tasks-all', label: 'All Tasks', permissionId: 'view_ghl_tasks_all' },
  { href: '/ghl-notes', label: 'GHL Notes', permissionId: 'view_ghl_notes' },
  { href: '/ghl-calendar', label: 'GHL Calendar', permissionId: 'view_ghl_calendar' },
  { href: '/ghl-smart-calendar', label: 'Smart Calender', permissionId: 'view_ghl_smart_calendar' },
  { href: '/ghl-appointments', label: 'GHL Appointments All', permissionId: 'view_ghl_appointments_all' },
  { href: '/branches/[branchId]/social-inbox', label: 'Social Inbox', permissionId: 'view_social_inbox' },
  // Adding the new Webhook Test menu item here:
  { href: '/branches/[branchId]/ghl-webhook-test', label: 'GHL Webhook Test', permissionId: 'view_ghl_contact_log' },
];

// My Company group (Management-style section for corporate-level tools)
const myCompanyMenuItems = [
  { href: '/social-company-chatbot', icon: Network, label: 'Social Company Chatbot', permissionId: 'view_social_company_chatbot' },
  { href: '/line-company-users', icon: MessageCircleCode, label: 'LINE Company Users', permissionId: 'view_line_company_users' },
  { href: '/social-company-inbox', icon: Inbox, label: 'Social Company Inbox', permissionId: 'view_social_company_inbox' },
  { href: '/data-bot-company', icon: Database, label: 'Data Bot Company', permissionId: 'view_data_bot_company' },
  { href: '/company-employee-access', icon: Bot, label: 'Role Bot Company', permissionId: 'view_company_employee_access' },
];

const allStaticMenuItems = [
  { href: '/connect-update', icon: Zap, label: 'Connect Update', permissionId: 'manage_connect_update' },
  { href: '/read-social-chatbot', icon: Inbox, label: 'Social Inbox', permissionId: 'view_read_social_chatbot' },
  { href: '/invoice-deep-dive', icon: BarChart3, label: 'Invoice Deep Dive', permissionId: 'view_invoice_deep_dive' },
  { href: '/mpb', icon: BarChart3, label: 'MPB', permissionId: 'view_mpb' },
  { href: '/webhook-log-facebook', icon: Facebook, label: 'Webhook Log Facebook', permissionId: 'view_webhook_log_facebook' },
  { href: '/line-users', icon: MessageCircleCode, label: 'Line Users', permissionId: 'view_line_users' },
  { href: '/space-gym-form', icon: ClipboardList, label: 'Space Gym Form', permissionId: 'view_space_gym_form' },
  { href: '/users', icon: Users2, label: 'Users', permissionId: 'manage_users' },
  { href: '/roles', icon: ShieldCheck, label: 'Role Management', permissionId: 'manage_roles' },
  { href: '/branches', icon: Building, label: 'Branch Management', permissionId: 'manage_branches' },
  { href: '/finance', icon: Banknote, label: 'Finance', permissionId: 'view_finance' },
  { href: '/hr', icon: Briefcase, label: 'HR', permissionId: 'view_hr' },
  { href: '/inventory', icon: Boxes, label: 'Inventory', permissionId: 'view_inventory' },
  { href: '/tasks', icon: ClipboardCheck, label: 'Tasks', permissionId: 'view_tasks' },
  { href: '/chatbot', icon: MessageSquare, label: 'Chatbot', permissionId: 'view_chatbot' },
  { href: '/social-chatbot', icon: Network, label: 'Social Your Chatbot', permissionId: 'view_social_chatbot' },
  { href: '/contents', icon: Folder, label: 'Contents', permissionId: 'view_contents' },
  { href: '/doc-analyzer', icon: FileText, label: 'Doc Analyzer', permissionId: 'view_doc_analyzer' },
  { href: '/open-router', icon: Bot, label: 'OpenRouter AI', permissionId: 'view_open_router' },
  { href: '/calendar-test', icon: Calendar, label: 'Calendar Test', permissionId: 'view_calendar_test' },
  { href: '/api-settings', icon: KeyRound, label: 'API', permissionId: 'view_api_settings' },
  { href: '/elevenlabs-settings', icon: AudioLines, label: 'ElevenLabs API', permissionId: 'view_elevenlabs_settings' },
];

const settingsItem = {
  href: '/settings',
  icon: Settings,
  label: 'Settings',
};

// Memoized sub-component to prevent unnecessary re-renders and stabilize height
const BranchTrainersList = React.memo(function BranchTrainersList({ branchId, currentFrom, currentTo, permissions, isSuperadmin }: { branchId: string, currentFrom: string, currentTo: string, permissions: any, isSuperadmin: boolean }) {
  const firestore = useFirestore();
  const [trainers, setTrainers] = React.useState<GHLUser[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let isMounted = true;
    if (!firestore || !branchId) return;

    const fetchTrainers = async () => {
      setIsLoading(true);
      try {
        const usersSnap = await getDocs(collection(firestore, 'branches', branchId, 'ghl_users'));
        if (!isMounted) return;
        const users = usersSnap.docs.map(d => ({ id: d.id, ...d.data() } as GHLUser));
        const filtered = users
          .filter(u => u.jobPosition?.toLowerCase() === 'trainer')
          .filter(u => isSuperadmin || permissions.trainer_staff?.[u.id] === true)
          .sort((a, b) => a.name.localeCompare(b.name));
        setTrainers(filtered);
      } catch (e) {
        console.error("Error fetching trainers for sidebar:", e);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchTrainers();
    return () => { isMounted = false; };
  }, [firestore, branchId, isSuperadmin, permissions]);

  if (isLoading) {
    return (
      <div className="px-4 py-2 flex items-center gap-2">
        <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" /> 
        <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Loading...</span>
      </div>
    );
  }

  if (!trainers || trainers.length === 0) {
    return (
      <div className="px-4 py-2 text-[10px] text-muted-foreground italic">
        No trainers authorized
      </div>
    );
  }

  return (
    <React.Fragment>
      {trainers.map((trainer) => (
        <React.Fragment key={trainer.id}>
          <SidebarMenuSubItem>
            {/* Display trainer name as a label (non-clickable) */}
            <div className="px-4 py-2 select-none">
  <span className="truncate text-[11px] leading-tight text-white font-black uppercase tracking-widest">{trainer.name}</span>
</div>
            
            <SidebarMenuSub className="border-l-0 ml-4 py-0">
              {/* Dashboard Sub Item */}
              <SidebarMenuSubItem>
                <SidebarMenuSubButton asChild className="h-auto py-1 px-3">
                  <Link href={`/trainer-daily-stats?trainerId=${trainer.id}&branchId=${branchId}&from=${currentFrom}&to=${currentTo}&ref=trainer-dashboard-v3-all`}>
                    <div className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-primary shrink-0" />
                      <span className="text-[10px] text-sidebar-foreground/40 uppercase font-black tracking-widest hover:text-primary transition-colors">Dashboard</span>
                    </div>
                  </Link>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>

              {/* Member Progress Sub Item */}
              <SidebarMenuSubItem>
                <SidebarMenuSubButton asChild className="h-auto py-1 px-3">
                  <Link href={`/trainer-member-progress?branchId=${branchId}&trainerId=${trainer.id}`}>
                    <div className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-blue-500 shrink-0" />
                      <span className="text-[10px] text-sidebar-foreground/40 uppercase font-black tracking-widest hover:text-blue-400 transition-colors">Member Progress</span>
                    </div>
                  </Link>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            </SidebarMenuSub>
          </SidebarMenuSubItem>
        </React.Fragment>
      ))}
    </React.Fragment>
  );
});

// Memoized sub-component for telesales list
const GlobalTelesalesList = React.memo(function GlobalTelesalesList({ allBranches, currentFrom, currentTo, permissions, isSuperadmin }: { allBranches: Branch[], currentFrom: string, currentTo: string, permissions: any, isSuperadmin: boolean }) {
  const firestore = useFirestore();
  const [staff, setStaff] = React.useState<GHLUser[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let isMounted = true;
    if (!firestore || !allBranches.length) {
      setIsLoading(false);
      return;
    }

    const fetchAllStaff = async () => {
      setIsLoading(true);
      try {
        const allStaffPromises = allBranches.map(async (branch) => {
          const usersSnap = await getDocs(collection(firestore, 'branches', branch.id, 'ghl_users'));
          return usersSnap.docs.map(d => ({ 
            ...d.data(), 
            id: d.id, 
          } as GHLUser));
        });

        const results = await Promise.all(allStaffPromises);
        if (!isMounted) return;

        const combined = results.flat()
          .filter(u => {
            const job = u.jobPosition?.toLowerCase();
            return job === 'telesales' || job === 'marketing';
          })
          .filter(u => isSuperadmin || permissions.telesales_staff?.[u.id] === true);
        
        const unique = new Map<string, GHLUser>();
        combined.forEach(u => {
            if (!unique.has(u.id)) unique.set(u.id, u);
        });

        setStaff(Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name)));
      } catch (e) {
        console.error("Error fetching global telesales:", e);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchAllStaff();
    return () => { isMounted = false; };
  }, [firestore, allBranches, isSuperadmin, permissions]);

  if (isLoading) return <div className="px-4 py-2 flex items-center gap-2"><Loader2 className="h-3 w-3 animate-spin text-muted-foreground" /> <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Loading...</span></div>;
  if (!staff.length) return <div className="px-4 py-2 text-[10px] text-muted-foreground italic">No staff authorized</div>;

  return (
    <React.Fragment>
      {staff.map((s) => (
        <SidebarMenuSubItem key={s.id}>
          <SidebarMenuSubButton asChild className="h-auto py-1.5 px-4">
            <Link href={`/telesales-staff-daily-stats?staffId=${s.id}&from=${currentFrom}&to=${currentTo}`}>
              <span className="truncate text-[11px] leading-tight text-sidebar-foreground/70 hover:text-sidebar-foreground transition-colors font-medium">{s.name}</span>
            </Link>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      ))}
    </React.Fragment>
  );
});

interface MainNavProps {
  isSuperadmin: boolean;
  userProfile: UserProfile | null | undefined;
  hasAllBranchAccess: boolean;
  roles: Role[];
}

export function MainNav({ isSuperadmin, userProfile, hasAllBranchAccess, roles }: MainNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [openBranchMenus, setOpenBranchMenus] = React.useState<Record<string, boolean>>({});
  const [isTelesalesOpen, setIsTelesalesOpen] = React.useState(false);

  const firestore = useFirestore();
  const { user } = useUser();

  const userRole = React.useMemo(() => {
    if (!userProfile || !roles) return null;
    return roles.find(role => role.id === userProfile.roleId);
  }, [userProfile, roles]);

  const permissions = React.useMemo(() => {
    if (!userRole?.permissions) return {};
    try {
        return JSON.parse(userRole.permissions);
    } catch {
        return {};
    }
  }, [userRole]);
  
  const branchesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
  }, [firestore, user]);
  const { data: allBranches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

  const branches = React.useMemo(() => {
    if (!allBranches) return [];
    if (isSuperadmin || hasAllBranchAccess) return allBranches;
    
    const permittedBranchIds = new Set<string>();
    if (userProfile?.branchId) permittedBranchIds.add(userProfile.branchId);
    
    if (permissions.branches) {
      Object.entries(permissions.branches).forEach(([bId, perms]: [string, any]) => {
        if (perms && typeof perms === 'object' && Object.values(perms).some(v => v === true)) {
          permittedBranchIds.add(bId);
        }
      });
    }
    
    return allBranches.filter(b => permittedBranchIds.has(b.id));
  }, [allBranches, isSuperadmin, hasAllBranchAccess, userProfile, permissions]);

  function hasPermission(permissionId: string) {
    if (isSuperadmin) return true;
    if (!permissions) return false;
    if (permissions[permissionId] === true) return true;
    if (typeof permissions[permissionId] === 'object' && permissions[permissionId] !== null) {
      return Object.values(permissions[permissionId]).some(v => v === true);
    }
    return false;
  }

  const toggleBranchMenu = (branchId: string) => {
    setOpenBranchMenus(prev => ({ ...prev, [branchId]: !prev[branchId] }));
  };

  const prevBranchId = React.useRef<string | null>(null);
  
  React.useEffect(() => {
    const branchId = searchParams.get('branchId');
    if (branchId && branchId !== prevBranchId.current) {
      setOpenBranchMenus(prev => ({ ...prev, [branchId]: true }));
      prevBranchId.current = branchId;
    }
    
    // Check if the URL belongs to a specific branch page like /branches/[id]/...
    const branchUrlMatch = pathname.match(/^\/branches\/([^\/]+)/);
    if (branchUrlMatch && branchUrlMatch[1]) {
         const pathBranchId = branchUrlMatch[1];
         if (pathBranchId !== prevBranchId.current) {
            setOpenBranchMenus(prev => ({ ...prev, [pathBranchId]: true }));
            prevBranchId.current = pathBranchId;
         }
    }

    if (pathname.startsWith('/telesales-staff-daily-stats') && !isTelesalesOpen) {
      setIsTelesalesOpen(true);
    }
  }, [pathname, searchParams, isTelesalesOpen]);

  const canViewAnyManagementItem = isSuperadmin || allStaticMenuItems.some(
    item => !item.permissionId || hasPermission(item.permissionId)
  );

  const canViewAnyMyCompanyItem = isSuperadmin || myCompanyMenuItems.some(
    item => !item.permissionId || hasPermission(item.permissionId)
  );

  const canManageSettings = React.useMemo(() => {
    if (isSuperadmin) return true;
    return !!permissions.manage_settings;
  }, [isSuperadmin, permissions]);

  const currentFrom = searchParams.get('from') || format(new Date(), 'yyyy-MM-dd');
  const currentTo = searchParams.get('to') || format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto chat-scrollbar">
        <SidebarMenu>
          {hasPermission('view_executive_dashboard') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/executive-dashboard/branches'} tooltip="Executive Dashboard">
                <Link href="/executive-dashboard/branches">
                  <PieChart className="text-primary" />
                  <span className="font-bold">Executive Dashboard</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}

          {hasPermission('view_ghl_smart_calendar_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/ghl-smart-calendar-all'} tooltip="Smart Calender All">
                <Link href="/ghl-smart-calendar-all">
                  <Calendar className="text-primary" />
                  <span className="font-bold">Smart Calender All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}

          {hasPermission('view_company_dashboard') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/company-dashboard'} tooltip="Company Dashboard">
                <Link href="/company-dashboard">
                  <LayoutDashboard />
                  <span>Company Dashboard</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {hasPermission('view_company_dashboard_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/company-dashboard-all'} tooltip="Company Dashboard All">
                <Link href="/company-dashboard-all">
                  <LayoutDashboard />
                  <span>Company Dashboard All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {hasPermission('view_marketing_dashboard_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/marketing-dashboard-all'} tooltip="Marketing Dashboard All">
                <Link href="/marketing-dashboard-all">
                  <Megaphone />
                  <span>Marketing Dashboard All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {hasPermission('view_telesales_dashboard_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/telesales-dashboard-all'} tooltip="Telesales Dashboard All">
                <Link href="/telesales-dashboard-all">
                  <Headset />
                  <span>Telesales Dashboard All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}

          {hasPermission('view_trainer_dashboard_v2_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/trainer-dashboard-v2-all'} tooltip="Trainer Dashboard V2 All">
                <Link href="/trainer-dashboard-v2-all">
                  <Users />
                  <span>Dashboard Trainer V2 All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {hasPermission('view_trainer_dashboard_v3_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/trainer-dashboard-v3-all'} tooltip="Trainer Dashboard V3 All">
                <Link href="/trainer-dashboard-v3-all">
                  <Users />
                  <span>Dashboard Trainer V3 All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
           {hasPermission('view_member_progress_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/member-progress-all'} tooltip="Member Progress All">
                <Link href="/member-progress-all">
                  <Users />
                  <span>Member Progress All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {hasPermission('view_ghl_contacts_all') && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === '/ghl-contacts-all'} tooltip="Contact Brance All">
                <Link href="/ghl-contacts-all">
                  <Users2 />
                  <span>Contact Branch All</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}

          {isLoadingBranches ? (
            <div className="px-2.5"><SidebarMenuSkeleton showIcon /></div>
          ) : (
            branches?.map((branch) => {
              const branchPermissions = permissions?.branches?.[branch.id] || {};
              const canViewBranchMenu = isSuperadmin || Object.values(branchPermissions).some(v => v === true);
              
              if (!canViewBranchMenu) return null;
              
              return (
              <Collapsible asChild key={branch.id} open={openBranchMenus[branch.id] || false} onOpenChange={() => toggleBranchMenu(branch.id)}>
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton
                      tooltip={branch.name}
                      className="group/branch-trigger justify-between"
                      data-state={openBranchMenus[branch.id] ? 'open' : 'closed'}
                    >
                      <div className="flex items-center gap-2">
                        <Building />
                        <span className="truncate">{branch.name}</span>
                      </div>
                      <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]/branch-trigger:rotate-180" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {ghlSubMenuItems.map(item => {
                        const canViewItem = isSuperadmin || branchPermissions[item.permissionId];
                        if (!canViewItem) return null;

                        if (item.itemType === 'my-trainer') {
                          return (
                            <React.Fragment key={`${branch.id}-my-trainer-wrapper`}>
                              <Collapsible className="group/trainer-sub">
                                <SidebarMenuSubItem className="flex flex-col">
                                  <CollapsibleTrigger asChild>
                                    <SidebarMenuSubButton className="justify-between hover:bg-accent/5">
                                      <span className="font-medium">My Trainer</span>
                                      <ChevronDown className="h-3 w-3 transition-transform group-data-[state=open]/trainer-sub:rotate-180" />
                                    </SidebarMenuSubButton>
                                  </CollapsibleTrigger>
                                  <CollapsibleContent>
                                    <SidebarMenuSub className="border-l-0 ml-2 mt-1">
                                      <BranchTrainersList 
                                        branchId={branch.id} 
                                        currentFrom={currentFrom} 
                                        currentTo={currentTo}
                                        permissions={permissions}
                                        isSuperadmin={isSuperadmin}
                                      />
                                    </SidebarMenuSub>
                                  </CollapsibleContent>
                                </SidebarMenuSubItem>
                              </Collapsible>

                              {/* MPB Dashboard แทรกอยู่ตรงกลางระหว่าง My Trainer กับ Member Progress เฉพาะสาขา 3 เท่านั้น (ไม่เอาสาขา 13) */}
                              {(branch.id === '3' || (branch.name.includes('3') && !branch.name.includes('13'))) && hasPermission('view_mpb') && (
                                <SidebarMenuSubItem>
                                  <SidebarMenuSubButton asChild isActive={pathname === '/mpb' && searchParams.get('branchId') === branch.id}>
                                    <Link href={`/mpb?branchId=${branch.id}`}>
                                      <span className="truncate flex items-center gap-2">
                                        <BarChart3 className="h-4 w-4" />
                                        MPB Dashboard
                                      </span>
                                    </Link>
                                  </SidebarMenuSubButton>
                                </SidebarMenuSubItem>
                              )}
                            </React.Fragment>
                          )
                        }
                        
                        const actualHref = item.href.includes("[branchId]") 
                            ? item.href.replace("[branchId]", branch.id) 
                            : `${item.href}?branchId=${branch.id}`;
                            
                        const isActive = pathname === item.href.replace("[branchId]", branch.id) || 
                                         (pathname === item.href && searchParams.get('branchId') === branch.id);

                        return (
                          <SidebarMenuSubItem key={`${branch.id}-${item.href}`}>
                            <SidebarMenuSubButton asChild isActive={isActive}>
                              <Link href={actualHref}>
                                {item.label}
                                {item.label === 'GHL Webhook Test' && <TestTube className="ml-1 h-3 w-3 text-amber-500" />}
                              </Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        )
                      })}

                      {/* InBody API Dropdown inside Branch */}
                      {(isSuperadmin || branchPermissions['view_inbody_api'] || branchPermissions['view_health_inbody']) && (
                        <Collapsible className="group/inbody-branch">
                          <SidebarMenuSubItem className="flex flex-col">
                            <CollapsibleTrigger asChild>
                              <SidebarMenuSubButton className="justify-between hover:bg-accent/5">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium">InBody API</span>
                                </div>
                                <ChevronDown className="h-3 w-3 transition-transform group-data-[state=open]/inbody-branch:rotate-180" />
                              </SidebarMenuSubButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <SidebarMenuSub className="border-l-0 ml-2 mt-1">
                                {(isSuperadmin || branchPermissions['view_inbody_api']) && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton asChild isActive={pathname === '/inbody-api' && searchParams.get('branchId') === branch.id}>
                                      <Link href={`/inbody-api?branchId=${branch.id}`}>API Management</Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                                {(isSuperadmin || branchPermissions['view_health_inbody']) && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton asChild isActive={pathname === '/inbody' && searchParams.get('branchId') === branch.id}>
                                      <Link href={`/inbody?branchId=${branch.id}`}>Member Portal</Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                              </SidebarMenuSub>
                            </CollapsibleContent>
                          </SidebarMenuSubItem>
                        </Collapsible>
                      )}

                      {/* Lead Meta Dropdown intrinsic Branch Menu */}
                      {(isSuperadmin || branchPermissions['view_lead_management'] || branchPermissions['view_setting_facebook']) && (
                        <Collapsible className="group/lead-meta-branch">
                          <SidebarMenuSubItem className="flex flex-col">
                            <CollapsibleTrigger asChild>
                              <SidebarMenuSubButton className="justify-between hover:bg-accent/5">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium">Lead Meta</span>
                                </div>
                                <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]/lead-meta-branch:rotate-180" />
                              </SidebarMenuSubButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <SidebarMenuSub className="border-l-0 ml-2 mt-1">
                                {(isSuperadmin || branchPermissions['view_lead_management']) && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton asChild isActive={pathname === '/lead-management' && searchParams.get('branchId') === branch.id}>
                                      <Link href={`/lead-management?branchId=${branch.id}`}>Lead Management</Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                                {(isSuperadmin || branchPermissions['view_setting_facebook']) && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton asChild isActive={pathname === '/setting-facebook' && searchParams.get('branchId') === branch.id}>
                                      <Link href={`/setting-facebook?branchId=${branch.id}`}>Setting Facebook</Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                              </SidebarMenuSub>
                            </CollapsibleContent>
                          </SidebarMenuSubItem>
                        </Collapsible>
                      )}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
              )
            })
          )}

          {/* New Standalone My Telesales Section */}
          {hasPermission('view_telesales_staff_list') && (
            <Collapsible asChild open={isTelesalesOpen} onOpenChange={setIsTelesalesOpen}>
              <SidebarMenuItem>
                <CollapsibleTrigger asChild>
                  <SidebarMenuButton tooltip="My Telesales" className="justify-between">
                    <div className="flex items-center gap-2">
                      <Headset />
                      <span>My Telesales</span>
                    </div>
                    <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                  </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    <GlobalTelesalesList 
                      allBranches={allBranches || []} 
                      currentFrom={currentFrom} 
                      currentTo={currentTo}
                      permissions={permissions}
                      isSuperadmin={isSuperadmin}
                    />
                  </SidebarMenuSub>
                </CollapsibleContent>
              </SidebarMenuItem>
            </Collapsible>
          )}

          {canViewAnyMyCompanyItem && (
            <>
              <SidebarSeparator className="my-2" />
              <SidebarGroupLabel>My Company</SidebarGroupLabel>
              <SidebarMenu>
                {myCompanyMenuItems.map((item) => {
                  const hasItemPermission = isSuperadmin || !item.permissionId || hasPermission(item.permissionId);
                  if (!hasItemPermission) return null;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={pathname.startsWith(item.href)}
                        tooltip={item.label}
                      >
                        <Link href={item.href}>
                          <item.icon className="text-indigo-500" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </>
          )}

          {canViewAnyManagementItem && (
            <>
              <SidebarSeparator className="my-2" />
              <SidebarGroupLabel>Management</SidebarGroupLabel>
              <SidebarMenu>
                {/* Lead Meta Dropdown Global */}
                {(hasPermission('view_lead_management') || hasPermission('view_setting_facebook')) && (
                  <Collapsible className="group/lead-meta-global">
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip="Lead Meta">
                          <Facebook className="text-blue-600" />
                          <span>Lead Meta</span>
                          <ChevronDown className="ml-auto h-4 w-4 transition-transform group-data-[state=open]/lead-meta-global:rotate-180" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                    </SidebarMenuItem>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {hasPermission('view_lead_management') && (
                          <SidebarMenuSubItem>
                            <SidebarMenuSubButton asChild isActive={pathname === '/lead-management'}>
                              <Link href="/lead-management">Lead Management</Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        )}
                        {hasPermission('view_setting_facebook') && (
                          <SidebarMenuSubItem>
                            <SidebarMenuSubButton asChild isActive={pathname === '/setting-facebook'}>
                              <Link href="/setting-facebook">Setting Facebook</Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        )}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </Collapsible>
                )}

                {allStaticMenuItems.map((item) => {
                  const hasItemPermission = isSuperadmin || !item.permissionId || hasPermission(item.permissionId);
                  if (!hasItemPermission) return null;

                  return (
                    <React.Fragment key={item.href}>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={pathname.startsWith(item.href) && (item.href !== '/' || pathname === '/')} tooltip={item.label}>
                          <Link href={item.href}>
                            <item.icon />
                            <span>{item.label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      
                      {item.label === 'Finance' && hasPermission('view_health') && (
                        <Collapsible className="group/health-hub">
                          <SidebarMenuItem>
                            <CollapsibleTrigger asChild>
                              <SidebarMenuButton tooltip="Health Hub" isActive={pathname.startsWith('/health')}>
                                <HeartPulse className="text-rose-500" />
                                <span>Health Hub</span>
                                <ChevronDown className="ml-auto h-4 w-4 transition-transform group-data-[state=open]/health-hub:rotate-180" />
                              </SidebarMenuButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <SidebarMenuSub>
                                <SidebarMenuSubItem>
                                  <SidebarMenuSubButton asChild isActive={pathname === '/health'}>
                                    <Link href="/health">Overview</Link>
                                  </SidebarMenuSubButton>
                                </SidebarMenuSubItem>
                              </SidebarMenuSub>
                            </CollapsibleContent>
                          </SidebarMenuItem>
                        </Collapsible>
                      )}
                      {item.label === 'Social Your Chatbot' && (hasPermission('view_inbody_api') || hasPermission('view_health_inbody')) && (
                        <Collapsible className="group/inbody-menu">
                          <SidebarMenuItem>
                            <CollapsibleTrigger asChild>
                              <SidebarMenuButton tooltip="InBody API">
                                <Webhook className="text-red-500" />
                                <span>InBody API</span>
                                <ChevronDown className="ml-auto h-4 w-4 transition-transform group-data-[state=open]/inbody-menu:rotate-180" />
                              </SidebarMenuButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <SidebarMenuSub>
                                {hasPermission('view_inbody_api') && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton asChild isActive={pathname === '/inbody-api'}>
                                      <Link href="/inbody-api">API Management</Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                                {hasPermission('view_health_inbody') && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton asChild isActive={pathname === '/inbody'}>
                                      <Link href="/inbody">Member Portal</Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                              </SidebarMenuSub>
                            </CollapsibleContent>
                          </SidebarMenuItem>
                        </Collapsible>
                      )}
                    </React.Fragment>
                  );
                })}
              </SidebarMenu>
            </>
          )}
        </SidebarMenu>
      </div>
      <div className="mt-auto">
        <SidebarMenu className="pb-4">
          {canManageSettings && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={pathname === settingsItem.href} tooltip={settingsItem.label}>
                <Link href={settingsItem.href}>
                  <settingsItem.icon />
                  <span>{settingsItem.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </div>
    </div>
  );
}
