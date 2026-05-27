'use client';

import * as React from 'react';
import { useUser, useFirestore, useDoc, useCollection, useMemoFirebase } from '@/firebase';
import { doc, collection } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Key, Mic, Save, Play, RefreshCw, ExternalLink, Volume2, AudioLines, CheckCircle2, AlertCircle, Eye, EyeOff, Sparkles } from 'lucide-react';
import type { Role, UserProfile } from '@/lib/types';
import {
  getPublicElevenLabsSettings,
  saveElevenLabsSettings,
  testElevenLabsVoice,
  listElevenLabsVoices,
  getElevenLabsUserInfo,
  type ElevenLabsVoice,
} from '@/actions/elevenlabs-settings-actions';
import { Info } from 'lucide-react';

const MODEL_OPTIONS = [
  {
    value: 'eleven_multilingual_v2',
    label: 'Multilingual v2 ⭐ (แนะนำสำหรับไทย — auto-detect)',
  },
  {
    value: 'eleven_v3',
    label: 'v3 (Alpha) — คุณภาพสูงสุด รองรับ language_code=th จริง',
  },
  {
    value: 'eleven_turbo_v2_5',
    label: 'Turbo v2.5 — เร็ว แต่ไม่รองรับไทยใน language_code',
  },
  {
    value: 'eleven_flash_v2_5',
    label: 'Flash v2.5 — เร็วสุด แต่ไม่รองรับไทยใน language_code',
  },
  {
    value: 'eleven_multilingual_v1',
    label: 'Multilingual v1 (Legacy)',
  },
];

const THAI_SUPPORTED_LANGUAGE_CODE_MODELS = ['eleven_v3'];

