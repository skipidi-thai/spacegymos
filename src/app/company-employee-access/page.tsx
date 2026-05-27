'use client';

/**
 * Role Bot Company
 * ---------------------------------------------------------------
 * จัดการ "ตำแหน่งหน้าที่" ของพนักงานภายในบริษัท
 *
 * แต่ละ card = 1 position (Personal Trainer · Staff, HR · Management, ...)
 * และในแต่ละ card สามารถ:
 *   - เพิ่ม "พนักงานในระบบ" (employees) เข้า card
 *   - link พนักงานแต่ละคนกับ LINE Company User (1-to-1)
 *   - เลือกเอกสารจาก Data Bot Company ให้ใช้ตอบแชทเฉพาะ card นี้
 *
 * Linking UX อ้างอิงจาก Member Progress → Social Chat Linking:
 *   เปิด dialog ดูรายชื่อ LINE Users ที่ยังไม่ถูก link แล้วกด "Link Now"
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  FileText,
  Plus,
  Search,
  Sparkles,
  Loader2,
  Crown,
  X,
  Headset,
  Megaphone,
  HeartHandshake,
  ShoppingBag,
  ShieldCheck,
  Dumbbell,
  Link2,
  Unlink,
  Bot,
  Smartphone,
} from 'lucide-react';

import { useToast } from '@/hooks/use-toast';
import { useUser, useFirestore } from '@/firebase';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { cn } from '@/lib/utils';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';

import {
  listCompanyPositions,
  updateCompanyPosition,
  removeEmployeeFromPosition,
  removeDocumentFromPosition,
  linkEmployeeToLine,
  unlinkEmployeeLine,
} from '@/actions/company-position-actions';
import {
  listCompanyKbDocuments,
  type CompanyKbDocument,
} from '@/actions/data-bot-company-actions';
import { getCompanyChatHistories } from '@/actions/social-company-chat-actions';
import type { CompanyPosition, EmployeeLineLink } from '@/lib/company-positions';

// ---------------------------------------------------------------
// Types
// ---------------------------------------------------------------
type EmployeeRow = {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  photoURL?: string;
  roleId?: string;
};

type LineCompanyUserRow = {
  socialUserId: string;
  userName: string;
  avatarUrl?: string;
  platform?: string;
  linkedContactId?: string | null;
};

// ---------------------------------------------------------------
// Visual config per department
// ---------------------------------------------------------------
const DEPARTMENT_CONFIG: Record<
  string,
  { icon: React.ElementType; tone: string; bg: string }
> = {
  PERSONAL_TRAINER: { icon: Dumbbell, tone: 'text-indigo-600', bg: 'bg-indigo-50' },
  CALL_CENTER:      { icon: Headset, tone: 'text-sky-600', bg: 'bg-sky-50' },
  MARKETING:        { icon: Megaphone, tone: 'text-rose-600', bg: 'bg-rose-50' },
  HR:               { icon: HeartHandshake, tone: 'text-emerald-600', bg: 'bg-emerald-50' },
  PURCHASING:       { icon: ShoppingBag, tone: 'text-amber-600', bg: 'bg-amber-50' },
  AUDIT:            { icon: ShieldCheck, tone: 'text-violet-600', bg: 'bg-violet-50' },
  EXECUTIVE:        { icon: Crown, tone: 'text-white', bg: 'bg-gradient-to-r from-orange-500 to-amber-500' },
};

const LEVEL_LABEL: Record<string, string> = {
  staff: 'Staff',
  management: 'Management',
  executive: 'Executive',
};

const LEVEL_BADGE: Record<string, string> = {
  staff: 'bg-slate-100 text-slate-600 border-slate-200',
  management: 'bg-indigo-50 text-indigo-700 border-indigo-100',
  executive: 'bg-orange-50 text-orange-700 border-orange-100',
};

const DEPARTMENT_LABEL_TH: Record<string, string> = {
  PERSONAL_TRAINER: 'PERSONAL TRAINER',
  CALL_CENTER: 'CALL CENTER',
  MARKETING: 'MARKETING',
  HR: 'HR',
  PURCHASING: 'PURCHASING',
  AUDIT: 'AUDIT',
  EXECUTIVE: 'EXECUTIVE',
};

// ---------------------------------------------------------------
// Page Component
// ---------------------------------------------------------------
export default function RoleBotCompanyPage() {
  const { toast } = useToast();
  const { user } = useUser();
  const firestore = useFirestore();

  const [positions, setPositions] = useState<CompanyPosition[]>([]);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [lineUsers, setLineUsers] = useState<LineCompanyUserRow[]>([]);
  const [documents, setDocuments] = useState<CompanyKbDocument[]>([]);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Manage dialog state
  const [editingPositionId, setEditingPositionId] = useState<string | null>(null);
  const [editingTab, setEditingTab] = useState<'employees' | 'documents'>('employees');
  const [picker, setPicker] = useState('');

  // Link LINE dialog (per employee)
  const [linkingFor, setLinkingFor] = useState<{
    positionId: string;
    employeeId: string;
    employeeName: string;
  } | null>(null);
  const [linkSearch, setLinkSearch] = useState('');

  // ----------------------------------------------------------------
  // Fetch all data
  // ----------------------------------------------------------------
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [posList, kbList, chatList] = await Promise.all([
        listCompanyPositions(),
        listCompanyKbDocuments(),
        getCompanyChatHistories(),
      ]);

      setPositions(posList);
      setDocuments(kbList);

      // LINE Company Users
      const lineRows: LineCompanyUserRow[] = (chatList || [])
        .filter((c: any) => c.platform === 'line' && c.socialUserId)
        .map((c: any) => ({
          socialUserId: c.socialUserId,
          userName: c.userName || 'LINE User',
          avatarUrl: c.avatarUrl || '',
          platform: c.platform,
          linkedContactId: c.linkedContactId || null,
        }));
      const seen = new Set<string>();
      const uniqueLine: LineCompanyUserRow[] = [];
      for (const r of lineRows) {
        if (!seen.has(r.socialUserId)) {
          seen.add(r.socialUserId);
          uniqueLine.push(r);
        }
      }
      setLineUsers(uniqueLine);

      // Employees (Firestore client SDK)
      if (firestore) {
        const empSnap = await getDocs(
          query(collection(firestore, 'employees'), orderBy('firstName', 'asc'))
        );
        const empRows: EmployeeRow[] = empSnap.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email,
            photoURL: data.photoURL,
            roleId: data.roleId,
          };
        });
        setEmployees(empRows);
      }
    } catch (e: any) {
      console.error(e);
      toast({
        variant: 'destructive',
        title: 'โหลดข้อมูลล้มเหลว',
        description: e.message || 'ไม่สามารถดึงข้อมูลตำแหน่งหน้าที่ได้',
      });
    } finally {
      setLoading(false);
    }
  }, [firestore, toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // ----------------------------------------------------------------
  // Lookup maps
  // ----------------------------------------------------------------
  const employeesMap = useMemo(() => {
    const m = new Map<string, EmployeeRow>();
    employees.forEach((e) => m.set(e.id, e));
    return m;
  }, [employees]);

  const documentsMap = useMemo(() => {
    const m = new Map<string, CompanyKbDocument>();
    documents.forEach((d) => m.set(d.id, d));
    return m;
  }, [documents]);

  /**
   * รวบรวม socialUserIds ที่ถูก link ไปแล้วทั่วทุก position
   */
  const linkedLineUserIdsGlobal = useMemo(() => {
    const s = new Set<string>();
    positions.forEach((p) => {
      p.employeeLinks.forEach((l) => s.add(l.socialUserId));
    });
    return s;
  }, [positions]);

  // Group positions by department
  const grouped = useMemo(() => {
    const groups: { department: string; positions: CompanyPosition[] }[] = [];
    const map = new Map<string, CompanyPosition[]>();
    for (const p of positions) {
      if (!map.has(p.department)) map.set(p.department, []);
      map.get(p.department)!.push(p);
    }
    const order = [
      'PERSONAL_TRAINER',
      'CALL_CENTER',
      'MARKETING',
      'HR',
      'PURCHASING',
      'AUDIT',
      'EXECUTIVE',
    ];
    for (const dept of order) {
      const list = map.get(dept);
      if (list) groups.push({ department: dept, positions: list });
    }
    map.forEach((list, dept) => {
      if (!order.includes(dept)) groups.push({ department: dept, positions: list });
    });
    return groups;
  }, [positions]);

  const filteredGrouped = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return grouped;
    return grouped
      .map((g) => ({
        ...g,
        positions: g.positions.filter(
          (p) =>
            p.label.toLowerCase().includes(s) ||
            p.department.toLowerCase().includes(s) ||
            DEPARTMENT_LABEL_TH[p.department]?.toLowerCase().includes(s)
        ),
      }))
      .filter((g) => g.positions.length > 0);
  }, [grouped, search]);

  const totals = useMemo(() => {
    let emp = 0;
    let links = 0;
    let docs = 0;
    for (const p of positions) {
      emp += p.employeeIds.length;
      links += p.employeeLinks.length;
      docs += p.documentIds.length;
    }
    return { positions: positions.length, emp, links, docs };
  }, [positions]);

  const editingPosition = positions.find((p) => p.id === editingPositionId) || null;

  // ----------------------------------------------------------------
  // Mutation handlers
  // ----------------------------------------------------------------
  const toggleEmployee = async (employeeId: string) => {
    if (!editingPosition) return;
    const already = editingPosition.employeeIds.includes(employeeId);
    const next = already
      ? editingPosition.employeeIds.filter((x) => x !== employeeId)
      : [...editingPosition.employeeIds, employeeId];

    setPositions((prev) =>
      prev.map((p) => (p.id === editingPosition.id ? { ...p, employeeIds: next } : p))
    );
    const res = await updateCompanyPosition({
      id: editingPosition.id,
      employeeIds: next,
    });
    if (!res.success) {
      toast({ variant: 'destructive', title: 'บันทึกไม่สำเร็จ', description: res.error });
      fetchAll();
    } else if (already) {
      // un-ticked → also clean up any LINE link tied to this employee
      await removeEmployeeFromPosition(editingPosition.id, employeeId);
      fetchAll();
    }
  };

  const toggleDocument = async (documentId: string) => {
    if (!editingPosition) return;
    const already = editingPosition.documentIds.includes(documentId);
    const next = already
      ? editingPosition.documentIds.filter((x) => x !== documentId)
      : [...editingPosition.documentIds, documentId];

    setPositions((prev) =>
      prev.map((p) => (p.id === editingPosition.id ? { ...p, documentIds: next } : p))
    );
    const res = await updateCompanyPosition({
      id: editingPosition.id,
      documentIds: next,
    });
    if (!res.success) {
      toast({ variant: 'destructive', title: 'บันทึกไม่สำเร็จ', description: res.error });
      fetchAll();
    }
  };

  const handleRemoveEmployee = async (positionId: string, employeeId: string) => {
    const res = await removeEmployeeFromPosition(positionId, employeeId);
    if (!res.success) {
      toast({ variant: 'destructive', title: 'ลบไม่สำเร็จ', description: res.error });
    }
    fetchAll();
  };

  const handleRemoveDocument = async (positionId: string, documentId: string) => {
    setPositions((prev) =>
      prev.map((p) =>
        p.id === positionId
          ? { ...p, documentIds: p.documentIds.filter((x) => x !== documentId) }
          : p
      )
    );
    const res = await removeDocumentFromPosition(positionId, documentId);
    if (!res.success) {
      toast({ variant: 'destructive', title: 'ลบไม่สำเร็จ', description: res.error });
      fetchAll();
    }
  };

  const handleLinkLine = async (lineUser: LineCompanyUserRow) => {
    if (!linkingFor) return;
    const res = await linkEmployeeToLine({
      positionId: linkingFor.positionId,
      employeeId: linkingFor.employeeId,
      socialUserId: lineUser.socialUserId,
      socialUserName: lineUser.userName,
      avatarUrl: lineUser.avatarUrl,
      platform: lineUser.platform || 'line',
    });
    if (res.success) {
      toast({
        title: 'Linked',
        description: `${linkingFor.employeeName} ↔ ${lineUser.userName}`,
      });
      setLinkingFor(null);
      setLinkSearch('');
      fetchAll();
    } else {
      toast({ variant: 'destructive', title: 'Link ไม่สำเร็จ', description: res.error });
    }
  };

  const handleUnlinkLine = async (positionId: string, employeeId: string) => {
    const res = await unlinkEmployeeLine({ positionId, employeeId });
    if (res.success) {
      toast({ title: 'Unlinked' });
      fetchAll();
    } else {
      toast({ variant: 'destructive', title: 'Unlink ไม่สำเร็จ', description: res.error });
    }
  };

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------
  return (
    <div className="p-4 sm:p-8 space-y-8 bg-[#F8FAFC] min-h-screen text-slate-900 font-body text-left">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="text-left">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3 uppercase">
            <div className="bg-indigo-600 p-2.5 rounded-xl text-white shadow-lg shadow-indigo-600/20">
              <Bot className="h-7 w-7" />
            </div>
            Role Bot Company
          </h1>
          <p className="text-slate-400 font-bold mt-1 uppercase text-[10px] tracking-widest">
            จัดการพนักงาน · LINE Linking · เอกสาร AI ของแต่ละตำแหน่ง
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="ค้นหาตำแหน่ง..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-11 w-72 bg-white border-slate-200 rounded-xl"
            />
          </div>
          <Button
            variant="outline"
            className="h-11 rounded-xl font-bold"
            onClick={() => fetchAll()}
            disabled={loading}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'รีเฟรช'}
          </Button>
        </div>
      </div>

      {/* Info alert */}
      <Alert className="bg-indigo-50 border-indigo-100 rounded-2xl">
        <Sparkles className="h-5 w-5 text-indigo-600" />
        <AlertTitle className="font-black uppercase tracking-tight text-indigo-800">
          วิธีใช้งาน
        </AlertTitle>
        <AlertDescription className="text-indigo-700 text-xs font-medium mt-1 leading-relaxed">
          กด <b>"จัดการ"</b> ในแต่ละ Card เพื่อเลือก <b>พนักงาน</b> และ <b>เอกสาร AI</b>{' '}
          สำหรับตำแหน่งนี้. จากนั้นกด <b>"Link LINE"</b> ที่ตัวพนักงาน เพื่อผูกกับบัญชี LINE
          ของพวกเขา (1 พนักงาน = 1 LINE เท่านั้น)
        </AlertDescription>
      </Alert>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard label="ตำแหน่งทั้งหมด" value={totals.positions} />
        <StatCard label="พนักงานในระบบ" value={totals.emp} />
        <StatCard label="LINE Linked" value={totals.links} />
        <StatCard label="เอกสารที่ใช้ตอบ" value={totals.docs} />
      </div>

      {/* Position groups */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin mr-2" /> กำลังโหลด...
        </div>
      ) : (
        <div className="space-y-8">
          {filteredGrouped.map(({ department, positions: posList }) => {
            const cfg = DEPARTMENT_CONFIG[department] ?? DEPARTMENT_CONFIG.PERSONAL_TRAINER;
            const Icon = cfg.icon;
            return (
              <div key={department} className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className={cn('p-2 rounded-xl', cfg.bg, cfg.tone)}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="text-[11px] font-black tracking-[0.2em] text-slate-700 uppercase">
                    {DEPARTMENT_LABEL_TH[department] ?? department}
                  </p>
                </div>
                <div
                  className={cn(
                    'grid gap-4',
                    posList.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
                  )}
                >
                  {posList.map((position) => (
                    <PositionCard
                      key={position.id}
                      position={position}
                      employeesMap={employeesMap}
                      documentsMap={documentsMap}
                      onManage={() => {
                        setEditingPositionId(position.id);
                        setEditingTab('employees');
                        setPicker('');
                      }}
                      onRemoveEmployee={(eid) => handleRemoveEmployee(position.id, eid)}
                      onRemoveDocument={(did) => handleRemoveDocument(position.id, did)}
                      onOpenLink={(employeeId, employeeName) =>
                        setLinkingFor({ positionId: position.id, employeeId, employeeName })
                      }
                      onUnlink={(employeeId) => handleUnlinkLine(position.id, employeeId)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
          {filteredGrouped.length === 0 && (
            <div className="text-center py-20 text-slate-400 text-sm">ไม่พบตำแหน่งที่ค้นหา</div>
          )}
        </div>
      )}

      {/* Manage Dialog */}
      <Dialog
        open={!!editingPositionId}
        onOpenChange={(open) => {
          if (!open) setEditingPositionId(null);
        }}
      >
        <DialogContent className="max-w-2xl rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black uppercase tracking-tight">
              จัดการ : {editingPosition?.label}
            </DialogTitle>
            <DialogDescription>
              เลือกพนักงาน และ เอกสาร AI ที่จะให้อยู่ภายใต้ตำแหน่งนี้
            </DialogDescription>
          </DialogHeader>

          {editingPosition && (
            <Tabs value={editingTab} onValueChange={(v) => setEditingTab(v as any)}>
              <TabsList className="grid grid-cols-2 w-full bg-slate-100 rounded-xl">
                <TabsTrigger value="employees" className="rounded-lg text-xs font-bold">
                  <Users className="h-3.5 w-3.5 mr-1.5" />
                  พนักงาน
                  <span className="ml-1 text-[10px] text-slate-500">
                    ({editingPosition.employeeIds.length})
                  </span>
                </TabsTrigger>
                <TabsTrigger value="documents" className="rounded-lg text-xs font-bold">
                  <FileText className="h-3.5 w-3.5 mr-1.5" />
                  เอกสาร AI
                  <span className="ml-1 text-[10px] text-slate-500">
                    ({editingPosition.documentIds.length})
                  </span>
                </TabsTrigger>
              </TabsList>

              <div className="relative mt-4">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="ค้นหา..."
                  value={picker}
                  onChange={(e) => setPicker(e.target.value)}
                  className="pl-9 h-10 bg-white border-slate-200 rounded-xl"
                />
              </div>

              {/* Employees tab */}
              <TabsContent value="employees" className="mt-4">
                <ScrollArea className="h-[420px] pr-2 rounded-xl border border-slate-100 bg-slate-50/40">
                  <div className="divide-y divide-slate-100">
                    {employees
                      .filter((e) => {
                        const s = picker.toLowerCase();
                        if (!s) return true;
                        return (
                          `${e.firstName ?? ''} ${e.lastName ?? ''}`
                            .toLowerCase()
                            .includes(s) || (e.email ?? '').toLowerCase().includes(s)
                        );
                      })
                      .map((e) => {
                        const checked = editingPosition.employeeIds.includes(e.id);
                        return (
                          <label
                            key={e.id}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-white/70 transition-colors',
                              checked && 'bg-indigo-50/40'
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleEmployee(e.id)}
                            />
                            <Avatar className="h-8 w-8 ring-2 ring-white">
                              <AvatarImage src={e.photoURL || ''} />
                              <AvatarFallback className="text-[10px] font-bold bg-slate-200 text-slate-600">
                                {(e.firstName?.[0] ?? '?').toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {e.firstName} {e.lastName}
                              </p>
                              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest truncate">
                                {e.email}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    {employees.length === 0 && (
                      <p className="px-4 py-10 text-center text-slate-400 text-sm">
                        ยังไม่มีพนักงานในระบบ
                      </p>
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>

              {/* Documents tab */}
              <TabsContent value="documents" className="mt-4">
                <ScrollArea className="h-[420px] pr-2 rounded-xl border border-slate-100 bg-slate-50/40">
                  <div className="divide-y divide-slate-100">
                    {documents
                      .filter((d) => {
                        const s = picker.toLowerCase();
                        if (!s) return true;
                        return d.name.toLowerCase().includes(s);
                      })
                      .map((d) => {
                        const checked = editingPosition.documentIds.includes(d.id);
                        return (
                          <label
                            key={d.id}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-white/70 transition-colors',
                              checked && 'bg-indigo-50/40'
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleDocument(d.id)}
                            />
                            <div
                              className={cn(
                                'p-2 rounded-lg',
                                d.enabled
                                  ? 'bg-indigo-100 text-indigo-600'
                                  : 'bg-slate-100 text-slate-400'
                              )}
                            >
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {d.name}
                              </p>
                              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                                {(d.size / 1024).toFixed(1)} KB ·{' '}
                                {d.enabled ? 'Active' : 'Disabled'}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    {documents.length === 0 && (
                      <p className="px-4 py-10 text-center text-slate-400 text-sm">
                        ยังไม่มีเอกสารใน Data Bot Company
                      </p>
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>
            </Tabs>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-xl font-bold"
              onClick={() => setEditingPositionId(null)}
            >
              ปิด
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link LINE Dialog (per employee) — pattern จาก Member Progress */}
      <Dialog
        open={!!linkingFor}
        onOpenChange={(open) => {
          if (!open) {
            setLinkingFor(null);
            setLinkSearch('');
          }
        }}
      >
        <DialogContent className="max-w-2xl h-[80vh] flex flex-col p-0 overflow-hidden rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900 text-left">
          <DialogHeader className="p-8 pb-4 bg-slate-50 border-b shrink-0 text-left">
            <div className="flex gap-4 items-center text-left">
              <div className="bg-primary/10 p-2 rounded-lg text-primary text-center">
                <Link2 size={24} />
              </div>
              <div className="text-left text-slate-900">
                <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">
                  Link Social Chat
                </DialogTitle>
                <DialogDescription className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1 text-left">
                  ผูกบัญชี LINE เข้ากับพนักงาน : {linkingFor?.employeeName}
                </DialogDescription>
              </div>
            </div>
            <div className="mt-6 relative text-left">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="ค้นหาด้วยชื่อโซเชียล..."
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                className="pl-10 rounded-xl bg-white border-slate-200 h-11"
              />
            </div>
          </DialogHeader>
          <div className="flex-1 overflow-hidden flex flex-col">
            <ScrollArea className="flex-1 p-8 pt-6">
              <div className="space-y-3 text-left">
                {lineUsers
                  .filter((c) => !linkedLineUserIdsGlobal.has(c.socialUserId))
                  .filter((c) =>
                    c.userName.toLowerCase().includes(linkSearch.toLowerCase())
                  )
                  .map((convo) => (
                    <div
                      key={convo.socialUserId}
                      onClick={() => handleLinkLine(convo)}
                      className="p-4 rounded-2xl border border-slate-100 flex items-center gap-4 hover:bg-slate-50 transition-all cursor-pointer group bg-white shadow-sm"
                    >
                      <Avatar className="h-12 w-12 border-2 border-white shadow-sm">
                        <AvatarImage src={convo.avatarUrl} />
                        <AvatarFallback className="bg-slate-100 text-slate-400 font-bold">
                          {convo.userName.charAt(0)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 text-left">
                        <p className="font-black text-slate-800 uppercase tracking-tight leading-tight">
                          {convo.userName}
                        </p>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1 flex items-center gap-1.5">
                          <Smartphone size={10} className="text-green-500" />
                          {convo.platform || 'line'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4 h-9 gap-2 shadow-md hover:scale-105 transition-transform bg-indigo-600 hover:bg-indigo-700 text-white border-none"
                      >
                        Link Now
                      </Button>
                    </div>
                  ))}
                {lineUsers.filter((c) => !linkedLineUserIdsGlobal.has(c.socialUserId)).length ===
                  0 && (
                  <p className="text-center text-slate-400 text-sm py-10">
                    ไม่มี LINE Users ที่ยังว่าง · ทุกบัญชีถูก link หมดแล้ว
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------
// Subcomponents
// ---------------------------------------------------------------
function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="border-none shadow-sm rounded-2xl">
      <CardContent className="pt-6">
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
          {label}
        </p>
        <p className="text-3xl font-black text-slate-900 mt-1">{value}</p>
      </CardContent>
    </Card>
  );
}

function PositionCard({
  position,
  employeesMap,
  documentsMap,
  onManage,
  onRemoveEmployee,
  onRemoveDocument,
  onOpenLink,
  onUnlink,
}: {
  position: CompanyPosition;
  employeesMap: Map<string, EmployeeRow>;
  documentsMap: Map<string, CompanyKbDocument>;
  onManage: () => void;
  onRemoveEmployee: (employeeId: string) => void;
  onRemoveDocument: (documentId: string) => void;
  onOpenLink: (employeeId: string, employeeName: string) => void;
  onUnlink: (employeeId: string) => void;
}) {
  const cfg = DEPARTMENT_CONFIG[position.department] ?? DEPARTMENT_CONFIG.PERSONAL_TRAINER;
  const Icon = cfg.icon;
  const isExecutive = position.level === 'executive';

  const linkByEmpId = useMemo(() => {
    const m = new Map<string, EmployeeLineLink>();
    position.employeeLinks.forEach((l) => m.set(l.employeeId, l));
    return m;
  }, [position.employeeLinks]);

  return (
    <Card
      className={cn(
        'border-none shadow-sm rounded-2xl bg-white overflow-hidden transition-all hover:shadow-md',
        isExecutive && 'ring-2 ring-orange-200'
      )}
    >
      <CardHeader
        className={cn(
          'flex flex-row items-center justify-between pb-3 border-b border-slate-100',
          isExecutive && 'bg-gradient-to-r from-orange-500 to-amber-500'
        )}
      >
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'p-2.5 rounded-xl',
              isExecutive ? 'bg-white/20 text-white' : cn(cfg.bg, cfg.tone)
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <CardTitle
              className={cn(
                'text-sm font-black uppercase tracking-tight',
                isExecutive ? 'text-white' : 'text-slate-900'
              )}
            >
              {position.label}
            </CardTitle>
            <Badge
              className={cn(
                'mt-1 text-[9px] font-black uppercase tracking-widest border',
                isExecutive
                  ? 'bg-white/20 text-white border-white/30'
                  : LEVEL_BADGE[position.level]
              )}
            >
              {LEVEL_LABEL[position.level]}
            </Badge>
          </div>
        </div>
        <Button
          size="sm"
          variant={isExecutive ? 'secondary' : 'outline'}
          className="rounded-xl font-bold h-9 text-xs"
          onClick={onManage}
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          จัดการ
        </Button>
      </CardHeader>

      <CardContent className="space-y-3 pt-4">
        {/* Employees + per-employee LINE link */}
        <SectionRow
          title="พนักงาน"
          icon={<Users className="h-3.5 w-3.5" />}
          count={position.employeeIds.length}
        >
          {position.employeeIds.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic">
              ยังไม่มีพนักงาน — กด "จัดการ" เพื่อเพิ่ม
            </p>
          ) : (
            <div className="space-y-2">
              {position.employeeIds.map((eid) => {
                const emp = employeesMap.get(eid);
                const name = emp
                  ? `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim() ||
                    emp.email ||
                    eid
                  : eid;
                const link = linkByEmpId.get(eid);
                return (
                  <div
                    key={eid}
                    className="flex items-center gap-2 p-2 rounded-xl border border-slate-100 bg-slate-50/40"
                  >
                    <Avatar className="h-8 w-8 ring-2 ring-white shrink-0">
                      <AvatarImage src={emp?.photoURL || ''} />
                      <AvatarFallback className="text-[10px] font-bold bg-slate-200 text-slate-600">
                        {(emp?.firstName?.[0] ?? '?').toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{name}</p>
                      {link ? (
                        <p className="text-[10px] text-slate-500 truncate flex items-center gap-1">
                          <Smartphone size={10} className="text-green-500 shrink-0" />
                          <span className="font-bold truncate">
                            {link.socialUserName || link.socialUserId}
                          </span>
                        </p>
                      ) : (
                        <p className="text-[10px] text-slate-400 italic">ยังไม่ผูก LINE</p>
                      )}
                    </div>
                    {link ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-rose-500 hover:bg-rose-50 shrink-0"
                        onClick={() => onUnlink(eid)}
                        title="Unlink LINE"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-xl text-[10px] font-black uppercase tracking-widest gap-1 shrink-0 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                        onClick={() => onOpenLink(eid, name)}
                      >
                        <Link2 className="h-3 w-3" />
                        Link LINE
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-slate-400 hover:text-rose-600 shrink-0"
                      onClick={() => onRemoveEmployee(eid)}
                      title="ลบพนักงานออกจาก card"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </SectionRow>

        {/* Documents row */}
        <SectionRow
          title="เอกสาร AI"
          icon={<FileText className="h-3.5 w-3.5" />}
          count={position.documentIds.length}
        >
          {position.documentIds.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic">
              (ใช้เอกสารทั่วไปทั้งหมดของ Data Bot)
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {position.documentIds.map((did) => {
                const doc = documentsMap.get(did);
                const name = doc?.name || did;
                return (
                  <Chip
                    key={did}
                    label={name}
                    onRemove={() => onRemoveDocument(did)}
                    tone="amber"
                  />
                );
              })}
            </div>
          )}
        </SectionRow>
      </CardContent>
    </Card>
  );
}

function SectionRow({
  title,
  icon,
  count,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-slate-500 mb-1.5">
        {icon}
        <span className="text-[10px] font-black uppercase tracking-widest">
          {title}
          <span className="ml-1 text-slate-300">({count})</span>
        </span>
      </div>
      <div>{children}</div>
    </div>
  );
}

function Chip({
  label,
  onRemove,
  tone,
}: {
  label: string;
  onRemove: () => void;
  tone: 'indigo' | 'emerald' | 'amber';
}) {
  const toneClass = {
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
  }[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold max-w-[200px]',
        toneClass
      )}
    >
      <span className="truncate">{label}</span>
      <button
        onClick={onRemove}
        className="text-current/60 hover:text-rose-600 transition-colors shrink-0"
        title="ลบ"
        type="button"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
