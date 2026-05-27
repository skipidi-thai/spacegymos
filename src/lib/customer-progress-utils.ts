/**
 * Customer Progress sync helpers
 * ─────────────────────────────
 * Business rule:
 *   When an appointment is on the "Regular Training" calendar AND its status
 *   is `confirmed` or `showed`, it should count toward the member's
 *   `attended` count (and decrement `remaining`).
 *
 * Implementation strategy:
 *   - We track whether an appointment has already been counted by writing
 *     `__attendedCounted: true` onto the appointment document.
 *   - On every save/delete we compute whether the appointment *should* be
 *     counted now, compare with the previous "counted" flag, and apply a
 *     delta (+1 / -1 / 0) to `customer_progress/{contactId}` atomically.
 *   - This keeps the counts consistent across creates, updates, status
 *     changes, calendar changes, and deletes.
 */

import {
  Firestore,
  doc,
  runTransaction,
  Transaction,
  serverTimestamp,
} from 'firebase/firestore';

export const REGULAR_TRAINING_CALENDAR_NAME = 'Regular Training';
export const COUNTABLE_STATUSES = ['confirmed', 'showed'] as const;

export type CountableStatus = (typeof COUNTABLE_STATUSES)[number];

/** Normalises a free-form status into the trimmed lower-case version. */
export function normaliseStatus(status: unknown): string {
  return typeof status === 'string' ? status.toLowerCase().trim() : '';
}

/** Returns true when a status counts toward attended. */
export function isCountableStatus(status: unknown): boolean {
  return (COUNTABLE_STATUSES as readonly string[]).includes(
    normaliseStatus(status)
  );
}

/**
 * Returns true when a calendar id resolves to a "Regular Training" calendar.
 * Matching is forgiving: case-insensitive, strips numeric prefixes ("1. Regular
 * Training"), emojis, parentheses, and accepts substrings so "Regular Training
 * (Suzu Branch)" still counts.
 */
export function isRegularTrainingCalendar(
  calendarId: string | undefined | null,
  calendarsById: Map<string, { name?: string }>
): boolean {
  if (!calendarId) return false;
  const rawName = calendarsById.get(calendarId)?.name || '';
  if (!rawName) return false;

  const normalised = rawName
    .toLowerCase()
    // strip leading numeric/dot prefixes like "1.", "01 -"
    .replace(/^[\d.\-\s]+/, '')
    // strip emojis & non-text symbols
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .trim();

  const target = REGULAR_TRAINING_CALENDAR_NAME.toLowerCase();
  return normalised === target || normalised.includes(target);
}

/** Convenience: compute attendance eligibility from raw fields. */
export function shouldBeCounted(opts: {
  calendarId?: string | null;
  status?: string | null;
  calendarsById: Map<string, { name?: string }>;
}): boolean {
  return (
    isRegularTrainingCalendar(opts.calendarId, opts.calendarsById) &&
    isCountableStatus(opts.status)
  );
}

export interface ApplyAttendanceDeltaParams {
  firestore: Firestore;
  contactId: string;
  /** +1 to add to attended/subtract from remaining, -1 for reverse. */
  delta: 1 | -1;
}

/**
 * Atomically applies a delta to attended/remaining on
 * `customer_progress/{contactId}`. Clamps `remaining` at 0 to avoid going
 * negative (e.g. when staff manually mark `showed` before invoice settles).
 */
export async function applyAttendanceDelta({
  firestore,
  contactId,
  delta,
}: ApplyAttendanceDeltaParams): Promise<void> {
  if (!firestore || !contactId || !delta) return;

  const ref = doc(firestore, 'customer_progress', contactId);
  await runTransaction(firestore, async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const data = snap.exists() ? snap.data() : {};
    const attended = Math.max(0, Number(data?.attended) || 0);
    const remaining = Math.max(0, Number(data?.remaining) || 0);

    const nextAttended = Math.max(0, attended + delta);
    // Remaining moves in the opposite direction.
    const nextRemaining = Math.max(0, remaining - delta);

    if (snap.exists()) {
      tx.update(ref, {
        attended: nextAttended,
        remaining: nextRemaining,
        attendedUpdatedAt: serverTimestamp(),
      });
    } else {
      tx.set(ref, {
        attended: nextAttended,
        remaining: nextRemaining,
        attendedUpdatedAt: serverTimestamp(),
      });
    }
  });
}

export interface SyncAppointmentAttendanceParams {
  firestore: Firestore;
  branchId: string;
  appointmentId: string;
  contactId: string;
  /** Previous "counted" flag from the saved doc (true if it was already counted). */
  wasCounted: boolean;
  /** Whether the current state *should* be counted. */
  shouldCount: boolean;
}

/**
 * Reconciles a single appointment's attendance against the customer's progress.
 *
 * Runs the *entire* update inside a single Firestore transaction:
 *  - reads the appointment's saved `__attendedCounted` flag (authoritative)
 *  - reads the customer's current attended/remaining counts
 *  - writes both back atomically so concurrent saves can't double-count
 *
 * `wasCounted` from the caller is treated as a hint only; the transaction
 * always uses the freshly-read Firestore value as the source of truth.
 */
export async function syncAppointmentAttendance({
  firestore,
  branchId,
  appointmentId,
  contactId,
  wasCounted: _hintWasCounted,
  shouldCount,
}: SyncAppointmentAttendanceParams): Promise<{ delta: 1 | -1 | 0 }> {
  if (!firestore || !branchId || !appointmentId || !contactId) {
    return { delta: 0 };
  }

  const appRef = doc(
    firestore,
    'branches',
    branchId,
    'ghl_appointments',
    appointmentId
  );
  const progressRef = doc(firestore, 'customer_progress', contactId);

  const result = await runTransaction(firestore, async (tx) => {
    // Firestore transaction rule: ALL reads must happen before ANY writes.
    // Read both docs up front, decide the delta, then perform all writes.
    const appSnap = await tx.get(appRef);
    if (!appSnap.exists()) {
      // Appointment was deleted between save & sync — nothing to reconcile.
      return { delta: 0 as const };
    }
    const wasCounted = !!appSnap.data()?.__attendedCounted;

    let delta: 1 | -1 | 0 = 0;
    if (!wasCounted && shouldCount) delta = 1;
    else if (wasCounted && !shouldCount) delta = -1;

    // Read the progress doc only when we actually need it (still BEFORE any
    // writes), so we don't pay the round-trip on no-op saves.
    let progressSnap: Awaited<ReturnType<typeof tx.get>> | null = null;
    if (delta !== 0) {
      progressSnap = await tx.get(progressRef);
    }

    // ── All writes happen below this point ─────────────────────────────────
    tx.update(appRef, {
      __attendedCounted: shouldCount,
      __attendedCountedUpdatedAt: serverTimestamp(),
    });

    if (delta !== 0 && progressSnap) {
      const data = progressSnap.exists() ? progressSnap.data() : {};
      const attended = Math.max(0, Number(data?.attended) || 0);
      const remaining = Math.max(0, Number(data?.remaining) || 0);

      const nextAttended = Math.max(0, attended + delta);
      const nextRemaining = Math.max(0, remaining - delta);

      const payload = {
        attended: nextAttended,
        remaining: nextRemaining,
        attendedUpdatedAt: serverTimestamp(),
        attendedUpdatedBy: 'appointment-sync',
      };
      if (progressSnap.exists()) {
        tx.update(progressRef, payload);
      } else {
        tx.set(progressRef, payload);
      }
    }

    return { delta };
  });

  return result;
}
