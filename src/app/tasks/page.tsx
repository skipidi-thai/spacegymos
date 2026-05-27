import { DailyTaskGenerator } from "@/components/tasks/daily-task-generator";

export default function TasksPage() {
    return (
        <div className="p-4 sm:p-8">
            <h2 className="text-3xl font-bold tracking-tight mb-4">AI Daily Task Planner</h2>
            <DailyTaskGenerator />
        </div>
    );
}
