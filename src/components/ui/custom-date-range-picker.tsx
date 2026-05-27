'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DateRange } from 'react-day-picker';
import { format, startOfWeek, endOfWeek, subWeeks, startOfMonth, endOfMonth, subMonths, startOfYear, endOfYear, subYears } from 'date-fns';
import { useIsMobile } from '@/hooks/use-mobile';
import { useIsLarge } from '@/hooks/use-is-large';


interface CustomDateRangePickerProps {
  date: DateRange | undefined;
  onDateChange: (range: DateRange | undefined) => void;
  disabled?: boolean;
  align?: 'start' | 'center' | 'end';
}

export function CustomDateRangePicker({ date, onDateChange, disabled, align = 'center' }: CustomDateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isMobile = useIsMobile();
  const isLarge = useIsLarge();
  
  const [tempStartDate, setTempStartDate] = useState<Date | undefined>(date?.from);
  const [tempEndDate, setTempEndDate] = useState<Date | undefined>(date?.to);
  
  const [currentMonth, setCurrentMonth] = useState<Date>(date?.from || new Date());
  
  const [hoverDate, setHoverDate] = useState<Date | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setTempStartDate(date?.from);
      setTempEndDate(date?.to);
    }
  }, [date, isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
        document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
        document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const thaiMonths = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
  ];
  const thaiDays = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

  const getDaysInMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const getFirstDayOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1).getDay();
  
  const formatDateDisplay = (d: Date | undefined) => {
    if (!d) return '';
    return `${d.getDate()} ${thaiMonths[d.getMonth()]} ${d.getFullYear() + 543}`;
  };

  const isSameDay = (d1: Date | undefined, d2: Date | undefined | null) => {
    if (!d1 || !d2) return false;
    return d1.getDate() === d2.getDate() && 
           d1.getMonth() === d2.getMonth() && 
           d1.getFullYear() === d2.getFullYear();
  };

  const prevMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  };
  const nextMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  };

  const handleDateClick = (clickedDate: Date) => {
    if (!tempStartDate || (tempStartDate && tempEndDate)) {
      setTempStartDate(clickedDate);
      setTempEndDate(undefined);
    } else if (tempStartDate && !tempEndDate) {
      if (clickedDate < tempStartDate) {
        setTempEndDate(tempStartDate);
        setTempStartDate(clickedDate);
      } else {
        setTempEndDate(clickedDate);
      }
    }
  };

  const getDayStatus = (d: Date) => {
    if (!d) return 'empty';
    
    const dayTime = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const startTime = tempStartDate ? new Date(tempStartDate.getFullYear(), tempStartDate.getMonth(), tempStartDate.getDate()).getTime() : null;
    const endTime = tempEndDate ? new Date(tempEndDate.getFullYear(), tempEndDate.getMonth(), tempEndDate.getDate()).getTime() : null;
    const hoverTime = hoverDate ? new Date(hoverDate.getFullYear(), hoverDate.getMonth(), hoverDate.getDate()).getTime() : null;

    if (isSameDay(d, tempStartDate) || isSameDay(d, tempEndDate)) return 'selected';
    if (startTime && endTime && dayTime > startTime && dayTime < endTime) return 'in-range';
    if (startTime && !endTime && hoverTime) {
      if (dayTime > startTime && dayTime <= hoverTime) return 'in-range-preview';
      if (dayTime < startTime && dayTime >= hoverTime) return 'in-range-preview';
    }

    return 'normal';
  };

  const handlePreset = (type: string) => {
    const today = new Date();
    let newStart: Date, newEnd: Date;

    switch (type) {
      case 'today':
        newStart = today;
        newEnd = today;
        break;
      case 'yesterday':
        const yest = new Date();
        yest.setDate(yest.getDate() - 1);
        newStart = yest;
        newEnd = yest;
        break;
      case 'thisWeek':
        newStart = startOfWeek(today, { weekStartsOn: 1 });
        newEnd = endOfWeek(today, { weekStartsOn: 1 });
        break;
      case 'lastWeek':
        const lastWeekStart = startOfWeek(subWeeks(today, 1), { weekStartsOn: 1 });
        newStart = lastWeekStart;
        newEnd = endOfWeek(subWeeks(today, 1), { weekStartsOn: 1 });
        break;
      case 'thisMonth':
        newStart = startOfMonth(today);
        newEnd = endOfMonth(today);
        break;
      case 'lastMonth':
        newStart = startOfMonth(subMonths(today, 1));
        newEnd = endOfMonth(subMonths(today, 1));
        break;
      case 'thisYear':
        newStart = startOfYear(today);
        newEnd = endOfYear(today);
        break;
      case 'lastYear':
        newStart = startOfYear(subYears(today, 1));
        newEnd = endOfYear(subYears(today, 1));
        break;
      default:
        return;
    }
    setTempStartDate(newStart);
    setTempEndDate(newEnd);
    setCurrentMonth(new Date(newStart.getFullYear(), newStart.getMonth(), 1));
  };

  const applySelection = () => {
    if(tempStartDate) {
        onDateChange({ from: tempStartDate, to: tempEndDate || tempStartDate });
    }
    setIsOpen(false);
  };

  const renderMonth = (monthOffset: number, { showPrev, showNext }: { showPrev?: boolean; showNext?: boolean } = {}) => {
    const viewDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + monthOffset, 1);
    const daysInMonth = getDaysInMonth(viewDate);
    const firstDay = getFirstDayOfMonth(viewDate);
    const days = [];

    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`empty-${i}`} className="h-10 w-full"></div>);
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const date = new Date(viewDate.getFullYear(), viewDate.getMonth(), i);
      const status = getDayStatus(date);
      
      let className = "h-10 w-full flex items-center justify-center text-sm cursor-pointer relative z-10 ";
      
      if (status === 'selected') {
        className += "bg-primary text-white hover:bg-primary/90 rounded-full";
      } else if (status === 'in-range') {
        className += "bg-blue-100 text-primary hover:bg-blue-200 rounded-none";
      } else if (status === 'in-range-preview') {
        className += "bg-blue-50 text-blue-600 border border-dashed border-blue-200";
      } else {
        className += "text-gray-700 hover:bg-gray-100 rounded-full";
        if (isSameDay(date, new Date())) className += " font-bold text-primary border border-primary/30";
      }

      days.push(
        <div 
          key={i} 
          onClick={() => handleDateClick(date)}
          onMouseEnter={() => setHoverDate(date)}
          className="p-0.5 relative"
        >
            {(status === 'in-range' || status === 'in-range-preview') && (
                <div className={`absolute top-1/2 left-0 w-full h-8 -translate-y-1/2 ${status === 'in-range' ? 'bg-blue-100' : 'bg-blue-50'} z-0`}></div>
            )}
            
             {status === 'selected' && tempEndDate && tempStartDate && !isSameDay(tempStartDate, tempEndDate) && (
                <div className={`absolute top-1/2 ${isSameDay(date, tempStartDate) ? 'left-1/2 right-0' : 'left-0 right-1/2'} w-auto h-8 -translate-y-1/2 bg-blue-100 z-0`}></div>
             )}

            <div className={className}>{i}</div>
        </div>
      );
    }

    return (
      <div className="w-full">
        <div className="text-center font-bold text-gray-800 mb-4 flex justify-between items-center px-2">
          <Button variant="ghost" size="icon" className={cn("h-8 w-8", !showPrev && "invisible")} onClick={prevMonth}>
            <ChevronLeft size={20} />
          </Button>
          <span className="flex-1">
              {thaiMonths[viewDate.getMonth()]} {viewDate.getFullYear() + 543}
          </span>
          <Button variant="ghost" size="icon" className={cn("h-8 w-8", !showNext && "invisible")} onClick={nextMonth}>
            <ChevronRight size={20} />
          </Button>
        </div>
        <div className="grid grid-cols-7 mb-2">
          {thaiDays.map((d, i) => (
            <div key={i} className="text-center text-xs font-medium text-gray-400">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {days}
        </div>
      </div>
    );
  };
  
  const alignClass = {
    'start': 'left-0',
    'center': 'left-1/2 -translate-x-1/2',
    'end': 'right-0'
  }

  return (
    <div className="relative" ref={containerRef}>
        <Button
            id="date"
            variant={"outline"}
            className={cn("w-full sm:w-[260px] justify-start text-left font-normal bg-white", !date && "text-muted-foreground")}
            onClick={() => setIsOpen(!isOpen)}
            disabled={disabled}
        >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {date?.from ? (
            date.to ? (
                <>
                {format(date.from, "LLL dd, y")} - {format(date.to, "LLL dd, y")}
                </>
            ) : (
                format(date.from, "LLL dd, y")
            )
            ) : (
            <span>Pick a date range</span>
            )}
        </Button>

        {isOpen && (
             <div
                className={cn(
                "z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden w-[340px] lg:w-[750px] animate-in fade-in zoom-in-95 duration-200",
                !isLarge
                    ? "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                    : `absolute top-full mt-2 ${alignClass[align]}`
                )}
            >
                {!isLarge && <div className="fixed inset-0 bg-black/20 z-[-1]" onClick={() => setIsOpen(false)} />}
                <div className="flex flex-col md:flex-row">
                    <div className="w-full md:w-48 bg-gray-50 border-b md:border-b-0 md:border-r border-gray-200 p-3 flex flex-row md:flex-col gap-2 overflow-x-auto md:overflow-visible">
                        {[
                            { label: 'วันนี้', value: 'today' },
                            { label: 'เมื่อวาน', value: 'yesterday' },
                            { label: 'สัปดาห์นี้', value: 'thisWeek' },
                            { label: 'สัปดาห์ที่แล้ว', value: 'lastWeek' },
                            { label: 'เดือนนี้', value: 'thisMonth' },
                            { label: 'เดือนที่แล้ว', value: 'lastMonth' },
                            { label: 'ปีนี้', value: 'thisYear' },
                            { label: 'ปีที่แล้ว', value: 'lastYear' },
                        ].map((preset) => (
                            <button
                                key={preset.value}
                                onClick={() => handlePreset(preset.value)}
                                className="px-4 py-2 text-sm text-left rounded-md hover:bg-primary/10 hover:text-primary text-gray-600 transition-colors whitespace-nowrap"
                            >
                                {preset.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex-1 p-4 md:p-6">
                        {isLarge ? (
                            <div className="flex flex-row gap-8">
                                <div className="flex-1">
                                    {renderMonth(0, { showPrev: true, showNext: false })}
                                </div>
                                <div className="w-px bg-gray-200"></div>
                                <div className="flex-1">
                                    {renderMonth(1, { showPrev: false, showNext: true })}
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-8">
                                {renderMonth(0, { showPrev: true, showNext: true })}
                            </div>
                        )}
                        
                        <div className="mt-6 pt-4 border-t border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4">
                            <div className="text-sm text-gray-600">
                                เลือก: <span className="font-semibold text-primary">
                                    {tempStartDate ? formatDateDisplay(tempStartDate) : '...'} 
                                    {tempEndDate ? ` - ${formatDateDisplay(tempEndDate)}` : ''}
                                </span>
                            </div>
                            <div className="flex gap-2 w-full md:w-auto">
                                <Button 
                                    onClick={() => setIsOpen(false)}
                                    variant="ghost"
                                >
                                    ยกเลิก
                                </Button>
                                <Button 
                                    onClick={applySelection}
                                    disabled={!tempStartDate || !tempEndDate}
                                >
                                    <Check size={16} className="mr-2" />
                                    ยืนยัน
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        )}
    </div>
  );
}
