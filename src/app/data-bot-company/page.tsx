'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  BookOpen,
  Upload,
  FileText,
  Trash2,
  Plus,
  Loader2,
  Power,
  PowerOff,
  Pencil,
  Save,
  X,
  FileCode2,
  Search,
  Sparkles,
  Database,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/firebase';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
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
import { cn } from '@/lib/utils';
import {
  saveCompanyKbDocument,
  updateCompanyKbDocument,
  deleteCompanyKbDocument,
  listCompanyKbDocuments,
} from '@/actions/data-bot-company-actions';
import type { CompanyKbDocument } from '@/lib/data-bot-company-types';
import { listCompanyPositions } from '@/actions/company-position-actions';
import type { CompanyPosition } from '@/lib/company-positions';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';

const formatBytes = (bytes: number) => {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
};

export default function DataBotCompanyPage() {
  const { toast } = useToast();
  const { user } = useUser();

  const [docs, setDocs] = useState<CompanyKbDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Upload / Create dialog
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newPositionIds, setNewPositionIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Edit dialog
  const [editing, setEditing] = useState<CompanyKbDocument | null>(null);
  const [editName, setEditName] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editPositionIds, setEditPositionIds] = useState<string[]>([]);

  // Available positions for tagging documents
  const [positions, setPositions] = useState<CompanyPosition[]>([]);

  // Delete confirm
  const [docToDelete, setDocToDelete] = useState<CompanyKbDocument | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadDocs = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await listCompanyKbDocuments();
      setDocs(list);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'โหลดข้อมูลไม่สำเร็จ', description: err.message });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDocs();
    // โหลด position list (สำหรับ tag เอกสาร)
    listCompanyPositions()
      .then((list) => setPositions(list))
      .catch(() => {});
  }, [loadDocs]);

  const handleFilePick = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.md')) {
      toast({
        variant: 'destructive',
        title: 'ไฟล์ไม่รองรับ',
        description: 'อัปโหลดได้เฉพาะไฟล์ .md เท่านั้น',
      });
      return;
    }
    const text = await file.text();
    setNewName(file.name.replace(/\.md$/i, ''));
    setNewContent(text);
    setIsAddOpen(true);
  };

  const handleSaveNew = async () => {
    if (!newName.trim() || !newContent.trim()) {
      toast({ variant: 'destructive', title: 'กรอกข้อมูลไม่ครบ' });
      return;
    }
    setIsSaving(true);
    try {
      const res = await saveCompanyKbDocument({
        name: newName.trim(),
        content: newContent,
        createdBy: user?.uid,
        positionIds: newPositionIds,
      });
      if (res.success) {
        toast({ title: 'บันทึกสำเร็จ', description: 'เอกสารถูกเพิ่มเข้า Knowledge Base แล้ว' });
        setIsAddOpen(false);
        setNewName('');
        setNewContent('');
        setNewPositionIds([]);
        await loadDocs();
      } else {
        toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: res.error });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setIsSaving(true);
    try {
      const res = await updateCompanyKbDocument({
        id: editing.id,
        name: editName,
        content: editContent,
        positionIds: editPositionIds,
      });
      if (res.success) {
        toast({ title: 'บันทึกสำเร็จ' });
        setEditing(null);
        await loadDocs();
      } else {
        toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: res.error });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleEnabled = async (doc: CompanyKbDocument) => {
    const res = await updateCompanyKbDocument({ id: doc.id, enabled: !doc.enabled });
    if (res.success) {
      toast({
        title: !doc.enabled ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว',
        description: !doc.enabled
          ? `บอทจะใช้ "${doc.name}" ในการตอบคำถาม`
          : `บอทจะไม่ใช้ "${doc.name}" ในการตอบ`,
      });
      await loadDocs();
    }
  };

  const handleDelete = async () => {
    if (!docToDelete) return;
    setIsDeleting(true);
    try {
      const res = await deleteCompanyKbDocument(docToDelete.id);
      if (res.success) {
        toast({ title: 'ลบเรียบร้อย' });
        setDocToDelete(null);
        await loadDocs();
      } else {
        toast({ variant: 'destructive', title: 'ลบไม่สำเร็จ', description: res.error });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const filtered = docs.filter((d) => d.name.toLowerCase().includes(search.toLowerCase()));
  const enabledCount = docs.filter((d) => d.enabled).length;
  const totalSize = docs.reduce((sum, d) => sum + (d.size || 0), 0);

  return (
    <div className="p-4 sm:p-8 space-y-8 bg-[#F8FAFC] min-h-screen text-slate-900 font-body text-left">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="text-left">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3 uppercase">
            <div className="bg-indigo-600 p-2.5 rounded-xl text-white shadow-lg shadow-indigo-600/20">
              <Database className="h-7 w-7" />
            </div>
            Data Bot Company
          </h1>
          <p className="text-slate-400 font-bold mt-1 uppercase text-[10px] tracking-widest">
            Knowledge Base (.md) สำหรับ Social Company Chatbot ใช้ตอบคำถามอัตโนมัติ
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,text/markdown"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFilePick(f);
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
          />
          <Button
            variant="outline"
            className="h-11 rounded-xl font-bold"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="mr-2 h-4 w-4" />
            อัปโหลด .md
          </Button>
          <Button
            className="h-11 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700"
            onClick={() => {
              setNewName('');
              setNewContent('');
              setIsAddOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            สร้างเอกสารใหม่
          </Button>
        </div>
      </div>

      {/* Info Alert */}
      <Alert className="bg-indigo-50 border-indigo-100 rounded-2xl">
        <Sparkles className="h-5 w-5 text-indigo-600" />
        <AlertTitle className="font-black uppercase tracking-tight text-indigo-800">
          วิธีใช้งาน
        </AlertTitle>
        <AlertDescription className="text-indigo-700 text-xs font-medium mt-1">
          อัปโหลดเอกสาร .md (เช่น คู่มือสินค้า, FAQ, นโยบาย, ข้อมูลบริษัท)
          เมื่อมีคนทักมาที่ LINE Company Chatbot ระบบจะแนบเนื้อหาทั้งหมดที่เปิดใช้งาน (Enabled)
          ส่งเข้าให้ AI เป็น context เพื่อตอบคำถามได้ตรงกับข้อมูลของบริษัท
        </AlertDescription>
      </Alert>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="border-none shadow-sm rounded-2xl">
          <CardContent className="pt-6">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">เอกสารทั้งหมด</p>
            <p className="text-3xl font-black text-slate-900 mt-1">{docs.length}</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-2xl">
          <CardContent className="pt-6">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">เปิดใช้งาน</p>
            <p className="text-3xl font-black text-emerald-600 mt-1">{enabledCount}</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm rounded-2xl">
          <CardContent className="pt-6">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ขนาดรวม</p>
            <p className="text-3xl font-black text-slate-900 mt-1">{formatBytes(totalSize)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input
          placeholder="ค้นหาเอกสาร..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-11 bg-white border-slate-200 rounded-xl"
        />
      </div>

      {/* List */}
      <Card className="border-none shadow-sm rounded-3xl bg-white">
        <CardHeader>
          <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            เอกสารใน Knowledge Base
          </CardTitle>
          <CardDescription className="text-xs">รายการเอกสาร .md ที่บอทใช้ตอบคำถาม</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FileCode2 className="h-12 w-12 text-slate-300 mb-3" />
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">
                ยังไม่มีเอกสาร
              </p>
              <p className="text-xs text-slate-400 mt-1">
                กดปุ่ม "อัปโหลด .md" หรือ "สร้างเอกสารใหม่" เพื่อเริ่มต้น
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((doc) => (
                <div
                  key={doc.id}
                  className={cn(
                    'flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all hover:shadow-sm',
                    doc.enabled
                      ? 'border-slate-100 bg-white'
                      : 'border-slate-100 bg-slate-50/50 opacity-70'
                  )}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div
                      className={cn(
                        'p-2.5 rounded-xl shrink-0',
                        doc.enabled ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-400'
                      )}
                    >
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-slate-900 truncate text-sm">{doc.name}</p>
                        {doc.enabled ? (
                          <Badge className="bg-emerald-50 text-emerald-600 border-emerald-100 text-[9px] font-black uppercase tracking-widest">
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-slate-400 border-slate-200 text-[9px] font-black uppercase tracking-widest">
                            Disabled
                          </Badge>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                        {formatBytes(doc.size)} · {doc.createdAt ? new Date(doc.createdAt).toLocaleString('th-TH') : '-'}
                      </p>
                      {doc.positionIds && doc.positionIds.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {doc.positionIds.slice(0, 4).map((pid) => {
                            const p = positions.find((x) => x.id === pid);
                            return (
                              <Badge
                                key={pid}
                                className="bg-indigo-50 text-indigo-700 border-indigo-100 text-[9px] font-black uppercase tracking-widest"
                              >
                                {p?.label ?? pid}
                              </Badge>
                            );
                          })}
                          {doc.positionIds.length > 4 && (
                            <Badge className="bg-slate-100 text-slate-500 border-slate-200 text-[9px] font-black">
                              +{doc.positionIds.length - 4}
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <Badge className="mt-1.5 bg-slate-50 text-slate-500 border-slate-200 text-[9px] font-black uppercase tracking-widest">
                          เอกสารทั่วไป (ทุกตำแหน่ง)
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Switch
                      checked={doc.enabled}
                      onCheckedChange={() => handleToggleEnabled(doc)}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-slate-400 hover:text-indigo-600"
                      onClick={() => {
                        setEditing(doc);
                        setEditName(doc.name.replace(/\.md$/i, ''));
                        setEditContent(doc.content);
                        setEditPositionIds(doc.positionIds || []);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-slate-400 hover:text-rose-600"
                      onClick={() => setDocToDelete(doc)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Create Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-3xl rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
              <FileCode2 className="h-5 w-5 text-indigo-600" />
              เพิ่มเอกสารใหม่
            </DialogTitle>
            <DialogDescription className="text-xs">
              ตั้งชื่อและกรอกเนื้อหา Markdown ที่จะใช้เป็น Knowledge Base ของบอท
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">ชื่อเอกสาร</label>
              <Input
                placeholder="เช่น product-faq"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1 h-11 rounded-xl"
              />
              <p className="text-[10px] text-slate-400 mt-1">นามสกุล .md จะถูกต่อให้อัตโนมัติ</p>
            </div>
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">เนื้อหา (Markdown)</label>
              <Textarea
                placeholder={'# หัวข้อ\n\n## รายละเอียด\n- ข้อมูล 1\n- ข้อมูล 2'}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                rows={16}
                className="mt-1 font-mono text-xs rounded-xl"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {Buffer.byteLength(newContent, 'utf8')} bytes
              </p>
            </div>

            {/* Position picker */}
            <PositionPicker
              positions={positions}
              value={newPositionIds}
              onChange={setNewPositionIds}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddOpen(false)} disabled={isSaving}>
              ยกเลิก
            </Button>
            <Button
              onClick={handleSaveNew}
              disabled={isSaving}
              className="bg-indigo-600 hover:bg-indigo-700"
            >
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              บันทึก
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-3xl rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
              <Pencil className="h-5 w-5 text-indigo-600" />
              แก้ไขเอกสาร
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">ชื่อเอกสาร</label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 h-11 rounded-xl"
              />
            </div>
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">เนื้อหา (Markdown)</label>
              <Textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={16}
                className="mt-1 font-mono text-xs rounded-xl"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {Buffer.byteLength(editContent, 'utf8')} bytes
              </p>
            </div>

            {/* Position picker */}
            <PositionPicker
              positions={positions}
              value={editPositionIds}
              onChange={setEditPositionIds}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={isSaving}>
              ยกเลิก
            </Button>
            <Button
              onClick={handleSaveEdit}
              disabled={isSaving}
              className="bg-indigo-600 hover:bg-indigo-700"
            >
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              บันทึก
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!docToDelete} onOpenChange={(o) => !o && setDocToDelete(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-black uppercase tracking-tight">
              ลบเอกสาร?
            </AlertDialogTitle>
            <AlertDialogDescription>
              คุณแน่ใจหรือไม่ว่าต้องการลบ <span className="font-bold text-slate-900">{docToDelete?.name}</span> ออกจาก Knowledge Base?
              การลบไม่สามารถย้อนกลับได้
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-rose-600 hover:bg-rose-700"
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              ลบ
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------
// PositionPicker — let admin tag a KB document to specific position(s).
// ถ้าไม่ติ๊กอะไรเลย → เอกสารเป็น "global" ใช้ได้ทุกตำแหน่ง
// ---------------------------------------------------------------
function PositionPicker({
  positions,
  value,
  onChange,
}: {
  positions: CompanyPosition[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else onChange([...value, id]);
  };

  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/40 p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <label className="text-[10px] font-black uppercase tracking-widest text-slate-600">
            จำกัดเฉพาะตำแหน่งหน้าที่
          </label>
          <p className="text-[10px] text-slate-400 mt-0.5">
            ไม่ติ๊กเลย = ใช้ได้ทั่วไป (ทุกตำแหน่ง). ติ๊ก = ใช้เฉพาะตำแหน่งที่เลือก
          </p>
        </div>
        {value.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-rose-600"
            onClick={() => onChange([])}
          >
            ล้างทั้งหมด
          </Button>
        )}
      </div>
      {positions.length === 0 ? (
        <p className="text-[11px] text-slate-400 italic py-3 text-center">
          ยังไม่มีตำแหน่ง — สร้างได้ที่หน้า "การเข้าถึงข้อมูลของพนักงาน"
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-auto pr-1">
          {positions.map((p) => {
            const checked = value.includes(p.id);
            return (
              <label
                key={p.id}
                className={cn(
                  'flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors',
                  checked
                    ? 'bg-indigo-50 border-indigo-200'
                    : 'bg-white border-slate-100 hover:border-indigo-100'
                )}
              >
                <Checkbox checked={checked} onCheckedChange={() => toggle(p.id)} />
                <span className="text-[11px] font-bold text-slate-700 truncate">{p.label}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
