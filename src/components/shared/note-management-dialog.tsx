'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { 
    Loader2, 
    StickyNote, 
    X, 
    Plus, 
    Save, 
    Edit2, 
    Trash2,
    Calendar,
    User,
    RefreshCw,
    Phone,
    UserCircle2
} from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import dynamic from 'next/dynamic';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GHLUser, UserProfile } from '@/lib/types';
import { useUser, useDoc, useFirestore, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400 text-center text-center">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

const quillModules = {
    toolbar: [
        [{ 'header': [1, 2, 3, false] }],
        ['bold', 'italic', 'underline', 'strike', 'blockquote'],
        [{ 'color': [] }, { 'background': [] }],
        [{'list': 'ordered'}, {'list': 'bullet'}, {'indent': '-1'}, {'indent': '+1'}],
        ['link', 'image'],
        ['clean']
    ],
};

// แปลงเนื้อหา note ให้คงบรรทัดว่าง / การเว้นบรรทัด เหมือนตอน edit
// รองรับทั้ง HTML จาก ReactQuill และข้อความ plain text ที่อาจมี \n
const formatNoteBody = (raw: string | null | undefined): string => {
    if (!raw) return '';
    let body = String(raw);

    // ถ้าไม่มี HTML tag เลย (plain text) → แปลง \n เป็น <br>
    const hasHtmlTag = /<\/?[a-z][\s\S]*?>/i.test(body);
    if (!hasHtmlTag) {
        return body
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map(line => line || '&nbsp;')
            .join('<br>');
    }

    // กรณี HTML: บาง backend (เช่น GHL) อาจ collapse <p></p> ว่างหรือ <p><br></p>
    // ให้แน่ใจว่าบรรทัดว่างยังคงอยู่
    body = body
        // <p></p> ว่าง → <p><br></p> เพื่อให้มีความสูง
        .replace(/<p>\s*<\/p>/gi, '<p><br></p>')
        // \n\n ใน HTML (เกิดจาก backend บางเจ้า) → ย่อหน้าใหม่
        .replace(/\n{2,}/g, '<br><br>')
        // \n เดี่ยวที่ไม่ได้อยู่ใน tag → <br>
        .replace(/([^>])\n(?!<)/g, '$1<br>');

    return body;
};

interface NoteManagementDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    contactId: string | undefined;
    contactName: string;
    contactPhone?: string;
    contactEmail?: string;
    branch: Branch | null | undefined;
    ghlUsers: GHLUser[];
    ghlUsersMap: Map<string, string>;
    initialNoteToEdit?: any;
    onSuccess?: () => void;
}

