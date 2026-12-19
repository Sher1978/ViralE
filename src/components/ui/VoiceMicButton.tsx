'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';

interface VoiceMicButtonProps {
  onTranscript: (text: string) => void;
  onError?: (msg: string) => void;
  locale?: string;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  recordingLabel?: string;
  className?: string;
  disabled?: boolean;
}

function pickSupportedAudioMime(): string {
  const win = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
  const MR = win?.MediaRecorder;
  if (!MR || typeof MR.isTypeSupported !== 'function') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MR.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function VoiceMicButton({
  onTranscript,
  onError,
  locale = 'ru',
  size = 'md',
  label,
  recordingLabel,
  className = '',
  disabled = false,
}: VoiceMicButtonProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const mediaRecorderRef = useRef<any>(null);
  const streamRef = useRef<any>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) {
        try {
          streamRef.current.getTracks().forEach((t: any) => t.stop());
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopTracks = () => {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t: any) => t.stop());
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
  };

  const transcribeBlob = async (blob: Blob, mimeType: string) => {
    if (!blob || blob.size < 300) {
      onError?.(
        locale === 'en'
          ? 'Recording was too short. Please try again.'
          : 'Запись слишком короткая. Попробуйте ещё раз.'
      );
      return;
    }

    setIsTranscribing(true);
    try {
      const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      const formData = new FormData();
      formData.append('file', new File([blob], `voice.${ext}`, { type: mimeType || 'audio/webm' }));
      formData.append('mode', 'text');
      formData.append('language', locale === 'en' ? 'en' : 'ru');

      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Transcription failed');
      }

      const text = String(data?.text || '').trim();
      if (!text) {
        throw new Error(
          locale === 'en'
            ? 'Could not recognize speech. Try speaking closer to the mic.'
            : 'Не удалось распознать речь. Попробуйте сказать чуть громче.'
        );
      }

      if (mountedRef.current) {
        onTranscript(text);
      }
    } catch (err: any) {
      onError?.(
        err?.message ||
          (locale === 'en'
            ? 'Voice transcription failed'
            : 'Ошибка распознавания голоса')
      );
    } finally {
      if (mountedRef.current) {
        setIsTranscribing(false);
      }
    }
  };

  const handleToggle = async () => {
    if (disabled || isTranscribing) return;

    if (isRecording) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        stopTracks();
      }
      setIsRecording(false);
      return;
    }

    const nav = typeof globalThis !== 'undefined' ? (globalThis as any).navigator : null;
    if (!nav?.mediaDevices?.getUserMedia) {
      onError?.(
        locale === 'en'
          ? 'Microphone is not available in this browser.'
          : 'Микрофон недоступен в этом браузере.'
      );
      return;
    }

    try {
      const stream = await nav.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = pickSupportedAudioMime();
      const MR = (globalThis as any).MediaRecorder;
      const recorder = preferredMime ? new MR(stream, { mimeType: preferredMime }) : new MR(stream);
      const actualMime = recorder.mimeType || preferredMime || 'audio/webm';

      chunksRef.current = [];
      recorder.ondataavailable = (e: any) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: actualMime });
        stopTracks();
        await transcribeBlob(blob, actualMime);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      stopTracks();
      onError?.(
        locale === 'en'
          ? 'Please allow microphone access to dictate.'
          : 'Разрешите доступ к микрофону в браузере, чтобы надиктовать голосом.'
      );
    }
  };

  const sizeClasses =
    size === 'lg'
      ? 'h-12 px-4 rounded-2xl text-sm gap-2'
      : size === 'sm'
        ? 'h-9 px-2.5 rounded-xl text-xs gap-1.5'
        : 'h-11 px-3.5 rounded-xl text-sm gap-1.5';

  const iconSize = size === 'lg' ? 18 : size === 'sm' ? 14 : 16;

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={disabled || isTranscribing}
      title={
        isRecording
          ? locale === 'en'
            ? 'Stop recording'
            : 'Остановить запись'
          : locale === 'en'
            ? 'Dictate by voice'
            : 'Надиктовать голосом'
      }
      className={`inline-flex items-center justify-center font-bold transition-all shrink-0 border select-none disabled:opacity-40 ${sizeClasses} ${
        isRecording
          ? 'bg-red-500/20 border-red-400 text-red-200 animate-pulse shadow-[0_0_20px_rgba(239,68,68,0.35)]'
          : isTranscribing
            ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
            : 'bg-white/[0.06] hover:bg-purple-500/20 border-white/15 hover:border-purple-400/50 text-white/85 hover:text-white'
      } ${className}`}
    >
      {isTranscribing ? (
        <>
          <Loader2 size={iconSize} className="animate-spin text-cyan-300" />
          {(label || size === 'lg') && (
            <span>{locale === 'en' ? 'Listening...' : 'Расшифровка...'}</span>
          )}
        </>
      ) : isRecording ? (
        <>
          <Square size={iconSize - 2} className="fill-red-300 text-red-300" />
          <span>
            {recordingLabel ? `${recordingLabel} ` : ''}
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
        </>
      ) : (
        <>
          <Mic size={iconSize} className="text-purple-300" />
          {label && <span>{label}</span>}
        </>
      )}
    </button>
  );
}
