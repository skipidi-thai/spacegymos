'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Send, Settings, Key, Bot, User, Trash2, ExternalLink, Loader2 } from 'lucide-react';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose
} from "@/components/ui/dialog"
import { Label } from '@/components/ui/label';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export default function OpenRouterPage() {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'สวัสดีครับ! ผมคือบอทที่เชื่อมต่อกับ OpenRouter ยินดีที่ได้รู้จักครับ มีอะไรให้ช่วยไหม?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('meta-llama/llama-3-8b-instruct:free');
  const [showSettings, setShowSettings] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const savedKey = localStorage.getItem('openrouter_api_key');
    if (savedKey) {
      setApiKey(savedKey);
    } else {
      setShowSettings(true); // Open settings if no key
    }
    
    const savedModel = localStorage.getItem('openrouter_model');
    if (savedModel) setModel(savedModel);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSaveSettings = () => {
    localStorage.setItem('openrouter_api_key', apiKey);
    localStorage.setItem('openrouter_model', model);
    setShowSettings(false);
  };

  const handleSend = async () => {
    if (!input.trim()) return;
    if (!apiKey) {
      setShowSettings(true);
      alert('กรุณาใส่ OpenRouter API Key ก่อนเริ่มใช้งานครับ');
      return;
    }

    const userMessage: Message = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "HTTP-Referer": window.location.href,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          "model": model,
          "messages": [...messages, userMessage]
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ');
      }

      const data = await response.json();
      const botResponse = data.choices[0].message.content;

      setMessages(prev => [...prev, { role: 'assistant', content: botResponse }]);
    } catch (error: any) {
      console.error("Error:", error);
      setMessages(prev => [...prev, { role: 'assistant', content: `เกิดข้อผิดพลาด: ${error.message}. กรุณาตรวจสอบ API Key หรือ Model อีกครั้ง` }]);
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
    setMessages([{ role: 'assistant', content: 'ล้างประวัติการสนทนาเรียบร้อย เริ่มต้นใหม่นะครับ!' }]);
  };

  return (
    <div className="p-4 sm:p-8 flex flex-col h-full gap-4">
       <div className="flex justify-between items-center">
        <h2 className="text-3xl font-bold tracking-tight flex items-center gap-3"><Bot size={30} /> OpenRouter AI Chat</h2>
        <div className="flex items-center gap-2">
            <Button onClick={clearChat} variant="outline" size="icon" title="Clear Chat"><Trash2 size={20} /></Button>
             <Dialog open={showSettings} onOpenChange={setShowSettings}>
              <DialogTrigger asChild>
                <Button variant="outline" size="icon" title="Settings"><Settings size={20} /></Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2"><Settings /> ตั้งค่าการเชื่อมต่อ</DialogTitle>
                  <DialogDescription>
                    กำหนดค่า API Key และ Model สำหรับ OpenRouter
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="apiKey" className="flex items-center gap-2"><Key size={16} /> OpenRouter API Key</Label>
                    <Input 
                      id="apiKey"
                      type="password" 
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="sk-or-v1-..."
                    />
                    <p className="text-xs text-muted-foreground">
                      คีย์จะถูกบันทึกในเบราว์เซอร์ของคุณเท่านั้น | 
                      <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-primary hover:underline ml-1 inline-flex items-center gap-1">
                        ขอ Key ที่นี่ <ExternalLink size={10} />
                      </a>
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="model">Model</Label>
                    <Input 
                      id="model"
                      type="text" 
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="e.g., google/gemini-pro"
                    />
                     <p className="text-xs text-muted-foreground">
                      ค่าเริ่มต้นคือ Llama 3 (Free) คุณสามารถเปลี่ยนเป็นรุ่นอื่นได้ตามต้องการ
                    </p>
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={handleSaveSettings}>บันทึกและปิด</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
        </div>
      </div>
      
      <Card className="flex-1 flex flex-col w-full">
        <CardContent ref={messagesEndRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, index) => (
            <div 
              key={index} 
              className={`flex items-end gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted-foreground text-background'}`}>
                {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
              </div>
              
              <div className={`max-w-[80%] p-3 rounded-2xl text-sm leading-relaxed shadow-sm whitespace-pre-wrap ${
                msg.role === 'user' 
                  ? 'bg-primary text-primary-foreground rounded-br-none' 
                  : 'bg-muted rounded-bl-none'
              }`}>
                {msg.content}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex items-center gap-2 text-muted-foreground text-sm ml-10">
              <Loader2 size={16} className="animate-spin" />
              กำลังพิมพ์...
            </div>
          )}
        </CardContent>
        <CardFooter className="p-3 border-t">
          <div className="flex w-full items-center space-x-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="พิมพ์ข้อความที่นี่..."
              disabled={isLoading}
              className="flex-1"
            />
            <Button onClick={handleSend} disabled={isLoading || !input.trim()} size="icon">
              {isLoading ? <Loader2 className="animate-spin" /> : <Send />}
               <span className="sr-only">Send</span>
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
