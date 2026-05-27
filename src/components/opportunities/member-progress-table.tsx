
'use client';

import React, { useState, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc } from 'firebase/firestore';
import type { GhlOpportunity, CustomerProgress } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useDebounce } from 'use-debounce';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';


export const MemberProgressTable: React.FC<{ members: GhlOpportunity[] }> = ({ members }) => {
  const firestore = useFirestore();

  const customerProgressQuery = useMemoFirebase(() => firestore ? collection(firestore, 'customer_progress') : null, [firestore]);
  const { data: customerProgressData, isLoading: isLoadingProgress } = useCollection<CustomerProgress>(customerProgressQuery);

  const [localProgress, setLocalProgress] = useState<Record<string, CustomerProgress>>({});
  const [debouncedProgress] = useDebounce(localProgress, 1000);

  useEffect(() => {
    if (customerProgressData) {
        const progressMap: Record<string, CustomerProgress> = {};
        customerProgressData.forEach(item => {
            progressMap[item.id] = item;
        });
        setLocalProgress(progressMap);
    }
  }, [customerProgressData]);

  useEffect(() => {
    if (Object.keys(debouncedProgress).length === 0 || !firestore) return;
    const saveChanges = async () => {
        for (const contactId in debouncedProgress) {
            const progress = debouncedProgress[contactId];
            if (progress) {
                const docRef = doc(firestore, 'customer_progress', contactId);
                await setDoc(docRef, progress, { merge: true });
            }
        }
    };
    saveChanges().catch(e => console.error("Failed to save progress:", e));
  }, [debouncedProgress, firestore]);

  const handleProgressChange = (contactId: string, field: keyof Omit<CustomerProgress, 'id'>, value: any) => {
      setLocalProgress(prev => ({
          ...prev,
          [contactId]: {
              ...(prev[contactId] || { id: contactId }),
              [field]: value,
          },
      }));
  };

  if (isLoadingProgress) {
    return <div className="flex justify-center p-8"><Loader2 className="animate-spin" /></div>
  }

  if (members.length === 0) {
      return (
        <Card>
            <CardHeader>
                <CardTitle>Member Progress</CardTitle>
                <CardDescription>Track the progress of current members.</CardDescription>
            </CardHeader>
            <CardContent>
                <div className="text-center p-8 text-muted-foreground">No "Current Members" found in this pipeline.</div>
            </CardContent>
        </Card>
      )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Member Progress</CardTitle>
        <CardDescription>Track the progress of current members.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>How many train?</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead>Pay?</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map(opp => {
              const contactId = opp.contact?.id;
              if (!contactId) return null;
              
              const progress = localProgress[contactId] || {};

              return (
                <TableRow key={opp.id}>
                  <TableCell className="font-medium">{opp.contact?.name || opp.name}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      className="w-24"
                      value={progress.howManyTrain || ''}
                      onChange={(e) => handleProgressChange(contactId, 'howManyTrain', parseInt(e.target.value) || 0)}
                    />
                  </TableCell>
                  <TableCell>
                    <RadioGroup 
                      value={progress.progress || ''} 
                      onValueChange={(value) => handleProgressChange(contactId, 'progress', value as 'good' | 'bad')}
                      className="flex gap-4"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="good" id={`good-${contactId}`} />
                        <Label htmlFor={`good-${contactId}`}>Good</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="bad" id={`bad-${contactId}`} />
                        <Label htmlFor={`bad-${contactId}`}>Bad</Label>
                      </div>
                    </RadioGroup>
                  </TableCell>
                  <TableCell>
                    <Checkbox
                      checked={progress.pay || false}
                      onCheckedChange={(checked) => handleProgressChange(contactId, 'pay', !!checked)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

    