import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/google-genai';

const isDev = process.env.NODE_ENV === 'development';

// Use same model for both dev and production to ensure consistent behavior
export const ai = genkit({
  plugins: [googleAI()],
  model: 'googleai/gemini-2.5-flash',
});
