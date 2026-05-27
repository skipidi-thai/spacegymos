'use client';

import { useState, useTransition } from 'react';
import { generateDailyTaskList } from '@/ai/flows/generate-daily-task-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { LoaderCircle, ListChecks, CheckSquare, Sparkles } from 'lucide-react';
import { Checkbox } from '../ui/checkbox';
import { sleep } from '@/lib/utils';

export function DailyTaskGenerator() {
  const [reports, setReports] = useState(
    'Morning meeting completed. Followed up with 5 new leads. Client John Doe reported progress. Need to prepare for evening training session.'
  );
  const [schedule, setSchedule] = useState(
    '9 AM: Team Meeting\n11 AM: Client Onboarding - Jane S.\n2 PM: Follow-up Calls\n5 PM: Training Session - Mike J.'
  );
  const [taskList, setTaskList] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTaskList([]);

    startTransition(async () => {
      await sleep(1000); // Simulate processing
      const response = await generateDailyTaskList({
        reports: reports,
        calendarSchedule: schedule,
      });
      setTaskList(response.taskList.split('\n').filter(task => task.trim() !== '' && task.startsWith('- ')));
    });
  };

  return (
    <div className="grid md:grid-cols-2 gap-8">
      <Card>
        <CardHeader>
          <CardTitle>Input Your Data</CardTitle>
          <CardDescription>
            Provide your end-of-day report and tomorrow's schedule to generate a task list.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="reports">End-of-Day Report Summary</Label>
              <Textarea
                id="reports"
                value={reports}
                onChange={(e) => setReports(e.target.value)}
                placeholder="Enter summary of your reports..."
                className="min-h-[150px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="schedule">Today's Calendar Schedule</Label>
              <Textarea
                id="schedule"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                placeholder="Enter your calendar schedule for the day..."
                className="min-h-[150px]"
              />
            </div>
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? (
                <>
                  <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generate Task List
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader>
          <CardTitle>Generated To-Do List</CardTitle>
          <CardDescription>Your AI-powered task list for the day.</CardDescription>
        </CardHeader>
        <CardContent>
          {isPending && (
             <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-muted-foreground">
              <LoaderCircle className="h-8 w-8 animate-spin mb-4" />
              <p>AI is planning your day...</p>
            </div>
          )}
          {!isPending && taskList.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-muted-foreground">
              <ListChecks className="h-10 w-10 mb-4" />
              <p>Your generated tasks will appear here.</p>
            </div>
          )}
          {taskList.length > 0 && (
            <div className="space-y-4">
              {taskList.map((task, index) => (
                <div key={index} className="flex items-center space-x-3 bg-muted/50 p-3 rounded-lg">
                  <Checkbox id={`task-${index}`} />
                  <Label htmlFor={`task-${index}`} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                    {task.replace('-', '').trim()}
                  </Label>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
