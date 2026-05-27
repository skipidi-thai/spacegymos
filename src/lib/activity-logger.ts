import { Firestore, collection, doc, setDoc, serverTimestamp } from 'firebase/firestore';

export type ApptActivityAction = 'created' | 'updated' | 'moved' | 'resized' | 'status_changed' | 'deleted';

export interface LogActivityOptions {
    firestore: Firestore;
    branchId: string;
    appointmentId: string;
    action: ApptActivityAction;
    details: string;
    userId?: string;
    userName?: string;
    statusFrom?: string;
    statusTo?: string;
    extra?: Record<string, any>;
}

export async function logAppointmentActivity(opts: LogActivityOptions): Promise<void>;
export async function logAppointmentActivity(
    firestore: Firestore,
    branchId: string,
    appointmentId: string,
    action: ApptActivityAction,
    details: string,
    userId?: string,
    userName?: string
): Promise<void>;
export async function logAppointmentActivity(
    firestoreOrOpts: any,
    branchId?: string,
    appointmentId?: string,
    action?: ApptActivityAction,
    details?: string,
    userId?: string,
    userName?: string
) {
    let opts: LogActivityOptions;
    if (firestoreOrOpts && typeof firestoreOrOpts === 'object' && 'firestore' in firestoreOrOpts) {
        opts = firestoreOrOpts as LogActivityOptions;
    } else {
        opts = {
            firestore: firestoreOrOpts,
            branchId: branchId!,
            appointmentId: appointmentId!,
            action: action!,
            details: details!,
            userId,
            userName,
        };
    }

    const { firestore, branchId: bId, appointmentId: aId } = opts;
    if (!firestore || !bId || !aId) return;
    try {
        const logsRef = collection(firestore, 'branches', bId, 'ghl_appointments', aId, 'activity_logs');
        const newLogRef = doc(logsRef);
        const payload: any = {
            id: newLogRef.id,
            appointmentId: aId,
            action: opts.action,
            details: opts.details,
            userId: opts.userId || 'system',
            userName: opts.userName || null,
            timestamp: serverTimestamp(),
        };
        if (opts.statusFrom !== undefined) payload.statusFrom = opts.statusFrom;
        if (opts.statusTo !== undefined) payload.statusTo = opts.statusTo;
        if (opts.extra) payload.extra = opts.extra;

        await setDoc(newLogRef, payload);
    } catch (e) {
        console.error("Failed to log appointment activity", e);
    }
}
