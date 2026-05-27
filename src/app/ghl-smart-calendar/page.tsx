'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
    Calendar as CalendarIcon, 
    ChevronLeft, 
    ChevronRight, 
    Clock, 
    Settings, 
    Loader2, 
    Search,
    ChevronDown,
    LayoutGrid,
    Check,
    PanelRightClose,
    PanelRightOpen,
    ArrowLeft,
    Building,
    Save,
    RefreshCw,
    X,
    Target,
    Download,
    Plus,
    PlusCircle,
    Edit3,
    FileJson,
    Zap,
    Trash2,
    UserCheck,
    User as UserIcon,
    Maximize2,
    MoveVertical,
    GripVertical,
    Move,
    History,
    CalendarPlus,
    CalendarX
} from 'lucide-react';
import { 
    format, 
    startOfWeek, 
    addDays, 
    isSameDay, 
    isToday, 
    addMonths, 
    getHours,
    getMinutes,
    startOfDay,
    endOfDay,
    differenceInMinutes,
    startOfMonth,
    endOfMonth,
    addMinutes
} from 'date-fns';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy, writeBatch, setDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Branch, GHLCalendar, GHLAppointment, GHLUser, GHLContact, GhlOpportunity, Role, UserProfile, CustomerProgress } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { 
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import { AppointmentDetailDialog } from '@/components/calendar/appointment-detail-dialog';
import { ManageAppointmentDialog } from '@/components/shared/manage-appointment-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

// --- Constants ---
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 93;
const MIN_APPT_DURATION = 15; // in minutes

const CALENDAR_STYLES: Record<string, { bg: string, text: string, border: string }> = {
    'Regular Training': { bg: 'bg-blue-800', text: 'text-white', border: 'border-blue-900' },
    'T-T': { bg: 'bg-yellow-400', text: 'text-black', border: 'border-yellow-500' },
    'Spacegym': { bg: 'bg-sky-400', text: 'text-white', border: 'border-sky-500' },
    'Default': { bg: 'bg-slate-600', text: 'text-white', border: 'border-slate-700' }
};

interface SmartCalendarPageProps {
    /**
     * Optional override for branchId. When provided (e.g. from /ghl-smart-calendar-all),
     * this takes precedence over the `?branchId=` query param.
     */
    branchIdOverride?: string | null;
    /**
     * When true, the component is being rendered inside another shell (e.g. Smart Calender All)
     * so we hide redundant elements / adjust height as needed.
     */
    embedded?: boolean;
}

export default function SmartCalendarPage({ branchIdOverride, embedded }: SmartCalendarPageProps = {}) {
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const branchId = branchIdOverride ?? searchParams.get('branchId');
    const firestore = useFirestore();
    const { user } = useUser();

    const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('week');
    const [currentDate, setCurrentDate] = useState(new Date());
    const [currentTime, setCurrentTime] = useState(new Date());
    const [isSidebarVisible, setIsSidebarVisible] = useState(true);

    // --- Refs for managing complex interactions without re-renders ---
    const scrollAreaViewportRef = useRef<HTMLDivElement>(null);
    const dropTargetRef = useRef<Date | null>(null);
    const resizeStartRef = useRef<{ startY: number, initialHeight: number, originalAppt: any } | null>(null);
    const hasInitialSelection = useRef(false);
    const interactionStartPos = useRef<{ x: number, y: number } | null>(null);
    const hasMovedSinceDown = useRef(false);
    const potentialMovingApptRef = useRef<GHLAppointment | null>(null);

    // --- Component State ---
    const [selectedCalendars, setSelectedCalendars] = useState<string[]>([]);
    const [selectedApptId, setSelectedApptId] = useState<string | null>(null);

    // --- Interaction States --- 
    const [isDragging, setIsDragging] = useState(false);      // For creating new appointments
    const [selectionStart, setSelectionStart] = useState<Date | null>(null);
    const [selectionEnd, setSelectionEnd] = useState<Date | null>(null);
    const [dragDayIndex, setDragDayIndex] = useState<number | null>(null);
    
    const [isMoving, setIsMoving] = useState(false);          // For moving existing appointments
    const [movingAppt, setMovingAppt] = useState<GHLAppointment | null>(null);

    const [isResizing, setIsResizing] = useState(false);      // For resizing existing appointments
    const [resizingApptId, setResizingApptId] = useState<string | null>(null);
    const [resizeData, setResizeData] = useState<{ height: number, endTime: Date } | null>(null);

    // --- Data & Async States ---
    const [isProcessing, setIsProcessing] = useState(false);      // Locks during API calls
    const [isAwaitingFirestore, setIsAwaitingFirestore] = useState(false); // Locks between API call and Firestore sync

    // --- Dialog States ---
    const [isManageAppDialogOpen, setIsManageAppDialogOpen] = useState(false);
    const [manageAppToEdit, setManageAppToEdit] = useState<any | null>(null);
    const [manageAppInitialDate, setManageAppInitialDate] = useState<Date | undefined>(undefined);
    const [manageAppInitialEndDate, setManageAppInitialEndDate] = useState<Date | undefined>(undefined);
    
    const [isDayMoreOpen, setIsDayMoreOpen] = useState(false);
    const [dayMoreDate, setDayMoreDate] = useState<Date | null>(null);
    const [dayMoreAppts, setDayMoreAppts] = useState<any[]>([]);

    // --- Firebase Data Hooks ---
    const branchQuery = useMemoFirebase(() => (firestore && branchId) ? doc(firestore, 'branches', branchId) : null, [firestore, branchId]);
    const { data: branch } = useDoc<Branch>(branchQuery);

    const calendarsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_calendars'), orderBy('name', 'asc'));
    }, [firestore, branchId]);
    const { data: rawCalendars, isLoading: isLoadingCalendars } = useCollection<GHLCalendar>(calendarsQuery);

    const appointmentsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return collection(firestore, 'branches', branchId, 'ghl_appointments');
    }, [firestore, branchId]);
    const { data: appointments } = useCollection<GHLAppointment>(appointmentsQuery);
    
    useEffect(() => { if (isAwaitingFirestore) setIsAwaitingFirestore(false); }, [appointments]);

    const ghlUsersQuery = useMemoFirebase(() => (firestore && branchId) ? query(collection(firestore, 'branches', branchId, 'ghl_users')) : null, [firestore, branchId]);
    const { data: ghlUsers } = useCollection<GHLUser>(ghlUsersQuery);

    const contactsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return collection(firestore, 'branches', branchId, 'ghl_contacts');
    }, [firestore, branchId]);
    const { data: ghlContacts } = useCollection<GHLContact>(contactsQuery);

    const opportunitiesQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return collection(firestore, 'branches', branchId, 'ghl_opportunities');
    }, [firestore, branchId]);
    const { data: opportunities } = useCollection<GhlOpportunity>(opportunitiesQuery);

    // --- Derived Data & Memos ---
    
    // Sort calendars numerically based on the leading number in their name if present
    const calendars = useMemo(() => {
        if (!rawCalendars) return [];
        return [...rawCalendars].sort((a, b) => {
            const numA = parseInt(a.name.match(/^\d+/)?.[0] || '999');
            const numB = parseInt(b.name.match(/^\d+/)?.[0] || '999');
            if (numA !== numB) return numA - numB;
            return a.name.localeCompare(b.name);
        });
    }, [rawCalendars]);

    const ghlUsersMap = useMemo(() => ghlUsers ? new Map(ghlUsers.map(u => [u.id, u.name])) : new Map(), [ghlUsers]);
    const selectedAppt = useMemo(() => appointments?.find(a => a.id === selectedApptId) || null, [selectedApptId, appointments]);
    const days = useMemo(() => viewMode === 'day' ? [currentDate] : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(currentDate, { weekStartsOn: 1 }), i)), [currentDate, viewMode]);
    const isFullyLocked = isProcessing || isAwaitingFirestore;
    const isInteracting = isMoving || isDragging || isResizing;

    const contactToOppMap = useMemo(() => {
        const map = new Map<string, string>();
        if (opportunities) {
            opportunities.forEach(opp => {
                const cId = opp.contact?.id || (opp as any).contactId;
                if (cId) map.set(cId, opp.id);
            });
        }
        return map;
    }, [opportunities]);

    const getContactName = useCallback((app: any) => app?.title || 'Unknown Contact', []);
    const getCalendarStyle = useCallback((calendarId: string) => {
        const cal = calendars.find(c => c.id === calendarId);
        if (!cal?.name) return CALENDAR_STYLES.Default;
        
        // Strip out the leading numbers for styling lookup
        const cleanName = cal.name.replace(/^\d+\.?\s*/, '').trim();
        
        if (CALENDAR_STYLES[cleanName]) {
            return CALENDAR_STYLES[cleanName];
        }
        
        // Try to match based on partial string if exact match fails
        if (cleanName.includes('Regular Training')) return CALENDAR_STYLES['Regular Training'];
        if (cleanName.includes('Spacegym') || cleanName.includes('SPACEGYM')) return CALENDAR_STYLES['Spacegym'];
        if (cleanName.includes('T-T') || cleanName.includes('T T')) return CALENDAR_STYLES['T-T'];

        return CALENDAR_STYLES.Default;
    }, [calendars]);
    const formatTimeHelper = (date: Date | string) => format(new Date(date), 'HH:mm');
    
    // --- UI Action Handlers ---
    const handleOpenManageApp = useCallback((appt?: any, defaultStart?: Date, defaultEnd?: Date) => { 
        setManageAppToEdit(appt || null); 
        setManageAppInitialDate(defaultStart); 
        setManageAppInitialEndDate(defaultEnd); 
        setIsManageAppDialogOpen(true); 
    }, []);

    // --- Global Event Handlers ---
    const handleGlobalMouseMove = useCallback((e: MouseEvent) => {
        if (interactionStartPos.current) {
            const dist = Math.sqrt(Math.pow(e.clientX - interactionStartPos.current.x, 2) + Math.pow(e.clientY - interactionStartPos.current.y, 2));
            if (dist > 5) { // Threshold for starting move
                hasMovedSinceDown.current = true;
                
                // START MOVE ONLY AFTER THRESHOLD CROSSED
                if (potentialMovingApptRef.current && !isMoving) {
                    setMovingAppt(potentialMovingApptRef.current);
                    setIsMoving(true);
                }
            }
        }

        if (!isResizing || !resizeStartRef.current) return;

        const { startY, initialHeight, originalAppt } = resizeStartRef.current;
        const deltaY = e.clientY - startY;
        let newHeight = initialHeight + deltaY;

        const minHeight = (MIN_APPT_DURATION / 60) * HOUR_HEIGHT;
        if (newHeight < minHeight) newHeight = minHeight;
        
        const totalMinutes = (newHeight / HOUR_HEIGHT) * 60;
        const snappedMinutes = Math.max(MIN_APPT_DURATION, Math.round(totalMinutes / 15) * 15);
        const snappedHeight = (snappedMinutes / 60) * HOUR_HEIGHT;
        const newEndTime = addMinutes(new Date(originalAppt.startTime), snappedMinutes);

        setResizeData({ height: snappedHeight, endTime: newEndTime });
    }, [isMoving, isResizing]);

    const handleGlobalMouseUp = useCallback(async () => {
        const wasMoving = isMoving;
        const wasDragging = isDragging;
        const wasResizing = isResizing;
        const moved = hasMovedSinceDown.current;

        const appointmentToMove = movingAppt;
        const resizedAppt = resizeStartRef.current?.originalAppt;
        const finalResizeData = resizeData;
        const dropTarget = dropTargetRef.current;
        const startOfSelection = selectionStart;
        const endOfSelection = selectionEnd;

        // --- [1] SYNCHRONOUSLY RESET ALL UI STATES --- 
        setIsDragging(false); setSelectionStart(null); setSelectionEnd(null); setDragDayIndex(null);
        setIsMoving(false); setMovingAppt(null);
        setIsResizing(false); setResizingApptId(null); setResizeData(null);
        dropTargetRef.current = null;
        resizeStartRef.current = null;
        interactionStartPos.current = null;
        hasMovedSinceDown.current = false;
        potentialMovingApptRef.current = null;

        // --- [2] DECIDE ASYNC ACTION BASED ON PREVIOUS STATE ---
        const headers = {
            'Content-Type': 'application/json',
            'x-ghl-api-key': branch?.calendarsApiKey || '',
            'x-ghl-location-id': branch?.calendarsLocationId || ''
        };
        if (!headers['x-ghl-api-key'] || !headers['x-ghl-location-id']) return;

        // ACTION 1: SUCCESSFUL APPOINTMENT RESIZE
        if (wasResizing && resizedAppt && finalResizeData && moved) {
            const finalDuration = differenceInMinutes(finalResizeData.endTime, new Date(resizedAppt.startTime));
            if (finalDuration < MIN_APPT_DURATION) return;
            
            // Instead of immediate direct move, open the dialog with the new end time
            handleOpenManageApp({
                ...resizedAppt,
                endTime: finalResizeData.endTime.toISOString()
            });
        }
        // ACTION 2: SUCCESSFUL APPOINTMENT MOVE
        else if (wasMoving && appointmentToMove && dropTarget && moved) {
            const durationMinutes = differenceInMinutes(new Date(appointmentToMove.endTime), new Date(appointmentToMove.startTime));
            const newEnd = addMinutes(dropTarget, durationMinutes);

            // OPEN DIALOG ON MOVE - This provides immediate feedback and confirms the time in the form
            handleOpenManageApp({
                ...appointmentToMove,
                startTime: dropTarget.toISOString(),
                endTime: newEnd.toISOString()
            });
        }
        // ACTION 3: DRAG-TO-CREATE NEW APPOINTMENT (OR SINGLE CLICK ON SLOT)
        else if (wasDragging && startOfSelection && endOfSelection) {
            if (!moved) {
                // SINGLE CLICK ON SLOT -> Use 30 min default
                handleOpenManageApp(null, startOfSelection, addMinutes(startOfSelection, 30));
            } else {
                // DRAG SELECTION ON SLOT
                const s = new Date(Math.min(startOfSelection.getTime(), endOfSelection.getTime()));
                const e = new Date(Math.max(startOfSelection.getTime(), endOfSelection.getTime()));
                const finalEnd = s.getTime() === e.getTime() ? addMinutes(e, 30) : addMinutes(e, 30);
                handleOpenManageApp(null, s, finalEnd);
            }
        }
    }, [isMoving, isDragging, isResizing, movingAppt, resizeData, selectionStart, selectionEnd, branch, handleOpenManageApp]);

    useEffect(() => {
        window.addEventListener('mousemove', handleGlobalMouseMove);
        window.addEventListener('mouseup', handleGlobalMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleGlobalMouseMove);
            window.removeEventListener('mouseup', handleGlobalMouseUp);
        };
    }, [handleGlobalMouseMove, handleGlobalMouseUp]);

    useEffect(() => { document.body.style.cursor = isResizing ? 'row-resize' : 'default'; }, [isResizing]);
    useEffect(() => { const timer = setInterval(() => setCurrentTime(new Date()), 60000); return () => clearInterval(timer); }, []);
    useEffect(() => { 
        if (calendars && calendars.length > 0 && !hasInitialSelection.current) { 
            // Select all by default initially
            setSelectedCalendars(calendars.map(c => c.id)); 
            hasInitialSelection.current = true; 
        } 
    }, [calendars]);

    // When branchId changes (e.g. switching branch in Smart Calender All wrapper),
    // reset the calendar selection so it re-initializes for the new branch.
    useEffect(() => {
        hasInitialSelection.current = false;
        setSelectedCalendars([]);
        setSelectedApptId(null);
    }, [branchId]);
    
    useEffect(() => {
        if (viewMode === 'month') return;
        const timer = setTimeout(() => {
            if (scrollAreaViewportRef.current) {
                const now = new Date();
                const top = (now.getHours() * HOUR_HEIGHT) + (now.getMinutes() / 60 * HOUR_HEIGHT);
                scrollAreaViewportRef.current.scrollTop = Math.max(0, top - 150);
            }
        }, 100);
        return () => clearTimeout(timer);
    }, [viewMode]);
    
    const navigate = (direction: 'prev' | 'next' | 'today') => {
        if (direction === 'today') setCurrentDate(new Date());
        else if (viewMode === 'month') setCurrentDate(prev => addMonths(prev, direction === 'next' ? 1 : -1));
        else setCurrentDate(prev => addDays(prev, direction === 'next' ? (viewMode === 'day' ? 1:7) : (viewMode === 'day' ? -1: -7)));
    };

    // Modified toggle logic to properly append to end of array and maintain user selection order
    const toggleCalendar = (id: string) => {
        setSelectedCalendars(prev => {
            if (prev.includes(id)) {
                return prev.filter(calId => calId !== id);
            } else {
                return [...prev, id]; // Append to the end, respecting click order
            }
        });
    };
    
    const handleSlotMouseDown = (e: React.MouseEvent, date: Date, dayIndex: number) => { 
        if (isFullyLocked || isInteracting) return; 
        interactionStartPos.current = { x: e.clientX, y: e.clientY };
        hasMovedSinceDown.current = false;
        setIsDragging(true); 
        setSelectionStart(date); 
        setSelectionEnd(date); 
        setDragDayIndex(dayIndex); 
    };
    const handleSlotMouseEnter = (date: Date, dayIndex: number) => { 
        if (isDragging && dayIndex === dragDayIndex) setSelectionEnd(date); 
        if (isMoving) dropTargetRef.current = date;
    };
    const handleSlotMouseUp = (targetDate: Date) => { if (isMoving) dropTargetRef.current = targetDate; };
    const handleApptMouseDown = (e: React.MouseEvent, appt: GHLAppointment) => { 
        if (isFullyLocked || isInteracting) return; 
        e.stopPropagation(); 
        interactionStartPos.current = { x: e.clientX, y: e.clientY };
        hasMovedSinceDown.current = false;
        potentialMovingApptRef.current = appt;
    };
    const handleResizeMouseDown = (e: React.MouseEvent, appt: any, initialHeight: number) => { 
        if (isFullyLocked || isInteracting) return; 
        e.stopPropagation(); 
        interactionStartPos.current = { x: e.clientX, y: e.clientY };
        hasMovedSinceDown.current = false;
        setIsResizing(true); 
        setResizingApptId(appt.id); 
        resizeStartRef.current = { startY: e.clientY, initialHeight, originalAppt: appt }; 
    };
    
    // Modification: Group events into overlapping clusters to eliminate global empty spaces.
    const getLayoutForEvents = useCallback((dayAppts: GHLAppointment[]) => {
        if (!dayAppts || dayAppts.length === 0) return [];

        const events = dayAppts.map(e => ({
            ...e,
            start: new Date(e.startTime),
            end: new Date(e.endTime),
            layout: { col: 0, totalCols: 1, subCol: 0, subTotal: 1 }
        }));

        // 1. Sort primarily by start time to form time-based clusters
        events.sort((a, b) => a.start.getTime() - b.start.getTime());

        // 2. Form clusters of overlapping events
        const clusters: typeof events[] = [];
        let currentCluster: typeof events = [];
        let clusterEnd = 0;

        events.forEach(event => {
            if (currentCluster.length === 0) {
                currentCluster.push(event);
                clusterEnd = event.end.getTime();
            } else {
                // Check if overlaps with the current cluster
                if (event.start.getTime() < clusterEnd) {
                    currentCluster.push(event);
                    clusterEnd = Math.max(clusterEnd, event.end.getTime());
                } else {
                    clusters.push(currentCluster);
                    currentCluster = [event];
                    clusterEnd = event.end.getTime();
                }
            }
        });
        if (currentCluster.length > 0) {
            clusters.push(currentCluster);
        }

        // 3. Process each cluster independently to avoid global empty columns
        clusters.forEach(cluster => {
            // Find unique calendars in this specific cluster
            const activeCalsInCluster = Array.from(new Set(cluster.map(e => e.calendarId)));
            
            // Sort them based on the user's selected calendar order
            activeCalsInCluster.sort((a, b) => {
                const idxA = selectedCalendars.indexOf(a);
                const idxB = selectedCalendars.indexOf(b);
                return (idxA !== -1 ? idxA : 999) - (idxB !== -1 ? idxB : 999);
            });

            const totalCols = activeCalsInCluster.length || 1;

            // Assign layout for each calendar's events within the cluster
            activeCalsInCluster.forEach((calId, colIndex) => {
                const calEvents = cluster.filter(e => e.calendarId === calId);
                
                // Pack events within the same calendar (sub-columns if they overlap)
                const columns: typeof events[] = [];
                calEvents.forEach(event => {
                    let placed = false;
                    for (let i = 0; i < columns.length; i++) {
                        // Can place in this sub-column if the last event ended before this one starts
                        if (columns[i][columns[i].length - 1].end.getTime() <= event.start.getTime()) {
                            columns[i].push(event);
                            event.layout.subCol = i;
                            placed = true;
                            break;
                        }
                    }
                    if (!placed) {
                        event.layout.subCol = columns.length;
                        columns.push([event]);
                    }
                });

                const subTotal = columns.length;

                calEvents.forEach(event => {
                    event.layout.col = colIndex;
                    event.layout.totalCols = totalCols;
                    event.layout.subTotal = subTotal;
                });
            });
        });

        return events;
    }, [selectedCalendars]);

    // --- Activity Log section removed ---


    const renderTimeGrid = () => (
        <div className="relative flex-1 bg-white text-left" style={{ height: HOURS.length * HOUR_HEIGHT }}>
            {HOURS.map(h => <div key={h} className="absolute w-full border-b border-slate-300 flex items-start pl-2" style={{ top: h * HOUR_HEIGHT, height: HOUR_HEIGHT }}><span className="text-[10px] font-black text-black uppercase -mt-2.5 bg-white px-1">{h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`}</span></div>)}
            <div className={cn("absolute inset-0 flex ml-12 flex-row", (isFullyLocked || isInteracting) && "cursor-not-allowed")} >
                {days.map((day, dIdx) => {
                    const dayAppts = appointments?.filter(app => app.startTime && selectedCalendars.includes(app.calendarId) && isSameDay(new Date(app.startTime), day)) || [];
                    const layoutCalculatedAppts = getLayoutForEvents(dayAppts);
                    return (
                        <div key={dIdx} className="flex-1 relative border-r border-slate-300/50 last:border-none">
                            {HOURS.flatMap(h => [0, 30].map(m => {
                                const start = new Date(day); start.setHours(h, m, 0, 0);
                                const normalizedSelection = selectionStart && selectionEnd ? {
                                    start: new Date(Math.min(selectionStart.getTime(), selectionEnd.getTime())),
                                    end: new Date(Math.max(selectionStart.getTime(), selectionEnd.getTime()))
                                } : null;
                                const isSelected = isDragging && normalizedSelection && dIdx === dragDayIndex && start >= normalizedSelection.start && start <= normalizedSelection.end;
                                
                                return <div key={`slot-${h}-${m}`} className={cn("absolute left-0 right-0 border-b border-slate-300/50 group transition-colors", isSelected && "bg-primary/20 border-primary/30", !(isFullyLocked || isInteracting) && "hover:bg-primary/5 cursor-crosshair")} style={{ top: (h * HOUR_HEIGHT) + (m / 60 * HOUR_HEIGHT), height: HOUR_HEIGHT / 2 }} onMouseDown={(e) => handleSlotMouseDown(e, start, dIdx)} onMouseEnter={() => handleSlotMouseEnter(start, dIdx)} onMouseUp={() => handleSlotMouseUp(start)}><div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center h-full">{isMoving ? <ArrowLeft className="text-primary/60 rotate-90" size={14} /> : <Plus size={14} className="text-primary/40" />}</div></div>;
                            }))}
                            {layoutCalculatedAppts.map((app) => {
                                const style = getCalendarStyle(app.calendarId);
                                const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();

                                // New logic based on status
                                const isSolid = ['confirmed', 'showed'].includes(s);
                                const isCancelled = ['cancelled', 'noshow'].includes(s);
                                const isBorderOnly = !isSolid && !isCancelled;

                                const { start, end, layout } = app;
                                const { col, totalCols, subCol, subTotal } = layout;
                                const isResizingThis = isResizing && resizingApptId === app.id;
                                const initialHeight = Math.max((MIN_APPT_DURATION / 60) * HOUR_HEIGHT, (differenceInMinutes(end, start) / 60) * HOUR_HEIGHT);
                                const height = isResizingThis && resizeData ? resizeData.height : initialHeight;
                                const top = (getHours(start) * HOUR_HEIGHT) + (getMinutes(start) / 60 * HOUR_HEIGHT);
                                
                                // Calculate position without global empty spaces
                                const baseWidth = 97 / totalCols;
                                const widthPercentage = baseWidth / subTotal;
                                const leftOffset = 1.5 + (col * baseWidth) + (subCol * widthPercentage);
                                
                                return (
                                    <Tooltip key={app.id}>
                                        <TooltipTrigger asChild>
                                            <div 
                                                onMouseDown={(e) => handleApptMouseDown(e, app)} 
                                                onDoubleClick={(e) => { 
                                                    e.stopPropagation(); 
                                                    if (!isFullyLocked) {
                                                        setSelectedApptId(app.id); 
                                                    }
                                                }} 
                                                className={cn(
                                                    "absolute rounded-xl p-2 shadow-sm transition-all overflow-hidden group",
                                                    // Interaction styles
                                                    !(isFullyLocked || isInteracting) && "hover:scale-[1.02] hover:shadow-lg hover:z-20 cursor-pointer",
                                                    movingAppt?.id === app.id && "opacity-30 scale-95 border-dashed z-50 pointer-events-none",
                                                    isResizingThis && "z-30 border-dashed opacity-75",
                                                    isInteracting && "pointer-events-none",
                                                    // Status-based styles
                                                    {
                                                        [`${style.border} ${style.bg} ${style.text} opacity-40 grayscale-[0.5]`]: isCancelled,
                                                        [`${style.border} ${style.bg} ${style.text}`]: isSolid,
                                                        [`bg-white border-[3px] ${style.border} text-slate-800`]: isBorderOnly,
                                                    }
                                                )}
                                                style={{ top, height, left: `${leftOffset}%`, width: `${widthPercentage - 0.5}%`, zIndex: 10 + subCol }}
                                            >
                                                <div className={cn("flex flex-col h-full text-left select-none", isCancelled && "line-through decoration-current/70 decoration-2")}>
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className={cn("text-[10px] font-black truncate leading-none", isBorderOnly ? "text-slate-500" : "text-white/80")}>
                                                            {formatTimeHelper(app.startTime)} - {isResizingThis && resizeData ? formatTimeHelper(resizeData.endTime) : formatTimeHelper(app.endTime)}
                                                        </span>
                                                        {isCancelled && <X size={10} className="shrink-0" />}
                                                    </div>
                                                    <span className="text-[11px] font-black leading-tight truncate uppercase group-hover:whitespace-normal">
                                                        {getContactName(app)}
                                                    </span>
                                                </div>
                                                <div onMouseDown={(e) => handleResizeMouseDown(e, app, initialHeight)} className="absolute bottom-0 left-0 right-0 h-4 cursor-row-resize opacity-0 group-hover:opacity-100 flex flex-col items-center justify-end p-1 transition-opacity"><MoveVertical size={14} className={cn(isBorderOnly ? "text-slate-300" : "text-white/50")} /></div>
                                                {isResizingThis && resizeData && <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-[10px] font-bold px-2 py-1 rounded-md shadow-lg z-50 whitespace-nowrap">{formatTimeHelper(resizeData.endTime)}</div>}
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent className="bg-slate-950 text-white border-slate-800 p-3 rounded-xl shadow-2xl z-50"><p className="text-xs font-bold">{getContactName(app)}</p><p className="text-xs text-white/50">ดับเบิลคลิกเพื่อดู, ลากเพื่อย้าย</p></TooltipContent>
                                    </Tooltip>
                                );
                            })}
                        </div>
                    );
                })}
            </div>
            <div className="absolute left-12 right-0 border-t-2 border-rose-500 z-40 pointer-events-none flex items-center" style={{ top: (getHours(currentTime) * HOUR_HEIGHT) + (getMinutes(currentTime) / 60 * HOUR_HEIGHT) }}><div className="w-2.5 h-2.5 rounded-full bg-rose-500 -ml-1.5 shadow-md" /></div>
        </div>
    );

    const renderMonthGrid = () => {
        const monthStart = startOfMonth(currentDate);
        const monthEnd = endOfMonth(currentDate);
        const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
        const gridEnd = addDays(startOfWeek(monthEnd, { weekStartsOn: 1 }), 6);

        const calendarDays = [];
        let day = gridStart;
        while (day <= gridEnd) {
            calendarDays.push(day);
            day = addDays(day, 1);
        }

        return (
            <div className="grid grid-cols-7 gap-px bg-slate-200 border-b border-slate-200 text-left">
                {calendarDays.map((day, idx) => {
                    const isCurrentMonth = day.getMonth() === currentDate.getMonth();
                    const dayAppts = appointments?.filter(app => {
                        if (!app.startTime || !selectedCalendars.includes(app.calendarId)) return false;
                        return isSameDay(new Date(app.startTime), day);
                    }).sort((a,b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()) || [];

                    return (
                        <div key={idx} onClick={() => { if(!isCurrentMonth) setCurrentDate(day); }} className={cn("min-h-[140px] bg-white p-2 flex flex-col gap-1 transition-all hover:bg-slate-50 cursor-pointer text-left", !isCurrentMonth && "bg-slate-50/50 text-slate-400", isToday(day) && "bg-blue-50/30")}>
                            <span className={cn("text-xs font-black w-6 h-6 flex items-center justify-center rounded-lg", isToday(day) ? "bg-blue-600 text-white shadow-sm" : "text-slate-500", !isCurrentMonth && "opacity-50")}>{format(day, 'd')}</span>
                            <div className="flex flex-col gap-1 overflow-hidden">
                                {dayAppts.slice(0, 4).map(app => {
                                    const style = getCalendarStyle(app.calendarId);
                                    const s = (app.appointmentStatus || app.status || '').toLowerCase().trim();
                                    
                                    const isSolid = ['confirmed', 'showed'].includes(s);
                                    const isCancelled = ['cancelled', 'noshow'].includes(s);
                                    
                                    const colorClass = isSolid 
                                        ? `${style.bg} ${style.border} ${style.text}`
                                        : isCancelled
                                            ? `${style.bg} ${style.border} ${style.text} opacity-40 grayscale line-through`
                                            : `bg-white border-[2px] ${style.border} text-slate-800`;

                                    return (
                                        <Tooltip key={app.id}>
                                            <TooltipTrigger asChild>
                                                <div 
                                                    onDoubleClick={(e) => { e.stopPropagation(); setSelectedApptId(app.id); }} 
                                                    className={cn("px-1.5 py-0.5 rounded text-[9px] font-black uppercase truncate border transition-all cursor-pointer", colorClass)}
                                                >
                                                    {formatTimeHelper(app.startTime)} {getContactName(app)}
                                                </div>
                                            </TooltipTrigger>
                                            <TooltipContent className="bg-slate-950 text-white border-slate-800 p-4 rounded-2xl shadow-2xl z-50">
                                                <div className="flex flex-col gap-3 min-w-[220px]">
                                                    <div className="flex flex-col">
                                                        <span className="font-bold text-sm leading-none mb-1">{getContactName(app)}</span>
                                                        <span className="text-[10px] font-black text-white/50 uppercase tracking-widest">{formatTimeHelper(app.startTime)} - {formatTimeHelper(app.endTime)}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-white/40 pt-2 mt-2 border-t border-white/5">
                                                        <CalendarIcon size={12} strokeWidth={2.5} />
                                                        <span className="text-[9px] font-black uppercase tracking-[0.15em]">Appointment</span>
                                                    </div>
                                                </div>
                                            </TooltipContent>
                                        </Tooltip>
                                    );
                                })}
                                {dayAppts.length > 4 && <div className="text-[9px] font-black text-slate-400 pl-1 hover:text-blue-600 transition-colors" onClick={(e) => { e.stopPropagation(); setDayMoreDate(day); setDayMoreAppts(dayAppts); setIsDayMoreOpen(true); }}>+ {dayAppts.length - 4} more</div>}
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <TooltipProvider delayDuration={200}>
            <div className="flex h-[calc(100vh-64px)] overflow-hidden bg-slate-50 font-body text-slate-900 text-left">
                <div className="flex-1 flex flex-col min-w-0">
                    <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-4">
                            <div className="flex bg-slate-100 p-1 rounded-xl shadow-inner">
                               <Button variant="ghost" size="icon" onClick={() => navigate('prev')} className="h-8 w-8"><ChevronLeft size={18} /></Button>
                               <Button variant="ghost" size="sm" onClick={() => navigate('today')} className="px-4 h-8 text-[10px] font-black uppercase">Today</Button>
                               <Button variant="ghost" size="icon" onClick={() => navigate('next')} className="h-8 w-8"><ChevronRight size={18} /></Button>
                            </div>
                            <div className="flex flex-col">
                                <h2 className="text-xl font-black text-slate-800 tracking-tight uppercase leading-none">{format(currentDate, 'MMMM yyyy')}</h2>
                                {branch?.name && <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mt-1">BRANCH: {branch.name}</p>}
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="flex p-1 bg-slate-100 rounded-xl shadow-inner">
                                {(['day', 'week', 'month'] as const).map(mode => <button key={mode} onClick={() => setViewMode(mode)} className={cn("px-6 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all tracking-widest", viewMode === mode ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600")}>{mode}</button>)}
                            </div>
                            <Button variant="outline" size="icon" onClick={() => setIsSidebarVisible(!isSidebarVisible)} className="rounded-xl h-10 w-10"><PanelRightClose size={20} /></Button>
                            <Button disabled={isFullyLocked || isInteracting} className="rounded-xl font-black uppercase text-[10px] bg-blue-600 hover:bg-blue-700 h-10 px-6 text-white" onClick={() => handleOpenManageApp()}>+ New Appt</Button>
                        </div>
                    </header>
                    {viewMode !== 'month' && <div className="bg-white border-b border-slate-100 flex ml-12 shrink-0 text-center text-slate-900">{days.map((day, idx) => <div key={idx} className="flex-1 py-4 text-center border-r border-slate-50 last:border-none"><p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{format(day, 'EEE')}</p><div className={cn("w-10 h-10 mx-auto rounded-full flex items-center justify-center text-lg font-black transition-all", isToday(day) ? "bg-blue-600 text-white shadow-lg" : "text-slate-700")}>{format(day, 'd')}</div></div>)}</div>}
                    {viewMode === 'month' && <div className="bg-white border-b border-slate-100 flex shrink-0 text-center text-slate-900">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <div key={day} className="flex-1 py-4 text-center"><p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{day}</p></div>)}</div>}
                    <ScrollArea className="flex-1 bg-slate-50 custom-scrollbar" viewportRef={scrollAreaViewportRef}>{viewMode === 'month' ? renderMonthGrid() : renderTimeGrid()}</ScrollArea>
                </div>
                <aside className={cn("transition-all duration-300 ease-in-out bg-white border-l border-slate-200 flex flex-col shrink-0 overflow-y-auto", isSidebarVisible ? "w-[320px]" : "w-0 opacity-0 pointer-events-none")}>
                     <div className="p-8 border-b border-slate-100 min-w-[320px]">
                        <h3 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] mb-8">Manage View</h3>
                        <div className="space-y-6">
                            <div className="flex items-center justify-between">
                                <label className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">CALENDARS</label>
                                <div className="flex gap-2">
                                    <Button variant="ghost" size="sm" className="h-6 px-2 text-[9px] font-black text-blue-600 uppercase" onClick={() => setSelectedCalendars(calendars?.map(c => c.id) || [])}>All</Button>
                                    <Button variant="ghost" size="sm" className="h-6 px-2 text-[9px] font-black text-rose-600 uppercase" onClick={() => setSelectedCalendars([])}>None</Button>
                                </div>
                            </div>
                            <div className="space-y-2">
                                {isLoadingCalendars ? <div className="py-4 flex justify-center"><Loader2 className="animate-spin text-slate-200" /></div> : calendars?.map(cal => {
                                    const style = getCalendarStyle(cal.id);
                                    const isSelected = selectedCalendars.includes(cal.id);
                                    
                                    // Make sure we get the index from the selectedCalendars array, 
                                    // mapping exactly to the chronological order the user clicked them.
                                    const displayIndex = isSelected ? selectedCalendars.indexOf(cal.id) : -1;
                                    
                                    return <div key={cal.id} className="flex items-center gap-3 p-3 rounded-2xl hover:bg-slate-50 transition-all group cursor-pointer" onClick={() => toggleCalendar(cal.id)}><div className={cn("w-6 h-6 rounded-lg border-2 transition-all flex items-center justify-center text-[10px] font-black", isSelected ? `${style.bg} text-white border-transparent shadow-md` : "border-slate-200 bg-white text-slate-300")}>{isSelected ? displayIndex + 1 : ""}</div><span className="text-xs font-bold text-slate-600 group-hover:text-slate-900 uppercase text-[10px] font-black">{cal.name.replace(/^\d+\.?\s*/, '')}</span></div>;
                                })}
                            </div>
                        </div>
                    </div>

                    {/* --- Old Activity Log Removed per user request --- */}
                </aside>
                <Dialog open={isDayMoreOpen} onOpenChange={setIsDayMoreOpen}>
                    <DialogContent className="max-w-md w-full max-h-[80vh] flex flex-col">
                        <DialogHeader>
                            <DialogTitle>{dayMoreDate ? format(dayMoreDate, 'dd MMMM yyyy') : 'Appointments'}</DialogTitle>
                        </DialogHeader>
                        <div className="flex-1 min-h-0 overflow-y-auto -mr-2 pr-2">
                             <div className="space-y-2">
                                {dayMoreAppts.map(apt => {
                                    const style = getCalendarStyle(apt.calendarId);
                                    const s = (apt.appointmentStatus || apt.status || '').toLowerCase().trim();
                                    const isSolid = ['confirmed', 'showed'].includes(s);
                                    const isCancelled = ['cancelled', 'noshow'].includes(s);
                                    
                                    const colorClass = isSolid 
                                        ? `${style.bg} ${style.border} ${style.text}`
                                        : isCancelled
                                            ? `${style.bg} ${style.border} ${style.text} opacity-40 grayscale line-through`
                                            : `bg-white border-[2px] ${style.border} text-slate-800`;
                                    return (
                                        <div key={apt.id} onClick={() => { setSelectedApptId(apt.id); setIsDayMoreOpen(false); }} className={cn("p-3 rounded-lg cursor-pointer hover:opacity-90 transition-opacity", colorClass)}>
                                            <span className="font-bold">{formatTimeHelper(apt.startTime)}</span> - <span>{getContactName(apt)}</span>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
                <ManageAppointmentDialog isOpen={isManageAppDialogOpen} onOpenChange={setIsManageAppDialogOpen} appointment={manageAppToEdit} branch={branch} ghlUsers={ghlUsers || []} ghlCalendars={calendars || []} initialDate={manageAppInitialDate} initialEndDate={manageAppInitialEndDate} ghlContacts={ghlContacts || []} />
                <AppointmentDetailDialog isOpen={!!selectedApptId} onOpenChange={(open) => !(isFullyLocked || isInteracting) && !open && setSelectedApptId(null)} appointment={selectedAppt} branch={branch} ghlUsersMap={ghlUsersMap} ghlUsers={ghlUsers || []} ghlCalendars={calendars || []} ghlContacts={ghlContacts || []} contactToOppMap={contactToOppMap} />
            </div>
        </TooltipProvider>
    );
}
