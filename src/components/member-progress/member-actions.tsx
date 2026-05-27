'use client';

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
    User,
    UserCog,
    PlusCircle,
    StickyNote,
    ClipboardList,
    Plus,
    Target,
    Loader2,
    Save,
    ChevronUp,
    Calendar,
    Check,
    Activity,
    Trash2,
    X,
    ArrowLeft,
    Link2,
    Edit3,
    DollarSign,
    Trophy,
    Search,
    RefreshCw,
    Unlink,
    Watch,
    Utensils,
    Maximize2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { useUser as useUserHook, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, setDoc, serverTimestamp, getDocs, collection, getDoc, writeBatch, arrayUnion, arrayRemove } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { cn, sleep } from '@/lib/utils';
import type { Branch, GHLUser, GHLCalendar, GHLContact, GhlOpportunity, CustomerProgress, SocialChatSummary } from '@/lib/types';
import dynamic from 'next/dynamic';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// --- Shared Dialogs ---
import { CreateInvoiceDialog } from '@/components/invoices/create-invoice-dialog';
import { EditContactDialog } from '@/components/contacts/edit-contact-dialog';
import { EditOpportunityDialog } from '@/components/opportunities/edit-opportunity-dialog';
import { TaskManagementDialog } from '@/components/shared/task-management-dialog';
import { ManageAppointmentDialog } from '@/components/shared/manage-appointment-dialog';
import { NoteManagementDialog } from '@/components/shared/note-management-dialog';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400 text-center">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

// --- Constants ---
const coursePricesRaw = {
  'None': 0,
  'Flexi': 18000,
  'Silver': 30000,
  'Gold': 60000,
  'Platinum': 124800
};

const formatCurrencyDetailed = (amount: number) => {
    return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 2 }).format(amount);
};

