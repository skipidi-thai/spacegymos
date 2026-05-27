'use client';

import { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFirestore, useUser } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Check, Search, X, FileText } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Branch, Role, GHLUser } from '@/lib/types';


const globalPermissionCategories = [
  {
    label: 'Management',
    permissions: [
      { id: 'manage_users', label: 'Manage Users' },
      { id: 'manage_roles', label: 'Manage Roles' },
      { id: 'manage_branches', label: 'Manage Branches' },
      { id: 'view_mpb', label: 'View MPB' },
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
      { id: 'view_invoice_deep_dive', label: 'View Invoice Deep Dive' },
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

interface EditRoleDialogProps {
  role: Role | null;
  roles: Role[];
  branches: Branch[];
  telesalesStaffList: GHLUser[];
  trainerStaffList: GHLUser[];
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

export function EditRoleDialog({ role, roles, branches, telesalesStaffList, trainerStaffList, isOpen, onOpenChange }: EditRoleDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();
  const { user } = useUser();

  const [staffSearchTerm, setStaffSearchTerm] = useState('');
  const [trainerSearchTerm, setTrainerSearchTerm] = useState('');

  const form = useForm<RoleFormData>({
    resolver: zodResolver(roleSchema),
  });

  const branchPermissionsValues = form.watch('permissions.branches');
  const watchRedirectType = form.watch('permissions.redirect_type');

  useEffect(() => {
    if (role && isOpen) {
      let parsedPermissions: any = {};
      try {
        parsedPermissions = JSON.parse(role.permissions);
      } catch (e) {
        console.error("Failed to parse permissions", e);
      }
      
      const path = parsedPermissions.redirect_path || 'default';
      
      // Determine type and parts
      let type: 'global' | 'branch' | 'custom' = 'global';
      let branchId = '';
      let pageBase = '';
      let customPath = '';

      if (path.includes('?branchId=')) {
          type = 'branch';
          const parts = path.split('?branchId=');
          pageBase = parts[0];
          branchId = parts[1];
      } else if (GLOBAL_PAGE_OPTIONS.some(opt => opt.value === path)) {
          type = 'global';
      } else {
          type = 'custom';
          customPath = path;
      }

      form.reset({
        name: role.name,
        permissions: {
            ...parsedPermissions,
            redirect_type: type,
            redirect_path: type === 'global' ? path : 'default',
            selected_branch_id: branchId,
            selected_branch_page: pageBase,
            custom_redirect_path: customPath
        },
      });
    }
  }, [role, isOpen, form]);

  const filteredTelesalesStaffList = useMemo(() => {
    if (!staffSearchTerm.trim()) return telesalesStaffList;
    return telesalesStaffList.filter(s => s.name.toLowerCase().includes(staffSearchTerm.toLowerCase()));
  }, [telesalesStaffList, staffSearchTerm]);

  const filteredTrainerStaffList = useMemo(() => {
    if (!trainerSearchTerm.trim()) return trainerStaffList;
    return trainerStaffList.filter(s => s.name.toLowerCase().includes(trainerSearchTerm.toLowerCase()));
  }, [trainerStaffList, trainerSearchTerm]);

  async function onSubmit(values: RoleFormData) {
    if (!firestore || !role) return;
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

      const { redirect_type, custom_redirect_path, selected_branch_id, selected_branch_page, ...otherPerms } = perms;

      const roleRef = doc(firestore, 'roles', role.id);
      await updateDoc(roleRef, {
        name: values.name,
        permissions: JSON.stringify({
            ...otherPerms,
            redirect_path: finalRedirectPath
        }),
      });
      toast({
        title: 'Role Updated',
        description: `The role "${values.name}" has been successfully updated.`,
      });
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: `Failed to update role: ${error.message}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  }
  
  const isSuperAdminRole = role?.name.toLowerCase() === 'superadmin';

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg text-slate-900">
        <DialogHeader>
          <DialogTitle>Edit Role</DialogTitle>
          <DialogDescription>
            Modify the details for {role?.name}.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Role Name</FormLabel>
                  <FormControl>
                    <Input {...field} disabled={isSuperAdminRole} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="p-4 bg-muted/30 rounded-2xl border space-y-4">
                <h4 className="text-xs font-black uppercase tracking-widest text-primary">Redirection Settings</h4>
                
                <FormField
                    control={form.control}
                    name="permissions.redirect_type"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel className="text-xs">Type</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || 'global'} disabled={isSuperAdminRole}>
                                <FormControl>
                                    <SelectTrigger className="bg-white">
                                        <SelectValue placeholder="Select type..." />
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    <SelectItem value="global">Global Pages</SelectItem>
                                    <SelectItem value="branch">Branch Specific Pages</SelectItem>
                                    <SelectItem value="custom">Custom Path</SelectItem>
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
                            <FormItem className="animate-in fade-in slide-in-from-top-1">
                                <FormLabel className="text-xs">First Page (Global)</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value || 'default'} disabled={isSuperAdminRole}>
                                    <FormControl>
                                        <SelectTrigger className="bg-white">
                                            <SelectValue placeholder="Select a page..." />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {GLOBAL_PAGE_OPTIONS.map(opt => (
                                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </FormItem>
                        )}
                    />
                )}

                {watchRedirectType === 'branch' && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-top-1">
                        <FormField
                            control={form.control}
                            name="permissions.selected_branch_id"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">Target Branch</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value} disabled={isSuperAdminRole}>
                                        <FormControl>
                                            <SelectTrigger className="bg-white">
                                                <SelectValue placeholder="Select branch..." />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {branches?.map(b => (
                                                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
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
                                <FormItem>
                                    <FormLabel className="text-xs">Branch Menu Item</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value} disabled={isSuperAdminRole}>
                                        <FormControl>
                                            <SelectTrigger className="bg-white">
                                                <SelectValue placeholder="Select page..." />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {BRANCH_PAGE_OPTIONS.map(opt => (
                                                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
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
                            <FormItem className="animate-in fade-in slide-in-from-top-1">
                                <FormLabel className="text-xs">Custom Path</FormLabel>
                                <FormControl>
                                    <Input placeholder="/your-custom-path" {...field} className="bg-white h-9 text-xs" disabled={isSuperAdminRole} />
                                </FormControl>
                                <FormDescription className="text-[10px]">Must start with /</FormDescription>
                            </FormItem>
                        )}
                    />
                )}
            </div>
            
            <div className="space-y-2">
                <FormLabel>Permissions</FormLabel>
                <div className="max-h-[400px] overflow-y-auto pr-2 text-slate-900">
                    <Accordion type="multiple" className="w-full border rounded-md px-2 text-slate-900" defaultValue={['global', 'branches']}>
                        <AccordionItem value="global">
                            <AccordionTrigger>Global Permissions</AccordionTrigger>
                            <AccordionContent>
                                {globalPermissionCategories.map(category => (
                                    <div key={category.label} className="pt-2 text-slate-900">
                                        <h4 className="font-semibold mb-3 text-sm text-muted-foreground">{category.label}</h4>
                                        <div className="space-y-3 pl-4 pb-2 text-slate-900">
                                            {category.permissions.map(perm => (
                                                <div key={perm.id} className="space-y-3 text-slate-900">
                                                    <FormField
                                                        control={form.control}
                                                        name={`permissions.${perm.id}`}
                                                        render={({ field }) => (
                                                            <FormItem className="flex flex-row items-center space-x-3 space-y-0 text-slate-900">
                                                                <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} disabled={isSuperAdminRole} /></FormControl>
                                                                <FormLabel className="font-normal text-sm">{perm.label}</FormLabel>
                                                            </FormItem>
                                                        )}
                                                    />
                                                    {perm.id === 'view_telesales_staff_list' && form.watch('permissions.view_telesales_staff_list') && (
                                                        <div className="pl-8 pt-4 pb-4 space-y-4 border-l-2 border-primary/20 ml-2 animate-in fade-in slide-in-from-left-2 text-slate-900">
                                                            <p className="text-[10px] font-black text-primary uppercase tracking-widest text-slate-900">Select Staff to Display</p>
                                                            
                                                            <div className="relative text-slate-900">
                                                                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground text-slate-900" />
                                                                <Input 
                                                                    placeholder="ค้นหาพนักงาน..." 
                                                                    className="h-8 pl-8 text-xs bg-muted/30 text-slate-900"
                                                                    value={staffSearchTerm}
                                                                    onChange={(e) => setStaffSearchTerm(e.target.value)}
                                                                    disabled={isSuperAdminRole}
                                                                />
                                                            </div>

                                                            <div className="flex items-center gap-2 text-slate-900">
                                                                <Button 
                                                                    type="button" 
                                                                    variant="outline" 
                                                                    size="sm" 
                                                                    className="h-6 text-[10px] uppercase font-bold px-2 rounded-full text-slate-900"
                                                                    disabled={isSuperAdminRole}
                                                                    onClick={() => {
                                                                        filteredTelesalesStaffList.forEach(s => {
                                                                            form.setValue(`permissions.telesales_staff.${s.id}`, true);
                                                                        });
                                                                    }}
                                                                >
                                                                    Select All
                                                                </Button>
                                                                <Button 
                                                                    type="button" 
                                                                    variant="outline" 
                                                                    size="sm" 
                                                                    className="h-6 text-[10px] uppercase font-bold text-rose-500 border-rose-200 hover:bg-rose-50 px-2 rounded-full"
                                                                    disabled={isSuperAdminRole}
                                                                    onClick={() => {
                                                                        filteredTelesalesStaffList.forEach(s => {
                                                                            form.setValue(`permissions.telesales_staff.${s.id}`, false);
                                                                        });
                                                                    }}
                                                                >
                                                                    Clear All
                                                                </Button>
                                                            </div>

                                                            <div className="space-y-2 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar text-slate-900">
                                                                {filteredTelesalesStaffList.map(staff => (
                                                                    <FormField
                                                                        key={staff.id}
                                                                        control={form.control}
                                                                        name={`permissions.telesales_staff.${staff.id}`}
                                                                        render={({ field }) => (
                                                                            <FormItem className="flex flex-row items-center space-x-3 space-y-0 p-1 rounded-md hover:bg-muted/50 transition-colors text-slate-900">
                                                                                <FormControl><Checkbox disabled={isSuperAdminRole} checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                                <FormLabel className="font-medium text-xs cursor-pointer flex-1 text-slate-900">{staff.name}</FormLabel>
                                                                                <FormMessage />
                                                                            </FormItem>
                                                                        )}
                                                                    />
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                    {perm.id === 'view_trainer_staff_list' && form.watch('permissions.view_trainer_staff_list') && (
                                                        <div className="pl-8 pt-4 pb-4 space-y-4 border-l-2 border-primary/20 ml-2 animate-in fade-in slide-in-from-left-2 text-slate-900">
                                                            <p className="text-[10px] font-black text-primary uppercase tracking-widest text-slate-900">Select Trainers to Display</p>
                                                            
                                                            <div className="relative text-slate-900">
                                                                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground text-slate-900" />
                                                                <Input 
                                                                    placeholder="ค้นหาเทรนเนอร์..." 
                                                                    className="h-8 pl-8 text-xs bg-muted/30 text-slate-900"
                                                                    value={trainerSearchTerm}
                                                                    onChange={(e) => setTrainerSearchTerm(e.target.value)}
                                                                    disabled={isSuperAdminRole}
                                                                />
                                                            </div>

                                                            <div className="flex items-center gap-2 text-slate-900">
                                                                <Button 
                                                                    type="button" 
                                                                    variant="outline" 
                                                                    size="sm" 
                                                                    className="h-6 text-[10px] uppercase font-bold px-2 rounded-full text-slate-900"
                                                                    disabled={isSuperAdminRole}
                                                                    onClick={() => {
                                                                        filteredTrainerStaffList.forEach(s => {
                                                                            form.setValue(`permissions.trainer_staff.${s.id}`, true);
                                                                        });
                                                                    }}
                                                                >
                                                                    Select All
                                                                </Button>
                                                                <Button 
                                                                    type="button" 
                                                                    variant="outline" 
                                                                    size="sm" 
                                                                    className="h-6 text-[10px] uppercase font-bold text-rose-500 border-rose-200 hover:bg-rose-50 px-2 rounded-full"
                                                                    disabled={isSuperAdminRole}
                                                                    onClick={() => {
                                                                        filteredTrainerStaffList.forEach(s => {
                                                                            form.setValue(`permissions.trainer_staff.${s.id}`, false);
                                                                        });
                                                                    }}
                                                                >
                                                                    Clear All
                                                                </Button>
                                                            </div>

                                                            <div className="space-y-2 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar text-slate-900">
                                                                {filteredTrainerStaffList.map(staff => (
                                                                    <FormField
                                                                        key={staff.id}
                                                                        control={form.control}
                                                                        name={`permissions.trainer_staff.${staff.id}`}
                                                                        render={({ field }) => (
                                                                            <FormItem className="flex flex-row items-center space-x-3 space-y-0 p-1 rounded-md hover:bg-muted/50 transition-colors text-slate-900">
                                                                                <FormControl><Checkbox disabled={isSuperAdminRole} checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                                <FormLabel className="font-medium text-xs cursor-pointer flex-1 text-slate-900">{staff.name}</FormLabel>
                                                                                <FormMessage />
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
                                <div className="pt-2 text-slate-900">
                                    <h4 className="font-semibold mb-3 text-sm text-muted-foreground">Company Dashboards</h4>
                                    <div className="space-y-2 pl-4 pb-2 text-slate-900">
                                        {companyDashboardPermissions.map(permDef => {
                                            const branchPermissions = form.watch(`permissions.${permDef.id}`);
                                            const areAllChecked = branches?.every(b => (branchPermissions as any)?.[b.id]);
                                            return (
                                            <Accordion key={permDef.id} type="single" collapsible className="w-full bg-muted/50 rounded-md border px-2 text-slate-900">
                                                <AccordionItem value={permDef.id} className="border-b-0 text-slate-900">
                                                    <AccordionTrigger className="py-2 hover:no-underline text-slate-900">
                                                        <div className="flex items-center space-x-3 w-full text-slate-900">
                                                            <div
                                                                role="checkbox"
                                                                aria-checked={areAllChecked}
                                                                data-state={areAllChecked ? 'checked' : 'unchecked'}
                                                                className="peer h-4 w-4 shrink-0 rounded-sm border border-primary ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground flex items-center justify-center text-slate-900"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    if (isSuperAdminRole) return;
                                                                    const checked = !areAllChecked;
                                                                    branches?.forEach(branch => {
                                                                        form.setValue(`permissions.${permDef.id}.${branch.id}`, !!checked);
                                                                    });
                                                                }}
                                                            >
                                                                {areAllChecked && (
                                                                    <Check className="h-4 w-4 text-slate-900" />
                                                                )}
                                                            </div>
                                                            <FormLabel className="font-normal text-sm flex-1 text-left text-slate-900">{permDef.label}</FormLabel>
                                                        </div>
                                                    </AccordionTrigger>
                                                    <AccordionContent className="pl-8 space-y-2 pb-3 text-slate-900">
                                                        {branches?.map(branch => (
                                                            <FormField
                                                                key={branch.id}
                                                                control={form.control}
                                                                name={`permissions.${permDef.id}.${branch.id}`}
                                                                render={({ field }) => (
                                                                    <FormItem className="flex flex-row items-center space-x-3 space-y-0 text-slate-900">
                                                                        <FormControl><Checkbox checked={!!field.value} onCheckedChange={field.onChange} disabled={isSuperAdminRole} /></FormControl>
                                                                        <FormLabel className="font-normal text-sm text-slate-900">{branch.name}</FormLabel>
                                                                        <FormMessage />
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
                            <AccordionTrigger>Branch Permissions</AccordionTrigger>
                            <AccordionContent>
                                <div className="flex items-center space-x-3 px-4 py-2 border-b text-slate-900">
                                        <Checkbox
                                            id="edit-select-all-branch-permissions"
                                            disabled={isSuperAdminRole}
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
                                                        (branchPermissionsValues as any)[branch.id]?.[perm.id] === true
                                                    )
                                                )
                                            }
                                        />
                                        <label htmlFor="edit-select-all-branch-permissions" className="text-sm font-medium leading-none text-slate-900">
                                            Select All Permissions for All Branches
                                        </label>
                                </div>
                                <Accordion type="multiple" className="w-full text-slate-900">
                                    {branches?.map(branch => (
                                        <AccordionItem value={branch.id} key={branch.id} className="text-slate-900">
                                            <AccordionTrigger className="text-sm text-slate-900">{branch.name}</AccordionTrigger>
                                            <AccordionContent className="text-slate-900">
                                                <div className="flex items-center space-x-3 pl-6 pb-2 border-b mb-2 text-slate-900">
                                                    <Checkbox
                                                        id={`edit-select-all-perms-${branch.id}`}
                                                        disabled={isSuperAdminRole}
                                                        onCheckedChange={(checked) => {
                                                            form.setValue(`permissions.branches.${branch.id}`, branchPermissionDefinitions.reduce((acc, perm) => {
                                                                acc[perm.id] = !!checked;
                                                                return acc;
                                                            }, {} as any));
                                                        }}
                                                        checked={
                                                            !!(branchPermissionsValues as any)?.[branch.id] &&
                                                            branchPermissionDefinitions.every(perm =>
                                                                (branchPermissionsValues as any)[branch.id]?.[perm.id] === true
                                                            )
                                                        }
                                                    />
                                                    <label htmlFor={`edit-select-all-perms-${branch.id}`} className="text-sm font-medium leading-none text-slate-900">
                                                        Select All for this branch
                                                    </label>
                                                </div>
                                                <div className="space-y-3 pl-6 pb-2 pt-2 text-slate-900">
                                                    {branchPermissionDefinitions.map(perm => (
                                                        <FormField
                                                            key={perm.id}
                                                            control={form.control}
                                                            name={`permissions.branches.${branch.id}.${perm.id}`}
                                                            render={({ field }) => (
                                                                <FormItem className="flex flex-row items-center space-x-3 space-y-0 text-slate-900">
                                                                    <FormControl><Checkbox disabled={isSuperAdminRole} checked={!!field.value} onCheckedChange={field.onChange} /></FormControl>
                                                                    <FormLabel className="font-normal text-sm text-slate-900">{perm.label}</FormLabel>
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
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting || !role || isSuperAdminRole}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
