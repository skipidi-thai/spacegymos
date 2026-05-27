import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Boxes } from "lucide-react";

export default function InventoryPage() {
    return (
        <div className="p-4 sm:p-8">
            <h2 className="text-3xl font-bold tracking-tight mb-4">Inventory & Logistics</h2>
             <Card className="flex flex-col items-center justify-center text-center min-h-[400px]">
                <CardHeader>
                    <div className="mx-auto bg-muted rounded-full p-4 w-fit">
                        <Boxes className="h-12 w-12 text-muted-foreground" />
                    </div>
                    <CardTitle className="mt-4">Inventory Module</CardTitle>
                    <CardDescription>This module is under construction.</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">
                        Product catalogs, stock control, and order management will be available here.
                    </p>
                </CardContent>
            </Card>
        </div>
    );
}
