'use server';

/**
 * @fileOverview Genkit flows to analyse payment slip images using Gemini Vision.
 *
 * Three flows, one per slip type — kept separate so each output schema is
 * simple enough for Gemini's structured-output mode to honour. We deliberately
 * AVOID z.discriminatedUnion and z.nullable() chains because Gemini frequently
 * returns null instead of populating those fields, leaving us with empty data.
 *
 *   1. EDC_SETTLEMENT     — credit-card terminal settlement slip
 *   2. MOBILE_E_SLIP      — mobile banking e-slip (transfer slip)
 *   3. RECEIPT_TAX_INVOICE — POS receipt / abbreviated tax invoice
 */

import { ai } from '@/ai/genkit';
import { googleAI } from '@genkit-ai/google-genai';
import { z } from 'genkit';
import {
  SLIP_TYPES,
  NOT_A_SLIP_TYPE,
  NotASlipError,
  type SlipType,
  type AnalyzeSlipInput,
  type AnalyzeSlipOutput,
  type EdcSettlement,
  type MobileESlip,
  type ReceiptTaxInvoice,
} from './analyze-slip-types';

// NOTE: 'use server' files cannot re-export types/values — Turbopack treats them
// as runtime exports and throws "X is not defined". Import shared types directly
// from './analyze-slip-types' instead of from this file.

const AnalyzeSlipInputSchema = z.object({
  slipType: z.enum(SLIP_TYPES),
  imageDataUri: z.string().min(8).describe('Image as data URI or HTTPS URL'),
  language: z.string().optional().default('th'),
});

const COMMON_RULES = `
HARD RULES:
- Output MUST be a single JSON object that matches the schema exactly.
- All monetary amounts MUST be numbers (no comma separators, no currency symbol).
- Dates MUST use ISO format YYYY-MM-DD. Times MUST use HH:mm:ss (24h).
- If a field is illegible or missing, OMIT it (leave it out of the JSON).
- "confidence_score" is a number between 0 and 1 representing extraction quality.
`.trim();

// ────────────────────────────────────────────────────────────────────────────
// 1) EDC SETTLEMENT
// ────────────────────────────────────────────────────────────────────────────
const EdcSettlementSchema = z.object({
  bank_name: z.string().optional(),
  merchant_name: z.string().optional(),
  merchant_address: z.string().optional(),
  host: z.string().optional(),
  tid: z.string().optional(),
  mid: z.string().optional(),
  batch_no: z.string().optional(),
  date: z.string().optional().describe('YYYY-MM-DD'),
  time: z.string().optional().describe('HH:mm:ss'),
  sales_count: z.number().optional(),
  grand_total: z.number().optional(),
  status: z.string().optional(),
  card_breakdown: z
    .array(
      z.object({
        card_type: z.string(),
        amount: z.number(),
      })
    )
    .optional(),
  confidence_score: z.number().min(0).max(1).optional().default(0.8),
});

const edcPrompt = ai.definePrompt({
  name: 'analyzeEdcSettlementSlipPrompt',
  input: { schema: AnalyzeSlipInputSchema },
  output: { schema: EdcSettlementSchema },
  model: googleAI.model('gemini-3-flash-preview'),
  config: { temperature: 0 },
  prompt: `You are an OCR expert for Thai credit-card EDC settlement slips (สลิปสรุปยอดเครื่องรูดบัตร).

${COMMON_RULES}

Extract these fields when present:
- bank_name (e.g. "Bangkok Bank", "SCB", "KBank")
- merchant_name, merchant_address
- host, tid, mid, batch_no
- date, time (settlement date/time)
- sales_count, grand_total (batch totals)
- status (e.g. "SETTLEMENT SUCCESSFUL")
- card_breakdown — array, one entry per card brand printed on the slip (VISA, MASTERCARD, JCB, AMEX, UPI etc.)
- confidence_score

Image:
{{media url=imageDataUri}}
`,
});

