'use client';

import { useState, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, addDoc, doc, deleteDoc, collectionGroup } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { 
  Loader2, 
  ShieldCheck, 
  Trash2, 
  Edit, 
  Building, 
  Check, 
  Users, 
  Search, 
  X, 
  MapPin, 
  Copy, 
  ArrowUpDown, 
  ArrowUp, 
  ArrowDown, 
  ShieldAlert, 
  ListFilter,
  User as UserIcon,
  Tag
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EditRoleDialog } from '@/components/roles/edit-role-dialog';
import type { UserProfile, Role, Branch, GHLUser } from '@/lib/types';


const globalPermissionCategories = [
  {
    label: 'Management',
    permissions: [
      { id: 'manage_users', label: 'Manage Users' },
      { id: 'manage_roles', label: 'Manage Roles' },
      { id: 'manage_branches', label: 'Manage Branches' },
      { id: 'view_mpb', label: 'View MPB' },
      { id: 'view_invoice_deep_dive', label: 'View Invoice Deep Dive' },
      { id: 'view_lead_management', label: 'View Lead Management' },
      { id: 'view_read_social_chatbot', label: 'View Social Inbox' },
      { id: 'view_webhook_log_facebook', label: 'View Webhook Log Facebook' },
      { id: 'view_setting_facebook', label: 'View Setting Facebook' },
      { id: 'view_line_users', label: 'View Line Users' },
      { id: 'view_space_gym_form', label: 'View Space Gym Form (Global)' },
      { id: 'view_finance', label: 'View Finance' },
      { id: 'view_hr', label: 'View HR' },
      { id: 'view_inventory', label: 'View Inventory' },
      { id: 'view_tasks', label: 'View Tasks' },
      { id: 'view_chatbot', label: 'View Chatbot' },
      { id: 'view_social_chatbot', label: 'View Social Your Chatbot' },
      { id: 'view_social_company_chatbot', label: 'View Social Company Chatbot (My Company)' },
      { id: 'view_line_company_users', label: 'View LINE Company Users (My Company)' },
      { id: 'view_social_company_inbox', label: 'View Social Company Inbox (My Company)' },
      { id: 'view_data_bot_company', label: 'View Data Bot Company (My Company)' },
      { id: 'view_company_employee_access', label: 'View Role Bot Company (My Company)' },
      { id: 'view_inbody_api', label: 'View Inbody api' },
      { id: 'view_health', label: 'View Health Hub' },
      { id: 'view_health_inbody', label: 'View Inbody Analysis' },
      { id: 'view_health_inbody_config', label: 'View Inbody Config' },
      { id: 'view_contents', label: 'View Contents' },
      { id: 'view_doc_analyzer', label: 'View Doc Analyzer' },
      { id: 'view_open_router', label: 'View OpenRouter AI' },
      { id: 'view_calendar_test', label: 'View Calendar Test' },
      { id: 'view_ghl_smart_calendar', label: 'View Smart Calendar' },
      { id: 'view_api_settings', label: 'View API' },
      { id: 'view_elevenlabs_settings', label: 'View ElevenLabs API' },
      { id: 'manage_elevenlabs_settings', label: 'Manage ElevenLabs API' },
      { id: 'view_telesales_staff_list', label: 'View Telesales Staff List' },
      { id: 'view_trainer_staff_list', label: 'View Trainer Staff List' },
    ],
  },
  {
    label: 'Global Settings',
    permissions: [
      { id: 'manage_settings', label: 'Manage Application Settings' },
      { id: 'manage_api_connections', label: 'Manage API Connections' },
      { id: 'manage_backfill', label: 'Backfill Data' },
      { id: 'manage_global_update', label: 'Update All Branches' },
      { id: 'view_all_branches', label: 'Access All Branches' },
    ],
  },
   {
    label: 'GHL Data Management',
    permissions: [
      { id: 'manage_ghl_contacts_data', label: 'Manage GHL Contacts Data' },
      { id: 'manage_ghl_staff_data', label: 'Manage My Staff Data' },
      { id: 'manage_my_staff_v2_data', label: 'Manage My Staff V2 Data' },
      { id: 'manage_ghl_opportunities_data', label: 'Manage GHL Opportunities Data' },
      { id: 'manage_ghl_invoices_data', label: 'Manage GHL Invoices Data' },
      { id: 'manage_who_open_invoices_data', label: 'Manage Who Open Invoices Data' },
      { id: 'manage_ghl_tasks_data', label: 'Manage GHL Contact Tasks Data' },
      { id: 'manage_ghl_notes_data', label: 'Manage GHL Notes Data' },
      { id: 'manage_ghl_calendar_data', label: 'Manage GHL Calendar Data' },
      { id: 'manage_ghl_appointments_data', label: 'Manage GHL Appointments Data' },
      { id: 'manage_member_progress_data', label: 'Manage Member Progress Data' },
      { id: 'manage_connect_update', label: 'Manage Connect Update' },
    ],
  },
];

const companyDashboardPermissions = [
  { id: 'view_executive_dashboard', label: 'View Executive Dashboard' },
  { id: 'view_ghl_smart_calendar_all', label: 'View Smart Calender All' },
  { id: 'view_company_dashboard', label: 'View Company Dashboard' },
  { id: 'view_company_dashboard_all', label: 'View Company Dashboard All' },
  { id: 'view_trainer_dashboard_v2_all', label: 'View Dashboard Trainer V2 All' },
  { id: 'view_trainer_dashboard_v3_all', label: 'View Dashboard Trainer V3 All' },
  { id: 'view_member_progress_all', label: 'View Member Progress All' },
  { id: 'view_ghl_contacts_all', label: 'View Contact Branch All' },
  { id: 'view_marketing_dashboard_all', label: 'View Marketing Dashboard All' },
  { id: 'view_telesales_dashboard_all', label: 'View Telesales Dashboard All' },
];

