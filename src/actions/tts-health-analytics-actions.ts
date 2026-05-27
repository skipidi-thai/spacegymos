'use server';

import { db } from '@/lib/firebase-admin';
import { storage } from '@/lib/firebase-admin';
import { HealthAnalyticsReport } from './health-analytics-actions';
import { getElevenLabsSettings } from './elevenlabs-settings-actions';

interface TTSMetadata {
  tts_status?: 'pending' | 'completed' | 'failed';
  tts_audio_url?: string;
  tts_generated_at?: string;
  tts_voice_id?: string;
  tts_error?: string;
}

// ElevenLabs limits: 5,000 chars (Free/Starter), 10,000 chars (Pro+).
// Keep a safety margin to avoid 400 errors.
const MAX_TTS_CHARS = 4500;

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  // Try to cut at sentence boundary (Thai uses space; also common punctuation)
  const slice = text.slice(0, maxLen);
  const lastBreak = Math.max(
    slice.lastIndexOf('\n'),
    slice.lastIndexOf('. '),
    slice.lastIndexOf('? '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf(' ')
  );
  return (lastBreak > maxLen * 0.6 ? slice.slice(0, lastBreak) : slice).trim();
}

function formatTextForTTS(report: HealthAnalyticsReport): string {
  const lines: string[] = [];
  const ai = report?.aiAnalysis;

  if (!ai) {
    return 'ไม่มีข้อมูลการวิเคราะห์';
  }

  lines.push('สรุปสุขภาพของคุณ');
  if (ai.executiveSummary) lines.push(ai.executiveSummary);
  lines.push('');

  if (ai.insights && ai.insights.length > 0) {
    lines.push('ข้อมูลเชิงลึก');
    ai.insights.forEach((insight) => {
      if (insight?.text) lines.push(insight.text);
    });
    lines.push('');
  }

  if (ai.recommendations && ai.recommendations.length > 0) {
    lines.push('คำแนะนำ');
    ai.recommendations.forEach((rec) => {
      if (rec?.area && rec?.action) lines.push(`${rec.area} - ${rec.action}`);
    });
    lines.push('');
  }

  if (ai.muscleAnalysis?.currentStatus) {
    lines.push('การวิเคราะห์กล้ามเนื้อ');
    lines.push(ai.muscleAnalysis.currentStatus);
  }

  const fullText = lines.join('\n').trim();
  return truncateText(fullText, MAX_TTS_CHARS);
}

