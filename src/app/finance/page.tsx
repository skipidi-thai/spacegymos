import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Banknote } from "lucide-react";

export default function FinancePage() {
    return (
        <div className="p-4 sm:p-8">
            <h2 className="text-3xl font-bold tracking-tight mb-4">Finance & Payments</h2>
             <Card className="flex flex-col items-center justify-center text-center min-h-[400px]">
                <CardHeader>
                    <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                        <Banknote className="h-12 w-12 text-muted-foreground" />
                    </div>
                    <CardTitle className="mt-4">Finance Module</CardTitle>
                    <CardDescription>This module is under construction.</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">
                        Payment integrations and financial reporting will be available here.
                    </p>
                </CardContent>
            </Card>
        </div>
    );
}
