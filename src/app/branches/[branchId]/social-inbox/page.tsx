'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSearchParams, useParams } from 'next/navigation';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { 
  Bot, 
  Loader2, 
  Search, 
  MoreHorizontal, 
  ArrowLeft, 
  MessageSquareText, 
  FileText, 
  Smartphone, 
  Facebook, 
  MessageCircleCode, 
  Send, 
  User as UserIcon, 
  RefreshCw,
  ShieldCheck,
  Zap,
  Link2,
  ExternalLink,
  Smartphone as PhoneIcon,
  X,
  Inbox
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, isSameDay } from 'date-fns';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Separator } from '@/components/ui/separator';
import { Badge } from "@/components/ui/badge";
import { Input } from '@/components/ui/input';
import { ScrollArea } from "@/components/ui/scroll-area";
import Image from 'next/image';
import Link from 'next/link';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUser, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { getChatHistories, getChatMessages } from '@/actions/social-chat-actions';
import { sendSocialReply } from '@/actions/send-social-reply';
import { doc } from 'firebase/firestore';
import type { Branch, UserProfile as EmployeeProfile } from '@/lib/types';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  type: 'text' | 'image';
  isManual?: boolean;
  senderName?: string;
};

interface ConversationMeta {
    socialUserId: string; 
    platform: 'line' | 'facebook';
    userName: string;
    avatarUrl: string;
    lastMessage: string;
    updatedAt: string;
    linkedContactId?: string;
    linkedRelationId?: string;
    linkedBranchId?: string;
}

