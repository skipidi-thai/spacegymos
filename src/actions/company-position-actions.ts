'use server';

/**
 * Role Bot Company — Company Position Actions
 * -----------------------------------------------------------
 * จัดการ "ตำแหน่งหน้าที่" ในกลุ่ม My Company สำหรับฟีเจอร์ Role Bot Company
 *
 * แต่ละ position = 1 card บนหน้า /company-employee-access
 * เก็บใน Firestore collection: company_positions
 *
 *   {
 *     id: string                 // canonical key เช่น personal_trainer_staff
 *     department: string         // PERSONAL_TRAINER | CALL_CENTER | MARKETING | HR | PURCHASING | AUDIT | EXECUTIVE
 *     level: 'staff' | 'management' | 'executive'
 *     label: string              // ชื่อแสดงเช่น "Personal Trainer · Staff"
 *     employeeIds: string[]      // uid จาก employees ที่อยู่ใน card
 *     employeeLinks: EmployeeLineLink[]
 *                                // 1 employee = 1 LINE user (1-to-1)
 *                                // { employeeId, socialUserId, socialUserName?, avatarUrl?, linkedAt? }
 *     documentIds: string[]      // เอกสารจาก data_bot_company_documents ที่ใช้ตอบเฉพาะตำแหน่งนี้
 *     createdAt / updatedAt
 *   }
 *
 * Webhook: เมื่อพนักงานส่งข้อความเข้า LINE OA → ค้น employeeLinks ของทุก position
 *          เพื่อหา position ของพนักงานคนนั้น → ใช้ KB เฉพาะ position
 *
 * NOTE: ค่า documentIds ที่อยู่ใน position จะถูกใช้รวมกับ document ที่
 *       "ไม่ได้ระบุ positionIds" (=ใช้ได้ทั่วไป) เวลา webhook สร้าง KB context
 */

import { db, admin } from '@/lib/firebase-admin';
import {
  DEFAULT_POSITIONS,
  type CompanyPosition,
  type CompanyPositionLevel,
  type EmployeeLineLink,
} from '@/lib/company-positions';

const COL = 'company_positions';
const KB_COL = 'data_bot_company_documents';

// NOTE: 'use server' files cannot export anything other than async functions.
// Types and DEFAULT_POSITIONS live in '@/lib/company-positions' and are
// imported above. Client/components must import constants/types from there.

/**
 * ถ้ายังไม่มี doc → seed default 13 positions เข้า Firestore
 * (เรียกอัตโนมัติจาก listCompanyPositions ครั้งแรก)
 */
