'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/firebase';
import {
  Upload, Loader2, X, FileText, Receipt, CreditCard, Smartphone,
  Trash2, History, Copy, Check, Image as ImageIcon, RefreshCw, Eye,
  Table as TableIcon, Download, Wand2, Sparkles,
} from 'lucide-react';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import {
  listSlipAnalyses,
  deleteSlipAnalysis,
  listChatImages,
  fetchImageAsDataUri,
  type SlipAnalysisRecord,
  type ChatImage,
} from '@/actions/slip-actions';

/** Calls /api/slip-analyze which has maxDuration=60 to avoid Vercel 10s timeout. */
async function callSlipAnalyzeApi(body: Record<string, unknown>) {
  const res = await fetch('/api/slip-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`HTTP ${res.status}: ${err.slice(0, 200)}`);
  }
  return res.json() as Promise<{ success: boolean; record?: SlipAnalysisRecord; error?: string; skipped?: boolean }>;
}
import type { SlipType } from '@/ai/flows/analyze-slip-types';

interface SlipAnalyticsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Slip type to analyse (locks the dialog to one of three modes). */
  slipType: SlipType;
  // Optional linking context
  socialUserId?: string | null;
  userName?: string | null;
  contactId?: string | null;
  source?: string;
}

const TYPE_META: Record<SlipType, {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  color: string;
  gradient: string;
}> = {
  EDC_SETTLEMENT: {
    title: 'สลิปสรุปยอดเครื่องรูดบัตร',
    subtitle: 'EDC Settlement Slip',
    icon: <CreditCard className="h-5 w-5" />,
    color: 'text-indigo-600',
    gradient: 'from-indigo-500 to-purple-600',
  },
  MOBILE_E_SLIP: {
    title: 'สลิปโอนเงินแอปธนาคาร',
    subtitle: 'Mobile Banking e-Slip',
    icon: <Smartphone className="h-5 w-5" />,
    color: 'text-emerald-600',
    gradient: 'from-emerald-500 to-teal-600',
  },
  RECEIPT_TAX_INVOICE: {
    title: 'ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ',
    subtitle: 'POS Receipt',
    icon: <Receipt className="h-5 w-5" />,
    color: 'text-orange-600',
    gradient: 'from-orange-500 to-rose-600',
  },
};

const formatTHB = (n: number | null | undefined) =>
  n == null
    ? '-'
    : n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ───────────────────────────────────────────────────────────────────────────