// ────────────────────────────────────────────────────────────────────────────
// 2) MOBILE E-SLIP
// ────────────────────────────────────────────────────────────────────────────
const MobileESlipSchema = z.object({
  bank_sender: z.string().optional(),
  transaction_ref: z.string().optional(),
  date: z.string().optional(),
  time: z.string().optional(),
  sender_name: z.string().optional(),
  sender_account: z.string().optional(),
  sender_bank: z.string().optional(),
  receiver_name: z.string().optional(),
  receiver_account: z.string().optional(),
  receiver_bank: z.string().optional(),
  amount: z.number().optional(),
  fee: z.number().optional(),
  memo: z.string().optional(),
  qr_payload: z.string().optional(),
  confidence_score: z.number().min(0).max(1).optional().default(0.8),
});

const mobilePrompt = ai.definePrompt({
  name: 'analyzeMobileESlipPrompt',
  input: { schema: AnalyzeSlipInputSchema },
  output: { schema: MobileESlipSchema },
  model: googleAI.model('gemini-3-flash-preview'),
  config: { temperature: 0 },
  prompt: `You are an OCR expert for Thai mobile-banking e-slips (สลิปโอนเงินแอปธนาคาร) — KBank, SCB, BBL, KTB, Bay, TTB, GSB, BAAC, TrueMoney, PromptPay etc.

${COMMON_RULES}

Extract:
- bank_sender (the bank app that produced this slip)
- transaction_ref (อ้างอิง / Ref / Transaction No.)
- date, time
- sender_name, sender_account, sender_bank
- receiver_name, receiver_account, receiver_bank
- amount, fee
- memo (บันทึก / Note) — only if visible
- qr_payload — the raw EMVCo string printed under the QR; omit if no QR
- confidence_score

Image:
{{media url=imageDataUri}}
`,
});

// ────────────────────────────────────────────────────────────────────────────
// 3) RECEIPT / TAX INVOICE
// ────────────────────────────────────────────────────────────────────────────
const ReceiptTaxInvoiceSchema = z.object({
  merchant_name: z.string().optional(),
  company_name: z.string().optional(),
  address: z.string().optional(),
  tel: z.string().optional(),
  tax_id: z.string().optional(),
  date: z.string().optional(),
  time: z.string().optional(),
  receipt_no: z.string().optional(),
  pos_terminal: z.string().optional(),
  cashier: z.string().optional(),
  items: z
    .array(
      z.object({
        description: z.string().optional().default(''),  // optional so Gemini never fails validation on this field
        quantity: z.number().optional(),
        unit: z.string().optional(),
        unit_price: z.number().optional(),
        total_price: z.number().optional(),
      })
    )
    .optional(),
  payment_method: z.string().optional(),
  amount_paid: z.number().optional(),
  grand_total_incl_tax: z.number().optional(),
  subtotal_excl_tax: z.number().optional(),
  vat_amount: z.number().optional(),
  confidence_score: z.number().min(0).max(1).optional().default(0.8),
});

