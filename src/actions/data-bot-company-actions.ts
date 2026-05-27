'use server';

/**
 * Data Bot Company Knowledge Base Actions
 * -----------------------------------------------------------
 * จัดการเอกสาร .md (Markdown) ที่ใช้เป็น "knowledge base" ของบอท Company
 * เก็บใน Firestore collection: data_bot_company_documents
 *   - name: string
 *   - content: string (Markdown text เต็มฉบับ)
 *   - size: number (bytes)
 *   - storagePath?: string (ถ้าเก็บใน Firebase Storage ด้วย)
 *   - downloadUrl?: string
 *   - createdBy: string (uid)
 *   - createdAt: serverTimestamp
 *   - enabled: boolean (เปิด/ปิดการใช้งานในการตอบบอท)
 */

import { db, admin } from '@/lib/firebase-admin';
import type { CompanyKbDocument } from '@/lib/data-bot-company-types';

const COL = 'data_bot_company_documents';

// NOTE: CompanyKbDocument type lives in '@/lib/data-bot-company-types'.
// 'use server' files cannot export anything other than async functions.

/**
 * บันทึก/อัปโหลด .md document ใหม่ลง knowledge base
 */
export async function saveCompanyKbDocument(params: {
  name: string;
  content: string;
  createdBy?: string;
  positionIds?: string[];
}) {
  try {
    const { name, content, createdBy, positionIds } = params;
    if (!name || !content) {
      return { success: false, error: 'Missing name or content' };
    }
    const size = Buffer.byteLength(content, 'utf8');

    const docRef = await db.collection(COL).add({
      name: name.replace(/\.md$/i, '') + '.md',
      content,
      size,
      enabled: true,
      createdBy: createdBy || null,
      positionIds: Array.isArray(positionIds) ? positionIds : [],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { success: true, id: docRef.id };
  } catch (error: any) {
    console.error('[CompanyKB] save error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * อัปเดต content (เปลี่ยนเนื้อหา .md)
 */
export async function updateCompanyKbDocument(params: {
  id: string;
  name?: string;
  content?: string;
  enabled?: boolean;
  positionIds?: string[];
}) {
  try {
    const { id, name, content, enabled, positionIds } = params;
    if (!id) return { success: false, error: 'Missing id' };

    const updates: any = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (name !== undefined) updates.name = name.replace(/\.md$/i, '') + '.md';
    if (content !== undefined) {
      updates.content = content;
      updates.size = Buffer.byteLength(content, 'utf8');
    }
    if (enabled !== undefined) updates.enabled = enabled;
    if (positionIds !== undefined) {
      updates.positionIds = Array.isArray(positionIds) ? positionIds : [];
    }

    await db.collection(COL).doc(id).set(updates, { merge: true });
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyKB] update error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * ลบ document
 */
export async function deleteCompanyKbDocument(id: string) {
  try {
    if (!id) return { success: false, error: 'Missing id' };
    await db.collection(COL).doc(id).delete();
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyKB] delete error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * ดึงเอกสารทั้งหมดสำหรับแสดงในหน้า UI
 */
export async function listCompanyKbDocuments(): Promise<CompanyKbDocument[]> {
  try {
    const snap = await db.collection(COL).orderBy('createdAt', 'desc').get();
    if (snap.empty) return [];
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name || 'untitled.md',
        content: data.content || '',
        size: data.size || 0,
        enabled: data.enabled !== false,
        createdBy: data.createdBy,
        createdAt: data.createdAt?.toDate?.()?.toISOString?.() || null,
        positionIds: Array.isArray(data.positionIds) ? data.positionIds : [],
      } as CompanyKbDocument;
    });
  } catch (error) {
    console.error('[CompanyKB] list error:', error);
    return [];
  }
}

/**
 * รวม content ของเอกสาร .md ที่ enabled=true ทั้งหมด
 * ส่งคืนเป็นสตริงเดียวพร้อม header ของแต่ละไฟล์
 * ใช้ใน webhook เพื่อแนบเป็น context ให้ AI
 *
 * จำกัดความยาวรวมไม่เกิน ~12000 chars เพื่อไม่ให้ prompt ใหญ่เกินไป
 */
export async function getCompanyKnowledgeBaseText(maxChars = 12000): Promise<string> {
  try {
    const snap = await db.collection(COL).where('enabled', '==', true).get();
    if (snap.empty) return '';
    const parts: string[] = [];
    let total = 0;
    for (const doc of snap.docs) {
      const data = doc.data();
      const name = data.name || 'untitled.md';
      const content = (data.content || '').toString();
      if (!content.trim()) continue;
      const header = `\n\n=== ${name} ===\n`;
      const slice = content.slice(0, Math.max(0, maxChars - total - header.length));
      if (!slice) break;
      parts.push(header + slice);
      total += header.length + slice.length;
      if (total >= maxChars) break;
    }
    return parts.join('');
  } catch (error) {
    console.error('[CompanyKB] kb-text error:', error);
    return '';
  }
}
