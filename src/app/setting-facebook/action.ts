'use server';

/**
 * @fileOverview Server actions for Facebook (Meta) settings.
 */

export async function testMetaConnection(pageId: string, token: string) {
  if (!pageId || !token) {
    return { success: false, error: "กรุณาระบุ Page ID และ Access Token ให้ครบถ้วน" };
  }

  try {
    // Call Facebook Graph API to verify the token and get page info
    // Using v21.0 as seen in the user's request
    const response = await fetch(`https://graph.facebook.com/v21.0/${pageId}?access_token=${token}&fields=name`);
    const data = await response.json();

    if (response.ok && data.name) {
      return { success: true, pageName: data.name };
    } else {
      console.error("Meta API Error:", data.error);
      return { 
        success: false, 
        error: data.error?.message || "ไม่สามารถเชื่อมต่อกับ Meta ได้ โปรดตรวจสอบ Page ID และ Access Token" 
      };
    }
  } catch (error: any) {
    console.error("Connection Test Error:", error);
    return { success: false, error: "เกิดข้อผิดพลาดในการเชื่อมต่อกับเซิร์ฟเวอร์ Meta" };
  }
}
