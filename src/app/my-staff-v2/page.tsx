'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { 
    Users, Search, RefreshCw, AlertCircle, Settings, Database, Loader2, Save, Building, FileJson, ShieldCheck, Mail, Phone, Copy, Briefcase, Link2
} from 'lucide-react';
import { useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy, writeBatch, setDoc, where } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Branch, GHLUser, Role, UserProfile } from '@/lib/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const MyStaffV2Page = () => {
  const searchParams = useSearchParams();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { user: authUser } = useUser();

  const branchId = searchParams.get('branchId');

  const [usersV2ApiKey, setUsersV2ApiKey] = useState('');
  const [usersLocationId, setUsersLocationId] = useState('');

  const [fetchedGhlUsers, setFetchedGhlUsers] = useState<GHLUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showConfig, setShowConfig] = useState(!branchId);
  
  const [isJsonViewerOpen, setIsJsonViewerOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<GHLUser | null>(null);

  // --- Data Fetching ---
  const branchQuery = useMemoFirebase(() => (
    (firestore && branchId) ? doc(firestore, 'branches', branchId) : null
  ), [firestore, branchId]);
  const { data: branch, isLoading: isBranchLoading } = useDoc<Branch>(branchQuery);

  const usersQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return query(collection(firestore, 'branches', branchId, 'ghl_users'), orderBy('name', 'asc'));
  }, [firestore, branchId]);
  const { data: allGhlUsersFromFirestore, isLoading: isGhlFirestoreLoading } = useCollection<GHLUser>(usersQuery);

  const employeesQuery = useMemoFirebase(() => (firestore && authUser) ? collection(firestore, 'employees') : null, [firestore, authUser]);
  const { data: allEmployees, isLoading: isEmployeesLoading } = useCollection<UserProfile>(employeesQuery);
  
  const employees = useMemo(() => {
      if (!allEmployees) return [];
      return allEmployees;
  }, [allEmployees]);

  const userProfileQuery = useMemoFirebase(() => (authUser ? doc(firestore, 'employees', authUser.uid) : null), [firestore, authUser]);
  const rolesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'roles') : null, [firestore]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const canManage = useMemo(() => {
    if (authUser?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole || !userRole.permissions) return false;
    try {
        const permissions = JSON.parse(userRole.permissions);
        return !!permissions.manage_ghl_staff_data;
    } catch (e) {
        console.error("Error parsing permissions", e);
        return false;
    }
  }, [authUser, userProfile, roles]);
  
    const linkedEmployeeMap = useMemo(() => {
        if (!employees) return new Map();
        return new Map(employees.filter(e => e.ghlUserId).map(e => [e.ghlUserId, e]));
    }, [employees]);

  useEffect(() => {
    setFetchedGhlUsers([]);
    setShowConfig(!branchId);
    setError(null);
    setSearchTerm('');
    
    if (!isBranchLoading && branch) {
        setUsersV2ApiKey(branch.usersV2ApiKey || '');
        setUsersLocationId(branch.usersLocationId || '');
        if(!branch.usersV2ApiKey) setShowConfig(true);
    }
  }, [branchId, branch, isBranchLoading]);


  const handleSaveKeys = async () => {
    if (!firestore || !branchId) {
      toast({ variant: 'destructive', title: 'Cannot save', description: 'Branch not selected.' });
      return;
    }

    const dataToSave = {
        usersV2ApiKey: usersV2ApiKey.trim(),
        usersLocationId: usersLocationId.trim(),
    };

    if (!dataToSave.usersV2ApiKey) {
        toast({ variant: 'destructive', title: 'Validation Error', description: 'API Key is required.'});
        return;
    }

    setSaving(true);
    try {
        const branchDocRef = doc(firestore, 'branches', branchId);
        await updateDoc(branchDocRef, dataToSave);
        toast({
            title: `API Settings Saved for ${branch?.name}`,
            description: `Successfully saved credentials for My Staff.`,
        });
        setShowConfig(false);
    } catch (e: any) {
        console.error("Save Key Error:", e);
        setError('ไม่สามารถบันทึก API Key ได้: ' + e.message);
        toast({ variant: 'destructive', title: 'เกิดข้อผิดพลาด', description: 'ไม่สามารถบันทึก API Key ได้' });
    } finally {
        setSaving(false);
    }
  }

  const fetchUsers = useCallback(async () => {
    const keyToUse = usersV2ApiKey.trim();
    const locIdToUse = usersLocationId.trim();

    if (!keyToUse) {
        setError('Please provide the Agency/Private API Key.');
        return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const url = `/api/ghl/users${locIdToUse ? `?locationId=${locIdToUse}` : ''}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'x-ghl-api-key': keyToUse }
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Failed to fetch users (status: ${response.status})`);
      }

      const data = await response.json();
      setFetchedGhlUsers(data.users || []);
      if (data.users?.length > 0) {
        setShowConfig(false);
      } else {
        toast({ title: "No users found", description: "The API returned no users for the given credentials."})
      }
    } catch (err: any) {
      setError(err.message);
      setFetchedGhlUsers([]);
    } finally {
      setLoading(false);
    }
  }, [usersV2ApiKey, usersLocationId, toast]);

    const handleSyncToFirestore = async () => {
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }
        if (fetchedGhlUsers.length === 0) {
            toast({ variant: 'destructive', title: 'No Users to Sync', description: 'Please fetch users from GHL first.' });
            return;
        }
        setSyncing(true);
        const usersCollectionRef = collection(firestore, 'branches', branchId, 'ghl_users');
        try {
            const batch = writeBatch(firestore);
            fetchedGhlUsers.forEach(user => {
                const docRef = doc(usersCollectionRef, user.id);
                batch.set(docRef, JSON.parse(JSON.stringify(user)), { merge: true });
            });
            await batch.commit();

            toast({ title: 'Sync Successful', description: `${fetchedGhlUsers.length} users synced for ${branch?.name}.` });
            setFetchedGhlUsers([]);
        } catch (error: any) {
            toast({ 
                variant: 'destructive', 
                title: 'Sync Failed', 
                description: error.message,
            });
        } finally {
            setSyncing(false);
        }
    };
    
    const handleUpdateMissing = useCallback(async () => {
        const keyToUse = usersV2ApiKey.trim();
        const locIdToUse = usersLocationId.trim();
        if (!keyToUse) {
            setError('Please provide the Agency/Private API Key.');
            return;
        }
        if (!firestore || !branchId) {
            toast({ variant: 'destructive', title: 'Branch Not Selected' });
            return;
        }
        if (isGhlFirestoreLoading) {
            toast({ variant: 'destructive', title: 'Still loading data from storage.' });
            return;
        }
    
        setLoading(true);
        setError(null);
        toast({ title: `Checking for new users for ${branch?.name}...` });
    
        try {
            const url = `/api/ghl/users${locIdToUse ? `?locationId=${locIdToUse}` : ''}`;
            const response = await fetch(url, {
                method: 'GET',
                headers: { 'x-ghl-api-key': keyToUse }
            });
            if (!response.ok) throw new Error('Failed to fetch users from GHL.');

            const data = await response.json();
            const fetchedUsers: GHLUser[] = data.users || [];
    
            const firestoreUserIds = new Set((allGhlUsersFromFirestore || []).map(u => u.id));
            const newUsers = fetchedUsers.filter(user => !firestoreUserIds.has(user.id));
    
            if (newUsers.length > 0) {
                toast({ title: `Found ${newUsers.length} new users.`, description: "Syncing to storage..." });
                setSyncing(true);
                const usersCollectionRef = collection(firestore, 'branches', branchId, 'ghl_users');
                const batch = writeBatch(firestore);
                newUsers.forEach(user => {
                    const docRef = doc(usersCollectionRef, user.id);
                    batch.set(docRef, JSON.parse(JSON.stringify(user)), { merge: true });
                });
                await batch.commit();
                toast({ title: "Sync complete!", description: `${newUsers.length} new users added.` });
            } else {
                toast({ title: "Users are up to date." });
            }
        } catch (err: any) {
            setError(err.message || "An unexpected error occurred.");
        } finally {
            setLoading(false);
            setSyncing(false);
        }
    }, [usersV2ApiKey, usersLocationId, firestore, branchId, isGhlFirestoreLoading, allGhlUsersFromFirestore, toast]);
  
  const displayedUsers = useMemo(() => 
    fetchedGhlUsers.length > 0 ? fetchedGhlUsers : (allGhlUsersFromFirestore || [])
  , [fetchedGhlUsers, allGhlUsersFromFirestore]);


  const filteredUsers = useMemo(() => {
    return displayedUsers.filter(user => {
        const searchLower = searchTerm.toLowerCase();
        const name = user.name.toLowerCase();
        const email = (user.email || '').toLowerCase();
        return name.includes(searchLower) || email.includes(searchLower);
    });
  }, [displayedUsers, searchTerm]);

  const filteredEmployees = useMemo(() => {
    if (!employees) return [];
    return employees.filter(emp => {
        const searchLower = searchTerm.toLowerCase();
        const name = `${emp.firstName} ${emp.lastName}`.toLowerCase();
        const email = (emp.email || '').toLowerCase();
        return name.includes(searchLower) || email.includes(searchLower);
    });
  }, [employees, searchTerm]);
  
  const handleJobPositionChange = async (userId: string, newPosition: string) => {
    if (!firestore || !branchId) {
        toast({ variant: 'destructive', title: 'Cannot update', description: 'Branch not selected.' });
        return;
    }
    const userDocRef = doc(firestore, 'branches', branchId, 'ghl_users', userId);
    try {
        await updateDoc(userDocRef, { jobPosition: newPosition === 'unassigned' ? null : newPosition });
        toast({ title: 'Job Position Updated', description: 'The user\'s job position has been saved.' });
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
    }
  };
  
    const handleGhlUserLink = async (employeeId: string, ghlUserId: string | null) => {
        if (!firestore) return;
        const employeeDocRef = doc(firestore, 'employees', employeeId);
        try {
            await updateDoc(employeeDocRef, { ghlUserId: ghlUserId || null });
            toast({ title: "Link Updated", description: "Employee's GHL user link has been saved." });
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Link Update Failed", description: e.message });
        }
    };
    
    const handleReverseGhlUserLink = async (ghlUserId: string, employeeId: string | null) => {
        if (!firestore) return;

        const previouslyLinkedEmployee = employees?.find(e => e.ghlUserId === ghlUserId);

        const batch = writeBatch(firestore);

        if (previouslyLinkedEmployee) {
            const prevEmployeeDocRef = doc(firestore, 'employees', previouslyLinkedEmployee.id);
            batch.update(prevEmployeeDocRef, { ghlUserId: null });
        }

        if (employeeId) {
            const newEmployeeDocRef = doc(firestore, 'employees', employeeId);
            batch.update(newEmployeeDocRef, { ghlUserId: ghlUserId });
        }

        try {
            await batch.commit();
            toast({ title: "Link Updated", description: "GHL user's system link has been saved." });
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Link Update Failed", description: e.message });
        }
    };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'agency': return <Badge variant="destructive">Agency</Badge>;
      case 'admin': return <Badge variant="secondary">Admin</Badge>;
      case 'user': return <Badge variant="outline">User</Badge>;
      default: return <Badge variant="default">{role}</Badge>;
    }
  };

  const getInitials = (name: string = ''): string => {
    if (!name) return '??';
    return name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  };
  
  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(id);
    toast({
      title: 'Copied to clipboard!',
      description: `User ID: ${id}`,
    });
  };
  
  const isLoadingData = (loading || isGhlFirestoreLoading || isEmployeesLoading);

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-800">
      
      <header className="bg-white shadow-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="bg-purple-600 p-2 rounded-lg text-white">
              <Users size={24} />
            </div>
            <h1 className="text-xl font-bold text-gray-900">My Staff (GHL) V2</h1>
          </div>

          <div className="flex w-full md:w-auto items-center gap-2">
            <div className="relative flex-grow md:flex-grow-0">
              <input
                type="text"
                placeholder="Search by name or email..."
                className="w-full md:w-64 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                disabled={!branchId}
              />
              <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
            </div>
            
            {displayedUsers.length > 0 && (
                <Button variant="outline" size="icon" onClick={() => { setSelectedUser(null); setIsJsonViewerOpen(true); }} className="p-2 rounded-lg border bg-white border-gray-300 text-gray-600 hover:bg-gray-50 transition-colors" title="View Raw JSON for All">
                    <FileJson size={20} />
                </Button>
            )}

            {canManage && (
              <Button variant="outline" size="icon" onClick={() => setShowConfig(!showConfig)} className={`p-2 rounded-lg border transition-colors ${showConfig ? 'bg-purple-50 border-purple-200 text-purple-600' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`} title="API Settings" disabled={!branchId}>
                <Settings size={20} />
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">
        {branchId ? (
            <div className="mb-6 p-4 bg-purple-50 border border-purple-200 rounded-lg flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Building className="h-5 w-5 text-purple-600" />
                    {isBranchLoading ? <p className="text-sm text-purple-800">Loading branch info...</p> : branch ? <p className="text-sm text-purple-800">Viewing staff for branch: <span className="font-semibold">{branch.name}</span></p> : <p className="text-sm text-red-800">Branch with ID "{branchId}" not found.</p>}
                </div>
                 <div className="text-sm font-semibold text-purple-800">
                    Total Staff: {(isGhlFirestoreLoading && fetchedGhlUsers.length === 0) ? <Loader2 className="h-4 w-4 animate-spin inline-block" /> : displayedUsers.length}
                </div>
            </div>
        ) : (
             <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed border-slate-200">
                <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"><Building className="w-8 h-8 text-slate-400" /></div>
                <h3 className="text-slate-800 font-semibold text-lg">Please Select a Branch</h3>
                <p className="text-slate-500 text-sm mt-1">Choose a branch from the sidebar to manage staff.</p>
            </div>
        )}
        
        {showConfig && branchId && canManage && (
            <div className="bg-white rounded-xl shadow-md p-6 mb-6 border border-purple-100 animate-in slide-in-from-top-4 fade-in duration-300">
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><Database size={20} className="text-purple-600" /> GHL Staff API Connection</h2>
                <div className="grid md:grid-cols-2 gap-4 mb-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Agency/Private API Key (v2)</label>
                        <input type="password" value={usersV2ApiKey} onChange={(e) => setUsersV2ApiKey(e.target.value)} placeholder="API Key for this branch" className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none" disabled={isBranchLoading} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Location ID (Optional)</label>
                        <input type="text" value={usersLocationId} onChange={(e) => setUsersLocationId(e.target.value)} placeholder="Filter users by Location ID" className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none" disabled={isBranchLoading} />
                    </div>
                </div>
                <div className="flex gap-3 flex-wrap pt-4 border-t">
                    <Button onClick={handleSaveKeys} disabled={saving || isBranchLoading}><Save className="mr-2 h-4 w-4" /> Save for Branch</Button>
                    <Button onClick={fetchUsers} disabled={loading || saving} variant="secondary"><RefreshCw className="mr-2 h-4 w-4" /> Fetch Users</Button>
                    <Button onClick={handleUpdateMissing} disabled={loading || syncing || isGhlFirestoreLoading} variant="secondary"><RefreshCw className="mr-2 h-4 w-4" /> Update Missing</Button>
                    <Button onClick={handleSyncToFirestore} disabled={syncing || fetchedGhlUsers.length === 0} variant="secondary"><Save className="mr-2 h-4 w-4" /> Sync to Firestore</Button>
                </div>
                {error && <div className="mt-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3"><AlertCircle className="mt-0.5 flex-shrink-0" size={20} /> <p className="text-sm">{error}</p> </div>}
            </div>
        )}
        
        {branchId && (
            <Tabs defaultValue="ghl-staff" className="w-full">
                <TabsList className="grid w-full grid-cols-2 max-w-md mx-auto h-12 rounded-2xl bg-slate-100/80 p-1 mb-6">
                    <TabsTrigger value="ghl-staff" className="font-black text-[11px] uppercase rounded-xl data-[state=active]:bg-white data-[state=active]:shadow-sm">GHL Staff</TabsTrigger>
                    <TabsTrigger value="user-matching" className="font-black text-[11px] uppercase rounded-xl data-[state=active]:bg-white data-[state=active]:shadow-sm">User Matching</TabsTrigger>
                </TabsList>
                
                <TabsContent value="ghl-staff">
                    <Card className="rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        {(loading || isGhlFirestoreLoading) && filteredUsers.length === 0 ? (
                            <div className="flex flex-col items-center justify-center p-12 text-gray-400"><Loader2 className="animate-spin mb-3" size={48} /><p>Loading staff...</p></div>
                        ) : filteredUsers.length === 0 ? (
                            <div className="flex flex-col items-center justify-center p-12 text-gray-400"><Users size={48} className="mb-3 opacity-50" /><p className="text-lg font-medium">No staff found</p><p className="text-sm">{allGhlUsersFromFirestore === null ? 'Please configure API and fetch data' : 'No users match your search'}</p></div>
                        ) : (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>GHL Role</TableHead><TableHead>Job Position</TableHead><TableHead>Linked System User</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                    {filteredUsers.map((user) => {
                                        const linkedEmployee = linkedEmployeeMap.get(user.id);
                                        return (
                                            <TableRow key={user.id} className="hover:bg-purple-50 group">
                                                <TableCell className="font-medium"><div className="flex items-center gap-3"><Avatar className="h-9 w-9"><AvatarFallback className="bg-purple-100 text-purple-600 font-semibold">{getInitials(user.name)}</AvatarFallback></Avatar><span>{user.name}</span></div></TableCell>
                                                <TableCell><div><div className="flex items-center gap-2 text-sm text-gray-600"><Mail size={14} className="text-gray-400" /><span>{user.email || '-'}</span></div><div className="flex items-center gap-1 text-xs text-gray-400 mt-1 font-mono"><span>ID: {user.id}</span><Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => handleCopy(user.id)}><Copy size={12} /></Button></div></div></TableCell>
                                                <TableCell>{getRoleBadge(user.role)}</TableCell>
                                                <TableCell>
                                                    <Select value={user.jobPosition || 'unassigned'} onValueChange={(value) => handleJobPositionChange(user.id, value)}>
                                                        <SelectTrigger className="w-[140px]"><SelectValue placeholder="Select position" /></SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="unassigned"><div className="flex items-center gap-2 text-gray-500"><Briefcase className="h-4 w-4" />- Unassigned -</div></SelectItem>
                                                            <SelectItem value="Employee">Employee</SelectItem>
                                                            <SelectItem value="Trainer">Trainer</SelectItem>
                                                            <SelectItem value="Marketing">Marketing</SelectItem>
                                                            <SelectItem value="Telesales">Telesales</SelectItem>
                                                            <SelectItem value="manager">Manager</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </TableCell>
                                                <TableCell>
                                                    <Select
                                                        value={linkedEmployee?.id || 'unlinked'}
                                                        onValueChange={(employeeId) => handleReverseGhlUserLink(user.id, employeeId === 'unlinked' ? null : employeeId)}
                                                    >
                                                        <SelectTrigger className="w-[200px]">
                                                            <SelectValue placeholder="Link to system user..." />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="unlinked">
                                                                <div className="flex items-center gap-2 text-gray-500">
                                                                    <Link2 className="h-4 w-4" />
                                                                    - Not Linked -
                                                                </div>
                                                            </SelectItem>
                                                            {(employees || []).map(emp => (
                                                                <SelectItem key={emp.id} value={emp.id}>{`${emp.firstName} ${emp.lastName}`}</SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </TableCell>
                                                <TableCell className="text-right"><Button variant="ghost" size="sm" onClick={() => { setSelectedUser(user); setIsJsonViewerOpen(true); }}>View Details</Button></TableCell>
                                            </TableRow>
                                        )
                                    })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </Card>
                </TabsContent>
                
                <TabsContent value="user-matching">
                    <Card className="rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        {(isEmployeesLoading || isGhlFirestoreLoading) ? (
                            <div className="flex flex-col items-center justify-center p-12 text-gray-400"><Loader2 className="animate-spin mb-3" size={48} /><p>Loading employees and GHL users...</p></div>
                        ) : filteredEmployees.length === 0 ? (
                             <div className="flex flex-col items-center justify-center p-12 text-gray-400"><Users size={48} className="mb-3 opacity-50" /><p className="text-lg font-medium">No system employees found</p><p className="text-sm">No employees match your search criteria for this branch.</p></div>
                        ) : (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader><TableRow><TableHead>System Employee</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Linked GHL User</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                    {filteredEmployees.map((employee) => (
                                        <TableRow key={employee.id} className="hover:bg-blue-50 group">
                                            <TableCell className="font-medium"><div className="flex items-center gap-3"><Avatar className="h-9 w-9"><AvatarImage src={employee.photoURL} /><AvatarFallback className="bg-blue-100 text-blue-600 font-semibold">{getInitials(`${employee.firstName} ${employee.lastName}`)}</AvatarFallback></Avatar><span>{`${employee.firstName} ${employee.lastName}`}</span></div></TableCell>
                                            <TableCell><div className="flex items-center gap-2 text-sm text-gray-600"><Mail size={14} className="text-gray-400" /><span>{employee.email || '-'}</span></div></TableCell>
                                            <TableCell><Badge variant="outline">{roles?.find(r => r.id === employee.roleId)?.name || 'Unknown'}</Badge></TableCell>
                                            <TableCell>
                                                <Select
                                                    value={employee.ghlUserId || 'unlinked'}
                                                    onValueChange={(value) => handleGhlUserLink(employee.id, value === 'unlinked' ? null : value)}
                                                >
                                                    <SelectTrigger className="w-[250px]">
                                                        <SelectValue placeholder="Link to GHL User..." />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="unlinked">
                                                            <div className="flex items-center gap-2 text-gray-500">
                                                                <Link2 className="h-4 w-4" />
                                                                - Not Linked -
                                                            </div>
                                                        </SelectItem>
                                                        {(allGhlUsersFromFirestore || []).map(ghlUser => (
                                                            <SelectItem key={ghlUser.id} value={ghlUser.id}>{ghlUser.name}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </Card>
                </TabsContent>
            </Tabs>
        )}
      </main>

      <Dialog open={isJsonViewerOpen} onOpenChange={setIsJsonViewerOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Raw JSON Data</DialogTitle>
            <DialogDescription>
              {selectedUser ? `Raw JSON data for ${selectedUser.name}` : 'Raw JSON data for all currently loaded users.'}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 bg-gray-900 text-white rounded-lg p-4 max-h-[60vh] overflow-auto">
            <pre className="text-sm font-mono whitespace-pre-wrap">
                {JSON.stringify(selectedUser || displayedUsers, null, 2)}
            </pre>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MyStaffV2Page;
