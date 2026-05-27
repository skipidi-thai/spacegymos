
'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { MessageSquare, Send, Loader2, Bot, User, X, Maximize2, Minimize2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { askMemberProgressChatbot } from '@/ai/flows/member-progress-chatbot';
import { format } from 'date-fns';
import { collection, addDoc, serverTimestamp, query, orderBy, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';

interface MemberChatbotWidgetProps {
  memberName: string;
  progressData: any;
  contactData?: any;
  ghlUsers?: any[];
  contactId: string;
  memberAppointments?: any[];
}

export function MemberChatbotWidget({ memberName, progressData, contactData, ghlUsers, contactId, memberAppointments }: MemberChatbotWidgetProps) {
  const firestore = useFirestore();
  const [isOpen, setIsOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [messages, setMessages] = useState<{role: 'user' | 'assistant', content: string, timestamp: Date}[]>([
    { role: 'assistant', content: `สวัสดีครับ ผมเป็นผู้ช่วย AI ประจำตัวของ ${memberName} ครับ ต้องการให้ผมสรุปข้อมูล หรือมีคำถามอะไรเกี่ยวกับลูกค้าท่านนี้ ถามผมได้เลยครับ`, timestamp: new Date() }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchHistory = async () => {
      if (isOpen && contactId && firestore) {
        setIsLoading(true);
        try {
          const q = query(collection(firestore, 'customer_progress', contactId, 'ai_chats'), orderBy('timestamp', 'asc'));
          const snapshot = await getDocs(q);
          if (!snapshot.empty) {
             setMessages(snapshot.docs.map((doc: any) => {
                const d = doc.data();
                return { role: d.role as 'user' | 'assistant', content: d.content, timestamp: d.timestamp ? d.timestamp.toDate() : new Date() };
             }));
          } else {
             setMessages([{ role: 'assistant', content: `สวัสดีครับ ผมเป็นผู้ช่วย AI ประจำตัวของ ${memberName} ครับ ต้องการให้ผมสรุปข้อมูล หรือมีคำถามอะไรเกี่ยวกับลูกค้าท่านนี้ ถามผมได้เลยครับ`, timestamp: new Date() }]);
          }
        } catch (error) {
          console.error("Failed to load history", error);
        } finally {
          setIsLoading(false);
        }
      }
    };
    fetchHistory();
  }, [isOpen, contactId, memberName, firestore]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const handleClear = async () => {
    if (!contactId || !firestore) return;
    if (!confirm('คุณต้องการลบประวัติการพูดคุยกับ AI ทั้งหมดของลูกค้านี้ใช่หรือไม่?')) return;
    
    setIsLoading(true);
    try {
      const q = query(collection(firestore, 'customer_progress', contactId, 'ai_chats'));
      const snapshot = await getDocs(q);
      const deletePromises = snapshot.docs.map(d => deleteDoc(doc(firestore, 'customer_progress', contactId, 'ai_chats', d.id)));
      await Promise.all(deletePromises);
      
      setMessages([{ role: 'assistant', content: `สวัสดีครับ ผมเป็นผู้ช่วย AI ประจำตัวของ ${memberName} ครับ ต้องการให้ผมสรุปข้อมูล หรือมีคำถามอะไรเกี่ยวกับลูกค้าท่านนี้ ถามผมได้เลยครับ`, timestamp: new Date() }]);
    } catch (error) {
      console.error("Failed to clear history", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage, timestamp: new Date() }]);
    if (contactId && firestore) { addDoc(collection(firestore, 'customer_progress', contactId, 'ai_chats'), { role: 'user', content: userMessage, timestamp: serverTimestamp() }); }
    setIsLoading(true);

    try {
      const contextData = `
        วันนี้คือวันที่: ${format(new Date(), 'dd MMM yyyy')}
        แพ็กเกจ/คอร์สปัจจุบัน: ${progressData?.course || 'ไม่มีข้อมูล'}
        ซื้อมาทั้งหมด: ${progressData?.purchased || 0} ครั้ง
        เข้าเรียนแล้ว: ${progressData?.attended || 0} ครั้ง
        จำนวนครั้งคงเหลือ: ${progressData?.remaining || 0} ครั้ง
        สถานะการเข้าเรียน: ${progressData?.progress || 'ไม่มีข้อมูล'}
        วันที่เริ่มสมาชิก: ${progressData?.membershipStartDate ? format(new Date(progressData.membershipStartDate), 'dd MMM yyyy') : 'ไม่มีข้อมูล'}
        วันที่หมดอายุ: ${progressData?.membershipEndDate ? format(new Date(progressData.membershipEndDate), 'dd MMM yyyy') : 'ไม่มีข้อมูล'}
      `.trim();

      let customerDetailsStr = '';
      if (contactData) {
          let staffName = contactData.assignedTo || 'ไม่ระบุ';
          if (ghlUsers && contactData.assignedTo) {
             const foundStaff = ghlUsers.find((u: any) => u.id === contactData.assignedTo);
             if (foundStaff) {
                 staffName = foundStaff.name || `${foundStaff.firstName || ''} ${foundStaff.lastName || ''}`.trim() || staffName;
             }
          }
          customerDetailsStr = `
            อีเมล: ${contactData.email || 'ไม่ระบุ'}
            เบอร์โทรศัพท์: ${contactData.phone || 'ไม่ระบุ'}
            วันเกิด: ${contactData.dateOfBirth ? format(new Date(contactData.dateOfBirth), 'dd MMM yyyy') : 'ไม่ระบุ'}
            เทรนเนอร์ที่ดูแล (Assigned Staff): ${staffName}
          `.trim();
      }

      let appointmentsStr = 'ไม่มีข้อมูลการนัดหมาย (GHL Appointments)';
      if (Array.isArray(memberAppointments) && memberAppointments.length > 0) {
          try {
              const now = new Date();
              const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
              const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

              const sortedAppts = [...memberAppointments].sort((a, b) => {
                  const dateA = a.startTime ? new Date(a.startTime).getTime() : 0;
                  const dateB = b.startTime ? new Date(b.startTime).getTime() : 0;
                  return dateB - dateA;
              }).slice(0, 15);

              appointmentsStr = sortedAppts.map((app: any) => {
                  let dateStr = 'ไม่ระบุ';
                  let timeTag = '';
                  
                  if (app.startTime) {
                      try {
                          const appDate = new Date(app.startTime);
                          dateStr = format(appDate, 'dd MMM yyyy เวลา HH:mm');
                          
                          if (appDate < startOfToday) {
                              timeTag = '[อดีต/ผ่านมาแล้ว]';
                          } else if (appDate >= startOfToday && appDate <= endOfToday) {
                              timeTag = '[วันนี้]';
                          } else {
                              timeTag = '[อนาคต/กำลังจะถึง]';
                          }
                      } catch (e) {
                          dateStr = String(app.startTime);
                      }
                  }
                  
                  const status = app.appointmentStatus || app.status || 'ไม่ระบุ';
                  const title = app.title || 'ไม่ระบุชื่อคลาส';
                  const calendarName = app.calendarName || 'ไม่ระบุปฏิทิน';
                  const ownerName = app.ownerName || 'ไม่ระบุเทรนเนอร์';

                  return `- หัวข้อ/คลาส: ${title} ${timeTag}\n  ปฏิทิน (Calendar): ${calendarName}\n  เทรนเนอร์ (Owner): ${ownerName}\n  วันที่และเวลา: ${dateStr}\n  สถานะ (Status): ${status}`;
              }).join('\n\n');
          } catch (err) {
              console.error("Error formatting appointments:", err);
              appointmentsStr = "พบข้อมูลใน GHL Appointments แต่ไม่สามารถประมวลผลได้";
          }
      }

      const response = await askMemberProgressChatbot({
        question: userMessage,
        memberName: memberName || 'ลูกค้า',
        contextData: contextData,
        customerDetails: customerDetailsStr,
        appointmentsData: appointmentsStr,
        chatHistory: messages.map(m => ({ role: m.role, content: m.content }))
      });

      setMessages(prev => [...prev, { role: 'assistant', content: response.reply, timestamp: new Date() }]);
      if (contactId && firestore) { addDoc(collection(firestore, 'customer_progress', contactId, 'ai_chats'), { role: 'assistant', content: response.reply, timestamp: serverTimestamp() }); }
    } catch (error: any) {
      console.error("Chatbot error:", error);
      const errorMsg = error?.message || "เกิดข้อผิดพลาดในการเชื่อมต่อกับ AI กรุณาลองใหม่อีกครั้ง";
      setMessages(prev => [...prev, { role: 'assistant', content: `ขออภัยครับ: ${errorMsg}`, timestamp: new Date() }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <Card className="rounded-[1.5rem] border-slate-200 shadow-sm overflow-hidden bg-white text-left text-slate-900 group cursor-pointer hover:border-primary/50 transition-colors" onClick={() => setIsOpen(true)}>
        <CardContent className="p-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
             <div className="bg-primary/10 p-3 rounded-2xl text-primary group-hover:scale-110 transition-transform">
                 <Bot className="h-6 w-6" />
             </div>
             <div>
                <h3 className="font-black text-slate-900 uppercase tracking-tight text-sm">Ask AI Assistant</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">ถามข้อมูลเกี่ยวกับลูกค้านี้</p>
             </div>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-primary group-hover:bg-primary/10 rounded-full" asChild>
            <div><MessageSquare size={16} /></div>
          </Button>
        </CardContent>
      </Card>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className={cn("flex flex-col p-0 overflow-hidden bg-white border-none shadow-2xl transition-all duration-300", 
          isMaximized ? "max-w-[95vw] w-[95vw] h-[95vh] rounded-[2rem]" : "sm:max-w-[500px] h-[80vh] rounded-[2.5rem]"
        )}>
          <DialogHeader className="p-6 pb-4 bg-slate-50 border-b shrink-0 text-left">
            <div className="flex items-center justify-between w-full pr-8">
            <div className="flex items-center gap-3">
                <div className="bg-primary p-2 rounded-xl text-white">
                    <Bot size={20} />
                </div>
                <div className="text-left">
                    <DialogTitle className="text-lg font-black uppercase tracking-tight text-slate-900">AI Member Assistant</DialogTitle>
                    <DialogDescription className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
                        {memberName}
                    </DialogDescription>
                </div>
            </div>
            <div className="flex items-center gap-1">
              <Button 
                  variant="ghost" 
                  size="icon" 
                  className="h-8 w-8 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-full"
                  onClick={handleClear}
                  title="Clear Chat History"
              >
                  <Trash2 size={16} />
              </Button>
              <Button 
                  variant="ghost" 
                  size="icon" 
                  className="h-8 w-8 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full"
                  onClick={() => setIsMaximized(!isMaximized)}
              >
                  {isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </Button>
            </div>
          </div>
          </DialogHeader>

          <div className="flex-1 overflow-hidden bg-slate-50/50 p-4">
            <ScrollArea className="h-full pr-4" ref={scrollRef}>
              <div className="space-y-4">
                {messages.map((msg, idx) => (
                  <div key={idx} className={cn("flex items-start gap-3", msg.role === 'user' ? "flex-row-reverse" : "")}>
                    <div className={cn(
                      "flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-sm",
                      msg.role === 'user' ? "bg-white text-slate-600 border border-slate-100" : "bg-primary text-white"
                    )}>
                      {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
                    </div>
                    <div className={cn(
                      "max-w-[80%] rounded-2xl p-4 text-[13px] shadow-sm leading-relaxed",
                      msg.role === 'user' ? "bg-slate-900 text-white rounded-tr-sm" : "bg-white border border-slate-100 text-slate-800 rounded-tl-sm"
                    )}>
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                      <span className={cn(
                        "text-[9px] block mt-2 opacity-50 font-black uppercase tracking-widest",
                        msg.role === 'user' ? "text-right" : "text-left text-slate-400"
                      )}>
                        {format(msg.timestamp, 'HH:mm')}
                      </span>
                    </div>
                  </div>
                ))}
                {isLoading && (
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-white shadow-sm flex items-center justify-center">
                      <Bot size={14} />
                    </div>
                    <div className="bg-white border border-slate-100 rounded-2xl rounded-tl-sm p-4 shadow-sm flex gap-1.5 items-center h-[52px]">
                      <div className="w-2 h-2 bg-primary/40 rounded-full animate-bounce" />
                      <div className="w-2 h-2 bg-primary/40 rounded-full animate-bounce delay-75" />
                      <div className="w-2 h-2 bg-primary/40 rounded-full animate-bounce delay-150" />
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>

          <div className="p-4 bg-white border-t border-slate-100 flex items-center gap-2 shrink-0">
            <Input 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="สอบถามข้อมูลเกี่ยวกับลูกค้าท่านนี้..."
              className="flex-1 rounded-full bg-slate-50 border-slate-200 h-12 px-6 text-sm focus-visible:ring-primary/20 shadow-inner"
              disabled={isLoading}
            />
            <Button 
              size="icon" 
              onClick={handleSend} 
              disabled={!input.trim() || isLoading}
              className="h-12 w-12 rounded-full bg-primary hover:bg-primary/90 text-white shadow-md hover:scale-105 transition-transform shrink-0"
            >
              <Send size={18} className="ml-1" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