// CSV helpers
// ───────────────────────────────────────────────────────────────────────────
function csvCell(v: any): string {
  if (v == null) return '';
  const s = String(v);
  // Quote when contains comma, quote, or newline; double internal quotes.
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
function toCSV(headers: string[], rows: any[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  // UTF-8 BOM so Excel renders Thai correctly.
  return '\uFEFF' + lines.join('\r\n');
}
function downloadCSV(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Per-type CSV columns
function buildCsvForSlips(slipType: SlipType, records: SlipAnalysisRecord[]) {
  if (slipType === 'EDC_SETTLEMENT') {
    const headers = [
      'Created At', 'Bank', 'Merchant', 'TID', 'MID', 'Batch',
      'Date', 'Time', 'Sales Count', 'Grand Total (THB)', 'Status',
      'VISA', 'MASTERCARD', 'JCB', 'AMEX', 'UPI', 'OTHER', 'Confidence',
    ];
    const rows = records.map(r => {
      const a: any = r.analysis;
      const byCard: Record<string, number> = {};
      (a.breakdown_by_card || []).forEach((c: any) => {
        byCard[(c.card_type || 'OTHER').toUpperCase()] = (byCard[(c.card_type || 'OTHER').toUpperCase()] || 0) + Number(c.amount || 0);
      });
      return [
        new Date(r.createdAt).toLocaleString('th-TH'),
        a.bank_name || '',
        a.merchant_details?.name || '',
        a.terminal_info?.tid || '',
        a.terminal_info?.mid || '',
        a.terminal_info?.batch_no || '',
        a.transaction_datetime?.date || '',
        a.transaction_datetime?.time || '',
        a.summary?.sales_count ?? '',
        a.summary?.grand_total ?? '',
        a.status || '',
        byCard.VISA || '',
        byCard.MASTERCARD || byCard.MASTER || '',
        byCard.JCB || '',
        byCard.AMEX || '',
        byCard.UPI || byCard.UNIONPAY || '',
        Object.entries(byCard).filter(([k]) => !['VISA','MASTERCARD','MASTER','JCB','AMEX','UPI','UNIONPAY'].includes(k)).reduce((s, [,v]) => s+v, 0) || '',
        a.confidence_score ?? '',
      ];
    });
    return { headers, rows };
  }

  if (slipType === 'MOBILE_E_SLIP') {
    const headers = [
      'Created At', 'Bank Sender', 'Ref', 'Date', 'Time',
      'Sender Name', 'Sender Account', 'Receiver Name', 'Receiver Bank', 'Receiver Account',
      'Amount (THB)', 'Fee (THB)', 'Memo', 'Confidence',
    ];
    const rows = records.map(r => {
      const a: any = r.analysis;
      return [
        new Date(r.createdAt).toLocaleString('th-TH'),
        a.bank_sender || '',
        a.transaction_ref || '',
        a.transaction_datetime?.date || '',
        a.transaction_datetime?.time || '',
        a.sender?.name || '',
        a.sender?.account_no || '',
        a.receiver?.name || '',
        a.receiver?.bank || '',
        a.receiver?.account_no || '',
        a.amount_details?.amount ?? '',
        a.amount_details?.fee ?? '',
        a.memo || '',
        a.confidence_score ?? '',
      ];
    });
    return { headers, rows };
  }

  // RECEIPT_TAX_INVOICE
  const headers = [
    'Created At', 'Merchant', 'Company', 'Tax ID', 'Receipt No',
    'Date', 'Time', 'POS', 'Cashier',
    'Payment Method', 'Amount Paid (THB)',
    'Subtotal (THB)', 'VAT (THB)', 'Grand Total (THB)',
    'Items Count', 'Items Summary', 'Confidence',
  ];
  const rows = records.map(r => {
    const a: any = r.analysis;
    const itemsCount = (a.items || []).length;
    const itemsSummary = (a.items || [])
      .map((it: any, idx: number) =>
        `${idx + 1}. ${it.description || '-'}${it.quantity != null ? ' x' + it.quantity + (it.unit || '') : ''}${it.unit_price != null ? ' @' + it.unit_price : ''} = ${it.total_price ?? '-'}`
      )
      .join(' | ');
    return [
      new Date(r.createdAt).toLocaleString('th-TH'),
      a.merchant_details?.name || '',
      a.merchant_details?.company_name || '',
      a.merchant_details?.tax_id || '',
      a.receipt_info?.receipt_no || '',
      a.receipt_info?.date || '',
      a.receipt_info?.time || '',
      a.receipt_info?.pos_terminal || '',
      a.receipt_info?.cashier || '',
      a.payment_details?.method || '',
      a.payment_details?.amount_paid ?? '',
      a.tax_summary?.subtotal_excl_tax ?? '',
      a.tax_summary?.vat_amount ?? '',
      a.tax_summary?.grand_total_incl_tax ?? '',
      itemsCount,
      itemsSummary,
      a.confidence_score ?? '',
    ];
  });
  return { headers, rows };
}

export function SlipAnalyticsDialog({
  open,
  onOpenChange,
  slipType,
  socialUserId,
  userName,
  contactId,
  source = 'unknown',
}: SlipAnalyticsDialogProps) {
  const { toast } = useToast();
  const { user } = useUser();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const meta = TYPE_META[slipType];

  const [pendingImages, setPendingImages] = useState<string[]>([]); // data URIs queued for analysis
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [results, setResults] = useState<SlipAnalysisRecord[]>([]); // current session results
  const [history, setHistory] = useState<SlipAnalysisRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  // "Pick from LINE chat" picker state
  const [showChatPicker, setShowChatPicker] = useState(false);
  const [chatImages, setChatImages] = useState<ChatImage[]>([]);
  const [isLoadingChatImages, setIsLoadingChatImages] = useState(false);
  const [selectedChatUrls, setSelectedChatUrls] = useState<Set<string>>(new Set());

  // Auto-detect mode: AI picks the slip type per image (like food auto-analyze).
  // Default OFF for manual upload (user already picked the type by opening the dialog).
  // Only default ON inside the chat picker.
  const [useAutoDetect, setUseAutoDetect] = useState(false);

  // Reset on open
  useEffect(() => {
    if (open) {
      setPendingImages([]);
      setResults([]);
      setShowHistory(false);
      setProgress(null);
    }
  }, [open, slipType]);

  // Load history when toggled
  const loadHistory = async () => {
    const list = await listSlipAnalyses({
      slipType,
      socialUserId: socialUserId || undefined,
      limit: 50,
    });
    setHistory(list);
  };

  useEffect(() => {
    if (open && showHistory) loadHistory();
  }, [open, showHistory]);

  // Convert file -> data URI
  const fileToDataUri = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    try {
      const uris = await Promise.all(files.map(fileToDataUri));
      setPendingImages((prev) => [...prev, ...uris]);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'อ่านไฟล์ไม่สำเร็จ',
        description: err.message,
      });
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const removePending = (idx: number) =>
    setPendingImages((prev) => prev.filter((_, i) => i !== idx));

  // ── Pick from LINE chat ───────────────────────────────────────────────
  const openChatPicker = async () => {
    if (!socialUserId) {
      toast({
        variant: 'destructive',
        title: 'ไม่มีข้อมูล social user',
        description: 'ลูกค้านี้ยังไม่ได้เชื่อมต่อกับแชต LINE',
      });
      return;
    }
    setShowChatPicker(true);
    setSelectedChatUrls(new Set());
    setIsLoadingChatImages(true);
    try {
      const imgs = await listChatImages(socialUserId, 80);
      setChatImages(imgs);
      if (imgs.length === 0) {
        toast({ title: 'ไม่พบรูปในแชต', description: 'ลูกค้ายังไม่ได้ส่งรูปมา' });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'โหลดรูปไม่สำเร็จ', description: err.message });
    } finally {
      setIsLoadingChatImages(false);
    }
  };

  const toggleChatImage = (url: string) => {
    setSelectedChatUrls((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  const confirmChatPick = async () => {
    if (selectedChatUrls.size === 0) {
      toast({ variant: 'destructive', title: 'ยังไม่ได้เลือกรูป' });
      return;
    }
    setIsLoadingChatImages(true);
    try {
      const urls = Array.from(selectedChatUrls);
      const dataUris: string[] = [];
      const failed: string[] = [];
      for (const u of urls) {
        const res = await fetchImageAsDataUri(u);
        if (res.success && res.dataUri) dataUris.push(res.dataUri);
        else failed.push(u);
      }
      setShowChatPicker(false);
      
      if (dataUris.length > 0) {
        toast({
          title: `📥 กำลังวิเคราะห์ ${dataUris.length} รูปจากแชต LINE อัตโนมัติ`,
          description: failed.length > 0 ? `(ดึงไม่ได้ ${failed.length} รูป)` : undefined,
        });
        // Auto analyze directly
        handleAnalyze(dataUris);
      } else if (failed.length > 0) {
         toast({ variant: 'destructive', title: `ดึงรูปไม่ได้ ${failed.length} รูป` });
      }
    } finally {
      setIsLoadingChatImages(false);
    }
  };

  const handleAnalyze = async (
    imagesToAnalyze: string[] = pendingImages,
    options: { autoDetect?: boolean } = {}
  ) => {
    if (imagesToAnalyze.length === 0) {
      toast({ variant: 'destructive', title: 'กรุณาเลือกรูปสลิปก่อน' });
      return;
    }
    const autoDetect = options.autoDetect ?? useAutoDetect;
    setIsAnalyzing(true);
    setProgress({ current: 0, total: imagesToAnalyze.length });
    const fresh: SlipAnalysisRecord[] = [];
    const failed: { index: number; reason: string }[] = [];
    const skipped: { index: number; reason: string }[] = [];

    for (let i = 0; i < imagesToAnalyze.length; i++) {
      setProgress({ current: i + 1, total: imagesToAnalyze.length });
      const baseParams = {
        imageDataUri: imagesToAnalyze[i],
        socialUserId: socialUserId ?? null,
        userName: userName ?? null,
        contactId: contactId ?? null,
        source,
        createdBy: user?.email || user?.uid || null,
      };
      try {
        const res = autoDetect
          ? await callSlipAnalyzeApi({ mode: 'auto', ...baseParams })
          : await callSlipAnalyzeApi({ mode: 'typed', slipType, ...baseParams });
        if (res.success && res.record) {
          fresh.push(res.record);
        } else if (res.skipped) {
          // Not a real failure — the AI explicitly said this image isn't a slip
          skipped.push({ index: i + 1, reason: res.error || 'ไม่ใช่สลิป' });
        } else {
          const reason = res.error || 'unknown';
          failed.push({ index: i + 1, reason });
          console.error(`[Slip] image ${i + 1} failed:`, reason);
        }
      } catch (err: any) {
        const reason = err?.message || String(err);
        failed.push({ index: i + 1, reason });
        console.error(`[Slip] image ${i + 1} threw:`, err);
      }
    }

    setResults((prev) => [...fresh, ...prev]);
    if (imagesToAnalyze === pendingImages) {
      setPendingImages([]);
    }
    setProgress(null);
    setIsAnalyzing(false);

    const total = imagesToAnalyze.length;
    if (fresh.length > 0) {
      const parts: string[] = [];
      if (skipped.length > 0) parts.push(`ข้าม ${skipped.length} รูปที่ไม่ใช่สลิป`);
      if (failed.length > 0)
        parts.push(`ล้มเหลว ${failed.length} รูป: ${failed.map(f => `#${f.index} (${f.reason.slice(0, 60)})`).join('; ')}`);
      toast({
        title: `✅ วิเคราะห์สำเร็จ ${fresh.length}/${total} สลิป`,
        description: parts.length > 0 ? parts.join(' • ') : 'บันทึกลงประวัติเรียบร้อย',
      });
    } else if (skipped.length === total) {
      // Pure skip — nothing was a real slip
      toast({
        title: 'ไม่พบสลิปในรูปที่เลือก',
        description: `รูปทั้งหมด (${total}) ไม่ใช่สลิป/ใบเสร็จที่มียอดเงิน — ไม่ได้บันทึก`,
      });
    } else {
      toast({
        variant: 'destructive',
        title: 'วิเคราะห์ไม่สำเร็จ',
        description:
          failed[0]?.reason
            ? `เหตุผล: ${failed[0].reason.slice(0, 200)}`
            : 'ทุกสลิปล้มเหลว — ตรวจสอบรูปและ Gemini API key',
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('ลบรายการนี้?')) return;
    const res = await deleteSlipAnalysis(id);
    if (res.success) {
      setResults((prev) => prev.filter((r) => r.id !== id));
      setHistory((prev) => prev.filter((r) => r.id !== id));
      toast({ title: 'ลบเรียบร้อย' });
    } else {
      toast({ variant: 'destructive', title: 'ลบไม่สำเร็จ', description: res.error });
    }
  };

  const handleCopyJson = async (rec: SlipAnalysisRecord) => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(rec.analysis, null, 2)
      );
      setCopiedId(rec.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast({ variant: 'destructive', title: 'Copy ไม่สำเร็จ' });
    }
  };

  // Totals rollup ─────────────────────────────────────────────────────────
  const displayed = showHistory ? history : results;
  const totalSum = displayed.reduce((s, r) => s + (r.totalAmount || 0), 0);
  const totalCount = displayed.length;

  const handleExportCSV = () => {
    if (displayed.length === 0) {
      toast({ variant: 'destructive', title: 'ไม่มีข้อมูลให้ส่งออก' });
      return;
    }
    const { headers, rows } = buildCsvForSlips(slipType, displayed);
    const today = new Date().toISOString().slice(0, 10);
    const userTag = userName ? `_${userName.replace(/[^\w\u0E00-\u0E7F]+/g, '_')}` : '';
    const typeTag = slipType.toLowerCase().replace(/_/g, '-');
    downloadCSV(`slips_${typeTag}${userTag}_${today}.csv`, toCSV(headers, rows));
    toast({ title: `📊 Export CSV สำเร็จ (${rows.length} แถว)` });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl h-[92vh] flex flex-col p-0 overflow-hidden rounded-3xl bg-white">
        <DialogHeader
          className={cn(
            'p-6 border-b shrink-0 bg-gradient-to-br text-white',
            meta.gradient
          )}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-white/20 rounded-2xl backdrop-blur-sm">
                {meta.icon}
              </div>
              <div>
                <DialogTitle className="text-xl font-black tracking-tight uppercase text-white">
                  {meta.title}
                </DialogTitle>
                <DialogDescription className="text-white/80 font-bold text-[10px] uppercase tracking-widest mt-0.5">
                  {meta.subtitle}
                  {userName && ` • ${userName}`}
                </DialogDescription>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              className="rounded-full text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Upload zone */}
          <Card className="border-2 border-dashed rounded-2xl">
            <CardContent className="p-6">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleFilePick}
              />
              <div className="flex flex-col items-center gap-3 text-center">
                <div className={cn('p-4 rounded-2xl', meta.color, 'bg-slate-50')}>
                  <Upload className="h-8 w-8" />
                </div>
                <p className="text-sm font-bold text-slate-700">
                  อัปโหลดรูปสลิป หรือเลือกจากแชต LINE
                </p>
                <p className="text-xs text-slate-400">รองรับ JPG, PNG, WebP — เลือกได้หลายรูปพร้อมกัน</p>
                <div className="flex flex-wrap gap-2 mt-2 justify-center">
                  <Button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isAnalyzing}
                    className={cn('bg-gradient-to-r', meta.gradient, 'text-white')}
                  >
                    <Upload className="h-4 w-4 mr-2" /> อัปโหลดจากเครื่อง
                  </Button>
                  {socialUserId && (
                    <Button
                      variant="outline"
                      onClick={openChatPicker}
                      disabled={isAnalyzing}
                      className="border-green-300 text-green-700 hover:bg-green-50"
                    >
                      <ImageIcon className="h-4 w-4 mr-2" /> เลือกจากแชต LINE
                    </Button>
                  )}
                </div>
              </div>

              {/* Pending queue */}
              {pendingImages.length > 0 && (
                <div className="mt-5 space-y-3">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    รายการรอวิเคราะห์ ({pendingImages.length})
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-3">
                    {pendingImages.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 group"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={`pending-${idx}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          onClick={() => removePending(idx)}
                          className="absolute top-1 right-1 bg-rose-600 hover:bg-rose-700 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          disabled={isAnalyzing}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <Button
                    onClick={() => handleAnalyze(pendingImages, { autoDetect: false })}
                    disabled={isAnalyzing}
                    className={cn(
                      'w-full mt-2 bg-gradient-to-r',
                      meta.gradient,
                      'text-white font-bold h-11'
                    )}
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        กำลังวิเคราะห์
                        {progress && ` ${progress.current}/${progress.total}`}
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4 mr-2" />
                        วิเคราะห์ทั้งหมด ({pendingImages.length} สลิป)
                      </>
                    )}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Tabs: Session vs History + actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant={!showHistory ? 'default' : 'outline'}
              onClick={() => setShowHistory(false)}
              className={cn(
                'rounded-full font-bold text-xs',
                !showHistory && `bg-gradient-to-r ${meta.gradient} text-white`
              )}
            >
              <FileText className="h-3 w-3 mr-1" /> รายการในเซสชั่นนี้ ({results.length})
            </Button>
            <Button
              size="sm"
              variant={showHistory ? 'default' : 'outline'}
              onClick={() => setShowHistory(true)}
              className={cn(
                'rounded-full font-bold text-xs',
                showHistory && `bg-gradient-to-r ${meta.gradient} text-white`
              )}
            >
              <History className="h-3 w-3 mr-1" /> ประวัติทั้งหมด
            </Button>
            {showHistory && (
              <Button
                size="sm"
                variant="ghost"
                onClick={loadHistory}
                className="rounded-full"
              >
                <RefreshCw className="h-3 w-3" />
              </Button>
            )}

            {/* Right-aligned actions */}
            <div className="ml-auto flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowSummary(true)}
                disabled={displayed.length === 0}
                className="rounded-full font-bold text-xs border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                <TableIcon className="h-3 w-3 mr-1" /> Summary Table
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportCSV}
                disabled={displayed.length === 0}
                className="rounded-full font-bold text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
              >
                <Download className="h-3 w-3 mr-1" /> Export CSV
              </Button>
            </div>
          </div>

          {/* Totals card */}
          {displayed.length > 0 && (
            <Card className={cn('bg-gradient-to-br', meta.gradient, 'text-white border-none')}>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] uppercase font-black tracking-widest text-white/70">
                      ยอดรวม ({totalCount} สลิป)
                    </p>
                    <p className="text-4xl font-black tracking-tight mt-1">
                      ฿{formatTHB(totalSum)}
                    </p>
                  </div>
                  <div className="p-3 bg-white/20 rounded-2xl">
                    {meta.icon}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Results list */}
          {displayed.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <ImageIcon className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-bold uppercase text-xs tracking-widest">
                {showHistory ? 'ยังไม่มีประวัติ' : 'ยังไม่มีรายการในเซสชั่นนี้'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayed.map((rec) => (
                <SlipResultCard
                  key={rec.id}
                  rec={rec}
                  copied={copiedId === rec.id}
                  onCopyJson={() => handleCopyJson(rec)}
                  onDelete={() => handleDelete(rec.id)}
                  onPreview={() => rec.imageUrl && setPreviewUrl(rec.imageUrl)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Image preview lightbox */}
        {previewUrl && (
          <div
            className="absolute inset-0 bg-black/80 z-50 flex items-center justify-center p-6"
            onClick={() => setPreviewUrl(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="preview"
              className="max-w-full max-h-full rounded-2xl shadow-2xl"
            />
            <Button
              variant="outline"
              size="icon"
              className="absolute top-4 right-4 rounded-full bg-white"
              onClick={() => setPreviewUrl(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Summary Table dialog */}
        <SlipSummaryTableDialog
          open={showSummary}
          onOpenChange={setShowSummary}
          slipType={slipType}
          records={displayed}
          totalSum={totalSum}
          meta={meta}
          onExport={handleExportCSV}
        />

        {/* Pick from LINE chat dialog */}
        <Dialog open={showChatPicker} onOpenChange={setShowChatPicker}>
          <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0 overflow-hidden rounded-3xl">
            <DialogHeader className="p-5 border-b bg-gradient-to-br from-green-500 to-emerald-600 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="text-lg font-black uppercase tracking-tight text-white flex items-center gap-2">
                    <ImageIcon className="h-5 w-5" /> เลือกรูปจากแชต LINE
                  </DialogTitle>
                  <DialogDescription className="text-white/80 text-xs font-bold uppercase tracking-widest mt-1">
                    {userName || 'Member'} • พบ {chatImages.length} รูป • เลือก {selectedChatUrls.size}
                  </DialogDescription>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowChatPicker(false)}
                  className="text-white hover:bg-white/20 rounded-full"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-4">
              {isLoadingChatImages ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-green-600" />
                </div>
              ) : chatImages.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <ImageIcon className="h-10 w-10 mx-auto mb-2 opacity-30" />
                  <p className="font-bold uppercase text-xs tracking-widest">
                    ไม่พบรูปในแชต LINE ของลูกค้า
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                  {chatImages.map((img) => {
                    const isSelected = selectedChatUrls.has(img.url);
                    return (
                      <button
                        key={`${img.messageId}-${img.url}`}
                        onClick={() => toggleChatImage(img.url)}
                        className={cn(
                          'relative aspect-square rounded-xl overflow-hidden border-2 transition-all',
                          isSelected
                            ? 'border-green-500 ring-2 ring-green-200'
                            : 'border-slate-200 hover:border-green-300'
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.url}
                          alt={img.messageId}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        {isSelected && (
                          <div className="absolute inset-0 bg-green-500/30 flex items-center justify-center">
                            <div className="bg-green-600 text-white rounded-full p-1">
                              <Check className="h-4 w-4" />
                            </div>
                          </div>
                        )}
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent text-white text-[9px] font-bold p-1 text-left">
                          {new Date(img.timestamp).toLocaleDateString('th-TH')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-4 border-t bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedChatUrls(new Set())}
                  disabled={selectedChatUrls.size === 0}
                >
                  เคลียร์
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedChatUrls(new Set(chatImages.map(i => i.url)))}
                  disabled={chatImages.length === 0}
                  className="border-slate-300"
                >
                  เลือกทั้งหมด ({chatImages.length})
                </Button>
              </div>
              <div className="flex items-center gap-2">
                {/* Toggle auto-detect */}
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAutoDetect}
                    onChange={(e) => setUseAutoDetect(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <Wand2 className="h-3 w-3 text-purple-600" />
                  Auto Detect ประเภท
                </label>
                <Button
                  onClick={confirmChatPick}
                  disabled={selectedChatUrls.size === 0 || isLoadingChatImages}
                  className={cn(
                    'font-bold',
                    useAutoDetect
                      ? 'bg-gradient-to-r from-purple-600 to-pink-600 hover:opacity-90 text-white'
                      : 'bg-green-600 hover:bg-green-700 text-white'
                  )}
                >
                  {isLoadingChatImages ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> กำลังดึงรูป...</>
                  ) : useAutoDetect ? (
                    <><Sparkles className="h-4 w-4 mr-2" /> วิเคราะห์อัตโนมัติ ({selectedChatUrls.size} รูป)</>
                  ) : (
                    <>วิเคราะห์เป็น {meta.title.split(' ')[0]} ({selectedChatUrls.size})</>
                  )}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Summary Table dialog
// ───────────────────────────────────────────────────────────────────────────
function SlipSummaryTableDialog({
  open, onOpenChange, slipType, records, totalSum, meta, onExport,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  slipType: SlipType;
  records: SlipAnalysisRecord[];
  totalSum: number;
  meta: { gradient: string; title: string };
  onExport: () => void;
}) {
  const { headers, rows } = buildCsvForSlips(slipType, records);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] w-[1200px] max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-3xl bg-white">
        <DialogHeader className={cn('p-5 border-b bg-gradient-to-br text-white', meta.gradient)}>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-lg font-black uppercase tracking-tight text-white">
                Summary Table — {meta.title}
              </DialogTitle>
              <DialogDescription className="text-white/80 text-xs font-bold uppercase tracking-widest mt-1">
                {records.length} รายการ • รวม ฿{formatTHB(totalSum)}
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={onExport}
                className="bg-white text-emerald-700 border-none font-bold"
              >
                <Download className="h-3 w-3 mr-1" /> Export CSV
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onOpenChange(false)}
                className="text-white hover:bg-white/20 rounded-full"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 overflow-auto">
          <div className="min-w-full">
            <Table>
              <TableHeader className="bg-slate-50 sticky top-0 z-10">
                <TableRow>
                  {headers.map((h) => (
                    <TableHead
                      key={h}
                      className="text-[10px] uppercase font-black tracking-widest text-slate-500 whitespace-nowrap"
                    >
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={headers.length}
                      className="text-center py-10 text-slate-400 font-bold uppercase text-xs"
                    >
                      ไม่มีข้อมูล
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row, ri) => (
                    <TableRow key={ri} className="hover:bg-slate-50/50">
                      {row.map((cell, ci) => (
                        <TableCell
                          key={ci}
                          className={cn(
                            'text-xs whitespace-nowrap',
                            // Right-align numeric columns
                            typeof cell === 'number' && 'text-right font-mono font-semibold'
                          )}
                        >
                          {cell === '' || cell == null
                            ? '-'
                            : typeof cell === 'number'
                            ? cell.toLocaleString('th-TH', { maximumFractionDigits: 2 })
                            : String(cell)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Result Card — adapts to each slip type
// ───────────────────────────────────────────────────────────────────────────
function SlipResultCard({
  rec,
  copied,
  onCopyJson,
  onDelete,
  onPreview,
}: {
  rec: SlipAnalysisRecord;
  copied: boolean;
  onCopyJson: () => void;
  onDelete: () => void;
  onPreview: () => void;
}) {
  const [showJson, setShowJson] = useState(false);
  const a = rec.analysis as any;

  return (
    <Card className="border-slate-200 overflow-hidden">
      <div className="grid grid-cols-1 md:grid-cols-[120px_1fr] gap-0">
        {/* Thumbnail */}
        {rec.imageUrl ? (
          <button
            onClick={onPreview}
            className="relative aspect-square md:aspect-auto bg-slate-100 hover:opacity-80 transition-opacity"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={rec.imageUrl}
              alt="slip"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/0 hover:bg-black/30 transition-all flex items-center justify-center opacity-0 hover:opacity-100">
              <Eye className="h-6 w-6 text-white" />
            </div>
          </button>
        ) : (
          <div className="bg-slate-50 aspect-square md:aspect-auto flex items-center justify-center">
            <ImageIcon className="h-8 w-8 text-slate-300" />
          </div>
        )}

        <CardContent className="p-4 space-y-3">
          {/* Header row */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                {new Date(rec.createdAt).toLocaleString('th-TH')}
              </p>
              <p className="text-lg font-black text-slate-900 truncate">
                ฿{formatTHB(rec.totalAmount)}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Badge
                variant="secondary"
                className="text-[10px] uppercase font-bold"
              >
                conf {(a.confidence_score * 100).toFixed(0)}%
              </Badge>
              <Button
                size="icon"
                variant="ghost"
                onClick={onCopyJson}
                className="h-8 w-8"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={onDelete}
                className="h-8 w-8 text-rose-500 hover:text-rose-700"
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>

          {/* Per-type summary */}
          <SlipSummary rec={rec} />

          {/* Toggle JSON */}
          <button
            onClick={() => setShowJson(!showJson)}
            className="text-[10px] uppercase font-bold tracking-widest text-slate-400 hover:text-slate-700"
          >
            {showJson ? '▴ ซ่อน JSON' : '▾ ดู JSON เต็ม'}
          </button>
          {showJson && (
            <pre className="text-[10px] bg-slate-900 text-slate-100 rounded-xl p-3 overflow-x-auto whitespace-pre">
              {JSON.stringify(rec.analysis, null, 2)}
            </pre>
          )}
        </CardContent>
      </div>
    </Card>
  );
}

function SlipSummary({ rec }: { rec: SlipAnalysisRecord }) {
  const a = rec.analysis as any;
  const Row = ({ label, value }: { label: string; value: React.ReactNode }) =>
    value == null || value === '' ? null : (
      <div className="flex justify-between gap-3 text-xs">
        <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
          {label}
        </span>
        <span className="text-slate-700 font-bold text-right truncate">
          {value}
        </span>
      </div>
    );

  if (rec.slipType === 'EDC_SETTLEMENT') {
    return (
      <div className="space-y-1.5 bg-slate-50 rounded-xl p-3">
        <Row label="ธนาคาร" value={a.bank_name} />
        <Row label="ร้านค้า" value={a.merchant_details?.name} />
        <Row label="TID" value={a.terminal_info?.tid} />
        <Row label="Batch" value={a.terminal_info?.batch_no} />
        <Row
          label="วัน-เวลา"
          value={
            a.transaction_datetime?.date && a.transaction_datetime?.time
              ? `${a.transaction_datetime.date} ${a.transaction_datetime.time}`
              : null
          }
        />
        <Row label="จำนวนรายการ" value={a.summary?.sales_count} />
        <Row label="สถานะ" value={a.status} />
        {a.breakdown_by_card?.length > 0 && (
          <div className="pt-2 border-t border-slate-200/70 space-y-1">
            <p className="text-[10px] uppercase font-black text-slate-400 tracking-widest">
              แยกตามบัตร
            </p>
            {a.breakdown_by_card.map((c: any, i: number) => (
              <Row key={i} label={c.card_type} value={`฿${formatTHB(c.amount)}`} />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (rec.slipType === 'MOBILE_E_SLIP') {
    return (
      <div className="space-y-1.5 bg-slate-50 rounded-xl p-3">
        <Row label="ธนาคาร" value={a.bank_sender} />
        <Row label="อ้างอิง" value={a.transaction_ref} />
        <Row
          label="วัน-เวลา"
          value={
            a.transaction_datetime?.date && a.transaction_datetime?.time
              ? `${a.transaction_datetime.date} ${a.transaction_datetime.time}`
              : null
          }
        />
        <Row label="ผู้โอน" value={a.sender?.name} />
        <Row label="บัญชีผู้โอน" value={a.sender?.account_no} />
        <Row label="ผู้รับ" value={a.receiver?.name} />
        <Row
          label="บัญชีผู้รับ"
          value={
            a.receiver?.account_no
              ? `${a.receiver.account_no}${
                  a.receiver?.bank ? ` (${a.receiver.bank})` : ''
                }`
              : null
          }
        />
        <Row label="ค่าธรรมเนียม" value={a.amount_details?.fee != null ? `฿${formatTHB(a.amount_details.fee)}` : null} />
        <Row label="บันทึก" value={a.memo} />
      </div>
    );
  }

  // RECEIPT_TAX_INVOICE
  return (
    <div className="space-y-1.5 bg-slate-50 rounded-xl p-3">
      <Row label="ร้านค้า (Merchant)" value={a.merchant_details?.name} />
      <Row label="บริษัท (Company)" value={a.merchant_details?.company_name} />
      <Row label="Tax ID" value={a.merchant_details?.tax_id} />
      <Row label="Receipt No" value={a.receipt_info?.receipt_no} />
      <Row label="วันที่" value={a.receipt_info?.date} />
      <Row label="เวลา" value={a.receipt_info?.time} />
      <Row label="POS" value={a.receipt_info?.pos_terminal} />
      <Row label="Cashier" value={a.receipt_info?.cashier} />
      <Row label="Payment Method" value={a.payment_details?.method} />
      <Row
        label="Amount Paid"
        value={a.payment_details?.amount_paid != null ? `฿${formatTHB(a.payment_details.amount_paid)}` : null}
      />
      <Row
        label="Subtotal (excl. VAT)"
        value={a.tax_summary?.subtotal_excl_tax != null ? `฿${formatTHB(a.tax_summary.subtotal_excl_tax)}` : null}
      />
      <Row
        label="VAT"
        value={a.tax_summary?.vat_amount != null ? `฿${formatTHB(a.tax_summary.vat_amount)}` : null}
      />
      {a.items?.length > 0 && (
        <div className="pt-2 border-t border-slate-200/70 space-y-1">
          <p className="text-[10px] uppercase font-black text-slate-400 tracking-widest">
            รายการสินค้า ({a.items.length} รายการ)
          </p>
          <div className={cn('space-y-1', a.items.length > 8 && 'max-h-48 overflow-y-auto pr-1')}>
            {a.items.map((it: any, i: number) => (
              <div key={i} className="text-xs flex justify-between gap-2 py-0.5 border-b border-slate-100 last:border-0">
                <span className="text-slate-600 font-medium flex-1 min-w-0">
                  <span className="text-slate-400 font-mono mr-1">{i + 1}.</span>
                  {it.description || '-'}
                  {it.quantity != null ? (
                    <span className="text-slate-400 ml-1 text-[10px]">
                      ×{it.quantity}{it.unit ? ` ${it.unit}` : ''}
                      {it.unit_price != null ? ` @ ฿${formatTHB(it.unit_price)}` : ''}
                    </span>
                  ) : null}
                </span>
                <span className="text-slate-800 font-bold shrink-0">
                  {it.total_price != null ? `฿${formatTHB(it.total_price)}` : '-'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
