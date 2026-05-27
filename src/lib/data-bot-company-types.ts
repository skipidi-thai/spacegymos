/**
 * Shared types for Data Bot Company Knowledge Base.
 * -----------------------------------------------------------
 * Kept outside 'use server' files so they can be safely imported
 * by both server actions and client components.
 */

export type CompanyKbDocument = {
  id: string;
  name: string;
  content: string;
  size: number;
  enabled: boolean;
  createdBy?: string;
  createdAt?: string;
  /**
   * รายการ position ที่อนุญาตให้ใช้เอกสารนี้ในการตอบแชท
   * - ว่าง / undefined  → เอกสาร "global" ใช้ได้กับทุก position
   * - มีค่า             → ใช้ได้เฉพาะ position ที่อยู่ในรายการ
   */
  positionIds?: string[];
};
