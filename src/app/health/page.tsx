import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HealthChatbot } from '@/components/health/health-chatbot';
import { StressAnalyzer } from '@/components/health/stress-analyzer';

export default function HealthPage() {
  return (
    <div className="p-4 sm:p-8">
      <h2 className="text-3xl font-bold tracking-tight mb-4">Health Hub</h2>
      <Tabs defaultValue="chatbot" className="w-full">
        <TabsList className="grid w-full grid-cols-2 md:w-[400px]">
          <TabsTrigger value="chatbot">Health Chatbot</TabsTrigger>
          <TabsTrigger value="stress-analyzer">Stress Analyzer</TabsTrigger>
        </TabsList>
        <TabsContent value="chatbot">
          <HealthChatbot />
        </TabsContent>
        <TabsContent value="stress-analyzer">
          <StressAnalyzer />
        </TabsContent>
      </Tabs>
    </div>
  );
}