const receiptPrompt = ai.definePrompt({
  name: 'analyzeReceiptTaxInvoicePrompt',
  input: { schema: AnalyzeSlipInputSchema },
  output: { schema: ReceiptTaxInvoiceSchema },
  model: googleAI.model('gemini-3-flash-preview'),
  config: { temperature: 0 },
  prompt: `You are an OCR expert for Thai POS receipts, tax invoices, and online order summaries (ใบเสร็จรับเงิน, ใบกำกับภาษีอย่างย่อ, สรุปค่าเดินทาง, ใบสั่งซื้อจาก TikTok/Shopee/Grab/Bolt).

${COMMON_RULES}

Extract ALL of the following:
- merchant_name (e.g. Makro, Caltex, Grab, Bolt, TikTok Shop)
- company_name (formal company name if present)
- address, tel, tax_id (เลขประจำตัวผู้เสียภาษี)
- date, time, receipt_no (or order/ref no), pos_terminal, cashier
- items — **IMPORTANT: extract EVERY SINGLE line item** on the receipt, no matter how many.
  For each item: description (product/service name), quantity (number), unit (e.g. L, ชิ้น, กก.), unit_price, total_price.
  If the receipt has 20 items, include all 20. Do NOT truncate the list.
  If it's a ride, the trip is one item (e.g. description='Motorbike trip', total_price=79).
- payment_method (CASH, CREDIT_CARD, QR, TRANSFER, COD, OTHER)
- amount_paid (ยอดเงินชำระ / ยอดชำระจริง)
- grand_total_incl_tax (ยอดรวมทั้งสิ้น / ยอดรวมสุทธิ รวม VAT)
- subtotal_excl_tax (ยอดสินค้าก่อนภาษี / มูลค่าสินค้าก่อน VAT)
- vat_amount (ภาษีมูลค่าเพิ่ม / VAT amount)
- confidence_score

Image:
{{media url=imageDataUri}}
`,
});

