'use client';

import { useState, useTransition } from 'react';
import { analyzeClientStressLevel } from '@/ai/flows/analyze-client-stress-level';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Mic, LoaderCircle, Activity, Smile, FileText, AlertTriangle } from 'lucide-react';
import { sleep } from '@/lib/utils';

type AnalysisResult = {
  stressLevel: string;
  emotionalLevel: string;
  summary: string;
};

// A tiny, silent WAV file as a Base64-encoded data URI
const DUMMY_VOICE_DATA_URI = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAAABkYXRhAAAAAA==';


export function StressAnalyzer() {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleAnalysis = () => {
    setResult(null);
    setError(null);
    startTransition(async () => {
      try {
        await sleep(1500); // Simulate processing time
        const response = await analyzeClientStressLevel({
          voiceRecordingDataUri: DUMMY_VOICE_DATA_URI,
        });
        setResult(response);
      } catch (e) {
        console.error(e);
        setError('Failed to analyze voice. Please try again.');
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Voice-Analysis Engine</CardTitle>
        <CardDescription>
          Analyze a client's voice to estimate their stress and emotional levels. Click the button to simulate analysis.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center justify-center space-y-6 p-10">
        <Button onClick={handleAnalysis} disabled={isPending} size="lg" className="h-16 w-16 rounded-full">
          {isPending ? (
            <LoaderCircle className="h-8 w-8 animate-spin" />
          ) : (
            <Mic className="h-8 w-8" />
          )}
          <span className="sr-only">Analyze Voice</span>
        </Button>
        <p className="text-muted-foreground">
          {isPending ? 'Analyzing...' : 'Click to start analysis'}
        </p>

        {error && (
            <Card className="w-full bg-destructive/10 border-destructive/50">
              <CardHeader className="flex flex-row items-center gap-4 space-y-0">
                  <AlertTriangle className="h-6 w-6 text-destructive" />
                  <div>
                      <CardTitle className="text-destructive">Analysis Failed</CardTitle>
                      <CardDescription className="text-destructive/80">{error}</CardDescription>
                  </div>
              </CardHeader>
            </Card>
        )}

        {result && (
          <div className="w-full space-y-4 pt-6">
            <h3 className="text-center font-semibold text-lg">Analysis Results</h3>
            <div className="grid gap-4 md:grid-cols-2">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Stress Level</CardTitle>
                        <Activity className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold capitalize">{result.stressLevel}</div>
                    </CardContent>
                </Card>
                 <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Emotional Level</CardTitle>
                        <Smile className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold capitalize">{result.emotionalLevel}</div>
                    </CardContent>
                </Card>
            </div>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Summary</CardTitle>
                    <FileText className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                   <p className="text-sm text-muted-foreground">{result.summary}</p>
                </CardContent>
            </Card>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
