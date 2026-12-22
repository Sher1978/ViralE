'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Wrench, Sparkles, Check, Loader2, Volume2, VolumeX } from 'lucide-react';
import { compileTimelineToHyperframesHtml } from '@/lib/hyperframes/compiler';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

interface HyperFramesPreviewProps {
  timeline: ViraliTimeline;
  onPatchTimeline?: (payload: {
    timestampSec: number;
    sceneId?: string;
    userNote: string;
    saveAsLearnedRule: boolean;
  }) => Promise<void>;
  compact?: boolean;
  className?: string;
}

export const HyperFramesPreview: React.FC<HyperFramesPreviewProps> = ({
  timeline,
  onPatchTimeline,
  compact = false,
  className = '',
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const lastTimeRef = useRef<number>(0);
  const lastMediaKeyRef = useRef<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedSceneId, setSelectedSceneId] = useState<string | undefined>(undefined);
  const [showPatchBox, setShowPatchBox] = useState(false);
  const [patchNote, setPatchNote] = useState('');
  const [saveAsRule, setSaveAsRule] = useState(true);
  const [isPatching, setIsPatching] = useState(false);

  const compiledHtml = useMemo(
    () => compileTimelineToHyperframesHtml(timeline, { mode: 'preview' }),
    [timeline]
  );

  const mediaKey = `${timeline.audio?.masterVideoUrl || ''}|${timeline.audio?.masterAudioUrl || ''}`;

  useEffect(() => {
    setIsPlaying(false);
    setIsReady(false);
    if (lastMediaKeyRef.current !== mediaKey) {
      lastMediaKeyRef.current = mediaKey;
      lastTimeRef.current = 0;
      setCurrentTime(0);
    }
    const timer = setTimeout(() => setIsReady(true), 1200);
    return () => clearTimeout(timer);
  }, [compiledHtml, mediaKey]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const msg = ev.data || {};
      if (msg.type === 'READY') {
        setIsReady(true);
      } else if (msg.type === 'TIME_UPDATE' && typeof msg.timeSec === 'number') {
        lastTimeRef.current = msg.timeSec;
        setCurrentTime(msg.timeSec);
      } else if (msg.type === 'ENDED') {
        setIsPlaying(false);
        lastTimeRef.current = 0;
        setCurrentTime(0);
      } else if (msg.type === 'SCENE_CLICK') {
        setSelectedSceneId(msg.sceneId);
        if (typeof msg.timeSec === 'number') {
          lastTimeRef.current = msg.timeSec;
          setCurrentTime(msg.timeSec);
        }
        if (onPatchTimeline) {
          setShowPatchBox(true);
        }
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onPatchTimeline]);

  const postToFrame = (payload: any) => {
    iframeRef.current?.contentWindow?.postMessage(payload, '*');
  };

  const togglePlay = () => {
    if (isPlaying) {
      postToFrame({ type: 'PAUSE' });
      setIsPlaying(false);
    } else {
      postToFrame({ type: 'PLAY' });
      setIsPlaying(true);
    }
  };

  const handleSeek = (t: number) => {
    lastTimeRef.current = t;
    setCurrentTime(t);
    postToFrame({ type: 'SEEK', timeSec: t });
  };

  const handlePatchSubmit = async () => {
    if (!onPatchTimeline || !patchNote.trim() || isPatching) return;
    setIsPatching(true);
    try {
      await onPatchTimeline({
        timestampSec: currentTime,
        sceneId: selectedSceneId,
        userNote: patchNote.trim(),
        saveAsLearnedRule: saveAsRule,
      });
      setPatchNote('');
      setShowPatchBox(false);
    } finally {
      setIsPatching(false);
    }
  };

  const duration = Math.max(1, timeline.durationSec || 5);

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <div
        className={`relative mx-auto w-full ${
          compact ? 'max-w-[230px]' : 'max-w-[320px]'
        } aspect-[9/16] rounded-[2rem] overflow-hidden border border-white/15 bg-black shadow-2xl`}
      >
        <iframe
          ref={iframeRef}
          srcDoc={compiledHtml}
          sandbox="allow-scripts"
          allow="autoplay"
          title="Virali HyperFrames Preview"
          className="w-full h-full border-0 bg-black"
          onLoad={() => {
            postToFrame({ type: 'SET_MUTE', muted: sfxMuted });
            if (lastTimeRef.current > 0.05) {
              setTimeout(() => postToFrame({ type: 'SEEK', timeSec: lastTimeRef.current }), 40);
            }
          }}
        />

        {!isReady && (
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm flex items-center justify-center pointer-events-none">
            <Loader2 size={24} className="animate-spin text-purple-300" />
          </div>
        )}

        <button
          type="button"
          onClick={togglePlay}
          className="absolute bottom-3 left-3 w-10 h-10 rounded-full bg-black/75 border border-white/20 text-white flex items-center justify-center hover:bg-white/20 active:scale-95 transition-all backdrop-blur-md"
          title={isPlaying ? 'Пауза' : 'Воспроизвести'}
        >
          {isPlaying ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !sfxMuted;
            setSfxMuted(next);
            postToFrame({ type: 'SET_MUTE', muted: next });
          }}
          className="absolute bottom-3 left-14 w-9 h-9 rounded-full bg-black/65 border border-white/15 text-white/85 flex items-center justify-center hover:bg-white/20 active:scale-95 transition-all backdrop-blur-md"
          title={sfxMuted ? 'Включить SFX' : 'Выключить SFX'}
        >
          {sfxMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>

        <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[10px] font-mono text-white/90 backdrop-blur-md">
          {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
        </div>
      </div>

      {/* Scrubber with scene markers */}
      <div className="w-full max-w-[360px] mx-auto space-y-2">
        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSeek(0)}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-all"
            title="В начало"
          >
            <RotateCcw size={13} />
          </button>
          <div className="relative flex-1">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.05}
              value={Math.min(duration, currentTime)}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              className="w-full accent-purple-500 cursor-pointer h-1.5"
            />
            <div className="relative h-1.5 w-full mt-0.5">
              {(timeline.overlayScenes || []).map((sc) => {
                const leftPct = Math.min(98, (sc.startSec / duration) * 100);
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      handleSeek(sc.startSec);
                      setSelectedSceneId(sc.id);
                    }}
                    title={`${sc.type} (${sc.startSec.toFixed(1)}s)`}
                    className="absolute top-0 w-2 h-1.5 rounded-full bg-cyan-400 hover:scale-150 transition-transform"
                    style={{ left: `${leftPct}%` }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {onPatchTimeline && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowPatchBox((v) => !v)}
              className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-white/80 flex items-center justify-center gap-2 transition-all"
            >
              <Wrench size={13} className="text-purple-400" />
              <span>Исправить эту секунду ({currentTime.toFixed(1)}s)</span>
            </button>

            {showPatchBox && (
              <div className="p-3 rounded-2xl bg-[#0B1229]/95 border border-purple-500/30 space-y-2.5">
                <textarea
                  value={patchNote}
                  onChange={(e) => setPatchNote(e.target.value)}
                  placeholder="Напр.: сделай карточку крупнее и смести выше, чтобы не перекрывала лицо"
                  rows={2}
                  className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-purple-500"
                />
                <label className="flex items-center gap-2 text-[11px] text-white/75 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveAsRule}
                    onChange={(e) => setSaveAsRule(e.target.checked)}
                    className="accent-purple-500 rounded"
                  />
                  <Sparkles size={12} className="text-amber-400 shrink-0" />
                  <span>Запомнить правило в этом скилле навсегда</span>
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isPatching || !patchNote.trim()}
                    onClick={handlePatchSubmit}
                    className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    {isPatching ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    <span>Применить патч</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPatchBox(false)}
                    className="px-3 py-2 rounded-xl bg-white/5 text-xs text-white/60 hover:text-white"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
