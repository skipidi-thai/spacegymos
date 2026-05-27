/**
 * API route wrapper for slip analysis server actions.
 * This route exists solely to set maxDuration = 60 so that
 * the Gemini OCR call (+ optional free-text fallback + retry)
 * doesn't hit Vercel's default 10-second serverless function timeout.
 *
 * The actual logic lives in src/actions/slip-actions.ts.
 * The client can also call the server action directly; this route is
 * used when calling from SlipAnalyticsDialog for large image payloads.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  analyzeAndSaveSlip,
  autoAnalyzeAndSaveSlip,
} from '@/actions/slip-actions';

// Override Vercel function timeout to 60 seconds (Pro plan max: 300s).
// Without this, slip analysis times out after the default 10s.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { mode = 'typed', ...params } = body;

    if (mode === 'auto') {
      const result = await autoAnalyzeAndSaveSlip(params);
      return NextResponse.json(result);
    } else {
      const result = await analyzeAndSaveSlip(params);
      return NextResponse.json(result);
    }
  } catch (e: any) {
    console.error('[/api/slip-analyze] error:', e);
    return NextResponse.json(
      { success: false, error: e?.message || 'Unknown error' },
      { status: 500 }
    );
  }
}
