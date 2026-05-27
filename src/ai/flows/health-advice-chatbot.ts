'use server';

/**
 * @fileOverview An AI chatbot that provides health advice based on customer data.
 *
 * - healthAdviceChatbot - A function that handles the health advice process.
 * - HealthAdviceChatbotInput - The input type for the healthAdviceChatbot function.
 * - HealthAdviceChatbotOutput - The return type for the healthAdviceChatbot function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const HealthAdviceChatbotInputSchema = z.object({
  question: z.string().describe('The question asked by the customer.'),
  healthData: z.string().describe('The health data of the customer.'),
});
export type HealthAdviceChatbotInput = z.infer<typeof HealthAdviceChatbotInputSchema>;

const HealthAdviceChatbotOutputSchema = z.object({
  advice: z.string().describe('The personalized health advice provided by the chatbot.'),
});
export type HealthAdviceChatbotOutput = z.infer<typeof HealthAdviceChatbotOutputSchema>;

export async function healthAdviceChatbot(input: HealthAdviceChatbotInput): Promise<HealthAdviceChatbotOutput> {
  return healthAdviceChatbotFlow(input);
}

const prompt = ai.definePrompt({
  name: 'healthAdviceChatbotPrompt',
  input: {schema: HealthAdviceChatbotInputSchema},
  output: {schema: HealthAdviceChatbotOutputSchema},
  prompt: `You are an AI health consultant. A customer will ask you a question based on their health data. Provide personalized advice based on the customer's health data.\n\nCustomer Question: {{{question}}}\n\nCustomer Health Data: {{{healthData}}}`,
});

const healthAdviceChatbotFlow = ai.defineFlow(
  {
    name: 'healthAdviceChatbotFlow',
    inputSchema: HealthAdviceChatbotInputSchema,
    outputSchema: HealthAdviceChatbotOutputSchema,
  },
  async input => {
    const {output} = await prompt(input);
    return output!;
  }
);