const ChatMessageContent = React.memo(function ChatMessageContent({ content, senderName }: { content: string, senderName?: string }) {
    if (!content || typeof content !== 'string') return null;
    
    const mediaRegex = /\[\[(img|video|document):([^\]]+)\]\]/g;
    const mainParts = content.split(mediaRegex);

    return (
        <div className="flex flex-col gap-4 text-left">
            {mainParts.map((part, index) => {
                if (index % 3 === 1) {
                    const type = part;
                    const url = mainParts[index + 1];
                    if (type === 'img' || type === 'image') {
                        return (
                            <a key={index} href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-2xl shadow-md border border-white/20">
                                <Image
                                    src={url}
                                    alt="Chat Content"
                                    width={320}
                                    height={320}
                                    className="object-cover max-w-full h-auto hover:scale-105 transition-transform duration-500"
                                />
                            </a>
                        );
                    }
                    if (type === 'video') {
                        return (
                            <div key={index} className="overflow-hidden rounded-2xl shadow-md border border-white/20">
                                <video src={url} controls className="max-w-full" width="320" />
                            </div>
                        );
                    }
                    if (type === 'document') {
                        return (
                            <a key={index} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-4 bg-white/10 rounded-2xl border border-white/20 hover:bg-white/20 transition-colors">
                                <div className="bg-primary/20 p-2 rounded-lg">
                                    <FileText className="h-5 w-5 text-primary-foreground" />
                                </div>
                                <span className="text-xs font-bold underline truncate">View Attachment</span>
                            </a>
                        );
                    }
                }
                
                if (index % 3 === 0 && part) {
                    const paragraphs = part.split(/\n\n+/);
                    return (
                        <div key={index} className="space-y-5 text-left">
                            {paragraphs.map((p, pIdx) => {
                                const lines = p.split('\n');
                                return (
                                    <div key={pIdx} className="space-y-1 text-left">
                                        {lines.map((line, lIdx) => {
                                            const trimmedLine = line.trim();
                                            if (!trimmedLine) return null;
                                            const isBullet = trimmedLine.startsWith('* ') || trimmedLine.startsWith('- ');
                                            const cleanLine = isBullet ? trimmedLine.substring(2) : trimmedLine;
                                            const boldRegex = /(\*\*[^*]+\*\*)/g;
                                            const segments = cleanLine.split(boldRegex);
                                            const renderedLine = segments.map((seg, sIdx) => {
                                                if (seg.startsWith('**') && seg.endsWith('**')) {
                                                    return <strong key={sIdx} className="font-extrabold text-inherit">{seg.slice(2, -2)}</strong>;
                                                }
                                                return seg;
                                            });
                                            if (isBullet) {
                                                return (
                                                    <div key={lIdx} className="flex gap-2.5 ml-1 mt-1 text-left">
                                                        <div className="shrink-0 mt-2.5 w-1.5 h-1.5 rounded-full bg-current opacity-40" />
                                                        <p className="flex-1 text-[14px] md:text-[15px] leading-[1.6] text-left">
                                                            {senderName && <span className="text-amber-500 font-black mr-1">{senderName}:</span>}
                                                            {renderedLine}
                                                        </p>
                                                    </div>
                                                );
                                            }
                                            return (
                                                <p key={lIdx} className="text-[14px] md:text-[15px] leading-[1.6] min-h-[1.2em] text-left">
                                                    {senderName && <span className="text-amber-500 font-black mr-1">{senderName}:</span>}
                                                    {renderedLine}
                                                </p>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    );
                }
                return null;
            })}
        </div>
    );
});

const PlatformIcon = ({ platform }: { platform: string }) => {
    switch (platform) {
        case 'line': return <MessageCircleCode className="h-4 w-4 text-green-500" />;
        case 'facebook': return <Facebook className="h-4 w-4 text-blue-600" />;
        default: return <Smartphone className="h-4 w-4 text-muted-foreground" />;
    }
}

export default function BranchSocialInboxPage() {
    const { user } = useUser();
    const { toast } = useToast();
    const params = useParams();
    const branchId = params.branchId as string;
    const firestore = useFirestore();

    const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
    const { data: branch } = useDoc<Branch>(branchQuery);

    const employeeProfileQuery = useMemoFirebase(
      () => (firestore && user ? doc(firestore, 'employees', user.uid) : null),
      [firestore, user]
    );
    const { data: employeeProfile } = useDoc<EmployeeProfile>(employeeProfileQuery);
    
    const [conversations, setConversations] = useState<ConversationMeta[]>([]);
    const [selectedSocialUserId, setSelectedSocialUserId] = useState<string | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    
    const [isLoadingUsers, setIsLoadingUsers] = useState(true);
    const [isLoadingMessages, setIsLoadingMessages] = useState(false);
    const [newMessage, setNewMessage] = useState("");
    const [isSending, setIsSending] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    
    const scrollAreaViewportRef = useRef<HTMLDivElement>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = useCallback(() => {
        if (scrollAreaViewportRef.current) {
            scrollAreaViewportRef.current.scrollTop = scrollAreaViewportRef.current.scrollHeight;
        }
    }, []);

    const selectedConvo = useMemo(() => 
        conversations.find(c => c.socialUserId === selectedSocialUserId) || null
    , [conversations, selectedSocialUserId]);

    const loadHistories = useCallback(async (isInitial = false) => {
        if (!user || !branchId) return;
        if (isInitial) setIsLoadingUsers(true);
        try {
            // Pass branchId to filter by branch
            const data = await getChatHistories(branchId);
            setConversations(data as any);
        } catch (error) {
            console.error("Load Histories Error:", error);
        } finally {
            setIsLoadingUsers(false);
        }
    }, [user, branchId]);

    const loadMessages = useCallback(async (isInitial = false) => {
        if (!selectedSocialUserId || !user) return;
        if (isInitial) setIsLoadingMessages(true);
        try {
            const data = await getChatMessages(selectedSocialUserId);
            setMessages(data as any);
        } catch (error) {
            console.error("Load Messages Error:", error);
        } finally {
            if (isInitial) setIsLoadingMessages(false);
            if (isInitial) setTimeout(scrollToBottom, 100);
        }
    }, [selectedSocialUserId, user, scrollToBottom]);

    useEffect(() => {
        loadHistories(true);
        const interval = setInterval(() => loadHistories(false), 10000);
        return () => clearInterval(interval);
    }, [loadHistories]);

    useEffect(() => {
        if (!selectedSocialUserId) {
            setMessages([]);
            return;
        }
        loadMessages(true);
        const interval = setInterval(() => loadMessages(false), 5000);
        return () => clearInterval(interval);
    }, [selectedSocialUserId, loadMessages]);

    useEffect(() => {
        scrollToBottom();
    }, [messages.length, scrollToBottom]);

    const handleSendMessage = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!newMessage.trim() || !selectedConvo || !user || isSending || !employeeProfile) return;

        setIsSending(true);
        const text = newMessage.trim();
        setNewMessage("");
        try {
            const senderName = `${employeeProfile.firstName} ${employeeProfile.lastName}`.trim() || user.displayName || "Admin";
            const result = await sendSocialReply({
                userId: user.uid,
                socialUserId: selectedConvo.socialUserId,
                platform: selectedConvo.platform,
                content: text,
                senderName: senderName
            });
            
            if (result.success) {
                // Optimistically fetch new messages
                const data = await getChatMessages(selectedConvo.socialUserId);
                setMessages(data as any);
                setTimeout(scrollToBottom, 50);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: "destructive", title: "Failed to send", description: error.message });
            setNewMessage(text);
        } finally {
            setIsSending(false);
        }
    };

    return (
        <div className="p-4 sm:p-8 h-[calc(100vh-64px)] flex flex-col font-body relative text-slate-900">
            <div className="flex flex-col mb-4">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3 uppercase text-left text-left">
                    <Inbox className="h-6 w-6 text-primary" />
                    Social Inbox: {branch?.name || 'Loading...'}
                </h1>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1 text-left text-left">Manage linked social conversations for this branch</p>
            </div>

            <div className="flex border rounded-3xl overflow-hidden bg-white flex-1 shadow-xl text-slate-900 border-slate-200">
                <style>{`
                    .chat-scrollbar::-webkit-scrollbar { width: 6px; }
                    .chat-scrollbar::-webkit-scrollbar-track { background: transparent; margin: 8px 0; }
                    .chat-scrollbar::-webkit-scrollbar-thumb { background-color: rgba(0, 0, 0, 0.1); border-radius: 20px; border: 1px solid transparent; background-clip: content-box; }
                    .chat-scrollbar::-webkit-scrollbar-thumb:hover { background-color: rgba(0, 0, 0, 0.2); }
                `}</style>

                {/* Left Panel: Conversation List */}
                <div className={cn("w-[320px] lg:w-[380px] bg-slate-50/50 border-r border-slate-100 flex flex-col shrink-0", selectedSocialUserId ? "hidden md:flex" : "flex")}>
                    <div className="p-6 border-b border-slate-100 space-y-4">
                        <div className="flex items-center justify-between">
                            <h2 className="text-lg font-black text-slate-900 uppercase tracking-tight text-left text-left">Conversations</h2>
                            <Button variant="ghost" size="icon" onClick={() => loadHistories(true)} className="text-slate-400 hover:text-primary">
                                <RefreshCw size={16} className={cn(isLoadingUsers && "animate-spin")} />
                            </Button>
                        </div>
                        <div className="relative text-left text-left">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input 
                                placeholder="Search branch customers..." 
                                className="pl-9 bg-white border-slate-200 rounded-xl h-10 text-slate-900 placeholder:text-slate-400 focus:ring-primary/20 shadow-sm text-left text-left" 
                                value={searchTerm} 
                                onChange={(e) => setSearchTerm(e.target.value)} 
                            />
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-auto chat-scrollbar p-2">
                        {isLoadingUsers && conversations.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-40 gap-3">
                                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Loading Branch Chats...</p>
                            </div>
                        ) : conversations.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-slate-400 px-6 text-center">
                                <MessageSquareText className="h-10 w-10 opacity-20 mb-4 mx-auto" />
                                <p className="text-sm font-bold uppercase tracking-widest leading-relaxed text-center text-center">No linked users found in this branch.</p>
                                <p className="text-[10px] mt-2 font-medium text-center text-center">Link a social user in Member Progress to see them here.</p>
                            </div>
                        ) : (
                            <div className="space-y-1">
                                {conversations.filter(c => c.userName.toLowerCase().includes(searchTerm.toLowerCase())).map(convo => (
                                    <div 
                                        key={convo.socialUserId} 
                                        onClick={() => setSelectedSocialUserId(convo.socialUserId)} 
                                        className={cn(
                                            "flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-all duration-200", 
                                            selectedSocialUserId === convo.socialUserId ? "bg-primary/10 shadow-sm border border-primary/10" : "hover:bg-slate-100"
                                        )}
                                    >
                                        <div className="relative flex-shrink-0">
                                            <Avatar className="h-12 w-12 border-2 border-white shadow-sm">
                                                <AvatarImage src={convo.avatarUrl} />
                                                <AvatarFallback className="bg-slate-200 text-slate-400 font-bold text-xs">
                                                    {convo.userName?.charAt(0) || 'U'}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="absolute -bottom-0.5 -right-0.5 bg-white rounded-full p-0.5 shadow-sm ring-1 ring-slate-100">
                                                <PlatformIcon platform={convo.platform} />
                                            </div>
                                        </div>
                                        <div className="flex-1 overflow-hidden text-left">
                                            <div className="flex justify-between items-start mb-0.5">
                                                <div className="flex items-center gap-1.5 truncate">
                                                    <p className="font-bold text-sm truncate text-slate-900">{convo.userName}</p>
                                                </div>
                                                <span className="text-[10px] text-slate-400 font-black">
                                                    {convo.updatedAt ? format(new Date(convo.updatedAt), 'HH:mm') : ''}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500 truncate leading-relaxed text-left text-left">
                                                {convo.lastMessage?.includes('[[img:') ? '📷 Photo' : convo.lastMessage}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Panel: Chat Area */}
                <div className={cn("flex-1 flex flex-col bg-slate-50/30", selectedSocialUserId ? "flex" : "hidden md:flex")}>
                    {!selectedConvo ? (
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8 text-center animate-in fade-in duration-500">
                            <div className="w-24 h-24 rounded-full bg-white shadow-xl flex items-center justify-center mb-6 border border-slate-100">
                                <MessageSquareText className="h-10 w-10 text-primary opacity-20" />
                            </div>
                            <h3 className="font-black text-xl text-slate-900 uppercase tracking-tight mb-2 text-center">Select a branch customer</h3>
                            <p className="text-sm text-slate-400 max-w-xs font-medium text-center">View messages and interact with customers specifically linked to {branch?.name}.</p>
                        </div>
                    ) : (
                        <>
                            {/* Chat Header */}
                            <div className="p-4 bg-white border-b border-slate-100 flex items-center justify-between shadow-sm shrink-0 backdrop-blur-md z-10 text-left text-left">
                                <div className="flex items-center gap-3 text-left text-left">
                                    <Button variant="ghost" size="icon" className="md:hidden text-slate-900" onClick={() => setSelectedSocialUserId(null)}>
                                        <ArrowLeft className="h-5 w-5" />
                                    </Button>
                                    <div className="relative">
                                        <Avatar className="h-10 w-10 border border-slate-100 shadow-sm">
                                            <AvatarImage src={selectedConvo.avatarUrl} />
                                            <AvatarFallback className="bg-slate-100 text-slate-400 font-bold">
                                                {selectedConvo.userName?.charAt(0) || 'U'}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full shadow-sm"></div>
                                    </div>
                                    <div className="text-left">
                                        <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2 text-left">
                                            {selectedConvo.userName}
                                            <Badge variant="secondary" className="bg-primary/10 text-primary border-none text-[9px] h-4 px-1.5 uppercase font-black">Branch Linked</Badge>
                                        </h2>
                                        <div className="flex items-center gap-1.5 text-left text-left text-left text-left">
                                            <PlatformIcon platform={selectedConvo.platform} />
                                            <p className="text-[10px] text-slate-400 uppercase tracking-widest font-black text-left">{selectedConvo.platform} Channel</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {selectedConvo.linkedRelationId && (
                                        <Button asChild variant="outline" size="sm" className="rounded-xl font-bold uppercase text-[10px] tracking-tight h-8">
                                            <Link href={`/member-progress/${selectedConvo.linkedRelationId}?branchId=${branchId}`}>
                                                <ExternalLink size={12} className="mr-1.5" /> Member Profile
                                            </Link>
                                        </Button>
                                    )}
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" className="text-slate-400 hover:text-slate-900 rounded-full h-10 w-10 transition-colors">
                                                <MoreHorizontal className="h-5 w-5" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="bg-white border-slate-200 rounded-xl shadow-xl w-48 text-slate-900">
                                            <DropdownMenuItem className="cursor-pointer font-bold text-xs uppercase py-3">View Profile</DropdownMenuItem>
                                            <DropdownMenuItem className="cursor-pointer font-bold text-xs uppercase py-3 text-rose-500">Archive Chat</DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </div>

                            {/* Chat Messages */}
                            <ScrollArea className="flex-1 chat-scrollbar text-left text-left text-left" viewportRef={scrollAreaViewportRef}>
                                <div className="p-6 space-y-6 text-left text-left text-left">
                                    {isLoadingMessages && messages.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center h-40 gap-3">
                                            <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Loading history...</p>
                                        </div>
                                    ) : messages.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-20 text-slate-300 gap-4 text-center">
                                            <div className="p-5 bg-white rounded-full shadow-sm border border-slate-100 mx-auto">
                                                <MessageSquareText size={32} strokeWidth={1.5} className="mx-auto" />
                                            </div>
                                            <div className="space-y-1 text-center">
                                                <p className="font-black uppercase text-xs tracking-widest text-center">No messages yet</p>
                                                <p className="text-[10px] font-medium text-slate-400 text-center">Start the conversation by typing below.</p>
                                            </div>
                                        </div>
                                    ) : (
                                        messages.map((msg, index) => {
                                            const prevMessage = messages[index - 1];
                                            const showDateSeparator = !prevMessage || !isSameDay(new Date(msg.timestamp), new Date(prevMessage.timestamp));
                                            const isUser = msg.role === 'user';
                                            return (
                                                <React.Fragment key={msg.id}>
                                                    {showDateSeparator && (
                                                        <div className="flex items-center gap-4 py-6 text-center">
                                                            <Separator className="flex-1 opacity-10" />
                                                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 px-3 py-1 rounded-full border border-slate-100">
                                                                {format(new Date(msg.timestamp), 'PPPP')}
                                                            </span>
                                                            <Separator className="flex-1 opacity-10" />
                                                        </div>
                                                    )}
                                                    <div className={cn("flex w-full items-end gap-3", isUser ? "justify-start text-left" : "justify-end text-right")}>
                                                        {isUser && (
                                                            <Avatar className="h-8 w-8 border border-slate-100 shadow-sm shrink-0 mb-1">
                                                                <AvatarImage src={selectedConvo.avatarUrl} />
                                                                <AvatarFallback className="bg-slate-100 text-slate-400 font-bold text-[10px]">
                                                                    {selectedConvo.userName?.charAt(0) || 'U'}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                        )}
                                                        <div className={cn(
                                                            "max-w-[85%] sm:max-w-[75%] p-5 md:p-6 shadow-md transition-all duration-200 border text-left", 
                                                            isUser 
                                                                ? "bg-white text-slate-900 rounded-[1.5rem] rounded-bl-none border-slate-100" 
                                                                : "bg-primary text-white rounded-[1.5rem] rounded-br-none shadow-lg shadow-primary/10 border-primary/20"
                                                        )}>
                                                            <ChatMessageContent 
                                                                content={msg.content} 
                                                                senderName={!isUser ? msg.senderName : undefined} 
                                                            />
                                                            <div className={cn(
                                                                "text-[9px] mt-3 font-black uppercase tracking-widest flex items-center gap-1.5", 
                                                                isUser ? "justify-start text-slate-400" : "justify-end text-white/70"
                                                            )}>
                                                                {msg.isManual && <Badge variant="outline" className="text-[8px] h-3.5 px-1 border-current uppercase bg-white/10 text-current border-current">Manual</Badge>}
                                                                {format(new Date(msg.timestamp), 'HH:mm')}
                                                            </div>
                                                        </div>
                                                        {!isUser && (
                                                            <div className="flex flex-col items-center gap-1">
                                                                <Avatar className="h-8 w-8 border border-primary/10 shadow-sm shrink-0">
                                                                    <AvatarFallback className="bg-primary text-white font-black text-[10px]">
                                                                        {msg.senderName ? msg.senderName.substring(0, 2).toUpperCase() : 'AD'}
                                                                    </AvatarFallback>
                                                                </Avatar>
                                                            </div>
                                                        )}
                                                    </div>
                                                </React.Fragment>
                                            );
                                        })
                                    )}
                                    <div ref={messagesEndRef} className="h-px w-full" />
                                </div>
                            </ScrollArea>

                            {/* Message Input */}
                            <div className="p-6 bg-white border-t border-slate-100 backdrop-blur-md">
                                <form onSubmit={handleSendMessage} className="flex w-full items-center gap-3 max-w-4xl mx-auto text-left">
                                    <div className="relative flex-1 text-left text-left text-left">
                                        <Input 
                                            value={newMessage} 
                                            onChange={(e) => setNewMessage(e.target.value)} 
                                            placeholder="พิมพ์ข้อความเพื่อตอบกลับลูกค้า..." 
                                            className="w-full bg-slate-50 border-slate-200 rounded-2xl px-6 h-12 text-sm focus-visible:ring-2 focus-visible:ring-primary/20 transition-all text-slate-900 placeholder:text-slate-400 shadow-inner border-none text-left text-left text-left" 
                                            disabled={isSending} 
                                        />
                                    </div>
                                    <Button 
                                        type="submit" 
                                        className="bg-primary text-white h-12 w-12 rounded-2xl hover:bg-primary/90 active:scale-95 transition-all shadow-lg shadow-primary/20 shrink-0 p-0 flex items-center justify-center border-none" 
                                        disabled={isSending || !newMessage.trim()}
                                    >
                                        {isSending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send size={20} className="ml-0.5" />}
                                    </Button>
                                </form>
                                <p className="text-center text-[9px] text-slate-400 mt-3 font-black uppercase tracking-widest opacity-50 text-center uppercase text-center text-center">Branch Admin Active • Protected Conversation</p>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
