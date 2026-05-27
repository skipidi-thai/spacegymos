'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
    Building,
    ChevronDown,
    Check,
    Loader2,
} from 'lucide-react';
import { useUser, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import type { Branch } from '@/lib/types';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import SmartCalendarPage from '../ghl-smart-calendar/page';

/**
 * Smart Calender All
 * ------------------
 * Same UI as the regular Smart Calendar, but with a branch switcher at the top
 * so the user can change between branches without leaving the page.
 * Default selection = the first branch (sorted by `order`).
 */
export default function SmartCalendarAllPage() {
    const firestore = useFirestore();
    const { user } = useUser();

    const branchesQuery = useMemoFirebase(
        () => (firestore && user)
            ? query(collection(firestore, 'branches'), orderBy('order', 'asc'))
            : null,
        [firestore, user]
    );
    const { data: branches, isLoading } = useCollection<Branch>(branchesQuery);

    const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);

    // Default selection: first branch (lowest `order`) once branches load
    useEffect(() => {
        if (!selectedBranchId && branches && branches.length > 0) {
            setSelectedBranchId(branches[0].id);
        }
    }, [branches, selectedBranchId]);

    const selectedBranch = useMemo(
        () => branches?.find(b => b.id === selectedBranchId) || null,
        [branches, selectedBranchId]
    );

    const currentIndex = useMemo(
        () => branches?.findIndex(b => b.id === selectedBranchId) ?? -1,
        [branches, selectedBranchId]
    );

    const goPrev = () => {
        if (!branches || branches.length === 0) return;
        const idx = currentIndex <= 0 ? branches.length - 1 : currentIndex - 1;
        setSelectedBranchId(branches[idx].id);
    };
    const goNext = () => {
        if (!branches || branches.length === 0) return;
        const idx = (currentIndex + 1) % branches.length;
        setSelectedBranchId(branches[idx].id);
    };

    return (
        <div className="flex flex-col h-[calc(100vh-64px)] overflow-hidden bg-slate-50">
            {/* Branch switcher bar */}
            <div className="shrink-0 bg-white border-b border-slate-200 px-6 py-2 flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3 flex-wrap">
                    <Building className="h-5 w-5 text-blue-600" />
                    <span className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em]">
                        Branch
                    </span>

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                className="h-9 gap-2 font-bold min-w-[240px] justify-between"
                                disabled={isLoading || !branches || branches.length === 0}
                            >
                                <span className="truncate text-left">
                                    {isLoading
                                        ? 'Loading branches...'
                                        : selectedBranch?.name || 'Select branch'}
                                </span>
                                <ChevronDown className="h-4 w-4 opacity-60 shrink-0" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-72 max-h-[60vh] overflow-y-auto">
                            <DropdownMenuLabel>Switch Branch</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {(branches || []).map(b => {
                                const isSelected = b.id === selectedBranchId;
                                return (
                                    <DropdownMenuItem
                                        key={b.id}
                                        onSelect={() => setSelectedBranchId(b.id)}
                                        className={cn(
                                            'cursor-pointer',
                                            isSelected && 'bg-blue-50 font-bold text-blue-700'
                                        )}
                                    >
                                        <span className="flex-1 truncate">{b.name}</span>
                                        {isSelected && <Check className="h-4 w-4 ml-2 text-blue-600" />}
                                    </DropdownMenuItem>
                                );
                            })}
                        </DropdownMenuContent>
                    </DropdownMenu>

                    {branches && branches.length > 1 && (
                        <div className="flex items-center gap-1">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={goPrev}
                                className="h-9 px-3 font-black text-[10px] uppercase tracking-widest"
                                disabled={isLoading || !branches || branches.length === 0}
                                title="Previous branch"
                            >
                                ← Prev
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={goNext}
                                className="h-9 px-3 font-black text-[10px] uppercase tracking-widest"
                                disabled={isLoading || !branches || branches.length === 0}
                                title="Next branch"
                            >
                                Next →
                            </Button>
                        </div>
                    )}

                    {branches && currentIndex >= 0 && (
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            {currentIndex + 1} / {branches.length}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                    {isLoading && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Loading...
                        </span>
                    )}
                </div>
            </div>

            {/* Embedded Smart Calendar for the selected branch */}
            <div className="flex-1 min-h-0 overflow-hidden">
                {!selectedBranchId ? (
                    <div className="flex items-center justify-center h-full">
                        <div className="flex items-center gap-3 text-slate-500">
                            <Loader2 className="h-5 w-5 animate-spin" />
                            <span className="text-sm font-bold">Loading branch...</span>
                        </div>
                    </div>
                ) : (
                    // Force a remount whenever branch changes so all internal state
                    // (drag refs, selections, dialogs, etc.) is reset cleanly.
                    <SmartCalendarPage
                        key={selectedBranchId}
                        branchIdOverride={selectedBranchId}
                        embedded
                    />
                )}
            </div>
        </div>
    );
}
