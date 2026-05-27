'use client';

import { useState, useTransition, useRef, useEffect } from 'react';
import { healthAdviceChatbot } from '@/ai/flows/health-advice-chatbot';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Bot, User, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { sleep } from '@/lib/utils';

interface Message {
  role: 'user' | 'bot';
  content: string;
}

export function HealthChatbot() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [healthData, setHealthData] = useState(
    'Age: 34, Gender: Male, Blood Pressure: 125/80 mmHg, Cholesterol: 190 mg/dL, Last Inbody Scan: Body Fat 18%, Muscle Mass 75kg.'
  );
  const [isPending, startTransition] = useTransition();
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTo({
        top: scrollAreaRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || isPending) return;

    setMessages((prev) => [...prev, { role: 'user', content: question }]);

    startTransition(async () => {
      await sleep(500); // simulate network latency
      const response = await healthAdviceChatbot({ question, healthData });
      setMessages((prev) => [...prev, { role: 'bot', content: response.advice }]);
    });
    setQuestion('');
  };

  return (
    <Card className="lg:grid lg:grid-cols-3">
      <div className="lg:col-span-2">
        <CardHeader>
          <CardTitle>AI Health Consultant</CardTitle>
          <CardDescription>
            Ask questions about your health, and the AI will provide advice based on your data.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[400px] w-full pr-4" ref={scrollAreaRef}>
            <div className="space-y-4">
              {messages.map((message, index) => (
                <div
                  key={index}
                  className={cn(
                    'flex items-start gap-4',
                    message.role === 'user' ? 'justify-end' : ''
                  )}
                >
                  {message.role === 'bot' && (
                    <Avatar className="h-8 w-8">
                      <AvatarFallback><Bot className="h-5 w-5"/></AvatarFallback>
                    </Avatar>
                  )}
                  <div
                    className={cn(
                      'rounded-lg px-4 py-2 max-w-[80%]',
                      message.role === 'user'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted'
                    )}
                  >
                    <p className="text-sm">{message.content}</p>
                  </div>
                  {message.role === 'user' && (
                     <Avatar className="h-8 w-8">
                      <AvatarFallback><User className="h-5 w-5"/></AvatarFallback>
                    </Avatar>
                  )}
                </div>
              ))}
               {isPending && (
                <div className="flex items-start gap-4">
                  <Avatar className="h-8 w-8">
                      <AvatarFallback><Bot className="h-5 w-5"/></AvatarFallback>
                  </Avatar>
                  <div className="rounded-lg px-4 py-2 bg-muted flex items-center gap-2">
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    <span className="text-sm text-muted-foreground">Thinking...</span>
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
        </CardContent>
        <CardFooter>
          <form onSubmit={handleSubmit} className="flex w-full items-center space-x-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Type your question..."
              disabled={isPending}
            />
            <Button type="submit" disabled={isPending || !question.trim()}>
              Send
            </Button>
          </form>
        </CardFooter>
      </div>
      <div className="lg:col-span-1 lg:border-l">
        <CardHeader>
          <CardTitle>Your Health Data</CardTitle>
          <CardDescription>The AI uses this data for its advice.</CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            value={healthData}
            onChange={(e) => setHealthData(e.target.value)}
            className="h-[450px] text-sm font-mono font-code"
            placeholder="Enter customer health data..."
          />
        </CardContent>
      </div>
    </Card>
  );
}
