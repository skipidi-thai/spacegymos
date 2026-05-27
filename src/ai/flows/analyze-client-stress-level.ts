'use server';

/**
 * @fileOverview A flow to analyze a client's voice to estimate their stress and emotional levels.
 *
 * - analyzeClientStressLevel - A function that handles the voice analysis process.
 * - AnalyzeClientStressLevelInput - The input type for the analyzeClientStressLevel function.
 * - AnalyzeClientStressLevelOutput - The return type for the analyzeClientStressLevel function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const AnalyzeClientStressLevelInputSchema = z.object({
  voiceRecordingDataUri: z
    .string()
    .describe(
      "A voice recording of the client, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
});
export type AnalyzeClientStressLevelInput = z.infer<
  typeof AnalyzeClientStressLevelInputSchema
>;

const AnalyzeClientStressLevelOutputSchema = z.object({
  stressLevel: z
    .string()
    .describe('The estimated stress level of the client (e.g., low, medium, high).'),
  emotionalLevel: z
    .string()
    .describe('The estimated emotional level of the client (e.g., calm, anxious, excited).'),
  summary: z
    .string()
    .describe('A brief summary of the voice analysis, including key observations.'),
});
export type AnalyzeClientStressLevelOutput = z.infer<
  typeof AnalyzeClientStressLevelOutputSchema
>;

export async function analyzeClientStressLevel(
  input: AnalyzeClientStressLevelInput
): Promise<AnalyzeClientStressLevelOutput> {
  return analyzeClientStressLevelFlow(input);
}

const analyzeClientStressLevelPrompt = ai.definePrompt({
  name: 'analyzeClientStressLevelPrompt',
  input: {schema: AnalyzeClientStressLevelInputSchema},
  output: {schema: AnalyzeClientStressLevelOutputSchema},
  prompt: `You are an AI voice analysis expert. You will analyze the client's voice recording to estimate their stress and emotional levels.

Analyze the following voice recording:

{{media url=voiceRecordingDataUri}}

Based on the voice analysis, provide the following:
- stressLevel: The estimated stress level of the client (e.g., low, medium, high).
- emotionalLevel: The estimated emotional level of the client (e.g., calm, anxious, excited).
- summary: A brief summary of the voice analysis, including key observations.

Format your response as a JSON object.`,
});

const analyzeClientStressLevelFlow = ai.defineFlow(
  {
    name: 'analyzeClientStressLevelFlow',
    inputSchema: AnalyzeClientStressLevelInputSchema,
    outputSchema: AnalyzeClientStressLevelOutputSchema,
  },
  async input => {
    const {output} = await analyzeClientStressLevelPrompt(input);
    return output!;
  }
);
