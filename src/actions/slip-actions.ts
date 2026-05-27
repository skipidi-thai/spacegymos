'use server';

import { db, storage } from '@/lib/firebase-admin';
import {
  analyzeSlip,
  detectAndAnalyzeSlip,
} from '@/ai/flows/analyze-slip-flow';
import {
  NotASlipError,
  type AnalyzeSlipOutput,
  type SlipType,
} from '@/ai/flows/analyze-slip-types';
import { randomUUID } from 'crypto';

const COLLECTION = 'slip_analyses';

export interface SlipAnalysisRecord {
  id: string;
  slipType: SlipType;
  imageUrl: string | null;
  imagePath: string | null;
  analysis: AnalyzeSlipOutput;
  /** Amount in THB extracted from the slip (used for totals). */
  totalAmount: number | null;
  // Linking
  socialUserId?: string | null;
  userName?: string | null;
  contactId?: string | null;
  /** Where the slip was analysed from (e.g. line-users, social-chatbot). */
  source?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

/**
 * Recursively strip `undefined` values from any object/array so Firestore
 * never rejects the whole write. (Firestore Admin SDK by default throws when
 * a field is `undefined`; we keep this as a belt-and-braces fallback even
 * after enabling ignoreUndefinedProperties on the client.)
 */
function stripUndefined<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = stripUndefined(v as unknown);
    }
    return out as unknown as T;
  }
  return value;
}

/** Extracts the "primary total" used in the rollup card across slip types. */
function extractTotalAmount(out: AnalyzeSlipOutput): number | null {
  switch (out.slip_type) {
    case 'EDC_SETTLEMENT':
      return out.summary?.grand_total ?? null;
    case 'MOBILE_E_SLIP':
      return out.amount_details?.amount ?? null;
    case 'RECEIPT_TAX_INVOICE':
      const itemSum = Array.isArray(out.items)
        ? out.items.reduce((s, it) => s + (Number(it.total_price) || 0), 0)
        : 0;
      return (
        out.tax_summary?.grand_total_incl_tax ??
        out.payment_details?.amount_paid ??
        (itemSum > 0 ? itemSum : null) ??
        null
      );
  }
}

/**
 * Strip data URI prefix and return raw base64 + content type.
 * Returns null when the input is not a data URI.
 */
function parseDataUri(
  dataUri: string
): { contentType: string; base64: string } | null {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUri);
  if (!m) return null;
  return { contentType: m[1], base64: m[2] };
}

