'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Send, MessageSquare, Bot, User, Trash2, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useFirestore, useUser, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export default function ChatbotPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'สวัสดีครับ! ผมคือ AI ผู้ช่วยสำหรับพนักงาน SpaceGym มีอะไรให้ผมช่วยข้อมูลภายในองค์กรไหมครับ?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const settingsRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'settings', user.uid) : null, [firestore, user]);
  const { data: userSettings, isLoading: isLoadingSettings } = useDoc<any>(settingsRef);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim()) return;
    
    if (!userSettings?.openRouterApiKey) {
      toast({
        variant: 'destructive',
        title: 'API Key Missing',
        description: 'กรุณาตั้งค่า OpenRouter API Key ในหน้า Settings ก่อนใช้งานครับ',
      });
      return;
    }

    const userMessage: Message = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      // Define system prompt for organizational context
      const systemPrompt: Message = { 
        role: 'system', 
        content: `คุณคือ AI ผู้ช่วยอัจฉริยะของ SpaceGym (SpaceGym OS) มีหน้าที่ตอบคำถามและช่วยเหลือพนักงานในองค์กร
        ใช้ภาษาที่เป็นกันเอง สุภาพ และเป็นมืออาชีพ หากไม่ทราบข้อมูลที่แน่ชัดให้แนะนำให้สอบถามผู้จัดการสาขาหรือแผนก HR`
      };

      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${userSettings.openRouterApiKey}`,
          "HTTP-Referer": window.location.href,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          "model": userSettings.openRouterModel || "meta-llama/llama-3-8b-instruct:free",
          "messages": [systemPrompt, ...messages, userMessage]
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อกับ AI');
      }

      const data = await response.json();
      const botResponse = data.choices[0].message.content;

      setMessages(prev => [...prev, { role: 'assistant', content: botResponse }]);
    } catch (error: any) {
      console.error("Chatbot Error:", error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error.message,
      });
      setMessages(prev => [...prev, { role: 'assistant', content: `ขออภัยครับ เกิดข้อผิดพลาด: ${error.message}. กรุณาลองใหม่อีกครั้งหรือตรวจสอบการตั้งค่า API` }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const clearChat = () => {
    setMessages([{ role: 'assistant', content: 'ล้างประวัติการสนทนาเรียบร้อย มีอะไรให้ช่วยเพิ่มไหมครับ?' }]);
  };

  return (
    <div className="p-4 sm:p-8 flex flex-col h-[calc(100vh-64px)] gap-4 text-slate-900">
      <div className="flex justify-between items-center text-slate-900">
        <div className="text-left">
          <h2 className="text-3xl font-black tracking-tight flex items-center gap-3 uppercase">
            <MessageSquare className="h-8 w-8 text-primary" />
            Internal Chatbot
          </h2>
          <p className="text-slate-400 font-bold mt-1 uppercase text-xs tracking-widest">ผู้ช่วยอัจฉริยะสำหรับพนักงาน SpaceGym</p>
        </div>
        <Button onClick={clearChat} variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[10px] tracking-widest border-slate-200">
          <Trash2 className="mr-2 h-3.5 w-3.5" />
          Clear Chat
        </Button>
      </div>
      
      <Card className="flex-1 flex flex-col w-full border-none shadow-sm rounded-[2rem] overflow-hidden bg-white">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
          <CardTitle className="text-sm font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
            <Sparkles size={14} className="text-primary" />
            AI Assistant Active
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          {messages.filter(m => m.role !== 'system').map((msg, index) => (
            <div 
              key={index} 
              className={`flex items-start gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'} animate-in fade-in slide-in-from-bottom-2 duration-300`}
            >
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-sm ${msg.role === 'user' ? 'bg-primary text-white' : 'bg-slate-100 text-slate-400'}`}>
                {msg.role === 'user' ? <User size={20} /> : <Bot size={20} />}
              </div>
              
              <div className={`max-w-[80%] p-4 rounded-[1.5rem] text-sm leading-relaxed shadow-sm whitespace-pre-wrap ${
                msg.role === 'user' 
                  ? 'bg-primary text-white rounded-tr-none font-medium' 
                  : 'bg-slate-50 text-slate-700 rounded-tl-none border border-slate-100'
              }`}>
                {msg.content}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex items-center gap-3 text-slate-400 text-xs font-black uppercase tracking-widest ml-14">
              <Loader2 size={14} className="animate-spin text-primary" />
              AI is thinking...
            </div>
          )}
          <div ref={messagesEndRef} />
        </CardContent>
        <CardFooter className="p-6 bg-slate-50/30 border-t border-slate-100">
          <div className="flex w-full items-center gap-3">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="พิมพ์ข้อความคำถามที่นี่..."
              disabled={isLoading}
              className="flex-1 h-12 rounded-2xl border-slate-200 bg-white shadow-sm focus:ring-primary px-6"
            />
            <Button 
              onClick={handleSend} 
              disabled={isLoading || !input.trim()} 
              className="h-12 w-12 rounded-2xl bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20 flex items-center justify-center p-0"
            >
              {isLoading ? <Loader2 className="animate-spin" /> : <Send size={20} className="ml-0.5" />}
              <span className="sr-only">Send</span>
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
