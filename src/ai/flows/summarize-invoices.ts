'use server';

/**
 * @fileOverview An AI flow to analyze and summarize sales from invoice data.
 *
 * - summarizeInvoices - A function that analyzes invoice data to summarize sales by names found in notes.
 * - SummarizeInvoicesInput - The input type for the summarizeInvoices function.
 * - SummarizeInvoicesOutput - The return type for the summarizeInvoices function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const InvoiceDetailSchema = z.object({
  termsNotes: z.string().describe("Notes or terms, often containing a customer's or salesperson's name."),
  total: z.number().describe('The total amount of the invoice.'),
});

const SummarizeInvoicesInputSchema = z.object({
  invoices: z.array(InvoiceDetailSchema).describe('A list of paid invoices to be analyzed.'),
});
export type SummarizeInvoicesInput = z.infer<typeof SummarizeInvoicesInputSchema>;

const SalesSummaryItemSchema = z.object({
    name: z.string().describe("The name of the person or entity identified from the 'termsNotes'."),
    totalAmount: z.number().describe("The total sales amount for this name."),
    invoiceCount: z.number().describe("The number of invoices associated with this name."),
});

const SummarizeInvoicesOutputSchema = z.object({
  summary: z.array(SalesSummaryItemSchema).describe('A summary of sales grouped by name.'),
});
export type SummarizeInvoicesOutput = z.infer<typeof SummarizeInvoicesOutputSchema>;

export async function summarizeInvoices(
  input: SummarizeInvoicesInput
): Promise<SummarizeInvoicesOutput> {
  return summarizeInvoicesFlow(input);
}

const summarizeInvoicesPrompt = ai.definePrompt({
  name: 'summarizeInvoicesPrompt',
  input: {schema: SummarizeInvoicesInputSchema},
  output: {schema: SummarizeInvoicesOutputSchema},
  prompt: `You are an expert accounting assistant. Your task is to analyze a list of paid invoices and summarize sales by the name of the person mentioned in the 'termsNotes'.

The 'termsNotes' field often contains transaction details like "CC BBL5267 K.Somchai" or "Paid via QR - Note: Alex". 'K.' is a title in Thai, similar to Mr./Ms.

Instructions:
1.  Go through each invoice provided in the input.
2.  From the 'termsNotes' of each invoice, extract the person's name (e.g., 'Somchai', 'Alex').
3.  Group the invoices by the identified names. If you find similar names, treat them as the same person.
4.  For each name, calculate the sum of all their invoice 'total' amounts.
5.  Also, count how many invoices are associated with each name.
6.  Return a final summary as a JSON object, containing a list of these grouped sales data. Each item in the list should have the person's 'name', their total sales 'totalAmount', and the 'invoiceCount'.
7.  If you cannot identify a name in a note, you can group it under "Unidentified". Do not include entries with zero amount or count.

Analyze the following invoices:
{{{json invoices}}}
`,
});

const summarizeInvoicesFlow = ai.defineFlow(
  {
    name: 'summarizeInvoicesFlow',
    inputSchema: SummarizeInvoicesInputSchema,
    outputSchema: SummarizeInvoicesOutputSchema,
  },
  async input => {
    if (input.invoices.length === 0) {
        return { summary: [] };
    }
    const {output} = await summarizeInvoicesPrompt(input);
    return output!;
  }
);