// Adapters: flat Gemini output → nested shape used by the UI
function adaptEdc(out: z.infer<typeof EdcSettlementSchema>): EdcSettlement {
  return {
    slip_type: 'EDC_SETTLEMENT',
    bank_name: out.bank_name,
    merchant_details: {
      name: out.merchant_name,
      address: out.merchant_address,
    },
    terminal_info: {
      host: out.host,
      tid: out.tid,
      mid: out.mid,
      batch_no: out.batch_no,
    },
    transaction_datetime: { date: out.date, time: out.time },
    summary: { sales_count: out.sales_count, grand_total: out.grand_total },
    breakdown_by_card: out.card_breakdown,
    status: out.status,
    confidence_score: out.confidence_score,
  };
}
function adaptMobile(out: z.infer<typeof MobileESlipSchema>): MobileESlip {
  return {
    slip_type: 'MOBILE_E_SLIP',
    bank_sender: out.bank_sender,
    transaction_ref: out.transaction_ref,
    transaction_datetime: { date: out.date, time: out.time },
    sender: {
      name: out.sender_name,
      account_no: out.sender_account,
      bank: out.sender_bank,
    },
    receiver: {
      name: out.receiver_name,
      account_no: out.receiver_account,
      bank: out.receiver_bank,
    },
    amount_details: { amount: out.amount, fee: out.fee },
    memo: out.memo,
    qr_payload: out.qr_payload,
    confidence_score: out.confidence_score,
  };
}
function adaptReceipt(out: z.infer<typeof ReceiptTaxInvoiceSchema>): ReceiptTaxInvoice {
  return {
    slip_type: 'RECEIPT_TAX_INVOICE',
    merchant_details: {
      name: out.merchant_name,
      company_name: out.company_name,
      address: out.address,
      tel: out.tel,
      tax_id: out.tax_id,
    },
    receipt_info: {
      date: out.date,
      time: out.time,
      receipt_no: out.receipt_no,
      pos_terminal: out.pos_terminal,
      cashier: out.cashier,
    },
    items: out.items,
    payment_details: {
      method: out.payment_method,
      amount_paid: out.amount_paid,
    },
    tax_summary: {
      grand_total_incl_tax: out.grand_total_incl_tax,
      subtotal_excl_tax: out.subtotal_excl_tax,
      vat_amount: out.vat_amount,
    },
    confidence_score: out.confidence_score,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Auto-detect prompt — classifies the slip type before extraction
// ────────────────────────────────────────────────────────────────────────────
const SlipTypeDetectSchema = z.object({
  slip_type: z.enum([...SLIP_TYPES, NOT_A_SLIP_TYPE] as [string, ...string[]]),
  reasoning: z.string().optional(),
});

const detectTypePrompt = ai.definePrompt({
  name: 'detectSlipTypePrompt',
  input: { schema: z.object({ imageDataUri: z.string() }) },
  output: { schema: SlipTypeDetectSchema },
  model: googleAI.model('gemini-3-flash-preview'),
  prompt: `You are a strict image classifier. Look at this image and decide whether it is a financial slip with a clear monetary amount.

Reply with EXACTLY one of these four values:

1. **EDC_SETTLEMENT** — Credit-card terminal SETTLEMENT slip (สลิปสรุปยอดเครื่องรูดบัตร).
   Must show: SETTLEMENT/BATCH/TID/MID + total of many transactions + multiple card brands.

2. **MOBILE_E_SLIP** — Mobile banking transfer slip (สลิปโอนเงินแอปธนาคาร).
   Must show: bank app UI + sender + receiver + amount transferred + Ref number.

3. **RECEIPT_TAX_INVOICE** — POS receipt / tax invoice / order summary / ride receipt.
   Must show: store name + price/amount + line items OR ride summary (Grab/Bolt/Uber).
   Also includes online order summaries with totals (TikTok Shop, Shopee, Lazada, Foodpanda).

4. **NOT_A_SLIP** — Anything else, including:
   - Photos of EDC machines, ATMs, terminals, phones, computers (the device itself, not its slip)
   - Selfies, people, food photos, products, scenery
   - Chat screenshots without a payment confirmation
   - QR code stickers, posters, ads
   - Documents that are NOT financial (forms, contracts without prices)
   - Images that are too blurry/dark to read any amount

CRITICAL: If there is no clearly visible total amount in Thai Baht (or any currency), choose NOT_A_SLIP.

Image:
{{media url=imageDataUri}}
`,
});

/**
 * Auto-detect the slip type and run the appropriate extraction in one call.
 * Throws NotASlipError when the image is clearly not a slip — callers should
 * catch this and skip the image instead of saving a meaningless record.
 */
export async function detectAndAnalyzeSlip(input: {
  imageDataUri: string;
}): Promise<AnalyzeSlipOutput> {
  let detectedType: SlipType | typeof NOT_A_SLIP_TYPE | null = null;
  try {
    const { output: detected } = await detectTypePrompt({
      imageDataUri: input.imageDataUri,
    });
    if (detected?.slip_type) {
      detectedType = detected.slip_type as SlipType | typeof NOT_A_SLIP_TYPE;
    }
  } catch (e) {
    console.warn('[detectAndAnalyzeSlip] detect step failed:', e);
  }

  // Hard skip: the image isn't a slip — do not save anything.
  if (detectedType === NOT_A_SLIP_TYPE) {
    throw new NotASlipError('AI ระบุว่ารูปนี้ไม่ใช่สลิป/ใบเสร็จ');
  }

  // Default to RECEIPT_TAX_INVOICE only when the detector explicitly returned
  // one of the slip types or failed entirely (network issue, etc.).
  const slipType: SlipType = (detectedType && SLIP_TYPES.includes(detectedType as SlipType))
    ? (detectedType as SlipType)
    : 'RECEIPT_TAX_INVOICE';

  return analyzeSlip({
    slipType,
    imageDataUri: input.imageDataUri,
  });
}

// ────────────────────────────────────────────────────────────────────────────
// Free-text fallback prompt (used when structured-output fails)
// ────────────────────────────────────────────────────────────────────────────
const freeTextReceiptPrompt = ai.definePrompt({
  name: 'analyzeReceiptFreeTextFallback',
  input: { schema: z.object({ imageDataUri: z.string() }) },
  output: { schema: z.object({ json_text: z.string() }) },
  model: googleAI.model('gemini-3-flash-preview'),
  config: { temperature: 0 },
  prompt: `You are an OCR expert. Extract all information from this Thai receipt/invoice/slip image and return it as a SINGLE valid JSON object.

The JSON must have these fields (use null for missing values):
{
  "merchant_name": string|null,
  "company_name": string|null,
  "address": string|null,
  "tel": string|null,
  "tax_id": string|null,
  "date": "YYYY-MM-DD"|null,
  "time": "HH:mm:ss"|null,
  "receipt_no": string|null,
  "pos_terminal": string|null,
  "cashier": string|null,
  "items": [{"description":string,"quantity":number|null,"unit":string|null,"unit_price":number|null,"total_price":number|null}],
  /* IMPORTANT: Include ALL line items from the receipt — do NOT stop after a few items. */
  "payment_method": "CASH"|"CREDIT_CARD"|"QR"|"TRANSFER"|"COD"|"OTHER"|null,
  "amount_paid": number|null,
  "grand_total_incl_tax": number|null,
  "subtotal_excl_tax": number|null,
  "vat_amount": number|null,
  "confidence_score": 0.8
}

Rules:
- All amounts are plain numbers without currency symbols or commas.
- If the image is rotated or dark, do your best to OCR visible text.
- Return ONLY the JSON, no prose.

Image:
{{media url=imageDataUri}}
`,
});

/** Parse free-text JSON response into ReceiptTaxInvoice shape. */
function parseReceiptFreeText(jsonText: string): ReceiptTaxInvoice {
  let obj: any = {};
  try {
    // Extract JSON block if wrapped in markdown
    const match = jsonText.match(/\{[\s\S]*\}/);
    obj = match ? JSON.parse(match[0]) : {};
  } catch {
    obj = {};
  }
  const safeNum = (v: any): number | undefined =>
    v != null && !isNaN(Number(v)) ? Number(v) : undefined;

  // If Gemini returned text but JSON parse is weak, try extracting a likely
  // amount from the raw text. This is intentionally loose because the goal is
  // "save whatever we can" instead of failing the whole flow.
  const textAmountMatch = jsonText.match(/(?:total|amount|ยอดรวม|ยอดชำระ|ค่าโดยสาร|grand total)[^0-9]{0,20}([0-9]+(?:\.[0-9]{1,2})?)/i)
    || jsonText.match(/฿\s*([0-9]+(?:\.[0-9]{1,2})?)/)
    || jsonText.match(/([0-9]+(?:\.[0-9]{1,2})?)\s*(?:บาท|THB)/i);
  const looseAmount = textAmountMatch ? safeNum(textAmountMatch[1]) : undefined;

  const items = Array.isArray(obj.items)
    ? obj.items.map((it: any) => ({
        description: String(it.description || ''),
        quantity: safeNum(it.quantity),
        unit: it.unit ?? undefined,
        unit_price: safeNum(it.unit_price),
        total_price: safeNum(it.total_price),
      }))
    : looseAmount != null
      ? [{ description: obj.merchant_name || 'Receipt / Service', quantity: 1, total_price: looseAmount }]
      : undefined;

  const amountPaid = safeNum(obj.amount_paid) ?? looseAmount;
  return {
    slip_type: 'RECEIPT_TAX_INVOICE',
    merchant_details: {
      name: obj.merchant_name ?? undefined,
      company_name: obj.company_name ?? undefined,
      address: obj.address ?? undefined,
      tel: obj.tel ?? undefined,
      tax_id: obj.tax_id ?? undefined,
    },
    receipt_info: {
      date: obj.date ?? undefined,
      time: obj.time ?? undefined,
      receipt_no: obj.receipt_no ?? undefined,
      pos_terminal: obj.pos_terminal ?? undefined,
      cashier: obj.cashier ?? undefined,
    },
    items,
    payment_details: {
      method: obj.payment_method ?? undefined,
      amount_paid: amountPaid,
    },
    tax_summary: {
      grand_total_incl_tax: safeNum(obj.grand_total_incl_tax) ?? amountPaid,
      subtotal_excl_tax: safeNum(obj.subtotal_excl_tax),
      vat_amount: safeNum(obj.vat_amount),
    },
    confidence_score: safeNum(obj.confidence_score) ?? 0.5,
  };
}

function minimalReceipt(reason?: string): ReceiptTaxInvoice {
  return {
    slip_type: 'RECEIPT_TAX_INVOICE',
    merchant_details: {
      name: reason ? `Unreadable receipt (${reason.slice(0, 40)})` : 'Unreadable receipt',
    },
    receipt_info: {},
    items: [],
    payment_details: {},
    tax_summary: {},
    confidence_score: 0.1,
  };
}

function minimalEdc(reason?: string): EdcSettlement {
  return {
    slip_type: 'EDC_SETTLEMENT',
    bank_name: reason ? `Unreadable (${reason.slice(0, 40)})` : 'Unreadable',
    merchant_details: {},
    terminal_info: {},
    transaction_datetime: {},
    summary: {},
    breakdown_by_card: [],
    confidence_score: 0.1,
  };
}

function minimalMobile(reason?: string): MobileESlip {
  return {
    slip_type: 'MOBILE_E_SLIP',
    bank_sender: reason ? `Unreadable (${reason.slice(0, 40)})` : 'Unreadable',
    transaction_datetime: {},
    sender: {},
    receiver: {},
    amount_details: {},
    confidence_score: 0.1,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Public entry — chooses the right prompt and adapts the result
// Retries up to 2 times; POS Receipt has an extra free-text fallback.
// ────────────────────────────────────────────────────────────────────────────
// Keep retries low to avoid Vercel 60s function timeout.
// 1 retry + fallback is enough; back-off is minimal.
const MAX_RETRIES = 1;

async function withRetry<T>(
  fn: () => Promise<T | null | undefined>,
  retries = MAX_RETRIES
): Promise<T | null | undefined> {
  for (let i = 0; i <= retries; i++) {
    try {
      const result = await fn();
      if (result != null) return result;
    } catch (e) {
      if (i === retries) throw e;
      console.warn(`[analyzeSlip] attempt ${i + 1} failed, retrying...`, e);
      await new Promise((r) => setTimeout(r, 300)); // short 300ms back-off
    }
  }
  return null;
}

export async function analyzeSlip(
  input: AnalyzeSlipInput
): Promise<AnalyzeSlipOutput> {
  switch (input.slipType) {
    case 'EDC_SETTLEMENT': {
      try {
        const output = await withRetry(() => edcPrompt(input).then(r => r.output));
        if (output) return adaptEdc(output);
      } catch (e) {
        console.warn('[analyzeSlip] EDC failed:', e);
        return minimalEdc(e instanceof Error ? e.message : String(e));
      }
      return minimalEdc('empty response');
    }
    case 'MOBILE_E_SLIP': {
      try {
        const output = await withRetry(() => mobilePrompt(input).then(r => r.output));
        if (output) return adaptMobile(output);
      } catch (e) {
        console.warn('[analyzeSlip] MOBILE failed:', e);
        return minimalMobile(e instanceof Error ? e.message : String(e));
      }
      return minimalMobile('empty response');
    }
    case 'RECEIPT_TAX_INVOICE': {
      // Try structured output first (2 retries)
      let structuredError = '';
      try {
        const output = await withRetry(() => receiptPrompt(input).then(r => r.output));
        if (output) return adaptReceipt(output);
      } catch (e) {
        structuredError = e instanceof Error ? e.message : String(e);
        console.warn('[analyzeSlip] structured receipt failed:', structuredError);
      }

      // Fallback: free-text extraction — handles dark/rotated/complex receipts
      console.warn('[analyzeSlip] Structured receipt failed, trying free-text fallback...');
      try {
        const fallback = await withRetry(() =>
          freeTextReceiptPrompt({ imageDataUri: input.imageDataUri }).then(r => r.output)
        );
        if (fallback?.json_text) return parseReceiptFreeText(fallback.json_text);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.warn('[analyzeSlip] free-text receipt fallback failed:', msg);
        return minimalReceipt(msg || structuredError);
      }

      // Important: do NOT throw for POS receipts. Save a minimal record so the
      // original image is kept in Firestore/Storage for later review.
      return minimalReceipt(structuredError);
    }
  }
}