export async function generateHealthAnalyticsTTS(reportId: string): Promise<{
  success: boolean;
  audioUrl?: string;
  error?: string;
}> {
  try {
    // Load settings from Firestore first (manageable from /elevenlabs-settings),
    // fall back to env vars and sensible defaults.
    const settings = await getElevenLabsSettings();
    const apiKey = settings.apiKey;
    const voiceId = settings.voiceId || '21m00Tcm4TlvDq8ikWAM';

    if (!apiKey) {
      throw new Error(
        'ยังไม่ได้ตั้งค่า ElevenLabs API Key — ไปที่เมนู ElevenLabs API ใน Sidebar เพื่อตั้งค่า'
      );
    }

    const reportDocRef = db.collection('analytics_reports').doc(reportId);
    const reportDoc = await reportDocRef.get();

    if (!reportDoc.exists) {
      throw new Error(`Report ${reportId} not found`);
    }

    const report = reportDoc.data() as HealthAnalyticsReport;

    await reportDocRef.update({
      tts_status: 'pending',
    });

    const textForTTS = formatTextForTTS(report);
    console.log(`[TTS] reportId=${reportId} textLength=${textForTTS.length} chars`);

    if (!textForTTS || textForTTS.trim().length === 0) {
      throw new Error('ไม่มีเนื้อหารายงานสำหรับสร้างเสียง');
    }

    // Use settings from Firestore (overridable via /elevenlabs-settings page).
    // Default to multilingual_v2 (auto-detects Thai reliably).
    // Thai is NOT in turbo/flash v2.5 supported language list,
    // so language_code is only sent when user explicitly enables forceLanguage.
    const modelId = settings.modelId || 'eleven_multilingual_v2';
    const languageCode = settings.languageCode || 'th';
    const forceLanguage = settings.forceLanguage ?? false;

    const baseBody: Record<string, unknown> = {
      text: textForTTS,
      model_id: modelId,
      voice_settings: {
        stability: settings.stability ?? 0.65,
        similarity_boost: settings.similarityBoost ?? 0.85,
        style: settings.style ?? 0.35,
        use_speaker_boost: settings.useSpeakerBoost ?? true,
      },
      apply_text_normalization: 'auto',
    };

    const tryWithLanguage = forceLanguage && !!languageCode;
    const requestBody = tryWithLanguage
      ? { ...baseBody, language_code: languageCode }
      : baseBody;

    console.log(
      `[TTS] model=${modelId} voiceId=${voiceId} forceLanguage=${tryWithLanguage}`
    );

    const doFetch = (body: Record<string, unknown>) =>
      fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify(body),
      });

    let elevenLabsResponse = await doFetch(requestBody);

    // Graceful retry: if the model rejects language_code, retry without it.
    if (!elevenLabsResponse.ok && tryWithLanguage) {
      let errText = '';
      try {
        const j = await elevenLabsResponse.clone().json();
        errText = j?.detail?.message || j?.message || JSON.stringify(j);
      } catch {
        errText = await elevenLabsResponse.clone().text();
      }
      if (/language_code/i.test(errText)) {
        console.warn(
          `[TTS] ${modelId} rejected language_code='${languageCode}', retrying without it.`
        );
        elevenLabsResponse = await doFetch(baseBody);
      }
    }

    if (!elevenLabsResponse.ok) {
      const errorData = await elevenLabsResponse.json();
      throw new Error(
        `ElevenLabs API error: ${elevenLabsResponse.status} ${
          errorData.detail?.message || errorData.message || 'Unknown error'
        }`
      );
    }

    const audioBuffer = await elevenLabsResponse.arrayBuffer();
    const audioSize = audioBuffer.byteLength;
    const bucket = storage.bucket();
    // Use timestamp-based filename so each regeneration creates a fresh URL
    // (avoids stale browser/LINE/CDN caching of previous voice).
    const fileName = `health-analytics-audio/${reportId}_${Date.now()}.mp3`;
    const file = bucket.file(fileName);

    await file.save(Buffer.from(audioBuffer), {
      metadata: {
        contentType: 'audio/mpeg',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      public: true,
    });

    const audioUrl = `https://storage.googleapis.com/${bucket.name}/${fileName}`;
    const generatedAt = new Date().toISOString();

    await reportDocRef.update({
      tts_status: 'completed',
      tts_audio_url: audioUrl,
      tts_audio_path: fileName,
      tts_audio_size: audioSize,
      tts_generated_at: generatedAt,
      tts_voice_id: voiceId,
      tts_model_id: modelId,
      tts_text_length: textForTTS.length,
      tts_error: null,
    });

    return {
      success: true,
      audioUrl,
    };
  } catch (error) {
    console.error('TTS generation error:', error);

    try {
      await db.collection('analytics_reports').doc(reportId).update({
        tts_status: 'failed',
        tts_error: error instanceof Error ? error.message : 'Unknown error',
      });
    } catch (updateError) {
      console.error('Failed to update report metadata:', updateError);
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to generate audio',
    };
  }
}

export async function getTTSAudioUrl(reportId: string): Promise<{
  audioUrl?: string;
  status: 'ready' | 'pending' | 'not_generated' | 'failed';
  error?: string;
}> {
  try {
    const reportDoc = await db.collection('analytics_reports').doc(reportId).get();

    if (!reportDoc.exists) {
      return { status: 'not_generated', error: 'Report not found' };
    }

    const data = reportDoc.data() as any;
    const ttsStatus = data?.tts_status as string | undefined;

    if (!ttsStatus) {
      return { status: 'not_generated' };
    }

    if (ttsStatus === 'completed' && data.tts_audio_url) {
      return { status: 'ready', audioUrl: data.tts_audio_url };
    }

    if (ttsStatus === 'pending') {
      return { status: 'pending' };
    }

    if (ttsStatus === 'failed') {
      return { status: 'failed', error: data.tts_error || 'Unknown error' };
    }

    return { status: 'not_generated' };
  } catch (error) {
    console.error('Error fetching TTS audio URL:', error);
    return {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Failed to fetch audio',
    };
  }
}

/**
 * Force-regenerate the TTS audio for a report.
 * Deletes the previous audio file (if any) and creates a new one with the
 * current ElevenLabs settings (voice ID, model, etc).
 */
export async function regenerateHealthAnalyticsTTS(reportId: string): Promise<{
  success: boolean;
  audioUrl?: string;
  error?: string;
}> {
  try {
    const reportDocRef = db.collection('analytics_reports').doc(reportId);
    const snap = await reportDocRef.get();
    if (snap.exists) {
      const data = snap.data() as any;
      const oldPath = data?.tts_audio_path as string | undefined;
      if (oldPath) {
        try {
          await storage.bucket().file(oldPath).delete({ ignoreNotFound: true });
        } catch (e) {
          console.warn('[regenerateTTS] failed to delete old audio:', e);
        }
      }
      // Clear cached audio fields before regenerating so UI shows pending state
      await reportDocRef.update({
        tts_status: 'pending',
        tts_audio_url: null,
        tts_audio_path: null,
        tts_error: null,
      });
    }
    return await generateHealthAnalyticsTTS(reportId);
  } catch (error) {
    console.error('[regenerateTTS] error:', error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to regenerate audio',
    };
  }
}

