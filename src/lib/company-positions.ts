/**
 * Company Position constants & types
 * ---------------------------------------------------------------
 * แยกออกมาจาก server actions เพราะไฟล์ที่มี 'use server'
 * ห้าม export อะไรที่ไม่ใช่ async function (จะ runtime error ใน Turbopack)
 *
 * ทุก client/server file ต้อง import ค่า constant เหล่านี้จากไฟล์นี้แทน
 */

export type CompanyPositionLevel = 'staff' | 'management' | 'executive';

/**
 * แสดง 1 link ระหว่าง employee 1 คน → LINE user 1 บัญชี
 * (1-to-1: 1 employee เชื่อมได้กับ LINE user เดียวเท่านั้น)
 */
export type EmployeeLineLink = {
  employeeId: string;       // uid จาก employees collection
  socialUserId: string;     // เช่น line_xxx
  socialUserName?: string;  // cache LINE displayName
  avatarUrl?: string;       // cache LINE pictureUrl
  platform?: string;        // 'line' (เผื่ออนาคต)
  linkedAt?: string | null;
};

export type CompanyPosition = {
  id: string;
  department: string;
  level: CompanyPositionLevel;
  label: string;
  employeeIds: string[];          // employees ที่อยู่ใน card
  employeeLinks: EmployeeLineLink[]; // LINE link per employee (1-to-1)
  documentIds: string[];           // เอกสารที่ใช้ตอบเฉพาะ card นี้
  /** @deprecated ใช้ employeeLinks แทน (รุ่นเก่า) */
  socialUserIds?: string[];
  createdAt?: string | null;
  updatedAt?: string | null;
};

export const DEFAULT_POSITIONS: Array<{
  id: string;
  department: string;
  level: CompanyPositionLevel;
  label: string;
}> = [
  // Personal Trainer
  { id: 'personal_trainer_staff', department: 'PERSONAL_TRAINER', level: 'staff', label: 'Personal Trainer · Staff' },
  { id: 'personal_trainer_management', department: 'PERSONAL_TRAINER', level: 'management', label: 'Personal Trainer · Management' },
  // Call Center
  { id: 'call_center_staff', department: 'CALL_CENTER', level: 'staff', label: 'Call Center · Staff' },
  { id: 'call_center_management', department: 'CALL_CENTER', level: 'management', label: 'Call Center · Management' },
  // Marketing
  { id: 'marketing_staff', department: 'MARKETING', level: 'staff', label: 'Marketing · Staff' },
  { id: 'marketing_management', department: 'MARKETING', level: 'management', label: 'Marketing · Management' },
  // HR
  { id: 'hr_staff', department: 'HR', level: 'staff', label: 'HR · Staff' },
  { id: 'hr_management', department: 'HR', level: 'management', label: 'HR · Management' },
  // Purchasing
  { id: 'purchasing_staff', department: 'PURCHASING', level: 'staff', label: 'Purchasing · Staff' },
  { id: 'purchasing_management', department: 'PURCHASING', level: 'management', label: 'Purchasing · Management' },
  // Audit
  { id: 'audit_staff', department: 'AUDIT', level: 'staff', label: 'Audit · Staff' },
  { id: 'audit_management', department: 'AUDIT', level: 'management', label: 'Audit · Management' },
  // Executive
  { id: 'executive', department: 'EXECUTIVE', level: 'executive', label: 'Executive' },
];
