'use client';

import { useMemo, useState } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, doc, deleteDoc } from 'firebase/firestore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge, BadgeProps } from '@/components/ui/badge';
import { Loader2, Users2, Trash2, PlusCircle, Edit } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import type { UserProfile, Role, Branch } from '@/lib/types';
import { EditUserDialog } from '@/components/users/edit-user-dialog';
import { CreateUserDialog } from '@/components/users/create-user-dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useToast } from '@/hooks/use-toast';

export default function UsersPage() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { user } = useUser();

  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [isEditUserOpen, setIsEditUserOpen] = useState(false);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);

  // Memoized Firestore queries
  const usersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'employees') : null, [firestore, user]);
  const rolesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'roles') : null, [firestore, user]);
  const branchesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'branches') : null, [firestore, user]);
  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);

  // Fetching data
  const { data: users, isLoading: usersLoading } = useCollection<UserProfile>(usersQuery);
  const { data: roles, isLoading: rolesLoading } = useCollection<Role>(rolesQuery);
  const { data: branches, isLoading: branchesLoading } = useCollection<Branch>(branchesQuery);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileQuery);
  
  const isSuperadmin = useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    return userRole?.name?.toLowerCase() === 'superadmin';
  }, [user, userProfile, roles]);

  const isLoading = usersLoading || rolesLoading || branchesLoading || (!!user && isProfileLoading);

  // Create maps for quick lookups
  const rolesMap = useMemo(() => new Map(roles?.map(role => [role.id, role.name])), [roles]);
  const branchesMap = useMemo(() => new Map(branches?.map(branch => [branch.id, branch.name])), [branches]);

  const getRoleBadgeVariant = (roleId: string): BadgeProps['variant'] => {
    if (!roleId) return 'outline';
    const roleName = rolesMap.get(roleId) || roleId;
    switch (roleName.toLowerCase()) {
      case 'superadmin': return 'destructive';
      case 'admin': return 'default';
      case 'branch admin': return 'secondary';
      default: return 'outline';
    }
  };

  const handleEditClick = (user: UserProfile) => {
    setEditingUser(user);
    setIsEditUserOpen(true);
  };

  const handleDeleteUser = async () => {
    if (!deletingUser || !firestore) return;
    try {
      await deleteDoc(doc(firestore, 'employees', deletingUser.id));
      toast({
        title: 'User Deleted',
        description: `${deletingUser.firstName} ${deletingUser.lastName} has been removed.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error Deleting User',
        description: error.message,
      });
    } finally {
      setIsDeleteAlertOpen(false);
      setDeletingUser(null);
    }
  };
  
  return (
    <>
      <div className="p-4 sm:p-8">
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Users2 className="h-6 w-6" />
                  User Management
                </CardTitle>
                <CardDescription className="mt-2">
                  A list of all users who have signed up in your application.
                </CardDescription>
              </div>
              {isSuperadmin && (
                <Button onClick={() => setIsCreateUserOpen(true)}>
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Create User
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Branch</TableHead>
                    <TableHead>GHL User ID</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading && (
                    <TableRow>
                      <TableCell colSpan={6} className="h-48 text-center">
                        <Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" />
                        <p className="mt-2 text-sm text-muted-foreground">Loading users...</p>
                      </TableCell>
                    </TableRow>
                  )}
                  {!isLoading && users?.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="h-48 text-center text-muted-foreground">
                        No users found.
                      </TableCell>
                    </TableRow>
                  )}
                  {!isLoading && users?.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9">
                            <AvatarImage src={user.photoURL} alt={`${user.firstName} ${user.lastName}`} />
                            <AvatarFallback>
                              {user.firstName?.charAt(0) ?? ''}
                              {user.lastName?.charAt(0) ?? ''}
                            </AvatarFallback>
                          </Avatar>
                          <span>{user.firstName} {user.lastName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{user.email}</TableCell>
                      <TableCell>
                        <Badge variant={getRoleBadgeVariant(user.roleId)} className="capitalize">
                          {rolesMap.get(user.roleId) || user.roleId || 'No Role'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {branchesMap.get(user.branchId) || <span className="text-muted-foreground italic">Unassigned</span>}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {user.ghlUserId || '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleEditClick(user)}
                            >
                                <Edit className="mr-2 h-4 w-4" />
                                Edit
                            </Button>
                            <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => {
                                    setDeletingUser(user);
                                    setIsDeleteAlertOpen(true);
                                }}
                                disabled={!isSuperadmin}
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                            </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <CreateUserDialog
        isOpen={isCreateUserOpen}
        onOpenChange={setIsCreateUserOpen}
        roles={roles || []}
        branches={branches || []}
      />

      <EditUserDialog
        user={editingUser}
        roles={roles || []}
        branches={branches || []}
        isOpen={isEditUserOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setEditingUser(null);
          }
          setIsEditUserOpen(isOpen);
        }}
      />

      <AlertDialog 
        open={isDeleteAlertOpen} 
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDeletingUser(null);
          }
          setIsDeleteAlertOpen(isOpen);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the user account
              for <span className="font-bold">{deletingUser?.firstName} {deletingUser?.lastName}</span> from the database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUser} className="bg-destructive hover:bg-destructive/90">
              Yes, delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}