'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Check, X } from 'lucide-react';

const DateRangePicker = () => {
  const [isOpen, setIsOpen] = useState(false);
  
  const [startDate, setStartDate] = useState<Date>(new Date());
  const [endDate, setEndDate] = useState<Date>(new Date(new Date().setDate(new Date().getDate() + 7)));
  
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  
  const [tempStartDate, setTempStartDate] = useState<Date | null>(startDate);
  const [tempEndDate, setTempEndDate] = useState<Date | null>(endDate);
  const [hoverDate, setHoverDate] = useState<Date | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setTempStartDate(startDate);
        setTempEndDate(endDate);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [startDate, endDate]);

  const thaiMonths = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
  ];
  const thaiDays = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

  const getDaysInMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const getFirstDayOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1).getDay();
  
  const formatDate = (date: Date | null) => {
    if (!date) return '';
    return `${date.getDate()} ${thaiMonths[date.getMonth()]} ${date.getFullYear()}`;
  };

  const isSameDay = (d1: Date | null, d2: Date | null) => {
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

  const handleDateClick = (date: Date) => {
    if (!tempStartDate || (tempStartDate && tempEndDate)) {
      setTempStartDate(date);
      setTempEndDate(null);
    } else if (tempStartDate && !tempEndDate) {
      if (date < tempStartDate) {
        setTempEndDate(tempStartDate);
        setTempStartDate(date);
      } else {
        setTempEndDate(date);
      }
    }
  };

  const getDayStatus = (date: Date) => {
    if (!date) return 'empty';
    
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const start = tempStartDate ? new Date(tempStartDate.getFullYear(), tempStartDate.getMonth(), tempStartDate.getDate()).getTime() : null;
    const end = tempEndDate ? new Date(tempEndDate.getFullYear(), tempEndDate.getMonth(), tempEndDate.getDate()).getTime() : null;
    const hover = hoverDate ? new Date(hoverDate.getFullYear(), hoverDate.getMonth(), hoverDate.getDate()).getTime() : null;

    if (isSameDay(date, tempStartDate) || isSameDay(date, tempEndDate)) return 'selected';
    if (start && end && d > start && d < end) return 'in-range';
    if (start && !end && hover) {
      if (d > start && d <= hover) return 'in-range-preview';
      if (d < start && d >= hover) return 'in-range-preview';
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
        const dayOfWeek = today.getDay();
        const firstDayOfWeek = new Date(today);
        firstDayOfWeek.setDate(today.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1)); // Monday as first day
        newStart = firstDayOfWeek;
        newEnd = new Date(firstDayOfWeek);
        newEnd.setDate(newEnd.getDate() + 6);
        break;
      case 'lastWeek':
        const lastWeekStart = new Date();
        lastWeekStart.setDate(today.getDate() - today.getDay() - 6);
        newStart = lastWeekStart;
        newEnd = new Date(lastWeekStart);
        newEnd.setDate(newEnd.getDate() + 6);
        break;
      case 'thisMonth':
        newStart = new Date(today.getFullYear(), today.getMonth(), 1);
        newEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
        break;
      case 'lastMonth':
        newStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        newEnd = new Date(today.getFullYear(), today.getMonth(), 0);
        break;
      default:
        return;
    }
    setTempStartDate(newStart);
    setTempEndDate(newEnd);
    setCurrentMonth(new Date(newStart.getFullYear(), newStart.getMonth(), 1));
  };

  const applySelection = () => {
    if(tempStartDate) setStartDate(tempStartDate);
    setEndDate(tempEndDate || tempStartDate || new Date());
    setIsOpen(false);
  };

  const renderMonth = (monthOffset: number) => {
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
        className += "bg-indigo-600 text-white hover:bg-indigo-700 rounded-full";
      } else if (status === 'in-range') {
        className += "bg-indigo-100 text-indigo-700 hover:bg-indigo-200 rounded-none";
      } else if (status === 'in-range-preview') {
        className += "bg-indigo-50 text-indigo-600 border border-dashed border-indigo-200";
      } else {
        className += "text-gray-700 hover:bg-gray-100 rounded-full";
        if (isSameDay(date, new Date())) className += " font-bold text-indigo-600 border border-indigo-200";
      }

      days.push(
        <div 
          key={i} 
          onClick={() => handleDateClick(date)}
          onMouseEnter={() => setHoverDate(date)}
          className="p-0.5 relative"
        >
            {(status === 'in-range' || status === 'in-range-preview') && (
                <div className={`absolute top-1/2 left-0 w-full h-8 -translate-y-1/2 ${status === 'in-range' ? 'bg-indigo-100' : 'bg-indigo-50'} z-0`}></div>
            )}
            
             {status === 'selected' && tempEndDate && tempStartDate && !isSameDay(tempStartDate, tempEndDate) && (
                <div className={`absolute top-1/2 ${isSameDay(date, tempStartDate) ? 'left-1/2 right-0' : 'left-0 right-1/2'} w-auto h-8 -translate-y-1/2 bg-indigo-100 z-0`}></div>
             )}

            <div className={className}>{i}</div>
        </div>
      );
    }

    return (
      <div className="w-full">
        <div className="text-center font-bold text-gray-800 mb-4 flex justify-between items-center px-2">
            {monthOffset === 0 && (
                <button onClick={prevMonth} className="p-1 hover:bg-gray-100 rounded-full text-gray-600">
                    <ChevronLeft size={20} />
                </button>
            )}
            <span className={`flex-1 ${monthOffset === 1 ? 'ml-8' : ''} ${monthOffset === 0 ? 'mr-8' : ''}`}>
                {thaiMonths[viewDate.getMonth()]} {viewDate.getFullYear()}
            </span>
            {monthOffset === 1 && (
                <button onClick={nextMonth} className="p-1 hover:bg-gray-100 rounded-full text-gray-600">
                    <ChevronRight size={20} />
                </button>
            )}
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

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4 font-sans text-gray-800">
        
        <h2 className="mb-6 text-2xl font-bold text-gray-700">ตัวอย่างเลือกช่วงวันที่ (Date Range Picker)</h2>

        <div className="relative w-full max-w-sm" ref={containerRef}>
            <div 
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center justify-between w-full px-4 py-3 bg-white border border-gray-300 rounded-lg shadow-sm cursor-pointer hover:border-indigo-500 transition-colors"
            >
                <div className="flex items-center gap-3">
                    <CalendarIcon className="text-indigo-600" size={20} />
                    <span className="text-gray-700 font-medium">
                        {formatDate(startDate)} - {formatDate(endDate)}
                    </span>
                </div>
            </div>

            {isOpen && (
                <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 md:left-0 md:translate-x-0 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden w-[340px] md:w-[750px] animate-in fade-in zoom-in-95 duration-200">
                    <div className="flex flex-col md:flex-row">
                        <div className="w-full md:w-48 bg-gray-50 border-b md:border-b-0 md:border-r border-gray-200 p-3 flex flex-row md:flex-col gap-2 overflow-x-auto md:overflow-visible">
                            {[
                                { label: 'วันนี้', value: 'today' },
                                { label: 'เมื่อวาน', value: 'yesterday' },
                                { label: 'สัปดาห์นี้', value: 'thisWeek' },
                                { label: 'สัปดาห์ที่แล้ว', value: 'lastWeek' },
                                { label: 'เดือนนี้', value: 'thisMonth' },
                                { label: 'เดือนที่แล้ว', value: 'lastMonth' },
                            ].map((preset) => (
                                <button
                                    key={preset.value}
                                    onClick={() => handlePreset(preset.value)}
                                    className="px-4 py-2 text-sm text-left rounded-md hover:bg-indigo-50 hover:text-indigo-700 text-gray-600 transition-colors whitespace-nowrap"
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>

                        <div className="flex-1 p-4 md:p-6">
                            <div className="flex flex-col md:flex-row gap-8">
                                <div className="flex-1">
                                    {renderMonth(0)}
                                </div>
                                <div className="hidden md:block w-px bg-gray-200"></div>
                                <div className="hidden md:block flex-1">
                                    {renderMonth(1)}
                                </div>
                            </div>
                            
                            <div className="mt-6 pt-4 border-t border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4">
                                <div className="text-sm text-gray-600">
                                    เลือก: <span className="font-semibold text-indigo-600">
                                        {tempStartDate ? formatDate(tempStartDate) : '...'} 
                                        {tempEndDate ? ` - ${formatDate(tempEndDate)}` : ''}
                                    </span>
                                </div>
                                <div className="flex gap-2 w-full md:w-auto">
                                    <button 
                                        onClick={() => setIsOpen(false)}
                                        className="flex-1 md:flex-none px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                                    >
                                        ยกเลิก
                                    </button>
                                    <button 
                                        onClick={applySelection}
                                        disabled={!tempStartDate || !tempEndDate}
                                        className={`flex-1 md:flex-none px-6 py-2 text-sm font-medium text-white rounded-lg shadow-sm flex items-center justify-center gap-2
                                            ${(!tempStartDate || !tempEndDate) ? 'bg-gray-300 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700'}`}
                                    >
                                        <Check size={16} />
                                        ยืนยัน
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>

        <div className="mt-8 text-center text-gray-400 text-sm">
            คลิกที่กล่องด้านบนเพื่อเปิดปฏิทิน
        </div>
    </div>
  );
};

export default DateRangePicker;