const branchPermissionDefinitions = [
    { id: 'view_dashboard', label: 'Dashboard' },
    { id: 'view_dashboard_all', label: 'Dashboard All' },
    { id: 'view_dashboard_trainer', label: 'Dashboard Trainer' },
    { id: 'view_dashboard_trainer_v2', label: 'Dashboard Trainer V2' },
    { id: 'view_dashboard_trainer_v3', label: 'Dashboard Trainer V3' },
    { id: 'view_my_trainer', label: 'My Trainer' },
    { id: 'view_my_telesales', label: 'My Telesales' },
    { id: 'view_member_progress', label: 'Member Progress' },
    { id: 'view_space_gym_form', label: 'Space Gym Form' },
    { id: 'view_marketing_dashboard', label: 'Marketing Dashboard' },
    { id: 'view_lead_management', label: 'Lead Management' },
    { id: 'view_setting_facebook', label: 'Setting Facebook' },
    { id: 'view_ghl_contacts', label: 'GHL Contacts' },
    { id: 'view_my_staff', label: 'My Staff' },
    { id: 'view_my_staff_v2', label: 'My Staff V2' },
    { id: 'view_ghl_opportunities', label: 'GHL Opportunities' },
    { id: 'view_ghl_invoices', label: 'GHL Invoices' },
    { id: 'view_who_open_invoices', label: 'Who open Invoices' },
    { id: 'view_ghl_contact_tasks', label: 'GHL Contact Tasks' },
    { id: 'view_ghl_tasks_all', label: 'All Tasks' },
    { id: 'view_ghl_notes', label: 'GHL Notes' },
    { id: 'view_ghl_contact_log', label: 'GHL Contact log' },
    { id: 'view_ghl_calendar', label: 'GHL Calendar' },
    { id: 'view_ghl_smart_calendar', label: 'Smart Calender' },
    { id: 'view_ghl_appointments_all', label: 'GHL Appointments All' },
    { id: 'view_inbody_api', label: 'InBody API Management' },
    { id: 'view_health_inbody', label: 'InBody Member Portal' },
    { id: 'view_social_inbox', label: 'Social Inbox (Branch)' },
    { id: 'view_invoice_deep_dive', label: 'Invoice Deep Dive' },
];

const GLOBAL_PAGE_OPTIONS = [
    { value: 'default', label: 'Default Priority List (Auto)' },
    { value: '/executive-dashboard/branches', label: 'Executive Dashboard' },
    { value: '/ghl-smart-calendar-all', label: 'Smart Calender All' },
    { value: '/company-dashboard', label: 'Company Dashboard' },
    { value: '/company-dashboard-all', label: 'Company Dashboard All' },
    { value: '/marketing-dashboard-all', label: 'Marketing Dashboard All' },
    { value: '/telesales-dashboard-all', label: 'Telesales Dashboard All' },
    { value: '/trainer-dashboard-v2-all', label: 'Dashboard Trainer V2 All' },
    { value: '/trainer-dashboard-v3-all', label: 'Dashboard Trainer V3 All' },
    { value: '/member-progress-all', label: 'Member Progress All' },
    { value: '/ghl-contacts-all', label: 'Contact Branch All' },
    { value: '/invoice-deep-dive', label: 'Invoice Deep Dive' },
    { value: '/read-social-chatbot', label: 'Social Inbox' },
    { value: '/webhook-log-facebook', label: 'Webhook Log Facebook' },
    { value: '/line-users', label: 'Line Users' },
    { value: '/space-gym-form/admin', label: 'Space Gym Form Admin' },
    { value: '/users', label: 'User Management' },
    { value: '/roles', label: 'Role Management' },
    { value: '/branches', label: 'Branch Management' },
    { value: '/finance', label: 'Finance' },
    { value: '/hr', label: 'HR' },
    { value: '/inventory', label: 'Inventory' },
    { value: '/tasks', label: 'Tasks' },
    { value: '/chatbot', label: 'Chatbot' },
    { value: '/social-chatbot', label: 'Social Your Chatbot' },
    { value: '/contents', label: 'Contents' },
    { value: '/doc-analyzer', label: 'Doc Analyzer' },
    { value: '/open-router', label: 'OpenRouter AI' },
    { value: '/calendar-test', label: 'Calendar Test' },
    { value: '/api-settings', label: 'API Settings' },
    { value: '/elevenlabs-settings', label: 'ElevenLabs API' },
    { value: '/settings', label: 'Settings' },
    { value: 'custom', label: 'Custom Path (Specify below)' },
];

const BRANCH_PAGE_OPTIONS = [
    { value: '/dashboard', label: 'Branch Dashboard' },
    { value: '/dashboard-all', label: 'Branch Dashboard All' },
    { value: '/dashboard-trainer', label: 'Branch Dashboard Trainer' },
    { value: '/trainer-dashboard-v2', label: 'Branch Trainer V2' },
    { value: '/trainer-dashboard-v3/daily', label: 'Branch Trainer V3' },
    { value: '/mpb', label: 'MPB Dashboard' },
    { value: '/member-progress', label: 'Member Progress' },
    { value: '/space-gym-form', label: 'Space Gym Form' },
    { value: '/marketing-dashboard', label: 'Marketing Dashboard' },
    { value: '/lead-management', label: 'Lead Management' },
    { value: '/setting-facebook', label: 'Setting Facebook' },
    { value: '/gohighlevel', label: 'GHL Contacts' },
    { value: '/my-staff', label: 'My Staff' },
    { value: '/my-staff-v2', label: 'My Staff V2' },
    { value: '/ghl-opportunities', label: 'GHL Opportunities' },
    { value: '/ghl-invoices', label: 'GHL Invoices' },
    { value: '/who-open-invoices', label: 'Who open Invoices' },
    { value: '/ghl-contact-tasks', label: 'GHL Contact Tasks' },
    { value: '/ghl-tasks-all', label: 'All Tasks' },
    { value: '/ghl-notes', label: 'GHL Notes' },
    { value: '/ghl-contact-log', label: 'GHL Contact log' },
    { value: '/ghl-calendar', label: 'GHL Calendar' },
    { value: '/ghl-smart-calendar', label: 'Smart Calender' },
    { value: '/ghl-appointments', label: 'GHL Appointments All' },
    { value: '/inbody-api', label: 'InBody API Management' },
    { value: '/inbody', label: 'InBody Member Portal' },
    { value: '/invoice-deep-dive', label: 'Invoice Deep Dive' },
];

