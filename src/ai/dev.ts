'use server';

import { config } from 'dotenv';
config();

import '@/ai/flows/analyze-client-stress-level.ts';
import '@/ai/flows/generate-daily-task-list.ts';
import '@/ai/flows/health-advice-chatbot.ts';
import '@/ai/flows/analyze-document.ts';
import '@/ai/flows/summarize-invoices.ts';
import '@/ai/flows/match-invoices-to-users.ts';
import '@/ai/flows/social-chatbot-flow.ts';
import '@/ai/flows/analyze-slip-flow.ts';
