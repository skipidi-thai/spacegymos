'use client';

import { useDoc, useFirestore, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { useParams } from 'next/navigation';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Building, Loader2 } from 'lucide-react';
import type { Branch } from '@/lib/types';

export default function BranchDetailPage() {
  const { branchId } = useParams<{ branchId: string }>();
  const firestore = useFirestore();

  const branchQuery = useMemoFirebase(() => {
    if (!firestore || !branchId) return null;
    return doc(firestore, 'branches', branchId);
  }, [firestore, branchId]);

  const { data: branch, isLoading } = useDoc<Branch>(branchQuery);

  if (isLoading) {
    return (
      <div className="flex h-[calc(100vh-theme(spacing.14))] items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!branch) {
    return (
      <div className="p-4 sm:p-8">
        <h2 className="text-3xl font-bold tracking-tight mb-4">
          Branch Not Found
        </h2>
        <p className="text-muted-foreground">
          The branch you are looking for does not exist or you may not have
          permission to view it.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <Building className="h-6 w-6" />
            {branch.name}
          </CardTitle>
          <CardDescription>Details for the {branch.name} branch.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <h3 className="font-semibold">Address</h3>
            <p className="text-muted-foreground">{branch.address}</p>
          </div>
          <div>
            <h3 className="font-semibold">Phone</h3>
            <p className="text-muted-foreground">{branch.phone || '-'}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
