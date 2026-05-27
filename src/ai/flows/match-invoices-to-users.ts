'use server';

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const InvoiceInfoSchema = z.object({
  id: z.string().describe("The unique identifier of the invoice."),
  termsNotes: z.string().describe("Notes associated with the invoice, which may contain a person's name."),
});

const UserInfoSchema = z.object({
  id: z.string().describe("The unique identifier for the user."),
  name: z.string().describe("The full name of the user."),
});

const MatchInvoicesInputSchema = z.object({
  invoices: z.array(InvoiceInfoSchema).describe("A list of unassigned invoices."),
  users: z.array(UserInfoSchema).describe("A list of all possible users to assign the invoices to."),
});
export type MatchInvoicesInput = z.infer<typeof MatchInvoicesInputSchema>;

const MatchedPairSchema = z.object({
    invoiceId: z.string().describe("The ID of the invoice."),
    matchedUserId: z.string().describe("The ID of the user that best matches the invoice notes."),
});

const MatchInvoicesOutputSchema = z.object({
  matches: z.array(MatchedPairSchema).describe("A list of invoice-to-user ID mappings."),
});
export type MatchInvoicesOutput = z.infer<typeof MatchInvoicesOutputSchema>;

export async function matchInvoicesToUsers(input: MatchInvoicesInput): Promise<MatchInvoicesOutput> {
    return matchInvoicesFlow(input);
}

const matchInvoicesPrompt = ai.definePrompt({
    name: 'matchInvoicesPrompt',
    input: { schema: MatchInvoicesInputSchema },
    output: { schema: MatchInvoicesOutputSchema },
    prompt: `You are an intelligent assistant that matches invoices to users based on notes.

    Analyze the 'termsNotes' of each invoice. These notes often contain a person's name, sometimes with a title like 'K.' (short for Khun, a Thai honorific).
    
    Your task is to find the best user from the provided user list that matches the name in the invoice notes. The name in the notes might be a nickname or a partial name.
    
    For each invoice in the input, find the corresponding user ID from the user list.
    
    Return a list of mappings with 'invoiceId' and the 'matchedUserId'. If no suitable user is found for an invoice, do not include it in the result.

    Invoices:
    {{{json invoices}}}

    Users:
    {{{json users}}}
    `,
});

const matchInvoicesFlow = ai.defineFlow(
    {
      name: 'matchInvoicesFlow',
      inputSchema: MatchInvoicesInputSchema,
      outputSchema: MatchInvoicesOutputSchema,
    },
    async (input) => {
        if (input.invoices.length === 0 || input.users.length === 0) {
            return { matches: [] };
        }
        const { output } = await matchInvoicesPrompt(input);
        return output!;
    }
);
