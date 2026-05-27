'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { 
    Loader2, 
    ClipboardList, 
    X, 
    Plus, 
    Save, 
    Edit2, 
    Trash2,
    CheckSquare,
    Clock,
    Calendar,
    User,
    RefreshCw,
    CheckCircle2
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
import type { Branch, GHLUser } from '@/lib/types';
import { useFirestore } from '@/firebase';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400 text-center">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

interface TaskManagementDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    contactId: string | undefined;
    contactName: string;
    branch: Branch | null | undefined;
    ghlUsers: GHLUser[];
    ghlUsersMap: Map<string, string>;
    initialTaskToEdit?: any;
    onSuccess?: () => void;
}

const formatDateTime24h = (dateStr: string | undefined) => {
    if (!dateStr) return '-';
    try {
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '-';
        return format(d, 'MMM d, yyyy HH:mm');
    } catch (e) {
        return '-';
    }
};

export function TaskManagementDialog({
    isOpen,
    onOpenChange,
    contactId,
    contactName,
    branch,
    ghlUsers,
    ghlUsersMap,
    initialTaskToEdit,
    onSuccess
}: TaskManagementDialogProps) {
    const { toast } = useToast();
    const firestore = useFirestore();
    const [isLoading, setIsLoading] = useState(false);
    const [tasks, setTasks] = useState<any[]>([]);
    
    const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
    const [editingTask, setEditingTask] = useState<any | null>(null);
    const [taskTitle, setTaskTitle] = useState('');
    const [taskDueDate, setTaskDueDate] = useState('');
    const [taskDueTime, setTaskDueTime] = useState('08:00');
    const [taskBody, setTaskBody] = useState('');
    const [taskAssignedTo, setTaskAssignedTo] = useState('');
    const [taskCompleted, setTaskCompleted] = useState(false);
    const [isSavingTask, setIsSavingTask] = useState(false);

    const isDirectEdit = !!initialTaskToEdit;

    const getGHLHeaders = useCallback(() => {
        if (!branch) return null;
        const v2Key = branch.tasksV2ApiKey || branch.contactsV2ApiKey || branch.opportunitiesV2ApiKey || branch.calendarsApiKey;
        const locationId = branch.contactsLocationId || branch.opportunitiesLocationId || branch.calendarsLocationId || '';
        
        const apiKey = v2Key || branch.tasksApiKey;
        const version = v2Key ? 'v2' : 'v1';

        if (!apiKey) return null;
        return {
            'x-ghl-api-key': apiKey,
            'x-ghl-api-version': version,
            'x-ghl-location-id': locationId,
            'Accept': 'application/json'
        };
    }, [branch]);

    const fetchTasks = useCallback(async () => {
        if (!contactId || !branch) return;
        setIsLoading(true);
        try {
            const headers = getGHLHeaders();
            if (!headers) throw new Error("Missing API configuration");
            const res = await fetch(`/api/ghl/tasks?contactId=${contactId}`, { headers });
            if (res.ok) {
                const data = await res.json();
                setTasks(data.tasks || []);
            }
        } catch (err) {
            console.error("Fetch Tasks Error:", err);
        } finally {
            setIsLoading(false);
        }
    }, [contactId, branch, getGHLHeaders]);

    const handleOpenTaskForm = useCallback((task: any = null) => {
        setEditingTask(task);
        setTaskTitle(task ? task.title : '');
        setTaskBody(task ? (task.body || '') : '');
        
        if (task && task.dueDate) {
            const d = new Date(task.dueDate);
            setTaskDueDate(format(d, 'yyyy-MM-dd'));
            setTaskDueTime(format(d, 'HH:mm'));
        } else {
            setTaskDueDate(new Date().toISOString().split('T')[0]);
            setTaskDueTime('08:00');
        }

        setTaskAssignedTo(task ? (task.assignedTo || task.assignedUserId || 'unassigned') : 'unassigned');
        setTaskCompleted(task ? !!task.completed : false);
        setIsTaskFormOpen(true);
    }, []);

    useEffect(() => {
        if (isOpen) {
            if (initialTaskToEdit) {
                handleOpenTaskForm(initialTaskToEdit);
            } else if (contactId) {
                fetchTasks();
            }
        } else {
            setIsTaskFormOpen(false);
            setEditingTask(null);
        }
    }, [isOpen, contactId, fetchTasks, initialTaskToEdit, handleOpenTaskForm]);

    const handleSaveTask = async () => {
        if (!contactId || !branch) return;
        if (!taskTitle.trim()) {
            toast({ variant: 'destructive', title: 'กรุณากรอกหัวข้องาน' });
            return;
        }

        setIsSavingTask(true);
        try {
            const headers = getGHLHeaders();
            if (!headers) throw new Error("Missing API configuration");

            const isV2 = headers['x-ghl-api-version'] === 'v2';
            const locId = headers['x-ghl-location-id'] as string;
            const apiKey = headers['x-ghl-api-key'] as string;

            const url = `/api/ghl/tasks?contactId=${contactId}${editingTask ? `&taskId=${editingTask.id}` : ''}`;
            
            let combinedDueDate = null;
            if (taskDueDate) {
                combinedDueDate = new Date(`${taskDueDate}T${taskDueTime || '08:00'}:00`).toISOString();
            }

            const payload: any = {
                title: taskTitle.trim(),
                body: taskBody,
                dueDate: combinedDueDate,
                completed: taskCompleted,
                assignedTo: (taskAssignedTo === 'unassigned' || !taskAssignedTo) ? null : taskAssignedTo
            };

            const res = await fetch(url, {
                method: editingTask ? 'PUT' : 'POST', 
                headers: {
                    'Content-Type': 'application/json',
                    'x-ghl-api-key': apiKey,
                    'x-ghl-api-version': isV2 ? 'v2' : 'v1',
                    'x-ghl-location-id': locId || '',
                },
                body: JSON.stringify(payload)
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.message || 'Failed to save task');
            }

            if (firestore && branch.id) {
                const finalId = editingTask ? editingTask.id : (data.id || data.task?.id);
                if (finalId) {
                    const taskRef = doc(firestore, 'branches', branch.id, 'ghl_tasks', finalId);
                    await setDoc(taskRef, {
                        ...payload,
                        id: finalId,
                        contactId,
                        updatedAt: new Date().toISOString()
                    }, { merge: true });
                }
            }

            toast({ title: editingTask ? 'แก้ไขงานสำเร็จ' : 'เพิ่มงานสำเร็จ' });
            setIsTaskFormOpen(false);
            if (isDirectEdit) onOpenChange(false);
            else fetchTasks();
            if (onSuccess) onSuccess();
        } catch (err: any) { 
            toast({ variant: 'destructive', title: 'Error', description: err.message });
        } finally { setIsSavingTask(false); }
    };

    const handleDeleteTask = async (taskId: string) => {
        if (!contactId || !branch || !firestore) return;
        if (!confirm("ยืนยันการลบงานนี้?")) return;
        try {
            const headers = getGHLHeaders();
            const res = await fetch(`/api/ghl/tasks?contactId=${contactId}&taskId=${taskId}`, { method: 'DELETE', headers: headers! });
            
            if (res.ok) {
                const taskRef = doc(firestore, 'branches', branch.id, 'ghl_tasks', taskId);
                await deleteDoc(taskRef);

                toast({ title: "ลบสำเร็จ" });
                setTasks(prev => prev.filter(t => t.id !== taskId)); // Optimistic UI update
                if (onSuccess) onSuccess();

            } else {
                const errorData = await res.json().catch(() => ({ message: 'Failed to delete from GHL' }));
                throw new Error(errorData.message);
            }
        } catch (err: any) { 
            console.error(err);
            toast({ variant: 'destructive', title: 'Error deleting task', description: err.message });
        }
    };

    const renderFormContent = () => (
        <div className="flex flex-col h-full max-h-[calc(90vh-100px)] bg-white text-slate-900 text-left">
            <style>{`
                .ql-container {
                  min-height: 120px;
                  font-family: inherit;
                  font-size: 14px;
                }
                .ql-editor {
                  min-height: 120px;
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
            `}</style>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar text-slate-900">
                <div className="p-8 space-y-6 text-left">
                    <div className="space-y-2 text-left">
                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">สถานะ (STATUS)</Label>
                        <Select value={taskCompleted ? 'completed' : 'pending'} onValueChange={val => setTaskCompleted(val === 'completed')}>
                            <SelectTrigger className="h-12 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="text-slate-900">
                                <SelectItem value="pending" className="text-slate-900">PENDING (กำลังดำเนินการ)</SelectItem>
                                <SelectItem value="completed" className="text-slate-900">DONE (เสร็จสิ้น)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2 text-left">
                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">หัวข้องาน (TASK TITLE)</Label>
                        <Input value={taskTitle} onChange={e => setTaskTitle(e.target.value)} className="h-12 rounded-xl border-slate-200 bg-slate-50/50 font-bold text-slate-900" placeholder="ระบุหัวข้อสั้นๆ ของงาน" />
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                        <div className="space-y-2 text-left w-full">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">กำหนดส่ง (DUE DATE)</Label>
                            <div className="grid grid-cols-[1fr_auto] gap-2">
                                <Input type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)} className="h-12 rounded-xl border-slate-200 bg-slate-50/50 text-slate-900 w-full" />
                                <Input type="time" value={taskDueTime} onChange={e => setTaskDueTime(e.target.value)} className="h-12 rounded-xl border-slate-200 bg-slate-50/50 text-slate-900 w-[110px]" />
                            </div>
                        </div>
                        <div className="space-y-2 text-left">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">พนักงานผู้รับผิดชอบ</Label>
                            <Select value={taskAssignedTo || 'unassigned'} onValueChange={setTaskAssignedTo}>
                                <SelectTrigger className="h-12 rounded-xl border-slate-200 bg-slate-50/50 text-slate-900">
                                    <SelectValue placeholder="เลือกพนักงาน..." />
                                </SelectTrigger>
                                <SelectContent className="text-slate-900">
                                    <SelectItem value="unassigned" className="text-slate-900">Unassigned</SelectItem>
                                    {ghlUsers.map(u => <SelectItem key={u.id} value={u.id} className="text-slate-900">{u.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    
                    <div className="space-y-2 text-left">
                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">รายละเอียดงาน (DESCRIPTION)</Label>
                        <div className="rounded-xl overflow-hidden border border-slate-200 bg-white text-left">
                            <ReactQuill theme="snow" value={taskBody} onChange={setTaskBody} placeholder="รายละเอียดงานเพิ่มเติม..." />
                        </div>
                    </div>
                </div>
            </div>
            <DialogFooter className="p-6 bg-slate-50 border-t gap-2 shrink-0 flex justify-end items-center text-slate-900">
                <Button variant="ghost" onClick={() => isDirectEdit ? onOpenChange(false) : setIsTaskFormOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-10 px-8 text-slate-900">ยกเลิก</Button>
                <Button onClick={handleSaveTask} disabled={isSavingTask} className="rounded-xl font-black uppercase text-[10px] tracking-widest bg-blue-600 hover:bg-blue-700 text-white shadow-lg h-10 px-10 border-none flex items-center justify-center gap-2">
                    {isSavingTask ? <Loader2 className="animate-spin h-4 w-4" /> : <Save className="mr-2" size={14}/>}
                    บันทึกข้อมูล
                </Button>
            </DialogFooter>
        </div>
    );

    return (
        <React.Fragment>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-3xl w-[95vw] sm:w-[90vw] md:w-full h-[90vh] max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 text-left">
                    <DialogHeader className={cn("p-8 pb-6 border-b text-left shrink-0", isDirectEdit ? "bg-white" : "bg-blue-50")}>
                        <div className="flex justify-between items-center text-slate-900">
                            <div className="text-left text-slate-900 text-left">
                                <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">
                                    {isDirectEdit ? <>แก้ไขงาน (Edit Task)</> : <><ClipboardList size={20} className="text-blue-500" /> งานทั้งหมด (TASKS LIST)</>}
                                </DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1 text-left">
                                    ผู้ติดต่อ: {contactName}
                                </DialogDescription>
                            </div>
                            {!isDirectEdit && (
                                <Button size="sm" onClick={() => handleOpenTaskForm()} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold gap-2 text-xs uppercase border-none h-10 px-4"><Plus size={16} /> สร้างงานใหม่</Button>
                            )}
                        </div>
                    </DialogHeader>
                    
                    {isDirectEdit ? renderFormContent() : (
                        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-white text-left">
                            <div className="p-8 pt-6 space-y-4 text-left text-slate-900 text-left">
                                {isLoading ? (
                                    <div className="flex flex-col items-center justify-center py-20 gap-4 text-center"><Loader2 className="h-10 w-10 animate-spin text-blue-500" /><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fetching Tasks...</p></div>
                                ) : tasks.length === 0 ? (
                                    <div className="py-20 text-center text-slate-300 font-black uppercase tracking-widest opacity-30 flex flex-col items-center gap-4 text-slate-900"><ClipboardList size={48} /><p>No tasks found</p></div>
                                ) : (
                                    <div className="space-y-4 text-left text-slate-900 text-left">
                                        {tasks.map((task, idx) => (
                                            <div key={task.id || idx} className="p-6 rounded-2xl border border-slate-100 bg-white shadow-sm space-y-4 group hover:border-blue-200 transition-all text-left relative">
                                                <div className="flex items-center justify-between text-left">
                                                    <div className="flex items-center gap-3 text-left">
                                                        <Badge className={cn("px-3 py-1 rounded-full text-[9px] font-black uppercase text-white border-none shadow-sm", task.completed ? "bg-emerald-500" : "bg-orange-500")}>{task.completed ? 'DONE' : 'PENDING'}</Badge>
                                                        <h4 className="font-bold text-slate-800 text-sm line-clamp-1">{task.title}</h4>
                                                    </div>
                                                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-blue-600" onClick={() => handleOpenTaskForm(task)}><Edit2 size={14}/></Button>
                                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-rose-600" onClick={() => handleDeleteTask(task.id)}><Trash2 size={14}/></Button>
                                                    </div>
                                                </div>
                                                {task.body && <div className="text-xs text-slate-500 line-clamp-3 leading-relaxed text-left text-slate-900" dangerouslySetInnerHTML={{ __html: task.body }} />}
                                                <div className="flex flex-col gap-3 pt-3 border-t border-slate-50 text-left">
                                                    <div className="flex flex-wrap items-center gap-2 text-left">
                                                        <div className="flex items-center gap-1.5 bg-blue-50 px-2.5 py-1 rounded-lg text-left">
                                                            <Clock size={10} className="text-blue-600" />
                                                            <span className="text-[9px] font-black text-blue-600 uppercase tracking-widest">Due: {formatDateTime24h(task.dueDate)}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg text-left">
                                                            <Calendar size={10} className="text-slate-400" />
                                                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Created: {formatDateTime24h(task.dateAdded || task.createdAt)}</span>
                                                        </div>
                                                    </div>
                                                    {task.assignedTo && (
                                                        <div className="flex items-center gap-1.5 text-slate-500 text-left">
                                                            <User size={10} className="text-slate-400" />
                                                            <span className="text-[10px] font-bold uppercase tracking-tight text-left">Assignee: {ghlUsersMap.get(task.assignedTo) || task.assignedTo}</span>
                                                        </div>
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
                <Dialog open={isTaskFormOpen} onOpenChange={setIsTaskFormOpen}>
                    <DialogContent className="max-w-3xl w-[95vw] sm:w-[90vw] md:w-full h-[90vh] max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-[2rem] border-none shadow-2xl bg-white text-slate-900 text-left">
                        <DialogHeader className="p-8 pb-6 bg-slate-50 border-b text-left shrink-0 text-slate-900">
                            <DialogTitle className="text-xl font-black uppercase tracking-tight text-left text-slate-900">{editingTask ? 'แก้ไขงาน (Edit Task)' : 'สร้างงานใหม่ (New Task)'}</DialogTitle>
                        </DialogHeader>
                        {renderFormContent()}
                    </DialogContent>
                </Dialog>
            )}
        </React.Fragment>
    );
}