// --- Helper Components ---
const SelectField = ({ label, value, options, onChange, className }: any) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (event: any) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className={cn("flex flex-col relative text-left", className)} ref={dropdownRef}>
      <span className="text-[12px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 px-2 text-left">{label}</span>
      <div 
        className={`flex justify-between items-center cursor-pointer group px-2 py-1.5 rounded-lg transition-all ${isOpen ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex items-baseline gap-2 text-left overflow-hidden">
          <span className="text-[15px] font-medium text-slate-700 truncate">{value}</span>
        </div>
        <ChevronUp className={`w-4 h-4 text-slate-400 group-hover:text-blue-50 transition-all duration-300 flex-shrink-0 ${isOpen ? 'rotate-180 text-blue-500' : ''}`} />
      </div>
      {isOpen && (
        <div className="absolute top-[100%] left-0 min-w-full w-max mt-2 bg-white border border-slate-100 shadow-[0_10px_25px_rgba(0,0,0,0.05)] z-[100] py-1.5 rounded-xl max-h-60 overflow-y-auto custom-scrollbar text-left text-slate-900">
          {options.map((option: string) => (
            <div key={option} className={`px-3.5 py-2.5 text-[14px] flex justify-between items-center cursor-pointer transition-colors mx-1.5 rounded-lg ${value === option ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-50 text-slate-600'}`}
              onClick={() => { onChange(option); setIsOpen(false); }}>
              <span className="whitespace-nowrap">{option}</span>
              {value === option && <Check className="w-[16px] h-[16px] text-blue-600 ml-2 shrink-0" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const DateField = ({ label, value, onChange, align = 'left', className }: any) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (event: any) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const formatDisplay = (d: any) => {
    if (!d) return '-';
    const date = new Date(d);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <div className={cn("flex flex-col relative text-left text-slate-900", className)} ref={dropdownRef}>
      <span className="text-[12px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 px-2 text-left">{label}</span>
      <div className={`flex items-center gap-2.5 cursor-pointer group px-2 py-1.5 rounded-lg transition-all ${isOpen ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`} onClick={() => setIsOpen(!isOpen)}>
        <Calendar className={`w-[16px] h-[16px] transition-colors ${isOpen ? 'text-blue-500' : 'text-slate-400 group-hover:text-blue-500'}`} />
        <span className="text-[15px] font-medium text-slate-700">{value ? formatDisplay(value) : '-'}</span>
      </div>
      {isOpen && (
        <div className={`absolute top-[100%] mt-2 bg-white border border-slate-100 shadow-[0_10px_30px_rgba(0,0,0,0.08)] z-50 rounded-xl p-4 ${align === 'right' ? 'right-0' : 'left-0'}`}>
          <Input type="date" value={value ? new Date(value).toISOString().split('T')[0] : ''} onChange={(e) => { onChange(new Date(e.target.value)); setIsOpen(false); }} className="h-10 rounded-lg text-slate-900" />
        </div>
      )}
    </div>
  );
};

const InputField = ({ label, value, onChange, placeholder = "0", className }: any) => (
  <div className={cn("flex flex-col group px-2 py-1.5 rounded-lg transition-colors hover:bg-slate-50 focus-within:bg-blue-50/30 text-left text-slate-900", className)}>
    <span className="text-[12px] font-semibold text-slate-400 uppercase tracking-wider mb-1 text-left">{label}</span>
    <input type="number" value={value} onChange={(e) => onChange(e.target.value)} className="text-[15px] font-medium text-slate-700 bg-transparent border-b border-dashed border-slate-300 focus:border-solid focus:border-blue-500 outline-none transition-all w-full pb-0.5 placeholder:text-slate-300 text-slate-900" placeholder={placeholder} />
  </div>
);

const TextAreaField = ({ label, value, onChange }: any) => (
  <div className="flex flex-col bg-slate-50/50 border border-slate-200 p-4 rounded-xl transition-all focus-within:bg-blue-50/30 focus-within:border-blue-300 focus-within:shadow-sm text-left text-slate-900">
    <span className="text-[13px] font-semibold text-blue-800 mb-2 text-left">{label}</span>
    <textarea value={value} onChange={(e) => onChange(e.target.value)} className="text-[14px] text-slate-700 font-medium leading-relaxed m-0 bg-transparent border-none outline-none resize-none w-full p-0 focus:ring-0 custom-scrollbar text-slate-900" placeholder={`ระบุ ${label}...`} rows={2} />
  </div>
);

const ProgressInputRow = ({ monthName, value, onChange }: any) => (
  <div className="flex items-center hover:bg-slate-50 p-2.5 rounded-xl -mx-2.5 transition-colors group text-left text-slate-900">
    <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-[12px] font-bold text-slate-500 mr-3 group-hover:bg-blue-100 group-hover:text-blue-600 transition-colors text-slate-900 text-center">{monthName.replace('Month', '')}</div>
    <div className="flex-1 flex items-end text-slate-900 text-left">
      <span className="w-16 text-[14px] font-medium text-slate-500 pb-1.5 hidden sm:block">Month</span>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 bg-transparent border-b border-slate-200 focus:border-blue-500 outline-none text-[15px] font-medium text-slate-800 pb-1.5 px-2 transition-colors placeholder:text-slate-300 text-slate-900" placeholder="..." />
    </div>
  </div>
);

const AccordionSection = ({ title, icon: Icon, isOpen, onToggle, children, zIndex = 1 }: any) => (
  <div className="w-full bg-white rounded-2xl border border-slate-100 shadow-sm mb-5 relative text-left text-slate-900" style={{ zIndex }}>
    <div className={`px-5 py-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition-colors ${isOpen ? 'rounded-t-2xl' : 'rounded-2xl'}`} onClick={onToggle}>
      <div className="flex items-center gap-3 text-left">
        <div className={`p-2 rounded-lg ${isOpen ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-500'}`}><Icon className="w-4 h-4" /></div>
        <h2 className="text-[16px] font-bold text-slate-800 uppercase tracking-tight text-left">{title}</h2>
      </div>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${isOpen ? 'bg-slate-100' : ''}`}><ChevronUp className={`w-5 h-5 text-slate-400 transition-transform duration-300 ${isOpen ? '' : 'rotate-180'}`} /></div>
    </div>
    {isOpen && <div className="p-5 pt-0 border-t border-slate-50/50 mt-1 animate-in fade-in duration-300 text-left">{children}</div>}
  </div>
);

// --- Main Actions Component ---
interface MemberActionsProps {
    memberId: string;
    branchId: string | null;
    contactId: string | undefined;
    contactName: string;
    branch: Branch | null | undefined;
    ghlUsers: GHLUser[];
    ghlCalendars: GHLCalendar[];
    ghlContacts: GHLContact[];
    progressData: CustomerProgress | null;
    onRefresh: () => void;
}

export function MemberActions({
    memberId,
    branchId,
    contactId,
    contactName,
    branch,
    ghlUsers,
    ghlCalendars,
    ghlContacts,
    progressData,
    onRefresh
}: MemberActionsProps) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user } = useUserHook();

    // Dialog Visibility States
    const [isMemberDetailsOpen, setIsMemberDetailsOpen] = useState(false);
    const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState(false);
    const [isEditContactOpen, setIsEditContactOpen] = useState(false);
    const [isNotesPopupOpen, setIsNotesPopupOpen] = useState(false);
    const [isTasksPopupOpen, setIsTasksPopupOpen] = useState(false);
    const [isManageAppDialogOpen, setIsManageAppDialogOpen] = useState(false);
    const [isEditOppOpen, setIsEditOppOpen] = useState(false);

    // Member Details Specific State
    const [isMembershipExpanded, setIsMembershipExpanded] = useState(true);
    const [isProgressExpanded, setIsProgressExpanded] = useState(false);
    const [isSavingMemberDetails, setIsSavingMemberDetails] = useState(false);
    const [memberships, setMemberships] = useState<any[]>([]);
    const [fitnessGoal, setFitnessGoal] = useState("");
    const [customerGoal, setCustomerGoal] = useState("");
    const [timelineData, setTimelineData] = useState<string[]>(Array(16).fill('--'));

    // Opportunity Data
    const [oppPipelines, setOppPipelines] = useState<any[]>([]);
    const [isLoadingOppData, setIsLoadingOppData] = useState(false);
    const [manageAppToEdit, setManageAppToEdit] = useState<any | null>(null);

    // --- Memos ---
    const usersLookupMap = useMemo(() => {
        const map = new Map<string, string>();
        ghlUsers?.forEach(u => map.set(u.id, u.name));
        return map;
    }, [ghlUsers]);

    const fullContactObject = useMemo(() => {
        if (!contactId || !ghlContacts) return null;
        return ghlContacts.find(c => c.id === contactId) || null;
    }, [contactId, ghlContacts]);

    // Initialize Member Details
    useEffect(() => {
        if (progressData && isMemberDetailsOpen) {
            setFitnessGoal((progressData as any).fitnessGoal || "");
            setCustomerGoal((progressData as any).customerGoal || "");
            if ((progressData as any).progressTimeline) {
                setTimelineData((progressData as any).progressTimeline);
            }
            if ((progressData as any).memberships) {
                const restored = (progressData as any).memberships.map((m: any) => ({
                    ...m,
                    startDate: m.startDate ? new Date(m.startDate) : new Date(),
                    endDate: m.endDate ? new Date(m.endDate) : new Date(),
                    isExpanded: false
                }));
                setMemberships(restored);
            } else {
                setMemberships([{ id: Date.now(), course: 'None', price: 0, status: 'Full', discountAmount: 0, suite: 'Rent', suitePercent: '', size: 'M', startDate: new Date(), endDate: new Date(new Date().setMonth(new Date().getMonth() + 6)), purchased: 0, free: 0, attended: 0, remaining: 0, isExpanded: true }]);
            }
        }
    }, [progressData, isMemberDetailsOpen]);

    const handleSaveMemberDetails = async () => {
        if (!contactId || !firestore) return;
        setIsSavingMemberDetails(true);
        try {
            const membershipsToSave = memberships.map(m => ({
                ...m,
                startDate: m.startDate.toISOString(),
                endDate: m.endDate.toISOString()
            }));

            await setDoc(doc(firestore, 'customer_progress', contactId), {
                fitnessGoal,
                customerGoal,
                progressTimeline: timelineData,
                memberships: membershipsToSave,
                updatedAt: serverTimestamp()
            }, { merge: true });

            toast({ title: "บันทึกสำเร็จ", description: "ข้อมูลลูกค้าถูกอัปเดตเรียบร้อยแล้ว" });
            setIsMemberDetailsOpen(false);
            onRefresh();
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsSavingMemberDetails(false);
        }
    };

    const handleMembershipChange = (index: number, field: string, value: any) => {
        const newMemberships = [...memberships];
        const numVal = value === '' ? 0 : (isNaN(Number(value)) ? value : Number(value));
        newMemberships[index] = { ...newMemberships[index], [field]: numVal };
        
        if (field === 'course') {
            const defaultPrice = coursePricesRaw[value as keyof typeof coursePricesRaw] || 0;
            newMemberships[index].price = defaultPrice;
        }

        const p = Number(newMemberships[index].purchased) || 0;
        const f = Number(newMemberships[index].free) || 0;
        const a = Number(newMemberships[index].attended) || 0;
        newMemberships[index].remaining = Math.max(0, (p + f) - a);

        setMemberships(newMemberships);
    };

    const toggleMembershipExpand = (index: number) => {
        const newMemberships = [...memberships];
        newMemberships[index].isExpanded = !newMemberships[index].isExpanded;
        setMemberships(newMemberships);
    };

    const handleProgressChange = (index: number, newVal: string) => {
        const newData = [...timelineData];
        newData[index] = newVal;
        setTimelineData(newData);
    };

    const addNewCourse = (type: string) => {
        const newCourse = { 
            id: Date.now(), 
            course: 'None', 
            price: 0, 
            status: 'Full', 
            discountAmount: 0, 
            suite: 'Rent', 
            suitePercent: '', 
            size: 'M', 
            startDate: new Date(), 
            endDate: new Date(new Date().setMonth(new Date().getMonth() + 6)), 
            purchased: 0, 
            free: 0, 
            attended: 0, 
            remaining: 0, 
            isExpanded: true,
            additionType: type
        };
        setMemberships([...memberships, newCourse]);
        toast({ title: `Added ${type} course` });
    };

    const getGHLHeaders = useCallback(() => {
        if (!branch) return null;
        const v2Key = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey || branch.calendarsApiKey;
        const locationId = branch.contactsLocationId || branch.opportunitiesLocationId || branch.calendarsLocationId || '';
        if (!v2Key) return null;
        return { 'x-ghl-api-key': v2Key, 'x-ghl-api-version': 'v2', 'x-ghl-location-id': locationId, 'Accept': 'application/json' };
    }, [branch]);

    const handleOpenEditOpp = async () => {
        if (!memberId || !branchId || !branch || !firestore) return;
        setIsLoadingOppData(true);
        try {
            const headers = getGHLHeaders();
            if (headers) {
                const res = await fetch(`/api/ghl/opportunities?endpoint=pipelines`, { headers });
                if (res.ok) {
                    const data = await res.json();
                    setOppPipelines(data.pipelines || []);
                }
            }
            const oppRef = doc(firestore, 'branches', branchId, 'ghl_opportunities', memberId);
            const oppSnap = await getDoc(oppRef);
            if (oppSnap.exists()) {
                setManageAppToEdit({ id: oppSnap.id, ...oppSnap.data() });
                setIsEditOppOpen(true);
            }
        } catch (e) { console.error(e); } finally { setIsLoadingOppData(false); }
    };

    return (
        <React.Fragment>
            <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900">
                <CardHeader className="bg-slate-50/50 border-b pb-4 text-left">
                    <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-900"><UserCog size={18} className="text-primary" /> Actions</CardTitle>
                    <CardDescription className="text-[10px] uppercase font-black tracking-widest text-slate-400">Quick Management</CardDescription>
                </CardHeader>
                <CardContent className="p-4 space-y-2 text-left text-slate-900">
                    <Button variant="outline" className="w-full justify-start text-left h-auto py-3 items-center text-slate-900 rounded-xl hover:bg-emerald-50 border-slate-100 transition-all" onClick={() => setIsCreateInvoiceOpen(true)}>
                        <PlusCircle size={18} className="text-emerald-500 mr-3 flex-shrink-0" />
                        <div className="text-left">
                            <p className="font-bold text-sm">Create Invoice</p>
                            <p className="text-[10px] uppercase font-black text-slate-400 tracking-tight">Generate bill</p>
                        </div>
                    </Button>

                    <Button variant="outline" className="w-full justify-start text-left h-auto py-3 items-center text-slate-900 rounded-xl hover:bg-indigo-50 border-slate-100 transition-all" onClick={() => setIsEditContactOpen(true)}>
                        <UserCog size={18} className="text-indigo-500 mr-3 flex-shrink-0" />
                        <div className="text-left">
                            <p className="font-bold text-sm">จัดการ Contact</p>
                            <p className="text-[10px] uppercase font-black text-slate-400 tracking-tight">Edit Basic Info</p>
                        </div>
                    </Button>

                    <Button variant="outline" className="w-full justify-start text-left h-auto py-3 items-center text-slate-900 rounded-xl hover:bg-amber-50 border-slate-100 transition-all" onClick={() => setIsNotesPopupOpen(true)}>
                        <StickyNote size={18} className="text-amber-500 mr-3 flex-shrink-0" />
                        <div className="text-left">
                            <p className="font-bold text-sm">Notes</p>
                            <p className="text-[10px] uppercase font-black text-slate-400 tracking-tight">History & New Note</p>
                        </div>
                    </Button>

                    <Button variant="outline" className="w-full justify-start text-left h-auto py-3 items-center text-slate-900 rounded-xl hover:bg-blue-50 border-slate-100 transition-all" onClick={() => setIsTasksPopupOpen(true)}>
                        <ClipboardList size={18} className="text-blue-500 mr-3 flex-shrink-0" />
                        <div className="text-left">
                            <p className="font-bold text-sm">Tasks</p>
                            <p className="text-[10px] uppercase font-black text-slate-400 tracking-tight">To-do management</p>
                        </div>
                    </Button>

                    <Button variant="outline" className="w-full justify-start text-left h-auto py-3 items-center text-slate-900 rounded-xl hover:bg-blue-600 hover:text-white border-slate-100 transition-all group" onClick={() => setIsManageAppDialogOpen(true)}>
                        <Plus size={18} className="text-blue-600 group-hover:text-white mr-3 flex-shrink-0" />
                        <div className="text-left">
                            <p className="font-bold text-sm group-hover:text-white transition-colors">+ NEW APPT</p>
                            <p className="text-[10px] uppercase font-black opacity-60 group-hover:opacity-100 tracking-tight transition-all text-slate-900">Add to calendar</p>
                        </div>
                    </Button>

                    <Button variant="outline" className="w-full justify-start text-left h-auto py-3 items-center text-slate-900 rounded-xl hover:bg-purple-50 border-slate-100 transition-all" onClick={handleOpenEditOpp} disabled={isLoadingOppData}>
                        {isLoadingOppData ? <Loader2 className="w-5 h-5 animate-spin mr-3" /> : <Target size={18} className="text-purple-600 mr-3 flex-shrink-0" />}
                        <div className="text-left">
                            <p className="font-bold text-sm">Opportunity</p>
                            <p className="text-[10px] uppercase font-black text-slate-400 tracking-tight">Edit Lead Stage</p>
                        </div>
                    </Button>
                </CardContent>
            </Card>

            {/* Member Details */}
            <Dialog open={isMemberDetailsOpen} onOpenChange={setIsMemberDetailsOpen}>
                <DialogContent className="max-w-[440px] max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-[24px] border-none shadow-2xl bg-[#f8fafc] text-slate-900">
                    <DialogHeader className="p-6 bg-white border-b flex-row justify-between items-center shrink-0">
                        <div className="text-left">
                            <DialogTitle className="text-[20px] font-bold text-slate-800 tracking-tight">Member Details</DialogTitle>
                            <DialogDescription className="text-[13px] text-slate-500 font-medium mt-0.5">Manage membership & track progress</DialogDescription>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => setIsMemberDetailsOpen(false)} className="rounded-full h-9 w-9 text-slate-400"><X size={20} /></Button>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto custom-scrollbar p-5 pb-12 text-left">
                        <AccordionSection title="Membership" icon={User} isOpen={isMembershipExpanded} onToggle={() => setIsMembershipExpanded(!isMembershipExpanded)} zIndex={20}>
                            {memberships.map((m, index) => {
                                const coursePrice = Number(m.price) || 0;
                                const disc = Number(m.discountAmount) || 0;
                                const total = m.status === 'Waived' ? 0 : (coursePrice - disc);
                                return (
                                <div key={m.id} className="relative flex flex-col mb-4 pb-4 border-b border-slate-100 last:border-0 last:mb-0 last:pb-0 text-left">
                                    <div className="flex justify-between items-center px-2 py-2 cursor-pointer group rounded-lg hover:bg-slate-50 transition-colors mb-1 text-left" onClick={() => toggleMembershipExpand(index)}>
                                        <div className="flex items-center gap-2 text-left text-slate-900">
                                            <span className="text-[13px] font-bold text-slate-600 uppercase tracking-wider">
                                                Course {index + 1} {m.additionType ? `(${m.additionType})` : ''}
                                            </span>
                                        </div>
                                        <div className={`p-1 text-slate-400 transition-transform ${m.isExpanded ? '' : 'rotate-180'}`}><ChevronUp className="w-4 h-4" /></div>
                                    </div>
                                    {m.isExpanded && (
                                        <div className="flex flex-col gap-2 mt-1 animate-in fade-in slide-in-from-top-2 text-slate-900 text-left">
                                            <SelectField label="Course" value={m.course} options={['None', 'Flexi', 'Silver', 'Gold', 'Platinum']} onChange={(val: any) => handleMembershipChange(index, 'course', val)} />
                                            <InputField label="Course Price (฿)" value={m.price || 0} onChange={(val: any) => handleMembershipChange(index, 'price', val)} />
                                            <div className="flex gap-2 w-full text-slate-900 text-left">
                                                <SelectField label="Status" className="flex-1" value={m.status} options={['Full', 'Discount', 'Deposit', 'Waived']} onChange={(val: any) => handleMembershipChange(index, 'status', val)} />
                                                {(m.status === 'Discount' || m.status === 'Deposit') && (
                                                    <InputField 
                                                        label={m.status + " (฿)"} 
                                                        className="flex-1"
                                                        value={m.discountAmount || 0} 
                                                        onChange={(val: any) => handleMembershipChange(index, 'discountAmount', val)} 
                                                    />
                                                )}
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 mb-2 text-slate-900 text-left">
                                                <DateField label="Start Date" value={m.startDate} onChange={(val: any) => handleMembershipChange(index, 'startDate', val)} />
                                                <DateField label="End Date" align="right" value={m.endDate} onChange={(val: any) => handleMembershipChange(index, 'endDate', val)} />
                                            </div>
                                            <div className="grid grid-cols-4 gap-2 text-slate-900 text-left">
                                                <InputField label="Purchased" value={m.purchased} onChange={(val: any) => handleMembershipChange(index, 'purchased', val)} />
                                                <InputField label="แถม (Free)" value={m.free} onChange={(val: any) => handleMembershipChange(index, 'free', val)} />
                                                <InputField label="Attended" value={m.attended} onChange={(val: any) => handleMembershipChange(index, 'attended', val)} />
                                                <InputField label="Remaining" value={m.remaining} onChange={(val: any) => handleMembershipChange(index, 'remaining', val)} />
                                            </div>
                                            <div className="mt-4 p-3.5 bg-blue-600 rounded-xl flex justify-between items-center text-white"><span className="text-[11px] font-bold uppercase tracking-wider">Net Total</span><span className="text-lg font-bold">{formatCurrencyDetailed(total)}</span></div>
                                        </div>
                                    )}
                                </div>
                            )})}
                            
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" className="w-full mt-2 py-3 h-auto text-blue-600 bg-blue-50/50 hover:bg-blue-100/50 border-dashed border-blue-100 border text-[13px] font-bold text-center">
                                        <Plus className="w-4 h-4 mr-2" /> Add Course
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent className="w-[400px] rounded-xl border-slate-100 shadow-xl bg-white text-slate-900">
                                    <DropdownMenuItem className="py-3 px-4 cursor-pointer font-bold text-slate-700 hover:bg-slate-50 hover:text-blue-600" onClick={() => addNewCourse('Up Course')}>
                                        Up Course
                                    </DropdownMenuItem>
                                    <DropdownMenuItem className="py-3 px-4 cursor-pointer font-bold text-slate-700 hover:bg-slate-50 hover:text-blue-600" onClick={() => addNewCourse('Renew')}>
                                        Renew
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </AccordionSection>
                        <AccordionSection title="Member Progress" icon={Activity} isOpen={isProgressExpanded} onToggle={() => setIsProgressExpanded(!isProgressExpanded)} zIndex={10}>
                            <div className="flex flex-col gap-4 text-left">
                                <TextAreaField label="Fitness Goal" value={fitnessGoal} onChange={setFitnessGoal} />
                                <div className="flex flex-col gap-1 mt-4 border-t pt-4 text-left text-slate-900">
                                    {timelineData.map((value, index) => <ProgressInputRow key={index} monthName={`Month ${index + 1}`} value={value} onChange={(newVal: any) => handleProgressChange(index, newVal)} />)}
                                </div>
                            </div>
                        </AccordionSection>
                    </div>
                    <DialogFooter className="p-6 bg-white border-t flex justify-end gap-3 shrink-0"><Button variant="ghost" onClick={() => setIsMemberDetailsOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest text-slate-900">Cancel</Button><Button onClick={handleSaveMemberDetails} disabled={isSavingMemberDetails} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black uppercase text-[10px] tracking-widest h-11 px-8 shadow-lg">{isSavingMemberDetails ? <Loader2 className="animate-spin mr-2" size={14}/> : <Save className="mr-2" size={14}/>} Save Changes</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Shared Dialog Components with Auto-Fill Logic */}
            <CreateInvoiceDialog 
                isOpen={isCreateInvoiceOpen} 
                onOpenChange={setIsCreateInvoiceOpen} 
                branch={branch} 
                invoicesApiKey={branch?.invoicesApiKey || ''} 
                invoicesLocationId={branch?.invoicesLocationId || ''} 
                allInvoices={null} 
                contacts={ghlContacts || []}
                ghlUsers={ghlUsers || []}
                preSelectedContact={fullContactObject}
                onSuccess={() => window.location.reload()}
            />
            
            <EditContactDialog 
                isOpen={isEditContactOpen} 
                onOpenChange={setIsEditContactOpen} 
                contact={fullContactObject} 
                branch={branch} 
                apiKey={(branch?.contactsV2ApiKey || branch?.contactsApiKey || '') as string} 
                apiType={branch?.contactsV2ApiKey ? 'v2' : 'v1'} 
                ghlUsers={ghlUsers}
                contactIdProp={contactId}
            />
            
            <TaskManagementDialog isOpen={isTasksPopupOpen} onOpenChange={setIsTasksPopupOpen} contactId={contactId} contactName={contactName} branch={branch} ghlUsers={ghlUsers} ghlUsersMap={usersLookupMap} onSuccess={onRefresh} />
            
            <NoteManagementDialog 
                isOpen={isNotesPopupOpen} 
                onOpenChange={setIsNotesPopupOpen} 
                contactId={contactId} 
                contactName={contactName} 
                contactPhone={ghlContacts.find(c => c.id === contactId)?.phone}
                contactEmail={ghlContacts.find(c => c.id === contactId)?.email}
                branch={branch} 
                ghlUsers={ghlUsers} 
                ghlUsersMap={usersLookupMap} 
                onSuccess={onRefresh} 
            />

            <ManageAppointmentDialog isOpen={isManageAppDialogOpen} onOpenChange={setIsManageAppDialogOpen} appointment={null} branch={branch} ghlUsers={ghlUsers} ghlCalendars={ghlCalendars} ghlContacts={ghlContacts} preSelectedContactId={contactId} preSelectedContactName={contactName} onSuccess={onRefresh} />
            <EditOpportunityDialog isOpen={isEditOppOpen} onOpenChange={setIsEditOppOpen} opportunity={manageAppToEdit} branch={branch} accessToken={(branch?.opportunitiesV2ApiKey || '') as string} locationId={(branch?.opportunitiesLocationId || '') as string} pipelines={oppPipelines} ghlUsers={ghlUsers} />
        </React.Fragment>
    );
}