export function NoteManagementDialog({
    isOpen,
    onOpenChange,
    contactId,
    contactName,
    contactPhone,
    contactEmail,
    branch,
    ghlUsers,
    ghlUsersMap,
    initialNoteToEdit,
    onSuccess
}: NoteManagementDialogProps) {
    const { toast } = useToast();
    const { user } = useUser();
    const firestore = useFirestore();

    const [isLoading, setIsLoading] = useState(false);
    const [notes, setNotes] = useState<any[]>([]);
    
    const [isNoteFormOpen, setIsNoteFormOpen] = useState(false);
    const [editingNote, setEditingNote] = useState<any | null>(null);
    const [noteBody, setNoteBody] = useState('');
    const [noteUserId, setNoteUserId] = useState('');
    const [isSavingNote, setIsSavingNote] = useState(false);

    const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
    const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);

    const isDirectEdit = !!initialNoteToEdit;

    const getGHLHeaders = useCallback(() => {
        if (!branch) return null;
        const v2Key = branch.notesV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey || branch.calendarsApiKey;
        const locationId = branch.contactsLocationId || branch.opportunitiesLocationId || branch.calendarsLocationId || '';
        
        const apiKey = v2Key || branch.notesApiKey;
        const version = v2Key ? 'v2' : 'v1';

        if (!apiKey) return null;
        return {
            'x-ghl-api-key': apiKey,
            'x-ghl-api-version': version,
            'x-ghl-location-id': locationId,
            'Accept': 'application/json'
        };
    }, [branch]);

    const fetchNotes = useCallback(async () => {
        if (!contactId || !branch) return;
        setIsLoading(true);
        try {
            const headers = getGHLHeaders();
            if (!headers) throw new Error("Missing API configuration");
            const res = await fetch(`/api/ghl/notes?contactId=${contactId}`, { headers });
            if (res.ok) {
                const data = await res.json();
                setNotes(data.notes || []);
            }
        } catch (err) {
            console.error("Fetch Notes Error:", err);
        } finally {
            setIsLoading(false);
        }
    }, [contactId, branch, getGHLHeaders]);

    const handleOpenNoteForm = useCallback((note: any = null) => {
        setEditingNote(note);
        setNoteBody(note ? note.body : '');
        const defaultUser = note?.userId || userProfile?.ghlUserId || 'unassigned';
        setNoteUserId(defaultUser);
        setIsNoteFormOpen(true);
    }, [userProfile]);

    useEffect(() => {
        if (isOpen) {
            if (initialNoteToEdit) {
                handleOpenNoteForm(initialNoteToEdit);
            } else if (contactId) {
                fetchNotes();
            }
        } else {
            setIsNoteFormOpen(false);
            setEditingNote(null);
        }
    }, [isOpen, contactId, fetchNotes, initialNoteToEdit, handleOpenNoteForm]);

    const handleSaveNote = async () => {
        if (!contactId || !branch) return;
        
        const strippedBody = noteBody.replace(/<[^>]*>/g, '').trim();
        if (!strippedBody && !noteBody.includes('<img')) {
          toast({ variant: 'destructive', title: 'กรุณากรอกเนื้อหาบันทึก' });
          return;
        }

        setIsSavingNote(true);
        try {
            const headers = getGHLHeaders();
            if (!headers) throw new Error("Missing API configuration");

            const method = editingNote ? 'PUT' : 'POST';
            const url = `/api/ghl/notes?contactId=${contactId}${editingNote ? `&noteId=${editingNote.id}` : ''}`;
            
            const payload = { 
              body: noteBody,
              userId: noteUserId === 'unassigned' || !noteUserId ? undefined : noteUserId
            };

            const res = await fetch(url, {
                method,
                headers: { 
                  'x-ghl-api-key': headers['x-ghl-api-key'] as string,
                  'x-ghl-api-version': headers['x-ghl-api-version'] as string,
                  'x-ghl-location-id': headers['x-ghl-location-id'] as string,
                  'Content-Type': 'application/json' 
                },
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.message || 'Failed to save note to GHL');
            }

            toast({ title: editingNote ? 'แก้ไขบันทึกสำเร็จ' : 'เพิ่มบันทึกสำเร็จ' });
            setIsNoteFormOpen(false);
            if (isDirectEdit) onOpenChange(false);
            else fetchNotes();
            if (onSuccess) onSuccess();
        } catch (err: any) { 
            toast({ variant: 'destructive', title: 'Error', description: err.message });
        } finally { setIsSavingNote(false); }
    };

    const handleDeleteTask = async (noteId: string) => {
        if (!contactId || !branch) return;
        if (!confirm("ยืนยันการลบตัวบันทึกนี้?")) return;
        try {
            const headers = getGHLHeaders();
            const res = await fetch(`/api/ghl/notes?contactId=${contactId}&noteId=${noteId}`, { 
              method: 'DELETE', 
              headers: {
                'x-ghl-api-key': headers!['x-ghl-api-key'] as string,
                'x-ghl-api-version': headers!['x-ghl-api-version'] as string,
                'x-ghl-location-id': headers!['x-ghl-location-id'] as string,
                'Accept': 'application/json'
              } 
            });
            if (res.ok) {
                toast({ title: "ลบสำเร็จ" });
                fetchNotes();
                if (onSuccess) onSuccess();
            }
        } catch (err) { console.error(err); }
    };

    const renderFormContent = () => (
        <div className="flex flex-col flex-1 h-full min-h-0 bg-white text-slate-900 text-left">
            <style>{`
                .ql-container {
                  min-height: 200px;
                  height: 100%;
                  font-family: inherit;
                  font-size: 14px;
                  display: flex;
                  flex-direction: column;
                }
                .ql-editor {
                  min-height: 200px;
                  flex-grow: 1;
                }
                .ql-toolbar.ql-snow {
                  border-top-left-radius: 0.75rem;
                  border-top-right-radius: 0.75rem;
                  border-color: #e2e8f0;
                  background-color: #f8fafc;
                }
                .ql-container.ql-snow {
                  border-bottom-left-radius: 0.75rem;
                  border-bottom-right-radius: 0.75rem;
                  border-color: #e2e8f0;
                  background-color: white;
                }
                .ql-snow .ql-picker {
                    color: #475569;
                    font-weight: 600;
                }
                .ql-snow .ql-picker-options {
                    background-color: #ffffff;
                    border-color: #e2e8f0;
                    border-radius: 0.5rem;
                    box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1);
                    padding: 0.5rem;
                }
                .ql-snow .ql-picker.ql-expanded .ql-picker-options {
                    z-index: 10;
                }

            `}</style>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-8 text-slate-900">
                <div className="space-y-6 text-left">
                    {/* Contact Info Card – ทำให้เห็นว่ากำลังบันทึกโน้ตของลูกค้าคนไหน */}
                    <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50/80 to-orange-50/40 p-4 shadow-sm">
                        <p className="text-[9px] font-black uppercase text-amber-600 tracking-[0.2em] mb-3">
                            กำลังบันทึกโน้ตของลูกค้า
                        </p>
                        <div className="flex items-center gap-3 flex-wrap">
                            <div className="flex items-center gap-2 bg-white rounded-xl px-3 py-2 border border-amber-100 shadow-sm">
                                <UserCircle2 size={16} className="text-amber-500 shrink-0" />
                                <span className="text-sm font-black text-slate-800 uppercase tracking-tight">
                                    {contactName || '-'}
                                </span>
                            </div>
                            {contactPhone && (
                                <div className="flex items-center gap-2 bg-white rounded-xl px-3 py-2 border border-amber-100 shadow-sm">
                                    <Phone size={14} className="text-emerald-500 shrink-0" />
                                    <a
                                        href={`tel:${contactPhone}`}
                                        className="text-sm font-bold text-slate-700 hover:text-emerald-600 transition-colors"
                                    >
                                        {contactPhone}
                                    </a>
                                </div>
                            )}
                            {contactEmail && (
                                <div className="flex items-center gap-2 bg-white rounded-xl px-3 py-2 border border-amber-100 shadow-sm">
                                    <User size={14} className="text-blue-500 shrink-0" />
                                    <span className="text-xs font-bold text-slate-600 truncate max-w-[220px]">
                                        {contactEmail}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="space-y-2 text-left">
                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 mb-2 block text-left text-slate-900">พนักงานผู้บันทึก (Author)</Label>
                        <Select value={noteUserId} onValueChange={setNoteUserId}>
                            <SelectTrigger className="h-12 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900 text-left">
                                <SelectValue placeholder="เลือกพนักงาน..." />
                            </SelectTrigger>
                            <SelectContent className="text-slate-900 text-left">
                                <SelectItem value="unassigned" className="text-slate-900">- ไม่ระบุ -</SelectItem>
                                {ghlUsers.map(u => <SelectItem key={u.id} value={u.id} className="text-slate-900">{u.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2 text-left">
                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 mb-2 block text-left text-slate-900">เนื้อหาบันทึก (Rich Text)</Label>
                        <div className="rounded-xl overflow-hidden border border-slate-200 text-slate-900 text-left text-slate-900">
                            <ReactQuill 
                                theme="snow" 
                                value={noteBody} 
                                onChange={setNoteBody} 
                                placeholder="พิมพ์ข้อความของคุณที่นี่..." 
                                modules={quillModules}
                            />
                        </div>
                    </div>
                </div>
            </div>
            <DialogFooter className="p-6 bg-slate-50 border-t gap-2 shrink-0 flex justify-end items-center text-slate-900">
                <Button variant="ghost" onClick={() => isDirectEdit ? onOpenChange(false) : setIsNoteFormOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-8 text-slate-900">ยกเลิก</Button>
                <Button onClick={handleSaveNote} disabled={isSavingNote} className="rounded-xl font-black uppercase text-[10px] tracking-widest bg-amber-500 hover:bg-amber-600 text-white shadow-lg h-10 px-10 border-none flex items-center justify-center gap-2">
                    {isSavingNote ? <Loader2 className="animate-spin h-4 w-4" /> : <Save className="mr-2" size={14}/>}
                    บันทึกข้อมูล
                </Button>
            </DialogFooter>
        </div>
    );

    return (
        <React.Fragment>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="w-[95vw] max-w-4xl h-auto max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl border-none shadow-2xl bg-white text-slate-900 text-left">
                    <DialogHeader className={cn("p-8 pb-6 border-b text-left shrink-0", isDirectEdit ? "bg-white" : "bg-amber-50")}>
                        <div className="flex justify-between items-center text-slate-900 text-left">
                            <div className="text-left text-slate-900 text-left">
                                <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">
                                    {isDirectEdit ? <>แก้ไขบันทึก (Edit Note)</> : <><StickyNote size={20} className="text-amber-500" /> บันทึกทั้งหมด (NOTES LIST)</>}
                                </DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1 text-left">
                                    ผู้ติดต่อ: {contactName}
                                </DialogDescription>
                            </div>
                            {!isDirectEdit && (
                                <Button size="sm" onClick={() => handleOpenNoteForm()} className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold gap-2 text-xs uppercase border-none h-10 px-4"><Plus size={16} /> สร้างบันทึกใหม่</Button>
                            )}
                        </div>
                    </DialogHeader>
                    
                    {isDirectEdit ? renderFormContent() : (
                        <div className="flex-1 min-h-0 overflow-y-auto bg-white text-left">
                            <div className="p-8 pt-6 space-y-4 text-left text-slate-900 text-left">
                                {isLoading ? (
                                    <div className="flex flex-col items-center justify-center py-20 gap-4 text-center"><Loader2 className="h-10 w-10 animate-spin text-amber-500" /><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fetching Notes...</p></div>
                                ) : notes.length === 0 ? (
                                    <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 flex flex-col items-center gap-4 text-slate-900"><StickyNote size={48} /><p>No notes found</p></div>
                                ) : (
                                    <div className="space-y-4 text-left text-slate-900 text-left">
                                        <style>{`
                                            .note-display-content p {
                                                margin: 0 0 0.5em 0;
                                                min-height: 1.25em;
                                            }
                                            .note-display-content p:last-child {
                                                margin-bottom: 0;
                                            }
                                            .note-display-content p:empty,
                                            .note-display-content p:has(> br:only-child) {
                                                min-height: 1.25em;
                                                display: block;
                                            }
                                            .note-display-content br {
                                                display: block;
                                                content: "";
                                                margin-top: 0.25em;
                                            }
                                            .note-display-content ul,
                                            .note-display-content ol {
                                                margin: 0.5em 0;
                                                padding-left: 1.5em;
                                            }
                                            .note-display-content ul { list-style: disc; }
                                            .note-display-content ol { list-style: decimal; }
                                            .note-display-content blockquote {
                                                border-left: 3px solid #e2e8f0;
                                                padding-left: 0.75em;
                                                margin: 0.5em 0;
                                                color: #64748b;
                                            }
                                            .note-display-content h1,
                                            .note-display-content h2,
                                            .note-display-content h3 {
                                                font-weight: 700;
                                                margin: 0.5em 0 0.25em 0;
                                            }
                                            .note-display-content h1 { font-size: 1.5em; }
                                            .note-display-content h2 { font-size: 1.25em; }
                                            .note-display-content h3 { font-size: 1.1em; }
                                            .note-display-content a {
                                                color: #2563eb;
                                                text-decoration: underline;
                                            }
                                            .note-display-content img {
                                                max-width: 100%;
                                                height: auto;
                                                border-radius: 0.5rem;
                                                margin: 0.5em 0;
                                            }
                                        `}</style>
                                        {notes.map((note, idx) => (
                                            <div key={note.id || idx} className="p-5 rounded-2xl border border-slate-100 bg-white shadow-sm group hover:border-amber-200 transition-all text-left relative text-left">
                                                <div className="flex justify-between items-start mb-2 text-slate-900 text-left">
                                                    <div className="text-[9px] font-black text-amber-600 uppercase tracking-widest bg-amber-50 px-2.5 py-1 rounded-lg text-left text-slate-900 text-left">
                                                        {note.dateAdded ? format(new Date(note.dateAdded), 'dd MMM yyyy HH:mm') : '-'}
                                                    </div>
                                                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity text-slate-900 text-left">
                                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-blue-600" onClick={() => handleOpenNoteForm(note)}><Edit2 size={14}/></Button>
                                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-rose-600" onClick={() => handleDeleteTask(note.id)}><Trash2 size={14}/></Button>
                                                    </div>
                                                </div>
                                                <div
                                                    className="note-display-content text-sm text-slate-700 leading-relaxed font-medium max-w-none text-left text-slate-900"
                                                    dangerouslySetInnerHTML={{ __html: formatNoteBody(note.body) }}
                                                />
                                                <div className="flex items-center justify-end pt-3 mt-2 border-t border-slate-50 text-slate-900 text-left text-left">
                                                    {note.userId && (
                                                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tight text-slate-900 text-right">
                                                            By: {ghlUsersMap.get(note.userId) || note.userId}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {!isDirectEdit && (
                        <DialogFooter className="p-6 bg-slate-50 border-t flex justify-end shrink-0 text-slate-900 text-left"><Button variant="ghost" onClick={() => onOpenChange(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest text-slate-900 h-10 px-6">ปิดหน้าต่าง</Button></DialogFooter>
                    )}
                </DialogContent>
            </Dialog>

            {!isDirectEdit && (
                <Dialog open={isNoteFormOpen} onOpenChange={setIsNoteFormOpen}>
                    <DialogContent className="w-[95vw] max-w-2xl h-auto max-h-[90vh] rounded-2xl p-0 bg-white text-slate-900 border-none shadow-2xl overflow-hidden flex flex-col text-left">
                        <DialogHeader className="p-8 pb-6 bg-slate-50 border-b text-left shrink-0 text-slate-900">
                            <DialogTitle className="text-xl font-black uppercase tracking-tight text-left text-slate-900">
                                {editingNote ? 'แก้ไขบันทึก (Edit Note)' : 'สร้างบันทึกใหม่ (New Note)'}
                            </DialogTitle>
                            <DialogDescription className="text-slate-500 font-bold text-xs mt-2 text-left flex items-center gap-3 flex-wrap">
                                <span className="inline-flex items-center gap-1.5">
                                    <UserCircle2 size={14} className="text-amber-500" />
                                    <span className="text-slate-800 font-black uppercase tracking-tight">{contactName || '-'}</span>
                                </span>
                                {contactPhone && (
                                    <>
                                        <span className="text-slate-300">•</span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <Phone size={12} className="text-emerald-500" />
                                            <span className="font-bold text-slate-600">{contactPhone}</span>
                                        </span>
                                    </>
                                )}
                            </DialogDescription>
                        </DialogHeader>
                        {renderFormContent()}
                    </DialogContent>
                </Dialog>
            )}
        </React.Fragment>
    );
}
