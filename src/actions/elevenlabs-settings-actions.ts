'use server';

import { db } from '@/lib/firebase-admin';

/**
 * ElevenLabs system-wide settings stored in Firestore.
 * Path: system_settings/elevenlabs
 *
 * NOTE: API key is stored in Firestore for convenience but should still be
 * treated as a secret. Only server actions (this file) read it back.
 */
export interface ElevenLabsSettings {
  apiKey?: string;
  voiceId?: string;
  modelId?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
  useSpeakerBoost?: boolean;
  languageCode?: string;
  /** When true, send language_code to the API. When false, let the model auto-detect. */
  forceLanguage?: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

const SETTINGS_DOC = () => db.collection('system_settings').doc('elevenlabs');

/** Returns the saved settings, falling back to env vars where empty. */
export async function getElevenLabsSettings(): Promise<ElevenLabsSettings> {
  try {
    const snap = await SETTINGS_DOC().get();
    const data = (snap.exists ? snap.data() : {}) as ElevenLabsSettings;
    return {
      apiKey: data.apiKey || process.env.ELEVENLABS_API_KEY || '',
      voiceId:
        data.voiceId ||
        process.env.ELEVENLABS_VOICE_ID ||
        '21m00Tcm4TlvDq8ikWAM',
      // multilingual_v2 is the most reliable for Thai (auto-detects, no language_code needed).
      modelId:
        data.modelId ||
        process.env.ELEVENLABS_MODEL_ID ||
        'eleven_multilingual_v2',
      stability: data.stability ?? 0.65,
      similarityBoost: data.similarityBoost ?? 0.85,
      style: data.style ?? 0.35,
      useSpeakerBoost: data.useSpeakerBoost ?? true,
      languageCode: data.languageCode || 'th',
      // Off by default — Thai is not in turbo/flash v2.5 supported list,
      // and multilingual auto-detects. v3 supports it explicitly.
      forceLanguage: data.forceLanguage ?? false,
      updatedAt: data.updatedAt,
      updatedBy: data.updatedBy,
    };
  } catch (e) {
    console.error('[ElevenLabsSettings] getElevenLabsSettings error:', e);
    return {
      apiKey: process.env.ELEVENLABS_API_KEY || '',
      voiceId: process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM',
      modelId: process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2',
      stability: 0.65,
      similarityBoost: 0.85,
      style: 0.35,
      useSpeakerBoost: true,
      languageCode: 'th',
      forceLanguage: false,
    };
  }
}

/**
 * Public-safe variant: never returns the apiKey value, only whether one exists.
 * Use this in client components.
 */
export async function getPublicElevenLabsSettings(): Promise<
  Omit<ElevenLabsSettings, 'apiKey'> & { hasApiKey: boolean }
> {
  const { apiKey, ...rest } = await getElevenLabsSettings();
  return { ...rest, hasApiKey: Boolean(apiKey) };
}

export interface SaveResult {
  success: boolean;
  error?: string;
}

export async function saveElevenLabsSettings(
  input: Partial<ElevenLabsSettings>,
  updatedBy?: string
): Promise<SaveResult> {
  try {
    const payload: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedBy: updatedBy || 'unknown',
    };

    // Only write provided fields so a blank apiKey input does not erase a stored one.
    if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
      payload.apiKey = input.apiKey.trim();
    }
    if (typeof input.voiceId === 'string') payload.voiceId = input.voiceId.trim();
    if (typeof input.modelId === 'string') payload.modelId = input.modelId.trim();
    if (typeof input.stability === 'number') payload.stability = input.stability;
    if (typeof input.similarityBoost === 'number')
      payload.similarityBoost = input.similarityBoost;
    if (typeof input.style === 'number') payload.style = input.style;
    if (typeof input.useSpeakerBoost === 'boolean')
      payload.useSpeakerBoost = input.useSpeakerBoost;
    if (typeof input.languageCode === 'string')
      payload.languageCode = input.languageCode.trim();
    if (typeof input.forceLanguage === 'boolean')
      payload.forceLanguage = input.forceLanguage;

