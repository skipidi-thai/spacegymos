วิธีแสดง preview ภายใน workspace

- ขั้นตอนที่แนะนำ:
	1. ติดตั้งส่วนขยายแนะนำ (ถ้ายังไม่มี): `Simple Browser`, `Browser Preview`, หรือ `Live Server` (ดูไฟล์ `.vscode/extensions.json`).
	2. วิธีใช้ `Simple Browser` (ง่ายที่สุด): เปิด Command Palette -> พิมพ์ "Simple Browser: Show" -> วาง URL `https://zany-pancake-5gwpp4x55j6j27gvx-9002.app.github.dev/` แล้วกด Enter.
	3. หรือเปิดไฟล์ `/.vscode/preview.html` แล้วใช้คำสั่ง `Simple Browser: Show Active File` หรือเลือก `Open with Live Server` (ถ้าใช้ Live Server).

- ข้อจำกัดที่อาจพบ:
	- บางเว็บเซิร์ฟเวอร์ตั้ง header เช่น `X-Frame-Options: DENY` หรือ Content-Security-Policy ที่ห้ามฝังใน iframe — กรณีนี้จะทำให้ไม่สามารถฝังใน editor preview ได้ (fallback จะแสดงลิงก์ให้เปิดในเบราว์เซอร์โดยตรง).
	- หากถูกบล็อก ให้คลิกลิงก์ตรงด้านล่างเพื่อเปิดในเบราว์เซอร์ภายนอก.

Direct URL:
https://zany-pancake-5gwpp4x55j6j27gvx-9002.app.github.dev/

ถ้าต้องการ ผมสามารถ:
- เปิด `Simple Browser` ให้ตอนนี้ (ถ้าติดตั้งแล้ว) หรือ
- สร้างคำสั่งใน `.vscode/tasks.json` เพื่อเปิด URL ด้วยเบราว์เซอร์ภายใน (ต้องติดตั้งส่วนขยายที่รองรับ)

บอกผมว่าต้องการแบบไหน เดี๋ยวผมตั้งค่าให้ต่อครับ.