const branchPermissionsSchema = z.object(
  branchPermissionDefinitions.reduce((acc, perm) => {
    acc[perm.id] = z.boolean().default(false).optional();
    return acc;
  }, {} as Record<string, z.ZodOptional<z.ZodBoolean>>)
);

const companyDashboardPermissionsSchema = companyDashboardPermissions.reduce((acc, perm) => {
  acc[perm.id] = z.record(z.boolean().optional()).default({}).optional();
  return acc;
}, {} as any);


const globalPermissionsSchemaObject = globalPermissionCategories
  .flatMap(category => category.permissions)
  .reduce((acc, perm) => {
    acc[perm.id] = z.boolean().default(false).optional();
    return acc;
  }, {} as Record<string, z.ZodOptional<z.ZodBoolean>>);


const roleSchema = z.object({
  name: z.string().min(2, 'Role name must be at least 2 characters.'),
  permissions: z.object({
    ...globalPermissionsSchemaObject,
    ...companyDashboardPermissionsSchema,
    redirect_type: z.enum(['global', 'branch', 'custom']).default('global').optional(),
    redirect_path: z.string().optional(),
    custom_redirect_path: z.string().optional(),
    selected_branch_id: z.string().optional(),
    selected_branch_page: z.string().optional(),
    branches: z.record(branchPermissionsSchema).optional(),
    telesales_staff: z.record(z.boolean().optional()).default({}).optional(),
    trainer_staff: z.record(z.boolean().optional()).default({}).optional(),
  }).passthrough().optional(),
});


type RoleFormData = z.infer<typeof roleSchema>;

