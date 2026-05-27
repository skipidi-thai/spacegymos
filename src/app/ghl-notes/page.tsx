'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Search, StickyNote, Calendar, AlertCircle, Clock, FileText, Loader2, User, Save, Building, ShieldCheck, ArrowLeft, Plus, Edit2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import dynamic from 'next/dynamic';

// Import ReactQuill dynamically to avoid SSR issues
const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false,
  loading: () => <div className="h-40 bg-slate-50 border rounded-xl animate-pulse flex items-center justify-center text-slate-400">Loading Editor...</div>
});
import 'react-quill-new/dist/quill.snow.css';

const GhlNotesPage = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const branchId = searchParams.get('branchId');

  // State for API keys and settings
  const [apiType, setApiType] = useState<'v1' | 'v2'>('v1');
  const [notesV1ApiKey, setNotesV1ApiKey] = useState('');
  const [notesV2ApiKey, setNotesV2ApiKey] = useState('');
  const [locationId, setLocationId] = useState('');

  const [contactId, setContactId] = useState('');
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(!branchId);

  // Note Dialog States
  const [isNoteDialogOpen, setIsNoteDialogOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<any | null>(null);
  const [noteBody, setNoteBody] = useState('');
  const [noteUserId, setNoteUserId] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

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
        console.error("Error parsing permissions", e);
        return false;
    }
  }, [user, userProfile, roles]);


  useEffect(() => {
    setNotesV1ApiKey('');
    setNotesV2ApiKey('');
    setLocationId('');
    setNotes([]);
    setShowConfig(!branchId);
    if (isBranchLoading || !branch) return;
    setNotesV1ApiKey(branch.notesApiKey || '');
    setNotesV2ApiKey(branch.notesV2ApiKey || '');
    setLocationId(branch.contactsLocationId || '');
    if (branch.notesV2ApiKey && branch.contactsLocationId) {
        setApiType('v2');
    } else {
        setApiType('v1');
    }
  }, [branchId, branch, isBranchLoading]);


  const handleSaveKey = async () => {
      if (!branchId || !firestore) {
        toast({ variant: "destructive", title: "Cannot save", description: "Branch not selected."});
        return;
      }
      
      setSaving(true);
      setError(null);

      let dataToUpdate: Partial<Branch> = {};

      if (apiType === 'v1') {
        if (!notesV1ApiKey.trim()) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key (v1) is required.' });
            setSaving(false);
            return;
        }
        dataToUpdate = { notesApiKey: notesV1ApiKey.trim(), notesV2ApiKey: '' };
      } else { // v2
        if (!notesV2ApiKey.trim() || !locationId.trim()) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key (v2) and Location ID are required.' });
            setSaving(false);
            return;
        }
        dataToUpdate = { 
            notesApiKey: '',
            notesV2ApiKey: notesV2ApiKey.trim(),
            contactsLocationId: locationId.trim()
        };
      }

      try {
          const branchDocRef = doc(firestore, 'branches', branchId);
          await updateDoc(branchDocRef, dataToUpdate);
          toast({
              title: "Branch API Settings Saved!",
              description: `API settings for Notes (${apiType}) have been saved for branch "${branch?.name}".`,
          });
          setShowConfig(false);
      } catch(e: any) {
          console.error("Save Key Error:", e);
          toast({
            variant: "destructive",
            title: "Error saving key",
            description: e.message,
          });
      } finally {
          setSaving(false);
      }
  }

  const fetchNotes = useCallback(async (cId: string) => {
    let keyToUse = '';
    let locIdToUse = '';

    if (apiType === 'v1') {
      keyToUse = notesV1ApiKey;
    } else {
      keyToUse = notesV2ApiKey;
      locIdToUse = locationId;
    }

    if (!keyToUse || !cId) {
      setError('กรุณากรอก API Key และ Contact ID ให้ครบถ้วน');
      return;
    }
    if (apiType === 'v2' && !locIdToUse) {
        setError('Location ID is required for API v2');
        return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const url = `/api/ghl/notes?contactId=${cId}`;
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
      setNotes(data.notes || []);
      setShowConfig(false);
    } catch (err: any) {
      setError(err.message);
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, [apiType, notesV1ApiKey, notesV2ApiKey, locationId]);

  useEffect(() => {
    const idFromUrl = searchParams.get('contactId');
    if (idFromUrl) {
      setContactId(idFromUrl);
      if ((apiType === 'v1' && notesV1ApiKey) || (apiType === 'v2' && notesV2ApiKey && locationId)) {
        fetchNotes(idFromUrl);
      }
    } else {
      setNotes([]);
    }
  }, [searchParams, apiType, notesV1ApiKey, notesV2ApiKey, locationId, fetchNotes]);

  const handleOpenNoteDialog = (note: any = null) => {
    setEditingNote(note);
    // Keep HTML for the rich editor
    setNoteBody(note ? note.body : '');
    setNoteUserId(note ? (note.userId || '') : '');
    setIsNoteDialogOpen(true);
  };

  const handleSaveNote = async () => {
    // Check if body is empty (Quill often returns <p><br></p> when empty)
    const strippedBody = noteBody.replace(/<[^>]*>/g, '').trim();
    if (!strippedBody && !noteBody.includes('<img')) {
      toast({ variant: 'destructive', title: 'กรุณากรอกเนื้อหาบันทึก' });
      return;
    }

    setIsSavingNote(true);
    let keyToUse = apiType === 'v1' ? notesV1ApiKey : notesV2ApiKey;
    let locIdToUse = locationId;

    try {
      const method = editingNote ? 'PUT' : 'POST';
      const url = `/api/ghl/notes?contactId=${contactId}${editingNote ? `&noteId=${editingNote.id}` : ''}`;
      
      const payload = { 
        body: noteBody,
        userId: noteUserId === 'unassigned' || !noteUserId ? undefined : noteUserId
      };

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-ghl-api-key': keyToUse,
          'x-ghl-api-version': apiType,
          'x-ghl-location-id': locIdToUse,
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || 'Failed to save note to GHL');
      }

      toast({ title: editingNote ? 'แก้ไขบันทึกสำเร็จ' : 'เพิ่มบันทึกสำเร็จ' });
      setIsNoteDialogOpen(false);
      fetchNotes(contactId); // Refresh list
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsSavingNote(false);
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'ไม่ระบุ';
    return new Date(dateString).toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="min-h-screen bg-amber-50/50 font-sans text-slate-900">
      <style>{`
        .ql-container {
          min-height: 200px;
          font-family: inherit;
          font-size: 14px;
        }
        .ql-editor {
          min-height: 200px;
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

      <header className="bg-white border-b border-amber-100 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => router.back()} className="p-2 -ml-2 hover:bg-slate-100 rounded-full text-slate-500 transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="bg-amber-500 p-2 rounded-lg">
                <StickyNote className="text-white w-5 h-5" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-800">GHL Notes Explorer</h1>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {contactId && !showConfig && (
                <Button 
                    onClick={() => handleOpenNoteDialog()}
                    className="bg-amber-500 hover:bg-amber-600 text-white rounded-lg h-9 gap-2 font-bold px-4"
                >
                    <Plus size={16} /> Add Note
                </Button>
            )}
            {canManageApiConnections && (
                <button 
                    onClick={() => setShowConfig(!showConfig)}
                    className="text-sm font-medium text-amber-600 hover:text-amber-700 transition-colors"
                >
                    {showConfig ? 'ปิดการตั้งค่า' : 'ตั้งค่า API'}
                </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {branchId ? (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-3">
                <Building className="h-5 w-5 text-blue-600" />
                {isBranchLoading ? (
                <p className="text-sm text-blue-800">Loading branch info...</p>
                ) : branch ? (
                <p className="text-sm text-blue-800">
                    Viewing notes for branch: <span className="font-semibold">{branch.name}</span>
                </p>
                ) : (
                <p className="text-sm text-red-800">Branch with ID "{branchId}" not found.</p>
                )}
            </div>
        ): (
             <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
                <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Building className="w-8 h-8 text-slate-400" />
                </div>
                <h3 className="text-slate-800 font-semibold text-lg">Please select a branch</h3>
                <p className="text-slate-500 text-sm mt-1">Select a branch to view contact notes.</p>
            </div>
        )}
        {showConfig && branchId && canManageApiConnections && (
          <div className="bg-white rounded-2xl shadow-sm border border-amber-200 p-6 mb-8 animate-in fade-in slide-in-from-top-4 duration-300">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Search className="w-5 h-5 text-slate-400" />
              กำหนดข้อมูล API
            </h2>

             <div className="space-y-6">
                <div>
                    <Label className="text-sm font-medium text-gray-700">API Version</Label>
                    <RadioGroup value={apiType} onValueChange={(v) => setApiType(v as 'v1' | 'v2')} className="flex items-center gap-6 mt-2">
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="v1" id="v1-notes" />
                            <Label htmlFor="v1-notes" className="font-normal">v1 (Location API Key)</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="v2" id="v2-notes" />
                            <Label htmlFor="v2-notes" className="font-normal flex items-center gap-1.5">v2 (Agency/Private API) <ShieldCheck className="w-4 h-4 text-green-600" /></Label>
                        </div>
                    </RadioGroup>
                </div>
                 {apiType === 'v1' ? (
                     <div className="space-y-2 animate-in fade-in-50">
                        <label className="text-sm font-medium text-slate-600">Location API Key (v1)</label>
                        <input 
                          type="password"
                          value={notesV1ApiKey}
                          onChange={(e) => setNotesV1ApiKey(e.target.value)}
                          placeholder="API Key for this branch"
                          className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all"
                          disabled={isBranchLoading}
                        />
                      </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in-50">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-slate-600">Agency/Private API Key (v2)</label>
                            <input 
                              type="password"
                              value={notesV2ApiKey}
                              onChange={(e) => setNotesV2ApiKey(e.target.value)}
                              placeholder="v2 API Key"
                              className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                              disabled={isBranchLoading}
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-slate-600">Location ID</label>
                            <input 
                              type="text"
                              value={locationId}
                              onChange={(e) => setLocationId(e.target.value)}
                              placeholder="Location ID for this branch"
                              className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                              disabled={isBranchLoading}
                            />
                        </div>
                    </div>
                )}
                <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-600">Contact ID</label>
                    <input 
                      type="text"
                      value={contactId}
                      onChange={(e) => setContactId(e.target.value)}
                      placeholder="Contact ID ของลูกค้า"
                      className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all"
                      disabled={!!searchParams.get('contactId')}
                    />
                </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button 
                onClick={() => fetchNotes(contactId)}
                disabled={loading}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-medium rounded-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-sm shadow-amber-200"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                ดึงข้อมูล Note
              </button>
              <button
                  onClick={handleSaveKey}
                  disabled={saving || isBranchLoading}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                  {saving ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
                  Save for Branch
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl mb-8 flex items-center gap-3 text-left">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <p className="text-sm">{error}</p>
          </div>
        )}

        {!loading && notes.length > 0 ? (
          <div className="space-y-6">
            <div className="flex justify-between items-center px-1 text-left">
              <h3 className="text-slate-500 text-sm font-medium uppercase tracking-wider flex items-center gap-2 text-left">
                <FileText className="w-4 h-4" />
                บันทึกทั้งหมด ({notes.length})
              </h3>
            </div>
            
            <div className="grid grid-cols-1 gap-4 text-left">
              {notes.map((note: any) => (
                <div key={note.id} className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 hover:border-amber-300 transition-all group relative overflow-hidden text-left">
                  <div className="absolute top-0 left-0 w-1 h-full bg-amber-400"></div>
                  
                  <div className="pl-3 text-left">
                    <div className="flex justify-between items-start mb-4">
                        <div
                            className="prose prose-sm max-w-none text-slate-800 leading-relaxed font-medium flex-1 text-left"
                            dangerouslySetInnerHTML={{ __html: note.body || 'ไม่มีข้อความ' }}
                        />
                        <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => handleOpenNoteDialog(note)}
                            className="text-slate-400 hover:text-blue-600 h-8 w-8 p-0 rounded-full"
                        >
                            <Edit2 size={16} />
                        </Button>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 border-t border-slate-100 pt-3 mt-2 text-left">
                      <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{formatDate(note.dateAdded)}</span>
                      </div>
                      
                      {note.userId && (
                        <div className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5" />
                          <span>Author: {usersLookupMap.get(note.userId) || note.userId}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : !loading && !showConfig && branchId && (
          <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
            <div className="bg-amber-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
              <StickyNote className="w-8 h-8 text-amber-300" />
            </div>
            <h3 className="text-slate-800 font-semibold text-lg">ไม่พบบันทึก</h3>
            <p className="text-slate-500 text-sm mt-1">Contact นี้ยังไม่มี Note หรือข้อมูลถูกต้องหรือไม่?</p>
            {canManageApiConnections && (
              <button 
                onClick={() => setShowConfig(true)}
                className="mt-6 text-amber-600 text-sm font-medium hover:underline"
              >
                ตรวจสอบ Contact ID หรือ API Key
              </button>
            )}
          </div>
        )}

        {loading && (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl p-6 border border-slate-200 animate-pulse">
                <div className="h-4 bg-slate-100 rounded w-3/4 mb-3"></div>
                <div className="h-4 bg-slate-100 rounded w-1/2 mb-6"></div>
                <div className="h-3 bg-slate-100 rounded w-1/4"></div>
              </div>
            ))}
          </div>
        )}
      </main>

      <Dialog open={isNoteDialogOpen} onOpenChange={setIsNoteDialogOpen}>
        <DialogContent className="max-w-2xl rounded-2xl p-0 bg-white text-slate-900 border-none shadow-2xl overflow-hidden">
          <DialogHeader className="p-8 pb-6 border-b text-left">
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <div className="bg-amber-500 p-1.5 rounded-lg text-white">
                <StickyNote size={18} />
              </div>
              {editingNote ? 'แก้ไขบันทึก (Edit Note)' : 'เพิ่มบันทึกใหม่ (Add Note)'}
            </DialogTitle>
            <DialogDescription className="text-left">
              ระบุผู้บันทึกและจัดการเนื้อหาให้สวยงาม
            </DialogDescription>
          </DialogHeader>
          <div className="p-8 space-y-6 text-left">
            <div className="space-y-2 text-left">
              <Label className="font-bold text-[10px] uppercase text-slate-400 tracking-widest ml-1">พนักงานผู้บันทึก (Author)</Label>
              <Select value={noteUserId} onValueChange={setNoteUserId}>
                  <SelectTrigger className="h-11 rounded-xl border-slate-200">
                      <SelectValue placeholder="เลือกพนักงาน..." />
                  </SelectTrigger>
                  <SelectContent className="text-slate-900">
                      <SelectItem value="unassigned">- ไม่ระบุ -</SelectItem>
                      {ghlUsers?.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                  </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 text-left">
              <Label className="font-bold text-[10px] uppercase text-slate-400 tracking-widest ml-1">เนื้อหาบันทึก (Note Content)</Label>
              <div className="rounded-xl overflow-hidden border border-slate-200 shadow-sm text-left">
                <ReactQuill 
                  theme="snow"
                  value={noteBody}
                  onChange={setNoteBody}
                  modules={modules}
                  placeholder="พิมพ์ข้อความของคุณที่นี่..."
                />
              </div>
            </div>
          </div>
          <DialogFooter className="p-6 bg-slate-50 border-t gap-2 flex justify-end">
            <Button variant="ghost" onClick={() => setIsNoteDialogOpen(false)} disabled={isSavingNote} className="rounded-xl font-bold h-11 px-6">
              ยกเลิก
            </Button>
            <Button onClick={handleSaveNote} disabled={isSavingNote} className="bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold shadow-lg shadow-amber-200 min-w-[120px] h-11 px-8">
              {isSavingNote ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2" />}
              {editingNote ? 'อัปเดตข้อมูล' : 'บันทึกข้อมูล'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <footer className="max-w-5xl mx-auto px-4 py-10 text-center">
        <p className="text-slate-400 text-xs">
          ระบบจัดการบันทึกเชื่อมต่อโดยตรงกับ GoHighLevel API<br/>
          รองรับการจัดรูปแบบข้อความขั้นสูงเพื่อให้การสื่อสารภายในทีมชัดเจนยิ่งขึ้น
        </p>
      </footer>
    </div>
  );
};

export default GhlNotesPage;
