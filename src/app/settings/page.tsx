
'use client';

import React, { useState, useEffect } from 'react';
import { useFirestore, useUser, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, setDoc, collection } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Settings, Key, ExternalLink } from 'lucide-react';
import type { Role, UserProfile } from '@/lib/types';
import { useMemo } from 'react';

export default function SettingsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [openRouterApiKey, setOpenRouterApiKey] = useState('');
  const [openRouterModel, setOpenRouterModel] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const settingsRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'settings', user.uid) : null, [firestore, user]);
  const { data: userSettings, isLoading: isLoadingSettings } = useDoc<any>(settingsRef);
  
  const userProfileQuery = useMemoFirebase(() => (user ? doc(firestore, 'employees', user.uid) : null), [firestore, user]);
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
        return !!permissions.manage_api_connections;
    } catch (e) {
        return false;
    }
  }, [user, userProfile, roles]);

  useEffect(() => {
    if (userSettings) {
      setOpenRouterApiKey(userSettings.openRouterApiKey || '');
      setOpenRouterModel(userSettings.openRouterModel || 'meta-llama/llama-3-8b-instruct:free');
    }
  }, [userSettings]);

  const handleSaveSettings = async () => {
    if (!settingsRef) {
      toast({ title: 'User not logged in.', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    try {
      await setDoc(settingsRef, {
        openRouterApiKey: openRouterApiKey,
        openRouterModel: openRouterModel
      }, { merge: true });
      toast({ title: 'Settings saved successfully!' });
    } catch (error: any) {
      toast({ title: 'Error saving settings.', description: error.message, variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-8">
      <h2 className="text-3xl font-bold tracking-tight mb-4">Settings</h2>
      {canManage ? (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Settings /> OpenRouter Configuration</CardTitle>
            <CardDescription>
              Configure your API Key and preferred model for all AI features powered by OpenRouter.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {isLoadingSettings ? (
              <div className="flex justify-center items-center h-24">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="apiKey" className="flex items-center gap-2"><Key size={16} /> OpenRouter API Key</Label>
                  <Input
                    id="apiKey"
                    type="password"
                    value={openRouterApiKey}
                    onChange={(e) => setOpenRouterApiKey(e.target.value)}
                    placeholder="sk-or-v1-..."
                  />
                  <p className="text-xs text-muted-foreground">
                    Your key is securely stored and associated with your account. |
                    <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-primary hover:underline ml-1 inline-flex items-center gap-1">
                      Get your key here <ExternalLink size={10} />
                    </a>
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="model">Model</Label>
                  <Input
                    id="model"
                    type="text"
                    value={openRouterModel}
                    onChange={(e) => setOpenRouterModel(e.target.value)}
                    placeholder="e.g., google/gemini-pro"
                  />
                  <p className="text-xs text-muted-foreground">
                    Default is Llama 3 (Free tier). You can change to any other supported model.
                  </p>
                </div>
              </>
            )}
          </CardContent>
          <CardFooter className="border-t px-6 py-4">
            <Button onClick={handleSaveSettings} disabled={isSaving || isLoadingSettings}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Settings
            </Button>
          </CardFooter>
        </Card>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Permission Denied</CardTitle>
          </CardHeader>
          <CardContent>
            <p>You do not have permission to view or manage these settings.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
