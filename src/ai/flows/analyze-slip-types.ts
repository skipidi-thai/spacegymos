/**
 * Pure type-only module for slip analytics.
 * NOTE: This file has NO 'use server' directive on purpose — it is safe to
 * import from client components. The companion file analyze-slip-flow.ts
 * (which is 'use server') re-exports nothing but the runtime entry point.
 */

export const SLIP_TYPES = [
  'EDC_SETTLEMENT',
  'MOBILE_E_SLIP',
  'RECEIPT_TAX_INVOICE',
] as const;
export type SlipType = (typeof SLIP_TYPES)[number];

/**
 * Sentinel string the auto-detector can return for non-slip images
 * (machine photos, selfies, food, blurry shots, etc.).
 */
export const NOT_A_SLIP_TYPE = 'NOT_A_SLIP' as const;

/**
 * Error thrown by detectAndAnalyzeSlip when the AI classifies the image
 * as NOT_A_SLIP. Callers should catch this and skip the image cleanly.
 */
export class NotASlipError extends Error {
  constructor(reason?: string) {
    super(reason || 'รูปภาพไม่ใช่สลิป/ใบเสร็จที่มียอดเงิน');
    this.name = 'NotASlipError';
  }
}

export interface AnalyzeSlipInput {
  slipType: SlipType;
  imageDataUri: string;
  language?: string;
}

export interface EdcSettlement {
  slip_type: 'EDC_SETTLEMENT';
  bank_name?: string;
  merchant_details?: { name?: string; address?: string };
  terminal_info?: { host?: string; tid?: string; mid?: string; batch_no?: string };
  transaction_datetime?: { date?: string; time?: string };
  summary?: { sales_count?: number; grand_total?: number };
  breakdown_by_card?: { card_type: string; amount: number }[];
  status?: string;
  confidence_score: number;
}

export interface MobileESlip {
  slip_type: 'MOBILE_E_SLIP';
  bank_sender?: string;
  transaction_ref?: string;
  transaction_datetime?: { date?: string; time?: string };
  sender?: { name?: string; account_no?: string; bank?: string };
  receiver?: { name?: string; bank?: string; account_no?: string };
  amount_details?: { amount?: number; fee?: number };
  memo?: string;
  qr_payload?: string;
  confidence_score: number;
}

export interface ReceiptTaxInvoice {
  slip_type: 'RECEIPT_TAX_INVOICE';
  merchant_details?: {
    name?: string;
    company_name?: string;
    address?: string;
    tel?: string;
    tax_id?: string;
  };
  receipt_info?: {
    date?: string;
    time?: string;
    receipt_no?: string;
    pos_terminal?: string;
    cashier?: string;
  };
  items?: {
    description: string;
    quantity?: number;
    unit?: string;
    unit_price?: number;
    total_price?: number;
  }[];
  payment_details?: { method?: string; amount_paid?: number };
  tax_summary?: {
    grand_total_incl_tax?: number;
    subtotal_excl_tax?: number;
    vat_amount?: number;
  };
  confidence_score: number;
}

export type AnalyzeSlipOutput = EdcSettlement | MobileESlip | ReceiptTaxInvoice;