async function ensureSeedPositions(): Promise<void> {
  const snap = await db.collection(COL).limit(1).get();
  if (!snap.empty) return;

  const batch = db.batch();
  for (const p of DEFAULT_POSITIONS) {
    batch.set(db.collection(COL).doc(p.id), {
      department: p.department,
      level: p.level,
      label: p.label,
      employeeIds: [],
      employeeLinks: [],
      documentIds: [],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
}

function normalizeEmployeeLinks(raw: any): EmployeeLineLink[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l) => l && typeof l === 'object' && l.employeeId && l.socialUserId)
    .map((l) => ({
      employeeId: String(l.employeeId),
      socialUserId: String(l.socialUserId),
      socialUserName: l.socialUserName || undefined,
      avatarUrl: l.avatarUrl || undefined,
      platform: l.platform || 'line',
      linkedAt: l.linkedAt?.toDate?.()?.toISOString?.() || l.linkedAt || null,
    }));
}

function docToPosition(id: string, data: any): CompanyPosition {
  const seed = DEFAULT_POSITIONS.find((p) => p.id === id);
  return {
    id,
    department: data.department || seed?.department || 'UNKNOWN',
    level: (data.level || seed?.level || 'staff') as CompanyPositionLevel,
    label: data.label || seed?.label || id,
    employeeIds: Array.isArray(data.employeeIds) ? data.employeeIds : [],
    employeeLinks: normalizeEmployeeLinks(data.employeeLinks),
    socialUserIds: Array.isArray(data.socialUserIds) ? data.socialUserIds : [],
    documentIds: Array.isArray(data.documentIds) ? data.documentIds : [],
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() || null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() || null,
  };
}

/**
 * ดึงรายการ position ทั้งหมด (seed อัตโนมัติถ้ายังว่าง)
 * เรียงตาม department lookup ใน DEFAULT_POSITIONS เพื่อให้ลำดับเหมือนรูป
 */
export async function listCompanyPositions(): Promise<CompanyPosition[]> {
  try {
    await ensureSeedPositions();
    const snap = await db.collection(COL).get();
    const map = new Map<string, CompanyPosition>();
    snap.docs.forEach((d) => map.set(d.id, docToPosition(d.id, d.data())));

    // เรียงตามลำดับใน DEFAULT_POSITIONS (Personal Trainer → Executive)
    const ordered: CompanyPosition[] = [];
    for (const p of DEFAULT_POSITIONS) {
      const existing = map.get(p.id);
      if (existing) {
        ordered.push(existing);
        map.delete(p.id);
      } else {
        ordered.push({
          id: p.id,
          department: p.department,
          level: p.level,
          label: p.label,
          employeeIds: [],
          employeeLinks: [],
          documentIds: [],
          createdAt: null,
          updatedAt: null,
        });
      }
    }
    // เผื่อมี custom positions ที่ admin เพิ่มเองในอนาคต ให้ต่อท้าย
    map.forEach((v) => ordered.push(v));
    return ordered;
  } catch (error) {
    console.error('[CompanyPosition] list error:', error);
    return [];
  }
}

/**
 * อัปเดต fields ของ position (จะ merge เฉพาะ field ที่ส่งมา)
 */
export async function updateCompanyPosition(params: {
  id: string;
  employeeIds?: string[];
  documentIds?: string[];
  label?: string;
}) {
  try {
    const { id, employeeIds, documentIds, label } = params;
    if (!id) return { success: false, error: 'Missing position id' };

    const updates: any = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (employeeIds !== undefined) updates.employeeIds = employeeIds;
    if (documentIds !== undefined) updates.documentIds = documentIds;
    if (label !== undefined) updates.label = label;

    // ถ้ายังไม่มี doc → set พร้อม seed metadata
    const seed = DEFAULT_POSITIONS.find((p) => p.id === id);
    const docRef = db.collection(COL).doc(id);
    const existing = await docRef.get();
    if (!existing.exists) {
      await docRef.set(
        {
          department: seed?.department || 'UNKNOWN',
          level: seed?.level || 'staff',
          label: seed?.label || id,
          employeeIds: [],
          employeeLinks: [],
          documentIds: [],
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          ...updates,
        },
        { merge: true }
      );
    } else {
      await docRef.set(updates, { merge: true });
    }

    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] update error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * เพิ่ม employeeId เข้า card
 */
export async function addEmployeeToPosition(positionId: string, employeeId: string) {
  try {
    if (!positionId || !employeeId) return { success: false, error: 'Missing parameter' };
    await db.collection(COL).doc(positionId).set(
      {
        employeeIds: admin.firestore.FieldValue.arrayUnion(employeeId),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] addEmployee error:', error);
    return { success: false, error: error.message };
  }
}

export async function removeEmployeeFromPosition(positionId: string, employeeId: string) {
  try {
    if (!positionId || !employeeId) return { success: false, error: 'Missing parameter' };

    // Also clean up any LINE link tied to this employee in this position
    const ref = db.collection(COL).doc(positionId);
    const snap = await ref.get();
    let newLinks: any[] = [];
    if (snap.exists) {
      const data = snap.data() || {};
      const oldLinks: any[] = Array.isArray(data.employeeLinks) ? data.employeeLinks : [];
      newLinks = oldLinks.filter((l) => l?.employeeId !== employeeId);
    }

    await ref.set(
      {
        employeeIds: admin.firestore.FieldValue.arrayRemove(employeeId),
        employeeLinks: newLinks,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] removeEmployee error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Link employee ↔ LINE user (1-to-1)
 *
 * Rules:
 *  - 1 employee อยู่ได้ใน position เดียวเท่านั้น → ถ้า employee คนนี้ link
 *    อยู่ใน position อื่นแล้ว เราจะ unlink ของเก่าก่อน แล้วค่อย add ใหม่
 *  - 1 LINE user ผูกกับ employee คนเดียวเท่านั้น → ถ้า socialUserId ถูก link
 *    อยู่กับ employee อื่นใน position ใดก็ตาม จะ remove ทิ้งก่อน
 *  - ถ้า employee ในตำแหน่งนี้มี link เก่าอยู่แล้ว จะถูกแทนที่ด้วย link ใหม่
 */
export async function linkEmployeeToLine(params: {
  positionId: string;
  employeeId: string;
  socialUserId: string;
  socialUserName?: string;
  avatarUrl?: string;
  platform?: string;
}) {
  const { positionId, employeeId, socialUserId, socialUserName, avatarUrl, platform } = params;
  try {
    if (!positionId || !employeeId || !socialUserId) {
      return { success: false, error: 'Missing parameter' };
    }
    const linkedAtIso = new Date().toISOString();

    // 1) Sweep across ALL positions to remove stale links of:
    //    a) this employeeId (because 1 employee = 1 position/link)
    //    b) this socialUserId (because 1 LINE user = 1 employee globally)
    const all = await db.collection(COL).get();
    const batch = db.batch();

    let targetPositionWillBeUpdatedInSweep = false;

    all.docs.forEach((docSnap) => {
      const data = docSnap.data() || {};
      const oldLinks: any[] = Array.isArray(data.employeeLinks) ? data.employeeLinks : [];
      const newLinks = oldLinks.filter(
        (l: any) =>
          l &&
          l.employeeId !== employeeId &&
          l.socialUserId !== socialUserId
      );
      if (newLinks.length !== oldLinks.length) {
        batch.update(docSnap.ref, {
          employeeLinks: newLinks,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        if (docSnap.id === positionId) targetPositionWillBeUpdatedInSweep = true;
      }
    });

    // 2) Build the new link object
    const newLink: any = {
      employeeId,
      socialUserId,
      platform: platform || 'line',
      linkedAt: linkedAtIso,
    };
    if (socialUserName) newLink.socialUserName = socialUserName;
    if (avatarUrl) newLink.avatarUrl = avatarUrl;

    // 3) Commit the sweep first (cleans up conflicts)
    await batch.commit();

    // 4) Add the new link to target position (and make sure employee is in employeeIds)
    const targetRef = db.collection(COL).doc(positionId);
    await targetRef.set(
      {
        employeeIds: admin.firestore.FieldValue.arrayUnion(employeeId),
        employeeLinks: admin.firestore.FieldValue.arrayUnion(newLink),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] linkEmployeeToLine error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Unlink เฉพาะ LINE ออกจาก employee (ไม่ลบ employee ออกจาก card)
 */
export async function unlinkEmployeeLine(params: {
  positionId: string;
  employeeId: string;
}) {
  const { positionId, employeeId } = params;
  try {
    if (!positionId || !employeeId) return { success: false, error: 'Missing parameter' };

    const ref = db.collection(COL).doc(positionId);
    const snap = await ref.get();
    if (!snap.exists) return { success: true }; // nothing to do
    const data = snap.data() || {};
    const oldLinks: any[] = Array.isArray(data.employeeLinks) ? data.employeeLinks : [];
    const newLinks = oldLinks.filter((l) => l?.employeeId !== employeeId);

    await ref.set(
      {
        employeeLinks: newLinks,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] unlinkEmployeeLine error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * เพิ่ม documentId เข้า card (จาก Data Bot Company)
 */
export async function addDocumentToPosition(positionId: string, documentId: string) {
  try {
    if (!positionId || !documentId) return { success: false, error: 'Missing parameter' };
    await db.collection(COL).doc(positionId).set(
      {
        documentIds: admin.firestore.FieldValue.arrayUnion(documentId),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] addDocument error:', error);
    return { success: false, error: error.message };
  }
}

export async function removeDocumentFromPosition(positionId: string, documentId: string) {
  try {
    if (!positionId || !documentId) return { success: false, error: 'Missing parameter' };
    await db.collection(COL).doc(positionId).set(
      {
        documentIds: admin.firestore.FieldValue.arrayRemove(documentId),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    console.error('[CompanyPosition] removeDocument error:', error);
    return { success: false, error: error.message };
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Lookup helpers used by webhook
// ────────────────────────────────────────────────────────────────────────────

/**
 * หา position ที่ LINE user คนนี้ถูก link อยู่
 *
 * เนื่องจาก Firestore ไม่สามารถ query nested object field ใน array
 * (`employeeLinks.socialUserId`) ได้โดยตรง เราจึง scan ทุก position
 * แล้ว filter ใน memory — ปริมาณ position มีจำนวนคงที่ (~13 docs) จึงไม่หนัก
 *
 * ปกติคืน array length 0 หรือ 1 (เพราะ 1 LINE user = 1 employee = 1 position)
 */
export async function getPositionsForSocialUserId(
  socialUserId: string
): Promise<CompanyPosition[]> {
  try {
    if (!socialUserId) return [];
    const snap = await db.collection(COL).get();
    if (snap.empty) return [];

    const matches: CompanyPosition[] = [];
    snap.docs.forEach((d) => {
      const data = d.data() || {};
      const links: any[] = Array.isArray(data.employeeLinks) ? data.employeeLinks : [];
      const hit = links.some((l) => l?.socialUserId === socialUserId);
      if (hit) matches.push(docToPosition(d.id, data));
    });
    return matches;
  } catch (error) {
    console.error('[CompanyPosition] getPositionsForSocialUserId error:', error);
    return [];
  }
}

/**
 * สร้าง KB context text สำหรับ position โดยเฉพาะ
 *
 * Rules:
 *  - เอกสารที่อยู่ใน position.documentIds เหล่านี้ + enabled=true → นับ
 *  - เอกสารที่เป็น "global" (positionIds ว่าง/ไม่มี field) + enabled=true → นับด้วย
 *
 * ใช้แทน getCompanyKnowledgeBaseText เดิม เมื่อ socialUserId ถูก link
 * เข้า position แล้ว
 */
export async function getCompanyKnowledgeBaseTextForPosition(
  positionId: string,
  maxChars = 12000
): Promise<string> {
  try {
    // 1) เก็บ document ids ที่อนุญาตเฉพาะ position นี้
    let allowedDocIds: string[] = [];
    if (positionId) {
      const posSnap = await db.collection(COL).doc(positionId).get();
      if (posSnap.exists) {
        const data = posSnap.data() || {};
        allowedDocIds = Array.isArray(data.documentIds) ? data.documentIds : [];
      }
    }

    // 2) ดึง enabled docs ทั้งหมดจาก KB
    const kbSnap = await db.collection(KB_COL).where('enabled', '==', true).get();
    if (kbSnap.empty) return '';

    const parts: string[] = [];
    let total = 0;

    // เรียง: docs ของ position ก่อน → docs global ต่อ
    const docs = kbSnap.docs;
    docs.sort((a, b) => {
      const aIn = allowedDocIds.includes(a.id) ? 0 : 1;
      const bIn = allowedDocIds.includes(b.id) ? 0 : 1;
      return aIn - bIn;
    });

    for (const doc of docs) {
      const data = doc.data();
      const positionIds: string[] = Array.isArray(data.positionIds) ? data.positionIds : [];
      const isGlobal = positionIds.length === 0;
      const isForThisPosition = positionId && positionIds.includes(positionId);
      const isExplicitlyAddedToPosition = allowedDocIds.includes(doc.id);

      if (!isGlobal && !isForThisPosition && !isExplicitlyAddedToPosition) {
        continue; // เอกสารผูกกับ position อื่น ไม่เกี่ยวกับเรา
      }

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
    console.error('[CompanyPosition] kb-text-for-position error:', error);
    return '';
  }
}
