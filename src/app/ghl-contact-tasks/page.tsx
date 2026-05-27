'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Search, ClipboardList, Calendar, CheckCircle2, Clock, AlertCircle, ExternalLink, Loader2, Save, Building, ShieldCheck, ArrowLeft, Plus, Edit2, X, User, FileJson, RefreshCw } from 'lucide-react';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, Role, UserProfile, GHLUser } from '@/lib/types';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import dynamic from 'next/dynamic';
import { format } from 'date-fns';

// Import ReactQuill dynamically to avoid SSR issues
const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

const GhlContactTasksPage = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const branchId = searchParams.get('branchId');

  // State for API keys and settings
  const [apiType, setApiType] = useState<'v1' | 'v2'>('v1');
  const [tasksV1ApiKey, setTasksV1ApiKey] = useState('');
  const [tasksV2ApiKey, setTasksV2ApiKey] = useState('');
  const [locationId, setLocationId] = useState('');

  const [contactId, setContactId] = useState('');
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(!branchId);

  // Task Dialog States
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskDueTime, setTaskDueTime] = useState('08:00');
  const [taskBody, setTaskBody] = useState('');
  const [taskAssignedTo, setTaskAssignedTo] = useState('');
  const [isSavingTask, setIsSavingTask] = useState(false);

  // JSON Viewer State
  const [isJsonDialogOpen, setIsJsonDialogOpen] = useState(false);
  const [selectedTaskForJson, setSelectedTaskForJson] = useState<any | null>(null);

  // Quill Modules Configuration
  const modules = useMemo(() => ({
    toolbar: [
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'color': [] }, { 'background': [] }],
      [{ 'list': 'ordered' }, { 'list': 'bullet' }],
      ['link'],
      ['clean']
    ],
  }), []);

  const branchQuery = useMemoFirebase(() => (
    (firestore && branchId && user) ? doc(firestore, 'branches', branchId) : null
  ), [firestore, branchId, user]);

  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
  const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  // Fetch GHL Users to resolve staff names
  const ghlUsersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId || !user) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'));
  }, [firestore, branchId, user]);

  const { data: ghlUsers } = useCollection<GHLUser>(ghlUsersQuery);

  const usersLookupMap = useMemo(() => {
    const map = new Map<string, string>();
    ghlUsers?.forEach(u => map.set(u.id, u.name));
    return map;
  }, [ghlUsers]);

  const canManageApiConnections = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
        const permissions = JSON.parse(userRole.permissions);
        return !!permissions.manage_api_connections;
    } catch (e) {
        return false;
    }
  }, [user, userProfile, roles]);

  const fetchTasks = useCallback(async (cId: string) => {
    let keyToUse = '';
    let locIdToUse = '';

    if (apiType === 'v1') {
      keyToUse = tasksV1ApiKey;
    } else {
      keyToUse = tasksV2ApiKey;
      locIdToUse = locationId;
    }
    
    if (!keyToUse || !cId) {
      setError('API Key และ Contact ID ไม่สมบูรณ์');
      return;
    }
    if (apiType === 'v2' && !locIdToUse) {
        setError('Location ID is required for API v2');
        return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const url = `/api/ghl/tasks?contactId=${cId}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'x-ghl-api-key': keyToUse,
          'x-ghl-api-version': apiType,
          'x-ghl-location-id': locIdToUse,
        }
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || 'ไม่สามารถดึงข้อมูลได้ โปรดตรวจสอบ API Key หรือ Contact ID');
      }

      const data = await response.json();
      setTasks(data.tasks || []);
      setShowConfig(false);
    } catch (err: any) {
      setError(err.message);
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, [apiType, tasksV1ApiKey, tasksV2ApiKey, locationId]);

  useEffect(() => {
    const idFromUrl = searchParams.get('contactId');
    if (idFromUrl) {
      setContactId(idFromUrl);
      if ((apiType === 'v1' && tasksV1ApiKey) || (apiType === 'v2' && tasksV2ApiKey && locationId)) {
        fetchTasks(idFromUrl);
      }
    } else {
        setTasks([]);
    }
  }, [searchParams, apiType, tasksV1ApiKey, tasksV2ApiKey, locationId, fetchTasks]);

  useEffect(() => {
    if (isBranchLoading || !branch) return;
    
    setTasksV1ApiKey(branch.tasksApiKey || '');
    setTasksV2ApiKey(branch.tasksV2ApiKey || '');
    setLocationId(branch.contactsLocationId || '');
    
    if (branch.tasksV2ApiKey && branch.contactsLocationId) {
        setApiType('v2');
    } else {
        setApiType('v1');
    }
  }, [branch, isBranchLoading]);

  const handleSaveKey = async () => {
      if (!branchId || !firestore) return;
      setSaving(true);
      setError(null);

      let dataToUpdate: Partial<Branch> = {};

      if (apiType === 'v1') {
        if (!tasksV1ApiKey.trim()) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key (v1) is required.' });
            setSaving(false);
            return;
        }
        dataToUpdate = { tasksApiKey: tasksV1ApiKey.trim(), tasksV2ApiKey: '' };
      } else {
        if (!tasksV2ApiKey.trim() || !locationId.trim()) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key (v2) and Location ID are required.' });
            setSaving(false);
            return;
        }
        dataToUpdate = { 
            notesApiKey: '',
            tasksV2ApiKey: tasksV2ApiKey.trim(),
            contactsLocationId: locationId.trim()
        };
      }

      try {
          const branchDocRef = doc(firestore, 'branches', branchId);
          await updateDoc(branchDocRef, dataToUpdate);
          toast({ title: "Branch API Settings Saved!" });
          setShowConfig(false);
      } catch(e: any) {
          toast({ variant: "destructive", title: "Error saving key", description: e.message });
      } finally {
          setSaving(false);
      }
  }

  const handleOpenTaskDialog = (task: any = null) => {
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

    setTaskAssignedTo(task ? (task.assignedTo || task.assignedUserId || '') : '');
    setIsTaskDialogOpen(true);
  };

  const handleSaveTask = async () => {
    if (!taskTitle.trim()) {
      toast({ variant: 'destructive', title: 'กรุณากรอกหัวข้องาน' });
      return;
    }
    setIsSavingTask(true);
    try {
      const url = `/api/ghl/tasks?contactId=${contactId}${editingTask ? `&taskId=${editingTask.id}` : ''}`;
      
      let combinedDueDate = null;
      if (taskDueDate) {
          combinedDueDate = new Date(`${taskDueDate}T${taskDueTime || '08:00'}:00`).toISOString();
      }

      const payload = {
        title: taskTitle.trim(),
        body: taskBody,
        dueDate: combinedDueDate,
        completed: editingTask ? editingTask.completed : false,
        assignedTo: taskAssignedTo === 'unassigned' || !taskAssignedTo ? undefined : taskAssignedTo
      };

      const response = await fetch(url, {
        method: editingTask ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ghl-api-key': apiType === 'v1' ? tasksV1ApiKey : tasksV2ApiKey,
          'x-ghl-api-version': apiType,
          'x-ghl-location-id': locationId,
        },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error('Failed to save task');
      toast({ title: editingTask ? 'แก้ไขงานสำเร็จ' : 'เพิ่มงานสำเร็จ' });
      setIsTaskDialogOpen(false);
      fetchTasks(contactId);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsSavingTask(false);
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'ไม่ระบุ';
    return format(new Date(dateString), 'MMM d, yyyy HH:mm');
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 text-left">
      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: #f1f5f9;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
      `}</style>

      <header className="bg-white border-b border-slate-200 sticky top-0 z-10 text-left">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => router.back()} className="p-2 -ml-2 hover:bg-slate-100 rounded-full text-slate-500 transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="bg-blue-600 p-2 rounded-lg"><ClipboardList className="text-white w-5 h-5" /></div>
              <h1 className="text-xl font-bold tracking-tight text-slate-800 uppercase">GHL Task Explorer</h1>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {contactId && !showConfig && (
                <Button onClick={() => handleOpenTaskDialog()} className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg h-9 gap-2 font-bold px-4">
                    <Plus size={16} /> Add Task
                </Button>
            )}
            {canManageApiConnections && (
                <button onClick={() => setShowConfig(!showConfig)} className="text-sm font-medium text-blue-600 hover:text-blue-700">
                    {showConfig ? 'ปิดการตั้งค่า' : 'ตั้งค่า API'}
                </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 text-left">
        {branchId && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3">
                <Building className="h-5 w-5 text-blue-600" />
                <p className="text-sm text-blue-800">Viewing: <span className="font-semibold">{branch?.name || '...'}</span></p>
            </div>
        )}

        {showConfig && branchId && canManageApiConnections && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-8 animate-in fade-in slide-in-from-top-4 duration-300">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-left"><Search className="w-5 h-5 text-slate-400" /> API Configuration</h2>
            <div className="space-y-6">
                <div>
                    <Label className="text-sm font-medium text-gray-700 text-left">API Version</Label>
                    <RadioGroup value={apiType} onValueChange={(v) => setApiType(v as 'v1' | 'v2')} className="flex items-center gap-6 mt-2">
                        <div className="flex items-center space-x-2"><RadioGroupItem value="v1" id="v1" /><Label htmlFor="v1">v1</Label></div>
                        <div className="flex items-center space-x-2"><RadioGroupItem value="v2" id="v2" /><Label htmlFor="v2">v2 <ShieldCheck className="inline-block w-4 h-4 text-green-600 ml-1" /></Label></div>
                    </RadioGroup>
                </div>
                {apiType === 'v1' ? (
                     <div className="space-y-2"><label className="text-sm font-medium text-slate-600">Location API Key (v1)</label><Input type="password" value={tasksV1ApiKey} onChange={(e) => setTasksV1ApiKey(e.target.value)} placeholder="API Key" /></div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2"><label className="text-sm font-medium text-slate-600">Agency API Key (v2)</label><Input type="password" value={tasksV2ApiKey} onChange={(e) => setTasksV2ApiKey(e.target.value)} placeholder="v2 Key" /></div>
                        <div className="space-y-2"><label className="text-sm font-medium text-slate-600">Location ID</label><Input type="text" value={locationId} onChange={(e) => setLocationId(e.target.value)} placeholder="Location ID" /></div>
                    </div>
                )}
                <div className="space-y-2"><label className="text-sm font-medium text-slate-600">Contact ID</label><Input value={contactId} onChange={(e) => setContactId(e.target.value)} placeholder="Contact ID" disabled={!!searchParams.get('contactId')} /></div>
            </div>
            <div className="mt-6 flex flex-wrap gap-4">
              <Button onClick={() => fetchTasks(contactId)} disabled={loading} className="px-8"><Search className="w-4 h-4 mr-2" /> ดึงข้อมูลงาน</Button>
              <Button onClick={handleSaveKey} disabled={saving} variant="outline"><Save className="mr-2" size={16} /> Save Settings</Button>
            </div>
          </div>
        )}

        {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl mb-8 flex items-center gap-3"><AlertCircle className="w-5 h-5 flex-shrink-0" /><p className="text-sm">{error}</p></div>}

        {!loading && tasks.length > 0 ? (
          <div className="grid grid-cols-1 gap-4">
            {tasks.map((task: any) => (
              <div key={task.id} className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 hover:border-blue-300 transition-all group relative text-left">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <span className={cn("px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border", task.completed ? 'bg-green-100 text-green-700 border-green-200' : 'bg-amber-100 text-amber-700 border-amber-200')}>
                        {task.completed ? 'DONE' : 'PENDING'}
                      </span>
                      <h3 className="font-bold text-slate-800 text-lg group-hover:text-blue-600 transition-colors uppercase">{task.title || 'Untitled Task'}</h3>
                    </div>
                    {task.body && <div className="prose prose-sm max-w-none text-slate-600 mb-4 leading-relaxed" dangerouslySetInnerHTML={{ __html: task.body }} />}
                    <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-400">
                      <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded"><Calendar className="w-3.5 h-3.5" /> Due: {formatDate(task.dueDate)}</div>
                      {task.assignedTo && <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded"><User className="w-3.5 h-3.5" /> By: {usersLookupMap.get(task.assignedTo) || task.assignedTo}</div>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="icon" onClick={() => handleOpenTaskDialog(task)} className="text-slate-400 hover:text-blue-600 rounded-full h-10 w-10"><Edit2 size={16} /></Button>
                    <Button variant="ghost" size="icon" onClick={() => { setSelectedTaskForJson(task); setIsJsonDialogOpen(true); }} className="text-slate-400 hover:text-slate-900 rounded-full h-10 w-10"><FileJson size={16} /></Button>
                    {task.completed ? <CheckCircle2 className="w-6 h-6 text-green-500" /> : <Clock className="w-6 h-6 text-slate-300" />}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : !loading && !showConfig && branchId && (
          <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
            <ClipboardList className="w-12 h-12 text-slate-200 mx-auto mb-4" />
            <p className="text-slate-500 font-bold uppercase tracking-widest text-sm">No tasks found for this contact.</p>
          </div>
        )}

        {loading && (
          <div className="space-y-4">
            {[1, 2, 3].map(i => <div key={i} className="bg-white rounded-xl p-5 border border-slate-200 animate-pulse h-32" />)}
          </div>
        )}
      </main>

      <Dialog open={isTaskDialogOpen} onOpenChange={setIsTaskDialogOpen}>
        <DialogContent className="sm:max-w-2xl w-full flex flex-col p-0 bg-white border-none shadow-2xl overflow-hidden rounded-[2rem] text-left">
          <DialogHeader className="p-8 pb-6 bg-slate-50 border-b text-left shrink-0">
            <DialogTitle className="text-xl font-bold uppercase tracking-tight">{editingTask ? 'Edit Task' : 'New Task'}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-white">
            <div className="p-8 space-y-6">
              <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Title</Label><Input value={taskTitle} onChange={e => setTaskTitle(e.target.value)} className="rounded-xl h-12" /></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase text-slate-400 ml-1">กำหนดส่ง (DUE DATE)</Label>
                    <div className="grid grid-cols-2 gap-2">
                        <Input type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)} className="rounded-xl h-11" />
                        <Input type="time" value={taskDueTime} onChange={e => setTaskDueTime(e.target.value)} className="rounded-xl h-11" />
                    </div>
                  </div>
                  <div className="space-y-2 text-left"><Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Assignee</Label><Select value={taskAssignedTo} onValueChange={setTaskAssignedTo}>
                    <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Select staff..." /></SelectTrigger>
                    <SelectContent>{ghlUsers?.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent></Select></div>
              </div>
              <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-slate-400 ml-1">Description</Label><div className="rounded-xl overflow-hidden border border-slate-200"><ReactQuill theme="snow" value={taskBody} onChange={setTaskBody} /></div></div>
            </div>
          </div>
          <DialogFooter className="p-6 bg-slate-50 border-t gap-2 shrink-0">
            <Button variant="ghost" onClick={() => setIsTaskDialogOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest px-6 text-slate-900">Cancel</Button>
            <Button onClick={handleSaveTask} disabled={isSavingTask} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black uppercase text-[10px] tracking-widest px-10">
              {isSavingTask ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2" />} Save Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isJsonDialogOpen} onOpenChange={setIsJsonDialogOpen}>
        <DialogContent className="max-w-3xl rounded-[2.5rem] p-0 border-none shadow-2xl overflow-hidden bg-[#0F172A] text-emerald-400 text-left">
          <DialogHeader className="p-8 border-b border-white/5 text-left">
            <DialogTitle className="text-xl font-black uppercase tracking-tight text-white flex items-center gap-2"><FileJson size={20} /> Raw Task Payload</DialogTitle>
          </DialogHeader>
          <div className="p-8 bg-black/20 text-left">
            <div className="h-[60vh] overflow-y-auto custom-scrollbar rounded-xl text-left">
              <pre className="font-mono text-xs leading-relaxed p-4 bg-black/40 rounded-xl border border-white/5">{JSON.stringify(selectedTaskForJson, null, 2)}</pre>
            </div>
          </div>
          <DialogFooter className="p-6 black/40 border-t border-white/5"><Button variant="ghost" onClick={() => setIsJsonDialogOpen(false)} className="rounded-xl font-bold text-white hover:bg-white/10 uppercase text-[10px] tracking-widest">Close Viewer</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default GhlContactTasksPage;
