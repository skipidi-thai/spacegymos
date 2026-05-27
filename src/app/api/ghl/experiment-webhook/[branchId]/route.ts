import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase-admin';

export async function POST(req: Request, context: any) {
    try {
        const branchId = context.params.branchId;
        if (!branchId) {
            return NextResponse.json({ error: 'Branch ID is required' }, { status: 400 });
        }

        // ตรวจสอบว่าสาขานี้ได้กด Connect Webhook ไว้หรือไม่
        const branchDoc = await db.collection('branches').doc(branchId).get();
        const branchData = branchDoc.data();
        
        if (!branchDoc.exists || !branchData?.ghlExperimentWebhookConnected) {
             return NextResponse.json({ 
                 error: 'Webhook testing is currently disconnected for this branch. Please click Connect in the SpaceGym OS dashboard.' 
             }, { status: 403 });
        }

        const payload = await req.json();

        // บันทึกข้อมูลลงใน path ทดลอง (Experiment) แยกอิสระตามสาขา 
        // จะไม่ไปยุ่งกับระบบหลักเด็ดขาด
        await db
            .collection('experiments')
            .doc('ghl_webhooks')
            .collection('branches')
            .doc(branchId)
            .collection('logs')
            .add({
                branchId,
                receivedAt: new Date().toISOString(),
                payload,
                type: payload.type || payload.event || 'UNKNOWN',
                status: 'success'
            });

        return NextResponse.json({ 
            success: true, 
            message: `Experiment webhook received successfully for branch ${branchId}` 
        }, { status: 200 });

    } catch (error: any) {
        console.error('Experiment Webhook Error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