const QUICK_VOICES: { id: string; name: string; note: string }[] = [
  { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', note: 'หญิง คมชัด แนะนำ' },
  { id: 'EXAVITQu4vr4xnSDxMAc', name: 'Sarah / Bella', note: 'หญิงนุ่ม' },
  { id: 'XB0fDUnXU5powFXDhCwa', name: 'Charlotte', note: 'หญิงคมชัด' },
  { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', note: 'หญิงสดใส' },
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda', note: 'หญิงอ่อนโยน' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', note: 'ชายลึก น่าเชื่อถือ' },
  { id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', note: 'ชายบรรยายเก่ง' },
];

export default function ElevenLabsSettingsPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  // Permission check
  const userProfileQuery = useMemoFirebase(
    () => (user && firestore) ? doc(firestore, 'employees', user.uid) : null,
    [firestore, user]
  );
  const rolesQuery = useMemoFirebase(
    () => firestore ? collection(firestore, 'roles') : null,
    [firestore]
  );
  const { data: userProfile } = useDoc<UserProfile>(userProfileQuery);
  const { data: roles } = useCollection<Role>(rolesQuery);

  const canManage = React.useMemo(() => {
    if (user?.email === 'admin@skipidi.com') return true;
    if (!userProfile || !roles) return false;
    const userRole = roles.find(r => r.id === userProfile.roleId);
    if (!userRole?.permissions) return false;
    try {
      const perms = JSON.parse(userRole.permissions);
      return userRole.name?.toLowerCase() === 'superadmin' ||
             !!perms.manage_elevenlabs_settings ||
             !!perms.view_elevenlabs_settings;
    } catch { return false; }
  }, [user, userProfile, roles]);

  // Settings state
  const [apiKey, setApiKey] = React.useState('');
  const [showApiKey, setShowApiKey] = React.useState(false);
  const [hasApiKey, setHasApiKey] = React.useState(false);
  const [voiceId, setVoiceId] = React.useState('21m00Tcm4TlvDq8ikWAM');
  const [modelId, setModelId] = React.useState('eleven_multilingual_v2');
  const [languageCode, setLanguageCode] = React.useState('th');
  const [forceLanguage, setForceLanguage] = React.useState(false);
  const [stability, setStability] = React.useState(0.65);
  const [similarityBoost, setSimilarityBoost] = React.useState(0.85);
  const [style, setStyle] = React.useState(0.35);
  const [useSpeakerBoost, setUseSpeakerBoost] = React.useState(true);

  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isTesting, setIsTesting] = React.useState(false);
  const [isLoadingVoices, setIsLoadingVoices] = React.useState(false);

  const [voices, setVoices] = React.useState<ElevenLabsVoice[]>([]);
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
  const [testText, setTestText] = React.useState(
    'สวัสดีค่ะ นี่คือการทดสอบเสียงพากย์ภาษาไทยจากระบบ Space Gym OS ของเรา'
  );
  const [usage, setUsage] = React.useState<{ count?: number; limit?: number; tier?: string } | null>(null);
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();

  // Load settings on mount
  React.useEffect(() => {
    if (!canManage) {
      setIsLoading(false);
      return;
    }
    (async () => {
      try {
        const s = await getPublicElevenLabsSettings();
        setHasApiKey(s.hasApiKey);
        setVoiceId(s.voiceId || '21m00Tcm4TlvDq8ikWAM');
        setModelId(s.modelId || 'eleven_multilingual_v2');
        setLanguageCode(s.languageCode || 'th');
        setForceLanguage(s.forceLanguage ?? false);
        setStability(s.stability ?? 0.65);
        setSimilarityBoost(s.similarityBoost ?? 0.85);
        setStyle(s.style ?? 0.35);
        setUseSpeakerBoost(s.useSpeakerBoost ?? true);
        setUpdatedAt(s.updatedAt);
      } catch (e) {
        console.error(e);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [canManage]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveElevenLabsSettings(
        {
          apiKey: apiKey || undefined, // only sent if user typed something
          voiceId,
          modelId,
          languageCode,
          forceLanguage,
          stability,
          similarityBoost,
          style,
          useSpeakerBoost,
        },
        user?.email || user?.uid || 'unknown'
      );
      if (res.success) {
        toast({ title: '✅ บันทึกการตั้งค่าเรียบร้อย' });
        if (apiKey) {
          setHasApiKey(true);
          setApiKey('');
        }
        setUpdatedAt(new Date().toISOString());
      } else {
        toast({ title: 'บันทึกไม่สำเร็จ', description: res.error, variant: 'destructive' });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setAudioUrl(null);
    try {
      const res = await testElevenLabsVoice({
        text: testText,
        apiKey: apiKey || undefined,
        voiceId,
        modelId,
        languageCode,
        forceLanguage,
        stability,
        similarityBoost,
        style,
        useSpeakerBoost,
      });
      if (res.success && res.audioDataUrl) {
        setAudioUrl(res.audioDataUrl);
        toast({ title: '🔊 สร้างเสียงทดสอบสำเร็จ' });
      } else {
        toast({ title: 'ทดสอบไม่สำเร็จ', description: res.error, variant: 'destructive' });
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleLoadVoices = async () => {
    setIsLoadingVoices(true);
    try {
      const res = await listElevenLabsVoices();
      if (res.success && res.voices) {
        setVoices(res.voices);
        toast({ title: `โหลดเสียงสำเร็จ (${res.voices.length} เสียง)` });
      } else {
        toast({ title: 'โหลดเสียงไม่สำเร็จ', description: res.error, variant: 'destructive' });
      }
    } finally {
      setIsLoadingVoices(false);
    }
  };

  const handleLoadUsage = async () => {
    const res = await getElevenLabsUserInfo();
    if (res.success) {
      setUsage({ count: res.characterCount, limit: res.characterLimit, tier: res.tier });
    } else {
      toast({ title: 'ดึง usage ไม่สำเร็จ', description: res.error, variant: 'destructive' });
    }
  };

  if (!canManage && !isLoading) {
    return (
      <div className="p-6">
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><AlertCircle className="text-red-500" /> ไม่มีสิทธิ์เข้าใช้งาน</CardTitle>
            <CardDescription>กรุณาขอสิทธิ์ <code>manage_elevenlabs_settings</code> จากผู้ดูแลระบบ</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-3 rounded-2xl bg-gradient-to-br from-purple-600 to-pink-500 text-white shadow-lg">
          <AudioLines className="h-7 w-7" />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">ElevenLabs API</h1>
          <p className="text-sm text-muted-foreground">
            ตั้งค่า API Key, เลือกเสียง, และทดสอบการสังเคราะห์เสียงภาษาไทย
          </p>
        </div>
      </div>

      {/* Status banner */}
      <Card>
        <CardContent className="pt-6 flex flex-wrap items-center gap-4">
          <Badge variant={hasApiKey ? 'default' : 'destructive'} className="text-sm py-1">
            {hasApiKey ? <><CheckCircle2 className="h-3 w-3 mr-1" /> API Key พร้อมใช้งาน</> : <><AlertCircle className="h-3 w-3 mr-1" /> ยังไม่ได้ตั้งค่า API Key</>}
          </Badge>
          {updatedAt && (
            <span className="text-xs text-muted-foreground">
              อัปเดตล่าสุด: {new Date(updatedAt).toLocaleString('th-TH')}
            </span>
          )}
          <Button size="sm" variant="outline" onClick={handleLoadUsage} disabled={!hasApiKey}>
            <RefreshCw className="h-3 w-3 mr-1" /> ตรวจสอบโควต้า
          </Button>
          {usage && (
            <span className="text-xs">
              📊 ใช้แล้ว <b>{usage.count?.toLocaleString()}</b> / {usage.limit?.toLocaleString()} ตัวอักษร ({usage.tier})
            </span>
          )}
        </CardContent>
      </Card>

      {/* API Key */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Key className="h-5 w-5" /> ElevenLabs API Key</CardTitle>
          <CardDescription>
            สมัคร/ดู API Key ได้ที่
            <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer" className="text-purple-600 hover:underline ml-1 inline-flex items-center gap-1">
              elevenlabs.io <ExternalLink className="h-3 w-3" />
            </a>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasApiKey ? '••••••••••••  (ใส่ใหม่เพื่ออัปเดต)' : 'sk_xxxxxxxxxxxxxxxxxxxxxxxx'}
              className="flex-1 font-mono"
            />
            <Button type="button" variant="outline" size="icon" onClick={() => setShowApiKey(!showApiKey)}>
              {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            🔒 จัดเก็บแบบ server-side ใน Firestore (<code>system_settings/elevenlabs</code>) — ใช้ร่วมกันทั้งระบบ
          </p>
        </CardContent>
      </Card>

      {/* Voice + Model */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Mic className="h-5 w-5" /> เลือกเสียง & โมเดล</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="mb-2 block">Voice ID</Label>
            <div className="flex gap-2">
              <Input
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                placeholder="21m00Tcm4TlvDq8ikWAM"
                className="font-mono flex-1"
              />
              <Button variant="outline" onClick={handleLoadVoices} disabled={isLoadingVoices || !hasApiKey}>
                {isLoadingVoices ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span className="ml-2">โหลดเสียงทั้งหมด</span>
              </Button>
            </div>

            <div className="mt-3">
              <p className="text-xs font-medium text-muted-foreground mb-2">เสียงแนะนำ (premade):</p>
              <div className="flex flex-wrap gap-2">
                {QUICK_VOICES.map(v => (
                  <Button
                    key={v.id}
                    size="sm"
                    variant={voiceId === v.id ? 'default' : 'outline'}
                    onClick={() => setVoiceId(v.id)}
                    className="text-xs"
                  >
                    {v.name} <span className="opacity-60 ml-1">— {v.note}</span>
                  </Button>
                ))}
              </div>
            </div>

            {voices.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-medium text-muted-foreground mb-2">เสียงทั้งหมดในบัญชี ({voices.length}):</p>
                <Select value={voiceId} onValueChange={setVoiceId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent className="max-h-80">
                    {voices.map(v => (
                      <SelectItem key={v.voice_id} value={v.voice_id}>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{v.name}</span>
                          {v.category && <Badge variant="secondary" className="text-[10px]">{v.category}</Badge>}
                          <span className="text-[10px] text-muted-foreground font-mono">{v.voice_id.slice(0, 8)}…</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div>
            <Label className="mb-2 block">Model</Label>
            <Select value={modelId} onValueChange={setModelId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {MODEL_OPTIONS.map(m => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 p-3">
            <div className="flex items-start gap-2 mb-3">
              <Info className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <p className="font-semibold mb-1">เกี่ยวกับภาษาไทย:</p>
                <ul className="list-disc ml-4 space-y-0.5">
                  <li><b>Multilingual v2</b> auto-detect ภาษาไทยได้ดี (แนะนำ ไม่ต้องเปิด language_code)</li>
                  <li><b>v3 (Alpha)</b> รองรับ <code>language_code=th</code> ตรงๆ คุณภาพสูงสุด</li>
                  <li><b>Turbo/Flash v2.5</b> <u>ไม่รองรับ</u> <code>th</code> ใน language_code — ถ้าเปิดจะ error</li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between mb-2">
              <div>
                <Label>บังคับใช้ language_code</Label>
                <p className="text-[11px] text-muted-foreground">
                  เปิดเฉพาะเมื่อใช้ <code>eleven_v3</code> เท่านั้น
                </p>
              </div>
              <Switch checked={forceLanguage} onCheckedChange={setForceLanguage} />
            </div>

            <div className={forceLanguage ? '' : 'opacity-50'}>
              <Label className="mb-1 block text-xs">Language Code</Label>
              <Input
                value={languageCode}
                onChange={(e) => setLanguageCode(e.target.value)}
                placeholder="th"
                className="font-mono w-32 h-8 text-sm"
                disabled={!forceLanguage}
              />
              {forceLanguage && !THAI_SUPPORTED_LANGUAGE_CODE_MODELS.includes(modelId) && languageCode === 'th' && (
                <p className="text-[11px] text-red-600 mt-1 font-medium">
                  ⚠️ Model <code>{modelId}</code> ไม่รองรับ <code>th</code> — จะ retry ให้อัตโนมัติแบบไม่ส่ง language_code
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Voice tuning */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" /> ปรับแต่งเสียง</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <SliderRow label="Stability (ความนิ่ง)" value={stability} onChange={setStability} hint="สูง = นิ่งสม่ำเสมอ, ต่ำ = มีอารมณ์มากขึ้น" />
          <SliderRow label="Similarity Boost (ความเหมือนต้นเสียง)" value={similarityBoost} onChange={setSimilarityBoost} hint="สูง = เหมือนต้นเสียงมาก" />
          <SliderRow label="Style (สำเนียง/อารมณ์)" value={style} onChange={setStyle} hint="สูง = แสดงสไตล์มาก แต่กิน performance" />
          <div className="flex items-center justify-between">
            <div>
              <Label>Speaker Boost</Label>
              <p className="text-xs text-muted-foreground">เพิ่มความชัดของเสียงต้นแบบ</p>
            </div>
            <Switch checked={useSpeakerBoost} onCheckedChange={setUseSpeakerBoost} />
          </div>
        </CardContent>
      </Card>

      {/* Test voice */}
      <Card className="border-purple-200 dark:border-purple-900 bg-gradient-to-br from-purple-50/50 to-pink-50/50 dark:from-purple-950/30 dark:to-pink-950/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Volume2 className="h-5 w-5 text-purple-600" /> ทดสอบเสียง</CardTitle>
          <CardDescription>ทดสอบโดยใช้การตั้งค่าปัจจุบัน (ไม่ต้องบันทึกก่อนก็ได้)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="พิมพ์ข้อความภาษาไทยที่ต้องการทดสอบ..."
          />
          <p className="text-[11px] text-muted-foreground text-right">{testText.length}/500 ตัวอักษร</p>
          <Button onClick={handleTest} disabled={isTesting || (!hasApiKey && !apiKey)} className="bg-gradient-to-r from-purple-600 to-pink-500">
            {isTesting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
            สร้างเสียงทดสอบ
          </Button>
          {audioUrl && (
            <div className="rounded-lg border bg-white dark:bg-slate-900 p-3 mt-3">
              <audio src={audioUrl} controls autoPlay className="w-full" />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sticky save */}
      <Card>
        <CardFooter className="pt-6 flex justify-between">
          <p className="text-xs text-muted-foreground">การตั้งค่านี้ใช้ร่วมกันทั้งระบบ</p>
          <Button onClick={handleSave} disabled={isSaving} size="lg" className="bg-gradient-to-r from-purple-600 to-pink-500">
            {isSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            บันทึกการตั้งค่า
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

function SliderRow({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="flex justify-between items-baseline mb-2">
        <Label>{label}</Label>
        <span className="text-xs font-mono text-muted-foreground">{value.toFixed(2)}</span>
      </div>
      <Slider min={0} max={1} step={0.05} value={[value]} onValueChange={(v) => onChange(v[0])} />
      {hint && <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
}