/** Uploads the slip image to Firebase Storage and returns the public URL. */
async function uploadSlipImage(
  imageDataUri: string,
  id: string,
  slipType: SlipType
): Promise<{ imageUrl: string | null; imagePath: string | null }> {
  // Already a public URL — keep it.
  if (/^https?:\/\//i.test(imageDataUri)) {
    return { imageUrl: imageDataUri, imagePath: null };
  }

  const parsed = parseDataUri(imageDataUri);
  if (!parsed) return { imageUrl: null, imagePath: null };

  const ext = parsed.contentType.includes('png')
    ? 'png'
    : parsed.contentType.includes('webp')
    ? 'webp'
    : 'jpg';
  const path = `slip-analyses/${slipType.toLowerCase()}/${id}.${ext}`;
  const bucket = storage.bucket();
  const file = bucket.file(path);

  await file.save(Buffer.from(parsed.base64, 'base64'), {
    metadata: {
      contentType: parsed.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    public: true,
  });

  const imageUrl = `https://storage.googleapis.com/${bucket.name}/${path}`;
  return { imageUrl, imagePath: path };
}

export interface AnalyzeAndSaveSlipParams {
  slipType: SlipType;
  imageDataUri: string;
  socialUserId?: string | null;
  userName?: string | null;
  contactId?: string | null;
  source?: string | null;
  createdBy?: string | null;
}

export interface AnalyzeAndSaveSlipResult {
  success: boolean;
  record?: SlipAnalysisRecord;
  error?: string;
  /** True when the image was skipped because it is not a slip — not an error. */
  skipped?: boolean;
}

/**
 * Decides whether an analysis result is meaningful enough to persist.
 * Skips records that look empty (no merchant, no amount, very low confidence).
 */
function isWorthSaving(out: AnalyzeSlipOutput, total: number | null): boolean {
  const conf = (out as { confidence_score?: number }).confidence_score ?? 0;
  const hasAmount = total != null && total > 0;

  // Need either a real amount OR a decent confidence score to keep.
  if (hasAmount) return true;
  if (conf >= 0.4) return true;

  // EDC needs at least a bank/merchant name to be useful.
  if (out.slip_type === 'EDC_SETTLEMENT') {
    return Boolean(out.bank_name || out.merchant_details?.name);
  }
  // Mobile slip needs sender or receiver info.
  if (out.slip_type === 'MOBILE_E_SLIP') {
    return Boolean(
      out.sender?.name || out.receiver?.name || out.transaction_ref
    );
  }
  // Receipt needs at least a merchant name.
  return Boolean(out.merchant_details?.name && !/^unreadable/i.test(out.merchant_details.name));
}

/** End-to-end: analyse slip with Gemini → upload image → save Firestore record. */
export async function analyzeAndSaveSlip(
  params: AnalyzeAndSaveSlipParams
): Promise<AnalyzeAndSaveSlipResult> {
  try {
    if (!params.imageDataUri) {
      return { success: false, error: 'ไม่มีรูปสลิป' };
    }

    // 1. Run Gemini analysis (catch separately for clearer errors)
    let analysis;
    try {
      analysis = await analyzeSlip({
        slipType: params.slipType,
        imageDataUri: params.imageDataUri,
      });
    } catch (geminiErr) {
      console.error('[analyzeAndSaveSlip] Gemini analyze failed:', geminiErr);
      const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
      return {
        success: false,
        error: `AI วิเคราะห์ไม่สำเร็จ: ${msg}`,
      };
    }

    // 2. Skip junk: not a real slip, no amount, no data
    const totalAmount = extractTotalAmount(analysis);
    if (!isWorthSaving(analysis, totalAmount)) {
      console.log('[analyzeAndSaveSlip] skipping low-quality image (no useful data)');
      return {
        success: false,
        skipped: true,
        error: 'รูปภาพไม่มีข้อมูลตัวเลข/ใบเสร็จ — ข้ามไม่บันทึก',
      };
    }

    // 3. Persist the image
    const id = randomUUID();
    const { imageUrl, imagePath } = await uploadSlipImage(
      params.imageDataUri,
      id,
      params.slipType
    );

    // 4. Save analysis record
    const record: SlipAnalysisRecord = {
      id,
      slipType: params.slipType,
      imageUrl,
      imagePath,
      analysis,
      totalAmount,
      socialUserId: params.socialUserId ?? null,
      userName: params.userName ?? null,
      contactId: params.contactId ?? null,
      source: params.source ?? null,
      createdBy: params.createdBy ?? null,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTION).doc(id).set(stripUndefined(record));
    return { success: true, record };
  } catch (e) {
    console.error('[analyzeAndSaveSlip] error:', e);
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

/**
 * Auto-detect variant: AI decides the slip type, then extracts.
 * Used when the user does not pre-select a type (e.g. bulk import from LINE).
 */
export async function autoAnalyzeAndSaveSlip(params: {
  imageDataUri: string;
  socialUserId?: string | null;
  userName?: string | null;
  contactId?: string | null;
  source?: string | null;
  createdBy?: string | null;
}): Promise<AnalyzeAndSaveSlipResult> {
  try {
    if (!params.imageDataUri) {
      return { success: false, error: 'ไม่มีรูปสลิป' };
    }

    let analysis: AnalyzeSlipOutput;
    try {
      analysis = await detectAndAnalyzeSlip({
        imageDataUri: params.imageDataUri,
      });
    } catch (geminiErr) {
      // NotASlipError is intentional — the AI says it isn't a slip.
      // Mark as skipped (not an error) so the UI can show it as a soft warning.
      if (geminiErr instanceof NotASlipError) {
        console.log('[autoAnalyzeAndSaveSlip] not a slip — skipping image');
        return {
          success: false,
          skipped: true,
          error: 'รูปภาพไม่ใช่สลิป/ใบเสร็จ — ข้ามไม่บันทึก',
        };
      }
      console.error('[autoAnalyzeAndSaveSlip] Gemini failed:', geminiErr);
      const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
      return { success: false, error: `AI วิเคราะห์ไม่สำเร็จ: ${msg}` };
    }

    const detectedType = analysis.slip_type;
    const totalAmount = extractTotalAmount(analysis);

    // Skip junk: empty analysis with no usable amount/data
    if (!isWorthSaving(analysis, totalAmount)) {
      console.log('[autoAnalyzeAndSaveSlip] skipping low-quality image (no useful data)');
      return {
        success: false,
        skipped: true,
        error: 'รูปภาพไม่มีข้อมูลตัวเลข/ใบเสร็จ — ข้ามไม่บันทึก',
      };
    }

    const id = randomUUID();
    const { imageUrl, imagePath } = await uploadSlipImage(
      params.imageDataUri,
      id,
      detectedType
    );

    const record: SlipAnalysisRecord = {
      id,
      slipType: detectedType,
      imageUrl,
      imagePath,
      analysis,
      totalAmount,
      socialUserId: params.socialUserId ?? null,
      userName: params.userName ?? null,
      contactId: params.contactId ?? null,
      source: params.source ?? null,
      createdBy: params.createdBy ?? null,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTION).doc(id).set(stripUndefined(record));
    return { success: true, record };
  } catch (e) {
    console.error('[autoAnalyzeAndSaveSlip] error:', e);
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

export interface ListSlipsParams {
  socialUserId?: string;
  slipType?: SlipType;
  limit?: number;
}

export async function listSlipAnalyses(
  params: ListSlipsParams = {}
): Promise<SlipAnalysisRecord[]> {
  try {
    // Strategy: use the most-selective WHERE clause we have and rely on the
    // single-field index on createdAt for ordering. Anything else is filtered
    // in JS so we never need a composite Firestore index.
    let q: FirebaseFirestore.Query = db.collection(COLLECTION);

    // Pick ONE where clause (prefer socialUserId — it's the highest-cardinality
    // filter). Combining two equality filters + orderBy would require a
    // composite index, which silently breaks listing.
    if (params.socialUserId) {
      q = q.where('socialUserId', '==', params.socialUserId);
    } else if (params.slipType) {
      q = q.where('slipType', '==', params.slipType);
    }

    // Be defensive: try ordered query first; if it throws (e.g. missing index),
    // fall back to unordered scan and sort in JS.
    let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    try {
      const snap = await q
        .orderBy('createdAt', 'desc')
        .limit((params.limit ?? 50) * 3)
        .get();
      docs = snap.docs;
    } catch (orderErr) {
      console.warn(
        '[listSlipAnalyses] orderBy failed, falling back to unordered scan:',
        orderErr
      );
      const snap = await q.limit(500).get();
      docs = snap.docs;
    }

    let rows = docs.map((d) => d.data() as SlipAnalysisRecord);

    // Apply remaining filter(s) in memory if needed.
    if (params.socialUserId && params.slipType) {
      rows = rows.filter((r) => r.slipType === params.slipType);
    }

    rows.sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return rows.slice(0, params.limit ?? 50);
  } catch (e) {
    console.error('[listSlipAnalyses] error:', e);
    return [];
  }
}

export async function deleteSlipAnalysis(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const ref = db.collection(COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return { success: false, error: 'ไม่พบรายการ' };
    const data = snap.data() as SlipAnalysisRecord;
    if (data.imagePath) {
      try {
        await storage
          .bucket()
          .file(data.imagePath)
          .delete({ ignoreNotFound: true });
      } catch (e) {
        console.warn('[deleteSlipAnalysis] file delete warning:', e);
      }
    }
    await ref.delete();
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Pick images directly from a social-chat conversation (LINE / Facebook)
// ────────────────────────────────────────────────────────────────────────────

export interface ChatImage {
  url: string;
  /** Original chat message ID for de-dupe in the UI. */
  messageId: string;
  /** ISO timestamp the message was sent. */
  timestamp: string;
  /** 'user' (member) or 'assistant' (system reply). */
  role: string;
}

/**
 * Scans every chatHistories/messages doc for `socialUserId` and returns the
 * image URLs found inside them. We support both:
 *   1. Embedded "[[img:URL]]" markers inside `content`
 *   2. Top-level fields like `imageUrl` / `imageUrls`
 *
 * Newest first; limit defaults to 50.
 */
export async function listChatImages(
  socialUserId: string,
  limit = 50
): Promise<ChatImage[]> {
  try {
    if (!socialUserId) return [];

    const historiesSnap = await db
      .collection('users')
      .doc(socialUserId)
      .collection('chatHistories')
      .get();

    if (historiesSnap.empty) return [];

    const messageSnaps = await Promise.all(
      historiesSnap.docs.map((h) => h.ref.collection('messages').get())
    );

    const images: ChatImage[] = [];
    const seen = new Set<string>();

    for (const snap of messageSnaps) {
      for (const mDoc of snap.docs) {
        const data = mDoc.data() as any;
        const ts =
          data.timestamp?.toDate?.()?.toISOString?.() ||
          (typeof data.timestamp === 'string'
            ? data.timestamp
            : new Date().toISOString());
        const role = data.role || 'user';

        const urls: string[] = [];

        // [[img:URL]] markers
        const content = typeof data.content === 'string' ? data.content : '';
        if (content) {
          const re = /\[\[img:([^\]]+)\]\]/g;
          let m;
          while ((m = re.exec(content)) !== null) urls.push(m[1]);
        }
        // Top-level fields
        if (typeof data.imageUrl === 'string' && data.imageUrl) {
          urls.push(data.imageUrl);
        }
        if (Array.isArray(data.imageUrls)) {
          for (const u of data.imageUrls) {
            if (typeof u === 'string' && u) urls.push(u);
          }
        }

        for (const u of urls) {
          if (seen.has(u)) continue;
          seen.add(u);
          images.push({
            url: u,
            messageId: mDoc.id,
            timestamp: ts,
            role,
          });
        }
      }
    }

    images.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return images.slice(0, limit);
  } catch (e) {
    console.error('[listChatImages] error:', e);
    return [];
  }
}

/** Fetches an HTTPS image and returns its data URI (for Gemini consumption). */
export async function fetchImageAsDataUri(
  url: string
): Promise<{ success: boolean; dataUri?: string; error?: string }> {
  try {
    if (!/^https?:\/\//i.test(url)) {
      return { success: false, error: 'URL ไม่ใช่ HTTP(S)' };
    }
    const res = await fetch(url);
    if (!res.ok) {
      return { success: false, error: `HTTP ${res.status} ${res.statusText}` };
    }
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    const dataUri = `data:${contentType};base64,${buf.toString('base64')}`;
    return { success: true, dataUri };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}
