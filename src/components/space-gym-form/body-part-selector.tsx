'use client';

import React from 'react';
import NextImage from 'next/image';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';

export type BodyPartId = 
  | 'front_neck' | 'front_shoulders' | 'front_chest' | 'front_abs' | 'front_left_arm' | 'front_right_arm' | 'front_left_leg' | 'front_right_leg'
  | 'back_neck' | 'back_shoulders' | 'back_upper' | 'back_lower' | 'back_glutes' | 'back_left_arm' | 'back_right_arm' | 'back_left_leg' | 'back_right_leg';

export const bodyPartsList: { id: BodyPartId; label: string; view: 'front' | 'back' }[] = [
  { id: 'front_neck', label: 'คอ', view: 'front' },
  { id: 'front_shoulders', label: 'บ่า/ไหล่', view: 'front' },
  { id: 'front_chest', label: 'หน้าอก', view: 'front' },
  { id: 'front_abs', label: 'หน้าท้อง', view: 'front' },
  { id: 'front_left_arm', label: 'แขนซ้าย (หน้า)', view: 'front' },
  { id: 'front_right_arm', label: 'แขนขวา (หน้า)', view: 'front' },
  { id: 'front_left_leg', label: 'ขาซ้าย (หน้า)', view: 'front' },
  { id: 'front_right_leg', label: 'ขาขวา (หน้า)', view: 'front' },
  { id: 'back_neck', label: 'คอ (หลัง)', view: 'back' },
  { id: 'back_shoulders', label: 'บ่า/ไหล่ (หลัง)', view: 'back' },
  { id: 'back_upper', label: 'หลังส่วนบน', view: 'back' },
  { id: 'back_lower', label: 'หลังส่วนล่าง', view: 'back' },
  { id: 'back_glutes', label: 'ก้น', view: 'back' },
  { id: 'back_left_arm', label: 'แขนซ้าย (หลัง)', view: 'back' },
  { id: 'back_right_arm', label: 'แขนขวา (หลัง)', view: 'back' },
  { id: 'back_left_leg', label: 'ขาซ้าย (หลัง)', view: 'back' },
  { id: 'back_right_leg', label: 'ขาขวา (หลัง)', view: 'back' },
];

interface BodyPartSelectorProps {
  selectedParts: string[];
  onChange: (parts: string[]) => void;
}

export function BodyPartSelector({ selectedParts, onChange }: BodyPartSelectorProps) {
  const bodyDiagram = PlaceHolderImages ? PlaceHolderImages.find(img => img.id === 'body-diagram') : null;
  
  const isSelected = (id: string) => selectedParts.includes(id);

  const togglePart = (id: string) => {
    if (selectedParts.includes(id)) {
      onChange(selectedParts.filter((p) => p !== id));
    } else {
      onChange([...selectedParts, id]);
    }
  };

  const PartPath = ({ id, d, className }: { id: BodyPartId; d: string; className?: string }) => (
    <path
      d={d}
      onClick={() => togglePart(id)}
      className={cn(
        "cursor-pointer transition-all duration-200 stroke-[#5C2B83] stroke-[0.5] hover:opacity-50",
        isSelected(id) ? "fill-[#ef4444] opacity-60" : "fill-transparent",
        className
      )}
    />
  );

  return (
    <div className="flex flex-col items-center gap-6 w-full">
      <div className="relative w-full max-w-[500px] aspect-[4/3] bg-white rounded-2xl border-2 border-slate-100 overflow-hidden select-none shadow-inner flex items-center justify-center">
        {bodyDiagram ? (
          <NextImage 
            src={bodyDiagram.imageUrl} 
            alt={bodyDiagram.description} 
            fill
            unoptimized
            priority
            className="object-contain"
          />
        ) : (
          <div className="absolute inset-0 bg-slate-50 flex items-center justify-center text-slate-300 font-bold uppercase tracking-widest text-xs">
            Body Diagram Loading...
          </div>
        )}
        
        <svg viewBox="0 0 400 300" className="absolute inset-0 w-full h-full z-10">
          {/* --- FRONT VIEW (LEFT) --- */}
          <PartPath id="front_neck" d="M 103,58 L 117,58 L 117,73 L 103,73 Z" />
          <PartPath id="front_shoulders" d="M 78,73 L 103,73 L 100,85 L 75,85 Z M 142,73 L 117,73 L 120,85 L 145,85 Z" />
          <PartPath id="front_chest" d="M 85,74 Q 110,84 135,74 L 126,110 Q 110,115 94,110 Z" />
          <PartPath id="front_abs" d="M 94,110 Q 110,115 126,110 L 121,155 Q 110,165 99,155 Z" />
          <PartPath id="front_left_arm" d="M 85,74 L 70,115 L 60,145 L 70,148 L 80,115 L 90,95 Z" />
          <PartPath id="front_right_arm" d="M 135,74 L 150,115 L 160,145 L 150,148 L 140,115 L 130,95 Z" />
          <PartPath id="front_left_leg" d="M 99,155 L 92,205 L 92,255 L 104,255 L 108,205 L 110,162 Z" />
          <PartPath id="front_right_leg" d="M 121,155 L 128,205 L 128,255 L 116,255 L 112,205 L 110,162 Z" />

          {/* --- BACK VIEW (RIGHT) --- */}
          <PartPath id="back_neck" d="M 275,58 L 289,58 L 289,73 L 275,73 Z" />
          <PartPath id="back_shoulders" d="M 250,73 L 275,73 L 278,85 L 253,85 Z M 314,73 L 289,73 L 286,85 L 311,85 Z" />
          <PartPath id="back_upper" d="M 257,74 Q 282,84 307,74 L 298,110 Q 282,115 266,110 Z" />
          <PartPath id="back_lower" d="M 266,110 Q 282,115 298,110 L 294,145 Q 282,148 270,145 Z" />
          <PartPath id="back_glutes" d="M 270,145 Q 282,148 294,145 L 300,172 Q 282,185 264,172 Z" />
          <PartPath id="back_left_arm" d="M 257,74 L 242,115 L 232,145 L 242,148 L 252,115 L 262,95 Z" />
          <PartPath id="back_right_arm" d="M 307,74 L 322,115 L 332,145 L 322,148 L 312,115 L 302,95 Z" />
          <PartPath id="back_left_leg" d="M 264,172 L 257,215 L 257,255 L 269,255 L 276,215 L 282,180 Z" />
          <PartPath id="back_right_leg" d="M 300,172 L 307,215 L 307,255 L 295,255 L 288,215 L 282,180 Z" />
        </svg>

        <div className="absolute bottom-3 left-0 w-full text-center pointer-events-none z-20">
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest bg-white/90 px-3 py-1 rounded-full shadow-sm">
            คลิกที่รูปเพื่อเลือกกล้ามเนื้อ
          </span>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {selectedParts.length === 0 ? (
          <p className="text-xs text-slate-400 font-bold uppercase italic">กรุณาเลือกส่วนที่ต้องการเน้นบนแผนผัง</p>
        ) : (
          selectedParts.map(id => {
            const partInfo = bodyPartsList.find(p => p.id === id);
            return (
              <Badge key={id} className="bg-[#5C2B83] text-white font-black uppercase text-[10px] shadow-sm hover:bg-purple-900 transition-colors border-none">
                {partInfo ? partInfo.label : id}
              </Badge>
            );
          })
        )}
      </div>
    </div>
  );
}