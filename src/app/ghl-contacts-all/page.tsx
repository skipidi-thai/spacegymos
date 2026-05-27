'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
    Users, Search, RefreshCw, AlertCircle, Phone, Mail, Tag, Settings, Database, Loader2, Info, ArrowDownCircle, Download, Save, ClipboardList, StickyNote, FileJson, Building, Activity, Plug, Unplug, Power, PowerOff,
    ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Calendar as CalendarIcon, X, Copy, Check, Plus, Edit, Trash2, ArrowUpDown, ArrowUp, ArrowDown, Filter, Link as LinkIcon
} from 'lucide-react';
import Link from 'next/link';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, setDoc, getDoc, updateDoc, writeBatch, collection, query, orderBy, deleteDoc, collectionGroup, getDocs, onSnapshot } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import type { Branch, Role, UserProfile, GHLContact, GHLUser, GhlOpportunity } from '@/lib/types';
import { format } from "date-fns"
import type { DateRange } from "react-day-picker"
import { cn } from '@/lib/utils';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { TaskManagementDialog } from '@/components/shared/task-management-dialog';
import { NoteManagementDialog } from '@/components/shared/note-management-dialog';

const GhlContactsAllPage = () => {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [date, setDate] = useState<DateRange | undefined>();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 15 });
  const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);
  const [selectedContactForJson, setSelectedContactForJson] = useState<GHLContact | null>(null);

  const [isTasksPopupOpen, setIsTasksPopupOpen] = useState(false);
  const [isNotesPopupOpen, setIsNotesPopupOpen] = useState(false);
  const [selectedContactForPopup, setSelectedContactForPopup] = useState<{id: string, name: string, branchId: string, phone?: string, email?: string} | null>(null);

  const [sortConfig, setSortConfig] = useState<{ key: 'name' | 'dateAdded'; direction: 'asc' | 'desc' }>({
    key: 'dateAdded',
    direction: 'desc'
  });

  const [allContactsRaw, setAllContactsRaw] = useState<any[]>([]);
  const [isLoadingContacts, setIsLoadingContacts] = useState(true);
  const [contactsError, setContactsError] = useState<any>(null);

  // --- Data Fetching ---
  const branchesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'branches'), orderBy('order', 'asc')) : null, [firestore, user]);
  const { data: branches, isLoading: isLoadingBranches } = useCollection<Branch>(branchesQuery);

  const branchesMap = useMemo(() => {
    const map = new Map<string, Branch>();
    branches?.forEach(b => map.set(b.id, b));
    return map;
  }, [branches]);

  // Fetching contacts with path information using native onSnapshot
  useEffect(() => {
    if (!firestore || !user) return;

    setIsLoadingContacts(true);
    const q = query(collectionGroup(firestore, 'ghl_contacts'), orderBy('dateAdded', 'desc'));
    
    const unsubscribe = onSnapshot(q, 
      (snapshot) => {
        const contacts = snapshot.docs.map(doc => {
            const data = doc.data();
            const path = doc.ref.path; // e.g., "branches/3/ghl_contacts/abc"
            const branchId = path.split('/')[1];
            return {
                ...data,
                id: doc.id,
                _branchId: branchId,
                _path: path
            };
        });
        setAllContactsRaw(contacts);
        setIsLoadingContacts(false);
        setContactsError(null);
      },
      (err) => {
        console.error("Error fetching collection group contacts:", err);
        setContactsError(err);
        setIsLoadingContacts(false);
      }
    );

    return () => unsubscribe();
  }, [firestore, user]);

  // --- Fetch Opportunities for Member Profile Link ---
  const opportunitiesQuery = useMemoFirebase(() => {
      if (!firestore || !user) return null;
      // Note: This requires a Firestore index for collection group 'ghl_opportunities'
      return collectionGroup(firestore, 'ghl_opportunities');
  }, [firestore, user]);
  
  const { data: allOpportunities } = useCollection<GhlOpportunity>(opportunitiesQuery);
  
  const contactToOppMap = useMemo(() => {
      const map = new Map<string, string>();
      allOpportunities?.forEach(opp => {
          const cId = opp.contact?.id || (opp as any).contactId;
          if (cId) map.set(cId, opp.id);
      });
      return map;
  }, [allOpportunities]);

  // --- Permissions ---
  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore!, 'employees', user.uid) : null), [firestore, user]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const canManage = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
        const permissions = JSON.parse(userRole.permissions);
        return !!permissions.manage_ghl_contacts_data;
    } catch (e) {
        return false;
    }
  }, [user, userProfile, roles]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: 'Copied!', description: text });
  };

  const handleDeleteFull = async (contact: any) => {
    const bId = contact._branchId;
    const branch = branchesMap.get(bId);
    if (!branch || !firestore) return;

    const apiKey = branch.contactsV2ApiKey || branch.contactsApiKey;
    const apiType = branch.contactsV2ApiKey ? 'v2' : 'v1';

    if (!apiKey) {
        toast({ variant: 'destructive', title: 'API Key Missing', description: `Branch ${branch.name} has no API key configured.` });
        return;
    }

    if (!window.confirm(`⚠️ You are about to PERMANENTLY delete ${contact.firstName} ${contact.lastName} from GHL and Firestore. Continue?`)) return;

    setDeletingId(contact.id);
    try {
        // 1. Delete from GHL
        const response = await fetch(`/api/ghl/contacts?contactId=${contact.id}`, {
            method: 'DELETE',
            headers: {
                'Accept': 'application/json',
                'x-ghl-api-key': apiKey,
                'x-ghl-api-version': apiType
            }
        });

        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.message || `GHL Error: ${response.status}`);
        }

        // 2. Delete from Firestore
        const docRef = doc(firestore, 'branches', bId, 'ghl_contacts', contact.id);
        await deleteDoc(docRef);

        toast({ title: 'Success', description: 'Contact deleted from both systems.' });
    } catch (err: any) {
        toast({ variant: 'destructive', title: 'Delete Failed', description: err.message });
    } finally {
        setDeletingId(null);
    }
  };

  // --- Filtering & Sorting ---
  const filteredContacts = useMemo(() => {
    let result = [...allContactsRaw];

    if (branchFilter !== 'all') {
        result = result.filter(c => c._branchId === branchFilter);
    }

    if (searchTerm) {
        const lower = searchTerm.toLowerCase();
        result = result.filter(c => 
            `${c.firstName || ''} ${c.lastName || ''}`.toLowerCase().includes(lower) ||
            (c.email || '').toLowerCase().includes(lower) ||
            (c.phone || '').toLowerCase().includes(lower) ||
            (c.id || '').toLowerCase().includes(lower)
        );
    }

    if (date?.from) {
        const from = new Date(date.from).getTime();
        const to = date.to ? new Date(date.to).getTime() + 86399999 : new Date(date.from).getTime() + 86399999;
        result = result.filter(c => {
            const contactDate = new Date(c.dateAdded).getTime();
            return contactDate >= from && contactDate <= to;
        });
    }

    // Apply Sorting
    result.sort((a, b) => {
        let comparison = 0;
        if (sortConfig.key === 'name') {
            const nameA = `${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
            const nameB = `${b.firstName || ''} ${b.lastName || ''}`.toLowerCase();
            comparison = nameA.localeCompare(nameB);
        } else if (sortConfig.key === 'dateAdded') {
            const dateA = new Date(a.dateAdded || 0).getTime();
            const dateB = new Date(b.dateAdded || 0).getTime();
            comparison = dateA - dateB;
        }
        return sortConfig.direction === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [allContactsRaw, searchTerm, branchFilter, date, sortConfig]);

  const paginatedContacts = useMemo(() => {
    return filteredContacts.slice(
      pagination.pageIndex * pagination.pageSize,
      (pagination.pageIndex + 1) * pagination.pageSize
    );
  }, [filteredContacts, pagination]);

  const pageCount = Math.ceil(filteredContacts.length / pagination.pageSize) || 1;

  useEffect(() => {
    setPagination(prev => ({ ...prev, pageIndex: 0 }));
  }, [searchTerm, branchFilter, date, sortConfig]);

  if (contactsError) {
      return (
          <div className="p-8 text-center min-h-[50vh] flex flex-col items-center justify-center">
              <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
              <h2 className="text-xl font-bold text-red-600 uppercase tracking-tight">Data Aggregation Error</h2>
              <p className="text-gray-500 mt-2 max-w-md">{contactsError.message}</p>
              <div className="mt-8 bg-amber-50 border border-amber-200 p-4 rounded-xl text-left max-w-lg">
                <p className="text-amber-800 font-bold text-xs uppercase tracking-widest mb-2">Required Action:</p>
                <p className="text-amber-700 text-sm"> หน้านี้ต้องการ **Firestore Index** สำหรับ Collection Group `ghl_contacts` และ `ghl_opportunities` กรุณาคลิก Link ใน Console Log เพื่อสร้าง Index นี้ใน Firebase Console</p>
              </div>
          </div>
      );
  }

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-800 text-left">
      <header className="bg-white shadow-sm sticky top-0 z-10 border-b">
        <div className="max-w-[1800px] mx-auto px-4 py-4 flex flex-col lg:flex-row justify-between items-center gap-4 text-left">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 p-2 rounded-lg text-white">
              <Users size={24} />
            </div>
            <div className="text-left">
                <h1 className="text-xl font-bold text-gray-900 text-left uppercase tracking-tight">Contact Branch All</h1>
                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest -mt-1">Consolidated View across all branches</p>
            </div>
          </div>

          <div className="flex flex-wrap w-full lg:w-auto items-center gap-2">
            <CustomDateRangePicker date={date} onDateChange={setDate} align="end" />
            
            <Select value={branchFilter} onValueChange={setBranchFilter}>
                <SelectTrigger className="w-full sm:w-[180px] h-10 rounded-lg border-gray-300">
                    <div className="flex items-center gap-2">
                        <Building size={14} className="text-gray-400" />
                        <SelectValue placeholder="All Branches" />
                    </div>
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="all">All Branches</SelectItem>
                    {branches?.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
            </Select>

            <div className="relative flex-grow md:flex-grow-0 text-left">
              <input
                type="text"
                placeholder="Search name, phone, id..."
                className="w-full md:w-64 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
            </div>
            
            {filteredContacts.length > 0 && (
                <Button variant="outline" size="icon" onClick={() => { setSelectedContactForJson(null); setIsJsonViewerOpen(true); }} className="h-10 w-10 border-gray-300" title="View Raw JSON">
                    <FileJson size={20} />
                </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1800px] mx-auto px-4 py-6 text-left">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden text-left">
          {isLoadingContacts ? (
             <div className="flex flex-col items-center justify-center p-20 text-gray-400">
                <Loader2 className="animate-spin mb-4 text-blue-600" size={48} />
                <p className="font-bold uppercase tracking-widest text-xs">Aggregating Contacts...</p>
             </div>
          ) : filteredContacts.length === 0 ? (
             <div className="flex flex-col items-center justify-center p-20 text-gray-400">
                <Users size={64} className="mb-4 opacity-20" />
                <p className="text-lg font-medium">No contacts found</p>
                <p className="text-sm">Try adjusting your search or filters</p>
             </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="p-4 font-black text-gray-400 text-[10px] uppercase tracking-widest w-12 text-center">#</th>
                    <th className="p-4 text-left cursor-pointer hover:bg-gray-100 transition-colors" onClick={() => setSortConfig(s => ({ key: 'name', direction: s.key === 'name' && s.direction === 'asc' ? 'desc' : 'asc' }))}>
                        <div className="flex items-center gap-2 font-black text-gray-400 text-[10px] uppercase tracking-widest">
                            Name {sortConfig.key === 'name' && (sortConfig.direction === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}
                        </div>
                    </th>
                    <th className="p-4 font-black text-gray-400 text-[10px] uppercase tracking-widest">Branch</th>
                    <th className="p-4 font-black text-gray-400 text-[10px] uppercase tracking-widest">Contact Info</th>
                    <th className="p-4 font-black text-gray-400 text-[10px] uppercase tracking-widest hidden md:table-cell">Tags</th>
                    <th className="p-4 text-left cursor-pointer hover:bg-gray-100 transition-colors" onClick={() => setSortConfig(s => ({ key: 'dateAdded', direction: s.key === 'dateAdded' && s.direction === 'asc' ? 'desc' : 'asc' }))}>
                        <div className="flex items-center gap-2 font-black text-gray-400 text-[10px] uppercase tracking-widest">
                            Added {sortConfig.key === 'dateAdded' && (sortConfig.direction === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}
                        </div>
                    </th>
                    <th className="p-4 font-black text-gray-400 text-[10px] uppercase tracking-widest text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginatedContacts.map((contact, idx) => {
                    const fullName = `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'Unknown';
                    const branch = branchesMap.get(contact._branchId);
                    const memberOppId = contactToOppMap.get(contact.id);
                    
                    return (
                      <tr key={contact.id + idx} className="hover:bg-blue-50/50 transition-colors group">
                        <td className="p-4 text-center text-gray-400 font-bold text-xs">{pagination.pageIndex * pagination.pageSize + idx + 1}</td>
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold text-xs border border-blue-200 shrink-0">
                                {contact.firstName?.[0]?.toUpperCase() || '?'}
                            </div>
                            <div>
                                {memberOppId ? (
                                    <Link 
                                        href={`/member-progress/${memberOppId}?branchId=${contact._branchId}`}
                                        className="font-bold text-blue-600 hover:underline flex items-center gap-1 group/link"
                                        title="View Member Profile"
                                    >
                                        <span className="truncate max-w-[150px] sm:max-w-[200px]">{fullName}</span>
                                        <LinkIcon size={12} className="opacity-0 group-hover/link:opacity-100 transition-opacity" />
                                    </Link>
                                ) : (
                                    <p className="font-bold text-gray-900 text-sm truncate max-w-[150px] sm:max-w-[200px]">{fullName}</p>
                                )}
                                <div className="flex items-center gap-1 text-[10px] text-gray-400 font-mono mt-0.5">
                                    <span className="truncate max-w-[80px]">{contact.id}</span>
                                    <Button variant="ghost" size="icon" className="h-4 w-4 p-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleCopy(contact.id)}><Copy size={10}/></Button>
                                </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-left">
                            <Badge variant="outline" className="bg-slate-50 font-bold text-[10px] border-slate-200 text-slate-600 uppercase tracking-tighter truncate max-w-[120px]">
                                {branch?.name || 'Loading...'}
                            </Badge>
                        </td>
                        <td className="p-4">
                            <div className="space-y-1">
                                {contact.email && (
                                    <a
                                        href={`mailto:${contact.email}?subject=${encodeURIComponent('SpaceGym - ติดต่อจากทีมงาน')}&body=${encodeURIComponent(`สวัสดีคุณ ${contact.firstName || ''} ${contact.lastName || ''},\n\n`)}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex items-center gap-2 text-xs text-blue-600 hover:text-blue-800 hover:underline transition-colors group"
                                        title={`ส่งอีเมลถึง ${contact.email}`}
                                    >
                                        <Mail size={12} className="text-blue-500 group-hover:text-blue-700 shrink-0" />
                                        <span className="truncate max-w-[120px]">{contact.email}</span>
                                    </a>
                                )}
                                {contact.phone && (
                                    <a
                                        href={`tel:${contact.phone}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex items-center gap-2 text-xs text-emerald-600 hover:text-emerald-800 hover:underline transition-colors group"
                                        title={`โทรหา ${contact.phone}`}
                                    >
                                        <Phone size={12} className="text-emerald-500 group-hover:text-emerald-700 shrink-0" />
                                        <span className="truncate max-w-[120px]">{contact.phone}</span>
                                    </a>
                                )}
                                {!contact.email && !contact.phone && <span className="text-[10px] text-gray-300 italic">No contact info</span>}
                            </div>
                        </td>
                        <td className="p-4 hidden md:table-cell">
                           <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {Array.isArray(contact.tags) && contact.tags.length > 0 ? contact.tags.slice(0, 3).map((tag: string, i: number) => (
                                <span key={i} className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-600 text-[9px] font-bold border border-blue-100 whitespace-nowrap truncate max-w-[80px]" title={tag}>{tag}</span>
                            )) : <span className="text-gray-300 text-[10px]">-</span>}
                            {contact.tags?.length > 3 && <span className="text-[9px] font-bold text-gray-400">+{contact.tags.length - 3}</span>}
                           </div>
                        </td>
                        <td className="p-4 text-xs text-gray-500 font-medium whitespace-nowrap">
                            {contact.dateAdded ? format(new Date(contact.dateAdded), 'dd MMM yy HH:mm') : '-'}
                        </td>
                        <td className="p-4">
                            <div className="flex items-center justify-center gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-blue-600" title="Tasks" onClick={() => { setSelectedContactForPopup({ id: contact.id, name: fullName, branchId: contact._branchId, phone: contact.phone, email: contact.email }); setIsTasksPopupOpen(true); }}><ClipboardList size={16} /></Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-amber-600" title="Notes" onClick={() => { setSelectedContactForPopup({ id: contact.id, name: fullName, branchId: contact._branchId, phone: contact.phone, email: contact.email }); setIsNotesPopupOpen(true); }}><StickyNote size={16} /></Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-gray-600" title="View JSON" onClick={() => { setSelectedContactForJson(contact); setIsJsonViewerOpen(true); }}><FileJson size={16} /></Button>
                                {canManage && (
                                    <Button variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-red-500" disabled={deletingId === contact.id} onClick={() => handleDeleteFull(contact)} title="Permanently Delete">
                                        {deletingId === contact.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 size={16} />}
                                    </Button>
                                )}
                            </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {filteredContacts.length > 0 && (
            <div className="flex items-center justify-between p-6 mt-6 bg-white rounded-xl border shadow-sm">
                <div className="text-[11px] font-black text-slate-400 uppercase tracking-widest">{filteredContacts.length} contacts found across all branches</div>
                <div className="flex items-center gap-6">
                    <div className="flex items-center gap-2">
                        <p className="text-[11px] font-black text-slate-400 uppercase">Per page</p>
                        <Select value={`${pagination.pageSize}`} onValueChange={(v) => setPagination(p => ({ ...p, pageSize: Number(v), pageIndex: 0 }))}>
                            <SelectTrigger className="h-8 w-20 rounded-lg text-xs font-bold border-gray-300"><SelectValue placeholder={pagination.pageSize} /></SelectTrigger>
                            <SelectContent><SelectItem value="15">15</SelectItem><SelectItem value="30">30</SelectItem><SelectItem value="50">50</SelectItem><SelectItem value="100">100</SelectItem></SelectContent>
                        </Select>
                    </div>
                    <div className="text-[11px] font-black uppercase bg-slate-100 px-3 py-1.5 rounded-lg text-slate-600">Page {pagination.pageIndex + 1} / {pageCount}</div>
                    <div className="flex items-center gap-1">
                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(p => ({ ...p, pageIndex: 0 }))} disabled={pagination.pageIndex === 0}><ChevronsLeft size={16}/></Button>
                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(p => ({ ...p, pageIndex: p.pageIndex - 1 }))} disabled={pagination.pageIndex === 0}><ChevronLeft size={16}/></Button>
                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(p => ({ ...p, pageIndex: p.pageIndex + 1 }))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronRight size={16}/></Button>
                        <Button variant="outline" className="h-8 w-8 p-0" onClick={() => setPagination(p => ({ ...p, pageIndex: pageCount - 1 }))} disabled={pagination.pageIndex >= pageCount - 1}><ChevronsRight size={16}/></Button>
                    </div>
                </div>
            </div>
        )}
      </main>

      {/* JSON Viewer Dialog */}
      <Dialog open={isJsonViewerOpen} onOpenChange={setIsJsonViewerOpen}>
        <DialogContent className="max-w-4xl text-left bg-white rounded-2xl overflow-hidden p-0 border-none shadow-2xl">
          <DialogHeader className="p-8 pb-4 bg-gray-50 border-b">
              <DialogTitle className="text-2xl font-black uppercase tracking-tight">Raw Technical Data</DialogTitle>
              <DialogDescription className="text-gray-400 font-bold text-xs uppercase tracking-widest mt-1">JSON response from GHL / Firestore</DialogDescription>
          </DialogHeader>
          <div className="p-8">
            <div className="bg-slate-900 rounded-xl p-6 max-h-[60vh] overflow-auto shadow-inner border border-white/5">
                <pre className="text-[11px] font-mono text-emerald-400 leading-relaxed">{JSON.stringify(selectedContactForJson || filteredContacts, null, 2)}</pre>
            </div>
          </div>
          <div className="p-6 bg-gray-50 border-t flex justify-end">
            <Button variant="ghost" onClick={() => setIsJsonViewerOpen(false)} className="font-bold uppercase text-[10px] tracking-widest">Close</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Task Management Popup */}
      <TaskManagementDialog
        isOpen={isTasksPopupOpen}
        onOpenChange={setIsTasksPopupOpen}
        contactId={selectedContactForPopup?.id}
        contactName={selectedContactForPopup?.name || ''}
        branch={branchesMap.get(selectedContactForPopup?.branchId || '')}
        ghlUsers={[]} 
        ghlUsersMap={new Map()}
      />

      {/* Note Management Popup */}
      <NoteManagementDialog
        isOpen={isNotesPopupOpen}
        onOpenChange={setIsNotesPopupOpen}
        contactId={selectedContactForPopup?.id}
        contactName={selectedContactForPopup?.name || ''}
        contactPhone={selectedContactForPopup?.phone}
        contactEmail={selectedContactForPopup?.email}
        branch={branchesMap.get(selectedContactForPopup?.branchId || '')}
        ghlUsers={[]}
        ghlUsersMap={new Map()}
      />
    </div>
  );
};

export default GhlContactsAllPage;
