'use client';

import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFirestore } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Key } from 'lucide-react';
import type { Branch } from '@/lib/types';

interface MemberProgressSettingsDialogProps {
  branch: Branch | null;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

const formSchema = z.object({
  memberProgressPurchasedFieldId: z.string().optional(),
  memberProgressAttendedFieldId: z.string().optional(),
  memberProgressRemainingFieldId: z.string().optional(),
  memberProgressCourseFieldId: z.string().optional(),
  memberProgressStartFieldId: z.string().optional(),
  memberProgressEndFieldId: z.string().optional(),
});

type SettingsFormData = z.infer<typeof formSchema>;

export function MemberProgressSettingsDialog({
  branch,
  isOpen,
  onOpenChange,
}: MemberProgressSettingsDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();

  const form = useForm<SettingsFormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      memberProgressPurchasedFieldId: '',
      memberProgressAttendedFieldId: '',
      memberProgressRemainingFieldId: '',
      memberProgressCourseFieldId: '',
      memberProgressStartFieldId: '',
      memberProgressEndFieldId: '',
    }
  });

  useEffect(() => {
    if (branch && isOpen) {
      form.reset({
        memberProgressPurchasedFieldId: branch.memberProgressPurchasedFieldId || '',
        memberProgressAttendedFieldId: branch.memberProgressAttendedFieldId || '',
        memberProgressRemainingFieldId: branch.memberProgressRemainingFieldId || '',
        memberProgressCourseFieldId: branch.memberProgressCourseFieldId || '',
        memberProgressStartFieldId: branch.memberProgressStartFieldId || '',
        memberProgressEndFieldId: branch.memberProgressEndFieldId || '',
      });
    }
  }, [branch, isOpen, form]);

  async function onSubmit(values: SettingsFormData) {
    if (!firestore || !branch) return;
    setIsSubmitting(true);
    try {
      const branchRef = doc(firestore, 'branches', branch.id);
      await updateDoc(branchRef, values);
      toast({
        title: 'Settings Updated',
        description: `Member Progress custom field mappings for "${branch.name}" have been saved.`,
      });
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: `Failed to update settings: ${error.message}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Member Progress Settings</DialogTitle>
          <DialogDescription>
            Map GHL custom field IDs to automatically populate data for the "{branch?.name}" branch.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4 pt-4 max-h-[60vh] overflow-y-auto pr-2"
          >
            <FormField
              control={form.control}
              name="memberProgressPurchasedFieldId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2"><Key size={14} /> Purchased (Total)</FormLabel>
                  <FormControl>
                    <Input placeholder="Custom Field ID..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="memberProgressAttendedFieldId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2"><Key size={14} /> Attended</FormLabel>
                  <FormControl>
                    <Input placeholder="Custom Field ID..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="memberProgressRemainingFieldId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2"><Key size={14} /> Remaining</FormLabel>
                  <FormControl>
                    <Input placeholder="Custom Field ID..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="memberProgressCourseFieldId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2"><Key size={14} /> Course</FormLabel>
                  <FormControl>
                    <Input placeholder="Custom Field ID..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="memberProgressStartFieldId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2"><Key size={14} /> Membership Start Date</FormLabel>
                  <FormControl>
                    <Input placeholder="Custom Field ID..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="memberProgressEndFieldId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2"><Key size={14} /> Membership End Date</FormLabel>
                  <FormControl>
                    <Input placeholder="Custom Field ID..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter className="pt-4 sticky bottom-0 bg-background">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting || !branch}>
                {isSubmitting && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Save Settings
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
