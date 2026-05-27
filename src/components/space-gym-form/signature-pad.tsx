'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SignaturePadProps {
  label?: string;
  onSignatureChange: (signature: string) => void;
  error?: boolean;
  className?: string;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({ 
  label, 
  onSignatureChange, 
  error,
  className 
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    
    // Only resize if dimensions actually changed to prevent layout thrashing
    if (canvas.width === rect.width && canvas.height === rect.height) return;

    const data = canvas.toDataURL();
    
    canvas.width = rect.width;
    canvas.height = rect.height;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (data !== 'data:,') {
        const img = new Image();
        img.src = data;
        img.onload = () => {
          ctx.drawImage(img, 0, 0, rect.width, rect.height);
        };
      }
    }
  }, []);

  useEffect(() => {
    resizeCanvas();
    const timeoutId = setTimeout(resizeCanvas, 150);
    window.addEventListener('resize', resizeCanvas);

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      clearTimeout(timeoutId);
    };
  }, [resizeCanvas]);

  const getCoordinates = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    
    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;

    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    setIsDrawing(true);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      const coords = getCoordinates(e);
      ctx.moveTo(coords.x, coords.y);
    }
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      const coords = getCoordinates(e);
      ctx.lineTo(coords.x, coords.y);
      ctx.stroke();
    }
  };

  const stopDrawing = () => {
    if (isDrawing) {
      setIsDrawing(false);
      const canvas = canvasRef.current;
      if (canvas) {
        onSignatureChange(canvas.toDataURL('image/png'));
      }
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        onSignatureChange('');
      }
    }
  };

  return (
    <div className={cn("space-y-3", className)}>
      {label && (
        <label className="block text-sm font-bold text-slate-700 text-left">
          {label}
        </label>
      )}
      
      <div 
        ref={containerRef}
        className={cn(
          "relative flex flex-col border-2 rounded-xl bg-slate-50 overflow-hidden shadow-sm",
          error ? 'border-red-500' : 'border-slate-200 hover:border-slate-300'
        )}
      >
        <div className="relative h-40 w-full">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
            style={{ touchAction: 'none' }}
            onMouseDown={startDrawing}
            onMouseMove={draw}
            onMouseUp={stopDrawing}
            onMouseOut={stopDrawing}
            onTouchStart={startDrawing}
            onTouchMove={draw}
            onTouchEnd={stopDrawing}
          />
          
          <button
            type="button"
            onClick={(e) => { 
              e.preventDefault(); 
              clearCanvas(); 
            }}
            className="absolute top-3 right-3 text-slate-400 hover:text-slate-700 transition-colors bg-white/80 p-1.5 rounded-full shadow-sm border border-slate-200 z-10"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <div className="border-t border-slate-100 bg-white py-2 text-center pointer-events-none">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            เซ็นลายมือชื่อในช่องด้านบน
          </span>
        </div>
      </div>
    </div>
  );
};