export default function RolesPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();

  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [deletingRole, setDeletingRole] = useState<Role | null>(null);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [isEditRoleOpen, setIsEditRoleOpen] = useState(false);
  
  const [roleSearchTerm, setRoleSearchTerm] = useState('');
  const [roleSortKey, setRoleSortKey] = useState<'name' | 'users' | 'permissions'>('name');
  const [roleSortOrder, setRoleSortOrder] = useState<'asc' | 'desc'>('asc');

  const [branchFilter, setBranchFilter] = useState('all');
  
  const [staffSearchTerm, setStaffSearchTerm] = useState('');
  const [trainerSearchTerm, setTrainerSearchTerm] = useState('');

  const rolesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'roles');
  }, [firestore, user]);

  const usersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'employees') : null, [firestore, user]);
  const branchesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'branches') : null, [firestore, user]);
  const ghlUsersQuery = useMemoFirebase(() => (firestore && user) ? collectionGroup(firestore, 'ghl_users') : null, [firestore, user]);

  const { data: roles, isLoading: rolesLoading } = useCollection<Role>(rolesQuery);
  const { data: users, isLoading: usersLoading } = useCollection<UserProfile>(usersQuery);
  const { data: branches, isLoading: branchesLoading } = useCollection<Branch>(branchesQuery);
  const { data: allGhlUsers, isLoading: ghlUsersLoading } = useCollection<GHLUser>(ghlUsersQuery);
  
  const isLoading = rolesLoading || usersLoading || branchesLoading || ghlUsersLoading;

  const branchesMap = useMemo(() => new Map(branches?.map(branch => [branch.id, branch.name])), [branches]);
  
  const telesalesStaffList = useMemo(() => {
    if (!allGhlUsers) return [];
    const unique = new Map<string, GHLUser>();
    allGhlUsers.forEach(u => {
      const job = u.jobPosition?.toLowerCase();
      if (!unique.has(u.id) && (job === 'telesales' || job === 'marketing')) {
        unique.set(u.id, u);
      }
    });
    return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allGhlUsers]);

  const trainerStaffList = useMemo(() => {
    if (!allGhlUsers) return [];
    const unique = new Map<string, GHLUser>();
    allGhlUsers.forEach(u => {
      const job = u.jobPosition?.toLowerCase();
      if (!unique.has(u.id) && job === 'trainer') {
        unique.set(u.id, u);
      }
    });
    return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allGhlUsers]);

  const sortedAndFilteredRoles = useMemo(() => {
    if (!roles) return [];
    
    // 1. Initial filter by branch
    let filtered = [...roles];
    if (branchFilter !== 'all') {
      const roleIdsInBranch = new Set(
        users?.filter(u => u.branchId === branchFilter).map(u => u.roleId)
      );
      filtered = filtered.filter(role => roleIdsInBranch.has(role.id));
    }

    // 2. Filter by search term
    if (roleSearchTerm.trim()) {
      const term = roleSearchTerm.toLowerCase();
      filtered = filtered.filter(role => 
        role.name.toLowerCase().includes(term)
      );
    }

    // 3. Apply sorting
    filtered.sort((a, b) => {
      let comparison = 0;
      if (roleSortKey === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (roleSortKey === 'users') {
        const usersA = users?.filter(u => u.roleId === a.id).length || 0;
        const usersB = users?.filter(u => u.roleId === b.id).length || 0;
        comparison = usersA - usersB;
      } else if (roleSortKey === 'permissions') {
          let permsA = 0;
          let permsB = 0;
          try {
              const pA = JSON.parse(a.permissions);
              permsA = Object.keys(pA).filter(k => pA[k] === true).length;
              if (pA.branches) permsA += Object.keys(pA.branches).length;
          } catch(e) {}
          try {
              const pB = JSON.parse(b.permissions);
              permsB = Object.keys(pB).filter(k => pB[k] === true).length;
              if (pB.branches) permsB += Object.keys(pB.branches).length;
          } catch(e) {}
          comparison = permsA - permsB;
      }
      return roleSortOrder === 'asc' ? comparison : -comparison;
    });

    return filtered;
  }, [roles, users, branchFilter, roleSearchTerm, roleSortKey, roleSortOrder]);


  const form = useForm<RoleFormData>({
    resolver: zodResolver(roleSchema),
    defaultValues: {
      name: '',
      permissions: {
        redirect_type: 'global',
        redirect_path: 'default',
        selected_branch_id: '',
        selected_branch_page: '',
        telesales_staff: {},
        trainer_staff: {},
      },
    },
  });

  const branchPermissionsValues = form.watch('permissions.branches');
  const watchRedirectType = form.watch('permissions.redirect_type');

  async function onSubmit(values: RoleFormData) {
    if (!firestore) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Firestore is not available.',
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const perms = values.permissions || {};
      let finalRedirectPath = perms.redirect_path || 'default';

      if (perms.redirect_type === 'branch' && perms.selected_branch_page && perms.selected_branch_id) {
          const separator = perms.selected_branch_page.includes('?') ? '&' : '?';
          finalRedirectPath = `${perms.selected_branch_page}${separator}branchId=${perms.selected_branch_id}`;
      } else if (perms.redirect_type === 'custom') {
          finalRedirectPath = perms.custom_redirect_path || '';
      }

      const { custom_redirect_path, redirect_type, selected_branch_id, selected_branch_page, ...otherPerms } = perms;

      const dataToSave = {
        name: values.name,
        permissions: JSON.stringify({
          ...otherPerms,
          redirect_path: finalRedirectPath
        }),
      }
      await addDoc(collection(firestore, 'roles'), dataToSave);
      toast({
        title: 'Role Created',
        description: `The role "${values.name}" has been successfully created.`,
      });
      form.reset();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error creating role',
        description: error.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleDeleteRole = async () => {
    if (!deletingRole || !firestore) return;
    setIsProcessingAction(true);
    try {
      await deleteDoc(doc(firestore, 'roles', deletingRole.id));
      toast({
        title: 'Role Deleted',
        description: `Role ${deletingRole.name} has been removed.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error Deleting Role',
        description: error.message,
      });
    } finally {
      setIsDeleteAlertOpen(false);
      setDeletingRole(null);
      setIsProcessingAction(false);
    }
  };

  const handleEditClick = (role: Role) => {
    setEditingRole(role);
    setIsEditRoleOpen(true);
  };

  const handleCloneRole = async (roleToClone: Role) => {
    if (!firestore) return;
    setIsProcessingAction(true);
    try {
      const dataToSave = {
        name: `${roleToClone.name} (Copy)`,
        permissions: roleToClone.permissions,
      };
      await addDoc(collection(firestore, 'roles'), dataToSave);
      toast({
        title: 'Role Cloned',
        description: `The role "${roleToClone.name}" has been successfully cloned as "${dataToSave.name}".`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error cloning role',
        description: error.message,
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const filteredTelesalesStaffList = useMemo(() => {
    if (!staffSearchTerm.trim()) return telesalesStaffList;
    return telesalesStaffList.filter(s => s.name.toLowerCase().includes(staffSearchTerm.toLowerCase()));
  }, [telesalesStaffList, staffSearchTerm]);

  const filteredTrainerStaffList = useMemo(() => {
    if (!trainerSearchTerm.trim()) return trainerStaffList;
    return trainerStaffList.filter(s => s.name.toLowerCase().includes(trainerSearchTerm.toLowerCase()));
  }, [trainerStaffList, trainerSearchTerm]);


  return (
    <>
      <div className="p-4 sm:p-8 space-y-8 text-left">
        <h2 className="text-3xl font-black tracking-tight text-slate-900 uppercase">Role Management</h2>
        <div className="grid md:grid-cols-3 gap-8 text-left">
          <div className="md:col-span-1 text-left">
            <Card className="text-slate-900 border-none shadow-md rounded-[2rem] overflow-hidden bg-white">
              <CardHeader className="bg-slate-50/50 border-b pb-4">
                <CardTitle className="text-lg font-black uppercase tracking-tight text-slate-800">Create New Role</CardTitle>
                <CardDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                  Define a new role and its permissions.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 text-left">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Role Name</FormLabel>
                          <FormControl>
                            <Input placeholder="e.g. Branch Manager" {...field} className="h-11 rounded-xl text-slate-900" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="p-5 bg-muted/20 rounded-[1.5rem] border border-slate-100 space-y-4 text-slate-900">
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-primary flex items-center gap-2 text-slate-900"><ArrowUpDown size={12} /> Redirection Settings</h4>
                        
                        <FormField
                            control={form.control}
                            name="permissions.redirect_type"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-[10px] font-black uppercase text-slate-500 ml-1 text-slate-900">Type</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || 'global'}>
                                        <FormControl>
                                            <SelectTrigger className="bg-white rounded-xl h-10 border-slate-200 shadow-sm text-slate-900">
                                                <SelectValue placeholder="Select type..." />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="global" className="text-slate-900">Global Pages</SelectItem>
                                            <SelectItem value="branch" className="text-slate-900">Branch Specific Pages</SelectItem>
                                            <SelectItem value="custom" className="text-slate-900">Custom Path</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </FormItem>
                            )}
                        />

                        {watchRedirectType === 'global' && (
                            <FormField
                                control={form.control}
                                name="permissions.redirect_path"
                                render={({ field }) => (
                                    <FormItem className="animate-in fade-in slide-in-from-top-1 text-slate-900">
                                        <FormLabel className="text-[10px] font-black uppercase text-slate-500 ml-1 text-slate-900">First Page (Global)</FormLabel>
                                        <Select onValueChange={field.onChange} value={field.value || 'default'}>
                                            <FormControl>
                                                <SelectTrigger className="bg-white rounded-xl h-10 border-slate-200 shadow-sm text-slate-900">
                                                    <SelectValue placeholder="Select a page..." />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent className="text-slate-900">
                                                {GLOBAL_PAGE_OPTIONS.map(opt => (
                                                    <SelectItem key={opt.value} value={opt.value} className="text-slate-900">{opt.label}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </FormItem>
                                )}
                            />
                        )}

                        {watchRedirectType === 'branch' && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-top-1 text-slate-900">
                                <FormField
                                    control={form.control}
                                    name="permissions.selected_branch_id"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-[10px] font-black uppercase text-slate-500 ml-1 text-slate-900">Target Branch</FormLabel>
                                            <Select onValueChange={field.onChange} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger className="bg-white rounded-xl h-10 border-slate-200 shadow-sm text-slate-900">
                                                        <SelectValue placeholder="Select branch..." />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent className="text-slate-900">
                                                    {branches?.map(b => (
                                                        <SelectItem key={b.id} value={b.id} className="text-slate-900">{b.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="permissions.selected_branch_page"
                                    render={({ field }) => (
                                        <FormItem className="text-slate-900">
                                            <FormLabel className="text-[10px] font-black uppercase text-slate-500 ml-1 text-slate-900">Branch Menu Item</FormLabel>
                                            <Select onValueChange={field.onChange} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger className="bg-white rounded-xl h-10 border-slate-200 shadow-sm text-slate-900">
                                                        <SelectValue placeholder="Select page..." />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent className="text-slate-900">
                                                    {BRANCH_PAGE_OPTIONS.map(opt => (
                                                        <SelectItem key={opt.value} value={opt.value} className="text-slate-900">{opt.label}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FormItem>
                                    )}
                                />
                            </div>
                        )}

                        {watchRedirectType === 'custom' && (
                            <FormField
                                control={form.control}
                                name="permissions.custom_redirect_path"
                                render={({ field }) => (
                                    <FormItem className="animate-in fade-in slide-in-from-top-1 text-left text-slate-900">
                                        <FormLabel className="text-[10px] font-black uppercase text-slate-500 ml-1 text-left text-slate-900">Custom Path</FormLabel>
                                        <FormControl>
                                            <Input placeholder="/your-custom-path" {...field} className="bg-white h-10 rounded-xl border-slate-200 shadow-sm text-slate-900" />
                                        </FormControl>
                                        <FormDescription className="text-[10px] font-medium text-slate-400">Must start with /</FormDescription>
                                    </FormItem>
                                )}
                            />
                        )}
                    </div>
                    
                    <div className="space-y-3 text-left">
                        <FormLabel className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Permissions</FormLabel>
                        <Accordion type="multiple" className="w-full border rounded-2xl px-2 max-h-[60vh] overflow-y-auto custom-scrollbar text-left text-slate-900">
                           <AccordionItem value="global" className="border-slate-100">
                                <AccordionTrigger className="text-sm font-bold uppercase tracking-tight py-4">Global Permissions</AccordionTrigger>
                                <AccordionContent className="text-left">
                                    {globalPermissionCategories.map(category => (
                                        <div key={category.label} className="pt-2 border-t first:border-t-0 border-slate-50 mb-4 text-left">
                                            <h4 className="font-black mb-3 text-[10px] text-slate-400 uppercase tracking-widest">{category.label}</h4>
                                            <div className="space-y-3 pl-2 pb-2 text-left text-slate-900">
                                                {category.permissions.map(perm => (
                                                    <div key={perm.id} className="space-y-3 text-left text-slate-900">
                                                        <FormField
                                                            control={form.control}
                                                            name={`permissions.${perm.id}`}
                                                            render={({ field }) => (
                                                                <FormItem className="flex flex-row items-center space-x-3 space-y-0 text-left text-slate-900">
                                                                    <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                    <FormLabel className="font-bold text-sm text-slate-700 cursor-pointer">{perm.label}</FormLabel>
                                                                </FormItem>
                                                            )}
                                                        />
                                                        {perm.id === 'view_telesales_staff_list' && form.watch('permissions.view_telesales_staff_list') && (
                                                            <div className="pl-8 pt-4 pb-4 space-y-4 border-l-2 border-primary/20 ml-2 animate-in fade-in slide-in-from-left-2 text-left text-slate-900">
                                                                <p className="text-[10px] font-black text-primary uppercase tracking-widest text-slate-900">Select Staff to Display</p>
                                                                <div className="relative text-left text-slate-900">
                                                                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                                                                    <Input placeholder="ค้นหาพนักงาน..." className="h-8 pl-8 text-xs bg-muted/30 rounded-lg text-slate-900" value={staffSearchTerm} onChange={(e) => setStaffSearchTerm(e.target.value)} />
                                                                </div>
                                                                <div className="flex items-center gap-2 text-left text-slate-900">
                                                                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] uppercase font-bold px-2 rounded-full text-slate-900" onClick={() => { filteredTelesalesStaffList.forEach(s => { form.setValue(`permissions.telesales_staff.${s.id}`, true); }); }}>Select All</Button>
                                                                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] uppercase font-bold text-rose-500 border-rose-200 hover:bg-rose-50 px-2 rounded-full text-slate-900" onClick={() => { filteredTelesalesStaffList.forEach(s => { form.setValue(`permissions.telesales_staff.${s.id}`, false); }); }}>Clear All</Button>
                                                                </div>
                                                                <div className="space-y-2 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar text-left text-slate-900">
                                                                    {filteredTelesalesStaffList.map(staff => (
                                                                        <FormField key={staff.id} control={form.control} name={`permissions.telesales_staff.${staff.id}`} render={({ field }) => (
                                                                                <FormItem className="flex flex-row items-center space-x-3 space-y-0 p-1 rounded-md hover:bg-muted/50 transition-colors text-left text-slate-900">
                                                                                    <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                                    <FormLabel className="font-medium text-xs cursor-pointer flex-1 text-slate-700">{staff.name}</FormLabel>
                                                                                </FormItem>
                                                                            )}
                                                                        />
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}
                                                        {perm.id === 'view_trainer_staff_list' && form.watch('permissions.view_trainer_staff_list') && (
                                                            <div className="pl-8 pt-4 pb-4 space-y-4 border-l-2 border-primary/20 ml-2 animate-in fade-in slide-in-from-left-2 text-left text-slate-900">
                                                                <p className="text-[10px] font-black text-primary uppercase tracking-widest text-left text-slate-900">Select Trainers to Display</p>
                                                                <div className="relative text-left text-slate-900">
                                                                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                                                                    <Input placeholder="ค้นหาเทรนเนอร์..." className="h-8 pl-8 text-xs bg-muted/30 rounded-lg text-slate-900" value={trainerSearchTerm} onChange={(e) => setTrainerSearchTerm(e.target.value)} />
                                                                </div>
                                                                <div className="flex items-center gap-2 text-left text-slate-900">
                                                                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] uppercase font-bold px-2 rounded-full text-slate-900" onClick={() => { filteredTrainerStaffList.forEach(s => { form.setValue(`permissions.trainer_staff.${s.id}`, true); }); }}>Select All</Button>
                                                                    <Button type="button" variant="outline" size="sm" className="h-6 text-[10px] uppercase font-bold text-rose-500 border-rose-200 hover:bg-rose-50 px-2 rounded-full text-slate-900" onClick={() => { filteredTrainerStaffList.forEach(s => { form.setValue(`permissions.trainer_staff.${s.id}`, false); }); }}>Clear All</Button>
                                                                </div>
                                                                <div className="space-y-2 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar text-left text-slate-900">
                                                                    {filteredTrainerStaffList.map(staff => (
                                                                        <FormField key={staff.id} control={form.control} name={`permissions.trainer_staff.${staff.id}`} render={({ field }) => (
                                                                                <FormItem className="flex flex-row items-center space-x-3 space-y-0 p-1 rounded-md hover:bg-muted/50 transition-colors text-left text-slate-900">
                                                                                    <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                                    <FormLabel className="font-medium text-xs cursor-pointer flex-1 text-slate-700 text-left">{staff.name}</FormLabel>
                                                                                </FormItem>
                                                                            )}
                                                                        />
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                    <div className="pt-2 text-left text-slate-900">
                                        <h4 className="font-black mb-3 text-[10px] text-slate-400 uppercase tracking-widest text-slate-900">Company Dashboards</h4>
                                        <div className="space-y-2 pl-2 pb-2 text-left text-slate-900">
                                            {companyDashboardPermissions.map(permDef => {
                                                const branchPermissions = form.watch(`permissions.${permDef.id}`);
                                                const areAllChecked = branches?.every(b => branchPermissions?.[b.id]);
                                                return (
                                                <Accordion key={permDef.id} type="single" collapsible className="w-full bg-slate-50/50 rounded-xl border border-slate-100 px-2 text-left text-slate-900">
                                                    <AccordionItem value={permDef.id} className="border-b-0 text-slate-900">
                                                        <AccordionTrigger className="py-3 hover:no-underline text-slate-900">
                                                            <div className="flex items-center space-x-3 w-full text-left text-slate-900">
                                                                <div role="checkbox" aria-checked={areAllChecked} data-state={areAllChecked ? 'checked' : 'unchecked'} className="peer h-4 w-4 shrink-0 rounded-sm border border-primary text-slate-900 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground flex items-center justify-center"
                                                                    onClick={(e) => { e.stopPropagation(); const checked = !areAllChecked; branches?.forEach(branch => { form.setValue(`permissions.${permDef.id}.${branch.id}`, !!checked); }); }}>
                                                                    {areAllChecked && <Check className="h-4 w-4 text-slate-900" />}
                                                                </div>
                                                                <FormLabel className="font-bold text-xs flex-1 text-left text-slate-700 cursor-pointer">{permDef.label}</FormLabel>
                                                            </div>
                                                        </AccordionTrigger>
                                                        <AccordionContent className="pl-8 space-y-3 pb-3 text-left text-slate-900">
                                                            {branches?.map(branch => (
                                                                <FormField key={branch.id} control={form.control} name={`permissions.${permDef.id}.${branch.id}`} render={({ field }) => (
                                                                        <FormItem className="flex flex-row items-center space-x-3 space-y-0 text-left text-slate-900">
                                                                            <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                            <FormLabel className="font-medium text-xs text-slate-600 cursor-pointer">{branch.name}</FormLabel>
                                                                        </FormItem>
                                                                    )}
                                                                />
                                                            ))}
                                                        </AccordionContent>
                                                    </AccordionItem>
                                                </Accordion>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </AccordionContent>
                            </AccordionItem>
                             <AccordionItem value="branches" className="border-b-0 text-slate-900">
                                <AccordionTrigger className="text-sm font-bold uppercase tracking-tight py-4 text-slate-900">Branch Permissions</AccordionTrigger>
                                <AccordionContent className="text-left text-slate-900">
                                    <div className="flex items-center space-x-3 px-4 py-3 bg-slate-50 border-b border-slate-100 rounded-t-xl text-left text-slate-900">
                                        <Checkbox
                                            id="select-all-branch-permissions"
                                            onCheckedChange={(checked) => {
                                                branches?.forEach(branch => {
                                                    branchPermissionDefinitions.forEach(perm => {
                                                        form.setValue(`permissions.branches.${branch.id}.${perm.id}`, !!checked);
                                                    });
                                                });
                                            }}
                                            checked={
                                                !!branches && !!branchPermissionsValues && branches.length > 0 &&
                                                branches.every(branch =>
                                                    branchPermissionDefinitions.every(perm =>
                                                        branchPermissionsValues[branch.id]?.[perm.id] === true
                                                    )
                                                )
                                            }
                                        />
                                        <label htmlFor="select-all-branch-permissions" className="text-[10px] font-black uppercase text-slate-500 cursor-pointer text-slate-900">
                                            Select All Permissions for All Branches
                                        </label>
                                    </div>
                                    <Accordion type="multiple" className="w-full text-left text-slate-900">
                                        {branches?.map(branch => (
                                            <AccordionItem value={branch.id} key={branch.id} className="border-slate-50 px-2 text-slate-900">
                                                <AccordionTrigger className="text-xs font-bold text-slate-700 py-3 text-slate-900">{branch.name}</AccordionTrigger>
                                                <AccordionContent className="text-left text-slate-900">
                                                    <div className="flex items-center space-x-3 pl-4 pb-3 border-b border-slate-50 mb-3 text-left text-slate-900">
                                                        <Checkbox
                                                            id={`select-all-perms-${branch.id}`}
                                                            onCheckedChange={(checked) => {
                                                                branchPermissionDefinitions.forEach(perm => {
                                                                    form.setValue(`permissions.branches.${branch.id}.${perm.id}`, !!checked);
                                                                });
                                                            }}
                                                            checked={
                                                                !!branchPermissionsValues?.[branch.id] &&
                                                                branchPermissionDefinitions.every(perm =>
                                                                    branchPermissionsValues[branch.id]?.[perm.id] === true
                                                                )
                                                            }
                                                        />
                                                        <label htmlFor={`select-all-perms-${branch.id}`} className="text-[10px] font-black uppercase text-slate-400 cursor-pointer text-slate-900">
                                                            Select All for this branch
                                                        </label>
                                                    </div>
                                                    <div className="space-y-3 pl-6 pb-2 pt-2 text-left text-slate-900">
                                                        {branchPermissionDefinitions.map(perm => (
                                                            <FormField
                                                                key={perm.id}
                                                                control={form.control}
                                                                name={`permissions.branches.${branch.id}.${perm.id}`}
                                                                render={({ field }) => (
                                                                    <FormItem className="flex flex-row items-center space-x-3 space-y-0 text-left text-slate-900">
                                                                        <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                        <FormLabel className="font-medium text-xs text-slate-600 cursor-pointer">{perm.label}</FormLabel>
                                                                        <FormMessage />
                                                                    </FormItem>
                                                                )}
                                                            />
                                                        ))}
                                                    </div>
                                                </AccordionContent>
                                            </AccordionItem>
                                        ))}
                                    </Accordion>
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    </div>

                    <Button type="submit" disabled={isSubmitting} className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 font-black uppercase text-xs tracking-widest border-none shadow-lg shadow-primary/20 text-slate-900">
                      {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Create Role
                    </Button>
                  </form>
                </Form>
              </CardContent>
            </Card>
          </div>

          <div className="md:col-span-2 text-left">
            <Card className="text-slate-900 border-none shadow-md rounded-[2rem] overflow-hidden bg-white">
              <CardHeader className="bg-slate-50/50 border-b pb-6">
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-6 text-left text-slate-900">
                    <div className="text-left">
                        <CardTitle className="text-xl font-black uppercase tracking-tight text-slate-800">Existing Roles</CardTitle>
                        <CardDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest">A list of all roles in your system.</CardDescription>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-3 text-slate-900">
                        {/* Search Input */}
                        <div className="relative w-full sm:w-64 text-slate-900">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input 
                                placeholder="Search roles..." 
                                value={roleSearchTerm}
                                onChange={(e) => setRoleSearchTerm(e.target.value)}
                                className="pl-9 h-10 rounded-xl bg-white border-slate-200 shadow-sm text-slate-900"
                            />
                        </div>

                        {/* Sort Logic */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="h-10 rounded-xl bg-white border-slate-200 text-slate-600 font-bold px-3 gap-2 shadow-sm">
                                    <ArrowUpDown className="w-4 h-4 text-slate-400" />
                                    <span className="hidden sm:inline">Sort</span>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56 rounded-xl border-slate-100 shadow-xl bg-white p-1 text-slate-900">
                                <DropdownMenuLabel className="text-[10px] font-black uppercase text-slate-400 px-3 py-2 tracking-widest text-left">SORT BY</DropdownMenuLabel>
                                <DropdownMenuItem className="cursor-pointer font-bold text-xs uppercase py-3 gap-2" onClick={() => { setRoleSortKey('name'); setRoleSortOrder(prev => prev === 'asc' ? 'desc' : 'asc'); }}>
                                    <Tag size={14} className="text-slate-400" /> 
                                    Role Name
                                    {roleSortKey === 'name' && (roleSortOrder === 'asc' ? <ArrowUp size={12} className="ml-auto text-blue-500" /> : <ArrowDown size={12} className="ml-auto text-blue-500" />)}
                                </DropdownMenuItem>
                                <DropdownMenuItem className="cursor-pointer font-bold text-xs uppercase py-3 gap-2" onClick={() => { setRoleSortKey('users'); setRoleSortOrder(prev => prev === 'asc' ? 'desc' : 'asc'); }}>
                                    <Users size={14} className="text-slate-400" /> 
                                    Member Count
                                    {roleSortKey === 'users' && (roleSortOrder === 'asc' ? <ArrowUp size={12} className="ml-auto text-blue-500" /> : <ArrowDown size={12} className="ml-auto text-blue-500" />)}
                                </DropdownMenuItem>
                                <DropdownMenuItem className="cursor-pointer font-bold text-xs uppercase py-3 gap-2" onClick={() => { setRoleSortKey('permissions'); setRoleSortOrder(prev => prev === 'asc' ? 'desc' : 'asc'); }}>
                                    <ShieldAlert size={14} className="text-slate-400" /> 
                                    Permission Power
                                    {roleSortKey === 'permissions' && (roleSortOrder === 'asc' ? <ArrowUp size={12} className="ml-auto text-blue-500" /> : <ArrowDown size={12} className="ml-auto text-blue-500" />)}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        {/* Branch Filter */}
                        <Select value={branchFilter} onValueChange={setBranchFilter} disabled={isLoading}>
                            <SelectTrigger className="w-full sm:w-[200px] h-10 rounded-xl bg-white border-slate-200 text-slate-600 font-bold text-xs shadow-sm">
                                <div className="flex items-center gap-2">
                                    <Building className="h-4 w-4 text-slate-400" />
                                    <SelectValue placeholder="Branch Filter" />
                                </div>
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border-none shadow-xl text-slate-900">
                                <SelectItem value="all" className="text-slate-900">All Branches</SelectItem>
                                {branches?.map(branch => (
                                    <SelectItem key={branch.id} value={branch.id} className="text-slate-900">{branch.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
              </CardHeader>
              <CardContent className="p-0 text-left text-slate-900">
                <Table className="text-left text-slate-900">
                  <TableHeader>
                    <TableRow className="bg-slate-50/50 hover:bg-slate-50/50 text-[11px] font-black text-slate-400 uppercase tracking-widest border-b text-left text-slate-900">
                      <TableHead className="py-6 pl-10 text-slate-900">ROLE IDENTITY</TableHead>
                      <TableHead className="py-6 text-center text-slate-900">USERS</TableHead>
                      <TableHead className="py-6 text-left text-slate-900">BRANCH SCOPE</TableHead>
                      <TableHead className="py-6 text-left text-slate-900">PERMISSIONS</TableHead>
                      <TableHead className="py-6 pr-10 text-right text-slate-900">ACTIONS</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-left text-slate-900">
                    {isLoading && (
                      <TableRow><TableCell colSpan={5} className="h-80 text-center text-slate-900"><div className="flex flex-col items-center gap-3"><Loader2 className="h-10 w-10 animate-spin text-primary" /><p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Loading roles...</p></div></TableCell></TableRow>
                    )}
                    {!isLoading && sortedAndFilteredRoles.length === 0 && (
                      <TableRow><TableCell colSpan={5} className="h-60 text-center text-slate-400 font-bold uppercase tracking-widest opacity-30 text-slate-900">No roles match your search</TableCell></TableRow>
                    )}
                    {sortedAndFilteredRoles.map((role, idx) => {
                      const roleUsers = users?.filter(u => u.roleId === role.id) || [];
                       let permissions = { branches: {}, global: [], telesales_staff: {}, trainer_staff: {} };
                        try {
                            const parsed = JSON.parse(role.permissions);
                            permissions.branches = parsed.branches || {};
                            permissions.telesales_staff = parsed.telesales_staff || {};
                            permissions.trainer_staff = parsed.trainer_staff || {};
                            permissions.global = Object.keys(parsed).filter(k => k !== 'branches' && k !== 'telesales_staff' && k !== 'trainer_staff' && k !== 'redirect_path' && k !== 'custom_redirect_path' && parsed[k] === true);
                        } catch (e) {}
                      const assignedBranchIds = new Set(roleUsers.map(u => u.branchId).filter(Boolean));

                      return (
                        <TableRow key={role.id} className="hover:bg-slate-50/30 transition-colors border-b border-slate-50 last:border-none text-slate-900 text-left">
                          <TableCell className="py-5 pl-10 text-left text-slate-900">
                            <div className="flex items-center gap-4 text-left text-slate-900">
                              <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0 shadow-inner text-slate-900"><ShieldCheck size={20} /></div>
                              <div className="flex flex-col text-left text-slate-900">
                                <span className="font-black text-slate-900 uppercase tracking-tight text-sm text-left">{role.name}</span>
                                <span className="text-[10px] text-slate-400 font-mono text-left">ID: {role.id.substring(0,8)}...</span>
                              </div>
                            </div>
                          </TableCell>
                           <TableCell className="py-5 text-center text-slate-900">
                             <Badge variant="secondary" className="bg-slate-100 text-slate-900 border-none font-black text-xs px-3 h-7 rounded-lg">{roleUsers.length}</Badge>
                           </TableCell>
                            <TableCell className="py-5 text-left text-slate-900">
                                <div className="flex flex-wrap gap-1.5 max-w-[200px] text-left text-slate-900">
                                {Array.from(assignedBranchIds).map(bId => (
                                    <Badge key={bId as string} variant="outline" className="text-[9px] font-black uppercase bg-white border-slate-200 text-slate-500 h-5 px-1.5">{branchesMap.get(bId as string) || 'Unknown'}</Badge>
                                ))}
                                {assignedBranchIds.size === 0 && <span className="text-[10px] text-slate-300 italic font-bold uppercase">Public</span>}
                                </div>
                            </TableCell>
                           <TableCell className="py-5 text-left text-slate-900">
                                <div className="flex flex-wrap gap-1.5 max-w-[300px] text-left text-slate-900">
                                    {permissions.global.slice(0, 3).map(perm => (
                                         <Badge key={perm} variant="outline" className="text-[9px] font-bold text-slate-400 border-slate-100 h-5 px-1.5 truncate uppercase tracking-tighter">{perm.replace(/_/g, ' ')}</Badge>
                                    ))}
                                    {permissions.global.length > 3 && <span className="text-[9px] font-black text-slate-300 ml-1">+{permissions.global.length - 3}</span>}
                                    
                                    {Object.keys(permissions.branches).length > 0 && (
                                        <Badge variant="outline" className="text-[9px] font-black bg-blue-50 text-blue-600 border-blue-100 h-5 px-1.5 uppercase tracking-tighter">{Object.keys(permissions.branches).length} BRANCHES</Badge>
                                    )}
                                </div>
                           </TableCell>
                          <TableCell className="py-5 pr-10 text-right text-slate-900">
                             <div className="flex items-center justify-end gap-1.5 text-slate-900">
                              <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl hover:bg-blue-50 text-blue-600" onClick={() => handleEditClick(role)} disabled={isProcessingAction}><Edit size={18} /></Button>
                              <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl hover:bg-slate-100 text-slate-400" onClick={() => handleCloneRole(role)} disabled={isProcessingAction}>{isProcessingAction ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy size={18} />}</Button>
                              {role.name.toLowerCase() !== 'superadmin' && (
                                <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl hover:bg-rose-50 text-rose-500" onClick={() => { setDeletingRole(role); setIsDeleteAlertOpen(true); }} disabled={isProcessingAction}><Trash2 size={18} /></Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <EditRoleDialog
        role={editingRole}
        roles={roles || []}
        branches={branches || []}
        telesalesStaffList={telesalesStaffList}
        trainerStaffList={trainerStaffList}
        isOpen={isEditRoleOpen}
        onOpenChange={setIsEditRoleOpen}
      />
      
      <AlertDialog
        open={isDeleteAlertOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDeletingRole(null);
          }
          setIsDeleteAlertOpen(isOpen);
        }}
      >
        <AlertDialogContent className="rounded-[2rem] p-10 border-none shadow-2xl bg-white text-slate-900 text-left">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-2xl font-black uppercase tracking-tight text-slate-900 text-left">Confirm Deletion</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-500 font-medium text-base text-left">
              This action cannot be undone. This will permanently delete the
              role <span className="font-black text-slate-900">"{deletingRole?.name}"</span> from the system.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-8 gap-3 text-left">
            <AlertDialogCancel className="rounded-xl font-bold uppercase text-[10px] tracking-widest text-slate-900">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteRole}
              className="bg-rose-500 hover:bg-rose-600 text-white rounded-xl font-black uppercase text-[10px] tracking-widest px-8 border-none shadow-lg shadow-rose-200"
            >
              {isProcessingAction ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 size={14} className="mr-2" />}
              Delete Role
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
