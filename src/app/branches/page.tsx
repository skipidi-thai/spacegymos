
'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import {
  collection,
  doc,
  deleteDoc,
  query,
  orderBy,
  writeBatch,
  setDoc,
  getDoc,
} from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import {
  Building,
  Edit,
  Loader2,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
} from 'lucide-react';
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
import { EditBranchDialog } from '@/components/branches/edit-branch-dialog';

const branchSchema = z.object({
  name: z.string().min(2, {
    message: 'Branch name must be at least 2 characters.',
  }),
  address: z.string().min(5, {
    message: 'Address must be at least 5 characters.',
  }),
  phone: z.string().optional(),
});

type BranchFormData = z.infer<typeof branchSchema>;

interface Branch {
  id: string;
  name: string;
  address: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  order?: number;
}

export default function BranchesPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();

  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null);
  const [isEditBranchOpen, setIsEditBranchOpen] = useState(false);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [localBranches, setLocalBranches] = useState<Branch[]>([]);

  const branchesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'branches'), orderBy('order', 'asc'));
  }, [firestore, user]);

  const { data: branches, isLoading } = useCollection<Branch>(branchesQuery);

  useEffect(() => {
    if (branches) {
      setLocalBranches(branches);
    }
  }, [branches]);

  const form = useForm<BranchFormData>({
    resolver: zodResolver(branchSchema),
    defaultValues: {
      name: '',
      address: '',
      phone: '',
    },
  });

  async function onSubmit(values: BranchFormData) {
    if (!firestore) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Firestore is not available. Cannot create branch.',
      });
      return;
    }
    setIsSubmitting(true);
    try {
      let branchId = '';
      let idExists = true;

      // Keep generating until a unique ID is found
      while (idExists) {
        branchId = Math.random().toString(36).substring(2, 6).toUpperCase();
        const branchDoc = doc(firestore, 'branches', branchId);
        const docSnap = await getDoc(branchDoc);
        idExists = docSnap.exists();
      }

      const newBranchRef = doc(firestore, 'branches', branchId);
      await setDoc(newBranchRef, {
        ...values,
        id: branchId,
        latitude: 0,
        longitude: 0,
        order: localBranches.length,
      });

      toast({
        title: 'Branch Created',
        description: `The branch "${values.name}" has been successfully created.`,
      });
      form.reset();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error creating branch',
        description: error.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleRegenId = async (branchToRegen: Branch) => {
    if (!firestore) {
      toast({ variant: 'destructive', title: 'Error', description: 'Firestore is not available.' });
      return;
    }
    setIsProcessingAction(true);
    
    let newBranchId = '';
    let idExists = true;
    
    try {
      // Keep generating until a unique ID is found
      while (idExists) {
        newBranchId = Math.random().toString(36).substring(2, 6).toUpperCase();
        if (newBranchId.length < 4) continue;
        const branchDoc = doc(firestore, 'branches', newBranchId);
        const docSnap = await getDoc(branchDoc);
        idExists = docSnap.exists();
      }

      const batch = writeBatch(firestore);
      
      const oldBranchRef = doc(firestore, 'branches', branchToRegen.id);
      const newBranchRef = doc(firestore, 'branches', newBranchId);
      
      const newBranchData = { ...branchToRegen, id: newBranchId };
      
      batch.set(newBranchRef, newBranchData);
      batch.delete(oldBranchRef);
      
      await batch.commit();
      
      toast({
        title: 'Branch ID Regenerated',
        description: `Branch "${branchToRegen.name}" now has ID ${newBranchId}.`,
      });

    } catch (error: any) {
      console.error(error);
      toast({
        variant: 'destructive',
        title: 'Error Regenerating ID',
        description: error.message,
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleEditClick = (branch: Branch) => {
    setEditingBranch(branch);
    setIsEditBranchOpen(true);
  };

  const handleDeleteBranch = async () => {
    if (!deletingBranch || !firestore) return;
    setIsProcessingAction(true);
    try {
      await deleteDoc(doc(firestore, 'branches', deletingBranch.id));
      toast({
        title: 'Branch Deleted',
        description: `Branch ${deletingBranch.name} has been removed.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error Deleting Branch',
        description: error.message,
      });
    } finally {
      setIsDeleteAlertOpen(false);
      setDeletingBranch(null);
      setIsProcessingAction(false);
    }
  };

  const handleMove = async (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= localBranches.length) return;

    const newBranches = [...localBranches];
    [newBranches[index], newBranches[newIndex]] = [
      newBranches[newIndex],
      newBranches[index],
    ];

    setLocalBranches(newBranches);

    if (firestore) {
      setIsProcessingAction(true);
      const batch = writeBatch(firestore);
      newBranches.forEach((branch, idx) => {
        const branchRef = doc(firestore, 'branches', branch.id);
        batch.update(branchRef, { order: idx });
      });
      try {
        await batch.commit();
        toast({
          title: 'Order Saved',
          description: 'The new branch order has been saved.',
        });
      } catch (error: any) {
        toast({
          variant: 'destructive',
          title: 'Error saving order',
          description: error.message,
        });
        // Revert local state if save fails
        setLocalBranches(localBranches);
      } finally {
        setIsProcessingAction(false);
      }
    }
  };

  return (
    <>
      <div className="p-4 sm:p-8 space-y-8">
        <h2 className="text-3xl font-bold tracking-tight">Branch Management</h2>
        <div className="grid md:grid-cols-3 gap-8">
          <div className="md:col-span-1">
            <Card>
              <CardHeader>
                <CardTitle>Create New Branch</CardTitle>
                <CardDescription>
                  Add a new branch to your organization.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Form {...form}>
                  <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="space-y-6"
                  >
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Branch Name</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="e.g., Downtown Flagship"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="address"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Address</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="123 Main St, Anytown, USA"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="phone"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Phone Number</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="e.g., 081-234-5678"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <Button
                      type="submit"
                      disabled={isSubmitting || isProcessingAction}
                      className="w-full"
                    >
                      {isSubmitting && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      Create Branch
                    </Button>
                  </form>
                </Form>
              </CardContent>
            </Card>
          </div>

          <div className="md:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Branch List</CardTitle>
                <CardDescription>
                  A list of all branches in your system.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Branch Name</TableHead>
                      <TableHead>Address</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading && (
                      <TableRow>
                        <TableCell colSpan={4} className="h-24 text-center">
                          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
                        </TableCell>
                      </TableRow>
                    )}
                    {!isLoading && localBranches.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={4}
                          className="h-24 text-center text-muted-foreground"
                        >
                          No branches found. Create one to get started.
                        </TableCell>
                      </TableRow>
                    )}
                    {localBranches.map((branch, index) => (
                      <TableRow key={branch.id}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-3">
                            <div className="bg-muted p-2 rounded-md">
                              <Building className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <span>{branch.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {branch.address}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {branch.phone || '-'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => handleMove(index, 'up')}
                              disabled={index === 0 || isProcessingAction}
                              className="h-9 w-9"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => handleMove(index, 'down')}
                              disabled={index === localBranches.length - 1 || isProcessingAction}
                              className="h-9 w-9"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </Button>

                            {branch.id.length !== 4 && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleRegenId(branch)}
                                disabled={isProcessingAction}
                              >
                                {isProcessingAction ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                                Regen ID
                              </Button>
                            )}

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleEditClick(branch)}
                              disabled={isProcessingAction}
                            >
                              <Edit className="mr-2 h-4 w-4" />
                              Edit
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => {
                                setDeletingBranch(branch);
                                setIsDeleteAlertOpen(true);
                              }}
                              disabled={isProcessingAction}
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
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <EditBranchDialog
        branch={editingBranch}
        isOpen={isEditBranchOpen}
        onOpenChange={setIsEditBranchOpen}
      />

      <AlertDialog
        open={isDeleteAlertOpen}
        onOpenChange={setIsDeleteAlertOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the
              branch
              <span className="font-bold"> {deletingBranch?.name}</span> from
              the database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteBranch}
              disabled={isProcessingAction}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isProcessingAction && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Yes, delete branch
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
