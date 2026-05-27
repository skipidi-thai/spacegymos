'use client';

import React, { useRef, useState } from 'react';
import {
  Play, Pause, Volume2, Loader2, AlertCircle, Download, Share2, Send,
  RefreshCw, Link2, Check
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

interface AudioPlayerProps {
  audioUrl: string;
  isLoading?: boolean;
  error?: string;
  onRetry?: () => void;
  /** Force-regenerate the audio (e.g. user wants a different voice). */
  onRegenerate?: () => void;
  /** Send audio to the customer's LINE chat. */
  onSendToLine?: () => void;
  /** Override copy-link logic. Should return the URL string to copy. */
  onCopyLink?: () => Promise<string | void> | string | void;
  /** Use native share / fallback to copy link. */
  onShare?: () => void;
  /** Optional download filename. */
  downloadName?: string;
  /** Whether send-to-line button is busy. */
  isSendingToLine?: boolean;
  /** Whether regenerate button is busy. */
  isRegenerating?: boolean;
}

export function AudioPlayer({
  audioUrl,
  isLoading = false,
  error,
  onRetry,
  onRegenerate,
  onSendToLine,
  onCopyLink,
  onShare,
  downloadName,
  isSendingToLine = false,
  isRegenerating = false,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [copied, setCopied] = useState(false);

  const togglePlayPause = () => {
    if (audioRef.current) {
      if (isPlaying) audioRef.current.pause();
      else audioRef.current.play();
      setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) setDuration(audioRef.current.duration);
  };

  const handleSeek = (newTime: number[]) => {
    if (audioRef.current) {
      audioRef.current.currentTime = newTime[0];
      setCurrentTime(newTime[0]);
    }
  };

  const handleVolumeChange = (newVolume: number[]) => {
    const vol = newVolume[0];
    setVolume(vol);
    if (audioRef.current) audioRef.current.volume = vol;
  };

  const handlePlaybackRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) audioRef.current.playbackRate = rate;
  };

  const handleEnded = () => setIsPlaying(false);

  const formatTime = (time: number) => {
    if (!time || isNaN(time)) return '0:00';
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleCopyClick = async () => {
    let urlToCopy = audioUrl;
    try {
      if (onCopyLink) {
        const ret = await onCopyLink();
        if (typeof ret === 'string') urlToCopy = ret;
      }
      if (urlToCopy) {
        await navigator.clipboard.writeText(urlToCopy);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch (e) {
      console.error('Copy failed:', e);
    }
  };

  const handleShareClick = async () => {
    if (onShare) {
      onShare();
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.share && audioUrl) {
      try {
        await navigator.share({
          title: 'รายงานสุขภาพ AI - เสียงพูด',
          text: 'ฟังรายงานสุขภาพแบบเสียง',
          url: audioUrl,
        });
        return;
      } catch {
        /* fall through to copy */
      }
    }
    handleCopyClick();
  };

  if (error) {
    return (
      <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
        <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
        <div className="flex-1">
          <p className="text-sm text-red-800">{error}</p>
        </div>
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry} className="text-red-600 hover:text-red-700">
            ลองใหม่
          </Button>
        )}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
        <p className="text-sm text-blue-800">กำลังสร้างเสียงพูด...</p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3 p-4 bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-lg">
      <audio
        ref={audioRef}
        src={audioUrl}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        preload="metadata"
      />

      {/* Play + seek */}
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant="default"
          onClick={togglePlayPause}
          className="rounded-full w-10 h-10 p-0 bg-amber-600 hover:bg-amber-700"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </Button>

        <div className="flex-1 space-y-1">
          <Slider
            value={[currentTime]}
            min={0}
            max={duration || 0}
            step={0.1}
            onValueChange={handleSeek}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-amber-900/70 font-mono">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>
      </div>

      {/* Volume + speed */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-amber-700" />
          <Slider
            value={[volume]}
            min={0}
            max={1}
            step={0.1}
            onValueChange={handleVolumeChange}
            className="w-16"
          />
        </div>

        <div className="flex gap-1">
          {[0.75, 1, 1.25, 1.5].map((rate) => (
            <Button
              key={rate}
              size="sm"
              variant={playbackRate === rate ? 'default' : 'outline'}
              onClick={() => handlePlaybackRateChange(rate)}
              className={cn(
                'text-[10px] h-7 px-2 font-semibold',
                playbackRate === rate ? 'bg-amber-600 hover:bg-amber-700' : 'border-amber-300'
              )}
            >
              {rate}x
            </Button>
          ))}
        </div>
      </div>

      {/* Action toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-amber-200">
        <Button
          asChild
          size="sm"
          variant="outline"
          className="h-7 text-[11px] border-amber-300 hover:bg-amber-100"
        >
          <a href={audioUrl} download={downloadName || 'health-report.mp3'} target="_blank" rel="noopener noreferrer">
            <Download className="w-3 h-3 mr-1" /> ดาวน์โหลด
          </a>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={handleCopyClick}
          className="h-7 text-[11px] border-amber-300 hover:bg-amber-100"
        >
          {copied ? (
            <><Check className="w-3 h-3 mr-1 text-emerald-600" /> Copied!</>
          ) : (
            <><Link2 className="w-3 h-3 mr-1" /> Copy Link</>
          )}
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={handleShareClick}
          className="h-7 text-[11px] border-amber-300 hover:bg-amber-100"
        >
          <Share2 className="w-3 h-3 mr-1" /> แชร์
        </Button>

        {onSendToLine && (
          <Button
            size="sm"
            variant="default"
            onClick={onSendToLine}
            disabled={isSendingToLine}
            className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700"
          >
            {isSendingToLine ? (
              <><Loader2 className="w-3 h-3 mr-1 animate-spin" /> กำลังส่ง...</>
            ) : (
              <><Send className="w-3 h-3 mr-1" /> ส่งเข้า LINE</>
            )}
          </Button>
        )}

        {onRegenerate && (
          <Button
            size="sm"
            variant="outline"
            onClick={onRegenerate}
            disabled={isRegenerating}
            className="h-7 text-[11px] border-purple-300 text-purple-700 hover:bg-purple-50 ml-auto"
            title="สร้างเสียงใหม่ด้วยการตั้งค่า ElevenLabs ปัจจุบัน"
          >
            {isRegenerating ? (
              <><Loader2 className="w-3 h-3 mr-1 animate-spin" /> กำลังสร้าง...</>
            ) : (
              <><RefreshCw className="w-3 h-3 mr-1" /> รีเจนเสียงใหม่</>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