    await SETTINGS_DOC().set(payload, { merge: true });
    return { success: true };
  } catch (e) {
    console.error('[ElevenLabsSettings] saveElevenLabsSettings error:', e);
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

export async function clearElevenLabsApiKey(): Promise<SaveResult> {
  try {
    await SETTINGS_DOC().set(
      {
        apiKey: '',
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string;
  labels?: Record<string, string>;
  preview_url?: string;
  description?: string;
}

/** Fetches the list of voices available to the configured API key. */
export async function listElevenLabsVoices(): Promise<{
  success: boolean;
  voices?: ElevenLabsVoice[];
  error?: string;
}> {
  try {
    const settings = await getElevenLabsSettings();
    if (!settings.apiKey) {
      return { success: false, error: 'ยังไม่ได้ตั้งค่า API Key' };
    }
    const res = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': settings.apiKey },
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        error: `ElevenLabs error ${res.status}: ${text.slice(0, 200)}`,
      };
    }
    const data = await res.json();
    const voices: ElevenLabsVoice[] = (data.voices || []).map((v: any) => ({
      voice_id: v.voice_id,
      name: v.name,
      category: v.category,
      labels: v.labels,
      preview_url: v.preview_url,
      description: v.description,
    }));
    return { success: true, voices };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

export interface TestVoiceInput {
  text?: string;
  /** Override settings just for this test. Leave fields blank to use saved settings. */
  apiKey?: string;
  voiceId?: string;
  modelId?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
  useSpeakerBoost?: boolean;
  languageCode?: string;
  forceLanguage?: boolean;
}

const DEFAULT_TEST_TEXT =
  'สวัสดีค่ะ นี่คือการทดสอบเสียงพากย์ภาษาไทยจากระบบ Space Gym OS ของเรา';

/** Generates a short audio sample and returns it as a base64 data URL. */
export async function testElevenLabsVoice(
  input: TestVoiceInput = {}
): Promise<{
  success: boolean;
  audioDataUrl?: string;
  error?: string;
}> {
  try {
    const saved = await getElevenLabsSettings();
    const apiKey = (input.apiKey || saved.apiKey || '').trim();
    const voiceId = (input.voiceId || saved.voiceId || '').trim();
    const modelId = (
      input.modelId ||
      saved.modelId ||
      'eleven_multilingual_v2'
    ).trim();
    const stability = input.stability ?? saved.stability ?? 0.65;
    const similarityBoost =
      input.similarityBoost ?? saved.similarityBoost ?? 0.85;
    const style = input.style ?? saved.style ?? 0.35;
    const useSpeakerBoost =
      input.useSpeakerBoost ?? saved.useSpeakerBoost ?? true;
    const languageCode = (
      input.languageCode ||
      saved.languageCode ||
      'th'
    ).trim();
    const forceLanguage =
      input.forceLanguage ?? saved.forceLanguage ?? false;

    if (!apiKey) return { success: false, error: 'ยังไม่ได้ตั้งค่า API Key' };
    if (!voiceId) return { success: false, error: 'ยังไม่ได้เลือก Voice' };

    const text = (input.text || DEFAULT_TEST_TEXT).slice(0, 500);

    const baseBody: Record<string, unknown> = {
      text,
      model_id: modelId,
      voice_settings: {
        stability,
        similarity_boost: similarityBoost,
        style,
        use_speaker_boost: useSpeakerBoost,
      },
      apply_text_normalization: 'auto',
    };

    // Only send language_code when explicitly enabled by the user.
    // Note: Thai is NOT in the supported list of turbo/flash v2.5, so this
    // typically should be left OFF (multilingual_v2 / v3 auto-detect Thai).
    const tryWithLanguage = forceLanguage && !!languageCode;
    const body = tryWithLanguage
      ? { ...baseBody, language_code: languageCode }
      : baseBody;

    const doFetch = (b: Record<string, unknown>) =>
      fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify(b),
      });

    let res = await doFetch(body);

    // Graceful fallback: if model doesn't support language_code, retry without it.
    if (!res.ok && tryWithLanguage) {
      let errText = '';
      try {
        const j = await res.clone().json();
        errText = j?.detail?.message || j?.message || JSON.stringify(j);
      } catch {
        errText = await res.clone().text();
      }
      if (/language_code/i.test(errText)) {
        console.warn(
          `[ElevenLabs] ${modelId} rejected language_code='${languageCode}', retrying without it.`
        );
        res = await doFetch(baseBody);
      }
    }

    if (!res.ok) {
      let detail = `${res.status}`;
      try {
        const j = await res.json();
        detail = j?.detail?.message || j?.message || JSON.stringify(j).slice(0, 200);
      } catch {
        detail = (await res.text()).slice(0, 200);
      }
      return { success: false, error: `ElevenLabs error: ${detail}` };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    const dataUrl = `data:audio/mpeg;base64,${buf.toString('base64')}`;
    return { success: true, audioDataUrl: dataUrl };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

/** Fetches subscription/usage info to display in the UI. */
export async function getElevenLabsUserInfo(): Promise<{
  success: boolean;
  characterCount?: number;
  characterLimit?: number;
  tier?: string;
  error?: string;
}> {
  try {
    const settings = await getElevenLabsSettings();
    if (!settings.apiKey) {
      return { success: false, error: 'ยังไม่ได้ตั้งค่า API Key' };
    }
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': settings.apiKey },
      cache: 'no-store',
    });
    if (!res.ok) {
      return { success: false, error: `ElevenLabs error ${res.status}` };
    }
    const data = await res.json();
    return {
      success: true,
      characterCount: data.character_count,
      characterLimit: data.character_limit,
      tier: data.tier,
    };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}