/**
 * Pushes the report's TTS audio file to a LINE user.
 * LINE audio messages require: MP3 (M4A) format + originalContentUrl (HTTPS) + duration in ms.
 */
export async function sendTTSAudioToLine(params: {
  reportId: string;
  socialUserId: string;
  /** Override audioUrl, otherwise fetched from Firestore. */
  audioUrl?: string;
  /** Optional: also push a public report link as a follow-up text. */
  includeReportLink?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { reportId, socialUserId, includeReportLink = true } = params;

    const reportDoc = await db
      .collection('analytics_reports')
      .doc(reportId)
      .get();
    if (!reportDoc.exists)
      return { success: false, error: 'ไม่พบรายงาน' };

    const data = reportDoc.data() as any;
    const audioUrl: string | undefined =
      params.audioUrl || data?.tts_audio_url;
    const audioSize: number | undefined = data?.tts_audio_size;
    if (!audioUrl)
      return {
        success: false,
        error: 'ยังไม่มีเสียงพูด — กรุณาสร้างเสียงก่อน',
      };

    // LINE requires duration in ms. Estimate from file size if not stored.
    // MP3 @ ~128 kbps ≈ 16 KB/sec. We over-estimate slightly for safety.
    const estimatedDurationMs = audioSize
      ? Math.max(1000, Math.min(60 * 60 * 1000, Math.round((audioSize / 16000) * 1000)))
      : 60_000;

    // Get LINE bot token
    const settingsDoc = await db
      .collection('settings')
      .doc('social_chatbot_config')
      .get();
    const lineToken = settingsDoc.exists
      ? settingsDoc.data()?.socialChatbot?.lineToken
      : null;
    if (!lineToken)
      return { success: false, error: 'LINE token ยังไม่ได้ตั้งค่า' };

    const lineUserId = socialUserId.startsWith('line_')
      ? socialUserId.substring(5)
      : socialUserId;

    // Build messages: audio + optional follow-up link
    const messages: any[] = [
      {
        type: 'audio',
        originalContentUrl: audioUrl,
        duration: estimatedDurationMs,
      },
    ];

    if (includeReportLink) {
      const appBaseUrl =
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.VERCEL_PROJECT_PRODUCTION_URL ||
        'https://spacegymos.vercel.app';
      const base = appBaseUrl.startsWith('http')
        ? appBaseUrl
        : `https://${appBaseUrl}`;
      const reportUrl = `${base}/r/${reportId}`;
      messages.push({
        type: 'text',
        text: `🎧 รายงานสุขภาพแบบเสียงพูด\n\n📊 ดูรายงานเต็มแบบสวยงาม:\n${reportUrl}`,
      });
    }

    const res = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${lineToken}`,
      },
      body: JSON.stringify({ to: lineUserId, messages }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[sendTTSAudioToLine] LINE API error:', errText);
      return {
        success: false,
        error: `LINE error ${res.status}: ${errText.slice(0, 200)}`,
      };
    }

    // Track delivery in Firestore
    try {
      await reportDoc.ref.update({
        tts_line_sent_at: new Date().toISOString(),
        tts_line_sent_count:
          ((data?.tts_line_sent_count as number) || 0) + 1,
      });
    } catch {
      /* ignore */
    }

    return { success: true };
  } catch (e) {
    console.error('[sendTTSAudioToLine] error:', e);
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

/**
 * Returns a public share URL for the audio + report.
 * Used by the "Copy Link" / "Share" buttons in the UI.
 */
export async function getTTSShareInfo(reportId: string): Promise<{
  success: boolean;
  audioUrl?: string;
  reportUrl?: string;
  voiceId?: string;
  modelId?: string;
  generatedAt?: string;
  error?: string;
}> {
  try {
    const snap = await db.collection('analytics_reports').doc(reportId).get();
    if (!snap.exists) return { success: false, error: 'ไม่พบรายงาน' };
    const data = snap.data() as any;

    const appBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      'https://spacegymos.vercel.app';
    const base = appBaseUrl.startsWith('http')
      ? appBaseUrl
      : `https://${appBaseUrl}`;

    return {
      success: true,
      audioUrl: data?.tts_audio_url,
      reportUrl: `${base}/r/${reportId}`,
      voiceId: data?.tts_voice_id,
      modelId: data?.tts_model_id,
      generatedAt: data?.tts_generated_at,
    };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}
