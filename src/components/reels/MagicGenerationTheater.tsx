'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Flame,
  Grid3X3,
  Loader2,
  PenLine,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { ANGLE_MATRIX_CELLS, HUNT_STAGES } from '@/lib/reels/systemTemplates';
import type { AutoDirectorPlan, CriticReport } from '@/lib/ai/reelsEngine';

export type MagicAdjustTarget =
  | 'topic'
  | 'hunt'
  | 'angle'
  | 'template'
  | 'duration'
  | 'hook'
  | 'custom';

export interface MagicStreamState {
  phase:
    | 'idle'
    | 'profile'
    | 'strategy'
    | 'hooks'
    | 'draft'
    | 'critic'
    | 'polish'
    | 'saving'
    | 'done'
    | 'error';
  topic: string;
  profileMessage?: string;
  profileHighlights: string[];
  completeness?: number;
  strategy?: AutoDirectorPlan | null;
  hooks: Array<{ angle: string; text: string }>;
  selectedHook?: string;
  draftTitle?: string;
  draftWords?: number;
  draftSec?: number;
  critic?: CriticReport | null;
  stopHits: string[];
  polishMessage?: string;
  error?: string | null;
}

interface MagicGenerationTheaterProps {
  state: MagicStreamState;
  locale?: string;
  onAdjust?: (target: MagicAdjustTarget) => void;
  onCancel?: () => void;
}

const PHASE_ACCENT: Record<string, string> = {
  profile: 'from-purple-500 to-indigo-500',
  strategy: 'from-cyan-400 to-purple-500',
  hooks: 'from-fuchsia-500 to-amber-400',
  draft: 'from-purple-500 to-cyan-400',
  critic: 'from-emerald-400 to-cyan-400',
  polish: 'from-amber-400 to-emerald-400',
  saving: 'from-emerald-400 to-teal-300',
  done: 'from-emerald-400 to-cyan-400',
};

export function MagicGenerationTheater({
  state,
  locale = 'ru',
  onAdjust,
  onCancel,
}: MagicGenerationTheaterProps) {
  const [hookPreviewIdx, setHookPreviewIdx] = useState(0);
  const [scanCellIdx, setScanCellIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const isRunning = state.phase !== 'idle' && state.phase !== 'done' && state.phase !== 'error';

  useEffect(() => {
    if (!isRunning) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRunning]);

  useEffect(() => {
    if (state.strategy || !isRunning) return;
    const t = setInterval(() => {
      setScanCellIdx((i) => (i + 1) % ANGLE_MATRIX_CELLS.length);
    }, 220);
    return () => clearInterval(t);
  }, [state.strategy, isRunning]);

  useEffect(() => {
    if (state.hooks.length <= 1 || state.phase === 'done') return;
    const t = setInterval(() => {
      setHookPreviewIdx((i) => (i + 1) % state.hooks.length);
    }, 2000);
    return () => clearInterval(t);
  }, [state.hooks.length, state.phase]);

  const stageOrder = ['profile', 'strategy', 'hooks', 'draft', 'critic', 'polish', 'saving', 'done'];
  const currentIdx = Math.max(0, stageOrder.indexOf(state.phase));

  const profileDone = currentIdx >= 1 || state.profileHighlights.length > 0;
  const strategyDone = Boolean(state.strategy);
  const hooksDone = state.hooks.length > 0;
  const draftDone = Boolean(state.draftTitle) || currentIdx >= 4;
  const criticDone = Boolean(state.critic);

  const activeHunt = state.strategy
    ? HUNT_STAGES.find((h) => h.stage === state.strategy!.huntStage)
    : null;
  const activeAngle = state.strategy
    ? ANGLE_MATRIX_CELLS.find((a) => a.id === state.strategy!.angleCell)
    : null;

  const progressPct = (() => {
    switch (state.phase) {
      case 'profile': return 14;
      case 'strategy': return 32;
      case 'hooks': return 56;
      case 'draft': return 72;
      case 'critic': return 84;
      case 'polish': return 92;
      case 'saving': return 96;
      case 'done': return 100;
      default: return 8;
    }
  })();

  const accentGradient = PHASE_ACCENT[state.phase] || 'from-purple-500 to-cyan-400';

  const phaseHeadline = (() => {
    if (locale === 'en') {
      if (state.phase === 'profile') return 'Reading your style…';
      if (state.phase === 'strategy') return 'Picking the best angle…';
      if (state.phase === 'hooks') return 'Choosing a strong hook…';
      if (state.phase === 'draft') return 'Writing the script…';
      if (state.phase === 'critic') return 'Polishing the text…';
      if (state.phase === 'polish') return 'Making it punchier…';
      if (state.phase === 'saving') return 'Almost done…';
      return 'Creating your Reel…';
    }
    if (state.phase === 'profile') return 'Читаю ваш стиль…';
    if (state.phase === 'strategy') return 'Выбираю подачу…';
    if (state.phase === 'hooks') return 'Подбираю сильное начало…';
    if (state.phase === 'draft') return 'Пишу сценарий…';
    if (state.phase === 'critic') return 'Чищу лишние слова…';
    if (state.phase === 'polish') return 'Усиливаю ритм…';
    if (state.phase === 'saving') return 'Почти готово…';
    return 'Собираю ролик…';
  })();

  const renderEditButton = (target: MagicAdjustTarget, enabled: boolean) => {
    if (!onAdjust || !enabled) return null;
    return (
      <button
        type="button"
        onClick={() => onAdjust(target)}
        className="text-sm font-bold text-cyan-200 hover:text-white px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-cyan-500/25 border border-white/15 transition-all inline-flex items-center gap-1.5 shrink-0"
      >
        <PenLine size={14} />
        <span>{locale === 'en' ? 'Edit' : 'Изменить'}</span>
      </button>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98, y: 14 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: -10 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-[2rem] border border-white/15 bg-gradient-to-b from-[#0D1430]/95 to-[#060918]/95 p-6 sm:p-8 space-y-7 shadow-2xl relative overflow-hidden"
    >
      {/* Ambient Aura */}
      <motion.div
        animate={{ scale: [1, 1.15, 1], opacity: [0.35, 0.55, 0.35] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[500px] h-[260px] rounded-full bg-gradient-to-r from-purple-600/35 via-fuchsia-500/25 to-cyan-500/35 blur-[100px]"
      />

      {/* Orbital Core + Headline */}
      <div className="relative z-10 flex flex-col items-center text-center space-y-4">
        <div className="relative w-24 h-24 flex items-center justify-center">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0 rounded-full border-2 border-dashed border-purple-400/35"
          />
          <motion.div
            animate={{ rotate: -360 }}
            transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-2 rounded-full border-2 border-transparent border-t-cyan-300 border-r-purple-400"
          />
          <motion.div
            animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.7, 0.35] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className={`absolute inset-4 rounded-full bg-gradient-to-tr ${accentGradient} blur-lg`}
          />
          <motion.div
            animate={{ scale: [1, 1.08, 1] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
            className={`relative z-10 w-14 h-14 rounded-2xl bg-gradient-to-br ${accentGradient} flex items-center justify-center shadow-2xl`}
          >
            <Sparkles className="w-7 h-7 text-white" />
          </motion.div>
        </div>

        <AnimatePresence mode="wait">
          <motion.h2
            key={phaseHeadline}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="text-2xl sm:text-3xl font-black text-white leading-tight"
          >
            {phaseHeadline}
          </motion.h2>
        </AnimatePresence>

        {/* Clean Progress Bar */}
        <div className="w-full space-y-2 pt-1">
          <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden p-[2px]">
            <motion.div
              className={`h-full rounded-full bg-gradient-to-r ${accentGradient} relative overflow-hidden`}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            >
              <motion.div
                animate={{ x: ['-100%', '200%'] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
            </motion.div>
          </div>
          <div className="flex items-center justify-between text-sm font-bold text-white/60">
            <span>{elapsedSec} {locale === 'en' ? 'sec' : 'сек'}</span>
            <span className="text-cyan-300">{progressPct}%</span>
          </div>
        </div>
      </div>

      {/* Spacious Single-Column Blocks (Easy to Read on Any Screen) */}
      <div className="relative z-10 space-y-3.5">
        {/* 1. Style */}
        <div className={`p-5 rounded-3xl border flex items-center justify-between gap-4 ${
          profileDone ? 'bg-white/[0.05] border-emerald-400/30' : 'bg-purple-500/12 border-purple-400/45'
        }`}>
          <div className="flex items-center gap-3.5 min-w-0">
            {profileDone ? (
              <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
            ) : (
              <Loader2 size={22} className="text-purple-300 animate-spin shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-white">
                {locale === 'en' ? 'Your style' : 'Ваш стиль'}
              </p>
              <p className="text-sm text-white/65 truncate">
                {state.profileHighlights[0] || (locale === 'en' ? 'Loading…' : 'Подключаю…')}
              </p>
            </div>
          </div>
          <UserCheck size={20} className="text-cyan-300 shrink-0" />
        </div>

        {/* 2. Audience (Hunt) */}
        <div className={`p-5 rounded-3xl border space-y-3 ${
          strategyDone
            ? 'bg-white/[0.05] border-purple-400/35'
            : profileDone
              ? 'bg-purple-500/12 border-purple-400/45'
              : 'bg-white/[0.02] border-white/10 opacity-55'
        }`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {strategyDone ? (
                <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
              ) : profileDone ? (
                <Loader2 size={22} className="text-purple-300 animate-spin shrink-0" />
              ) : (
                <Target size={22} className="text-white/40 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-bold text-white">
                  {locale === 'en' ? 'Audience' : 'Аудитория'}
                </p>
                <p className="text-sm text-purple-200 font-semibold">
                  {activeHunt ? activeHunt.shortLabel : (locale === 'en' ? 'Selecting…' : 'Подбираю…')}
                </p>
              </div>
            </div>
            {renderEditButton('hunt', strategyDone)}
          </div>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((st) => (
              <div
                key={st}
                className={`flex-1 h-2.5 rounded-full transition-all ${
                  state.strategy?.huntStage === st
                    ? 'bg-gradient-to-r from-purple-400 to-fuchsia-400 shadow-[0_0_12px_rgba(192,132,252,0.8)]'
                    : 'bg-white/10'
                }`}
              />
            ))}
          </div>
        </div>

        {/* 3. Angle (TRIZ 3x3) */}
        <div className={`p-5 rounded-3xl border flex items-center justify-between gap-4 ${
          strategyDone
            ? 'bg-white/[0.05] border-cyan-400/35'
            : profileDone
              ? 'bg-cyan-500/12 border-cyan-400/45'
              : 'bg-white/[0.02] border-white/10 opacity-55'
        }`}>
          <div className="flex items-center gap-4 min-w-0">
            <div className="grid grid-cols-3 gap-1 shrink-0">
              {ANGLE_MATRIX_CELLS.map((cell, idx) => {
                const locked = state.strategy?.angleCell === cell.id;
                const scanning = !state.strategy && profileDone && idx === scanCellIdx;
                return (
                  <motion.div
                    key={cell.id}
                    animate={
                      locked
                        ? { scale: [1, 1.15, 1], opacity: 1 }
                        : scanning
                          ? { scale: 1.1, opacity: 0.9 }
                          : { scale: 1, opacity: 0.25 }
                    }
                    transition={locked ? { repeat: Infinity, duration: 2 } : { duration: 0.2 }}
                    className={`w-4 h-4 rounded-sm ${
                      locked
                        ? 'bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.95)]'
                        : scanning
                          ? 'bg-cyan-300'
                          : 'bg-white/20'
                    }`}
                  />
                );
              })}
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-white">
                {locale === 'en' ? 'Angle (TRIZ)' : 'Подача (ТРИЗ)'}
              </p>
              <p className="text-sm text-cyan-200 font-semibold">
                {activeAngle
                  ? `${activeAngle.levelLabel} · ${activeAngle.timeLabel}`
                  : (locale === 'en' ? 'Scanning…' : 'Выбираю…')}
              </p>
            </div>
          </div>
          {renderEditButton('angle', strategyDone)}
        </div>

        {/* 4. Format */}
        <div className={`p-5 rounded-3xl border flex items-center justify-between gap-4 ${
          strategyDone
            ? 'bg-white/[0.05] border-amber-400/35'
            : profileDone
              ? 'bg-amber-500/10 border-amber-400/35'
              : 'bg-white/[0.02] border-white/10 opacity-55'
        }`}>
          <div className="flex items-center gap-3.5 min-w-0">
            {strategyDone ? (
              <Flame size={22} className="text-amber-300 shrink-0" />
            ) : (
              <Grid3X3 size={22} className="text-white/40 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-white">
                {locale === 'en' ? 'Format' : 'Формат'}
              </p>
              <p className="text-sm text-amber-200 font-semibold truncate">
                {state.strategy
                  ? `${state.strategy.templateName} · ${state.strategy.durationSec}с`
                  : (locale === 'en' ? 'Choosing…' : 'Выбираю…')}
              </p>
            </div>
          </div>
          {renderEditButton('template', strategyDone)}
        </div>

        {/* 5. Hook Preview */}
        <div className={`p-5 rounded-3xl border space-y-3 ${
          hooksDone
            ? 'bg-white/[0.05] border-fuchsia-400/35'
            : strategyDone
              ? 'bg-fuchsia-500/10 border-fuchsia-400/40'
              : 'bg-white/[0.02] border-white/10 opacity-55'
        }`}>
          <div className="flex items-center gap-3">
            {hooksDone ? (
              <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
            ) : strategyDone ? (
              <Loader2 size={22} className="text-fuchsia-300 animate-spin shrink-0" />
            ) : (
              <Wand2 size={22} className="text-white/40 shrink-0" />
            )}
            <p className="text-base sm:text-lg font-bold text-white">
              {locale === 'en' ? 'Opening hook' : 'Начало ролика'}
            </p>
          </div>
          <AnimatePresence mode="wait">
            {hooksDone ? (
              <motion.p
                key={hookPreviewIdx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="text-base text-white/95 leading-relaxed bg-black/40 p-4 rounded-2xl border border-white/10"
              >
                «{state.hooks[hookPreviewIdx]?.text}»
              </motion.p>
            ) : (
              <p className="text-sm text-white/55">
                {locale === 'en' ? 'Preparing 5 options…' : 'Готовлю 5 вариантов…'}
              </p>
            )}
          </AnimatePresence>
        </div>

        {/* 6. Quality Score */}
        <div className={`p-5 rounded-3xl border flex items-center justify-between gap-4 ${
          criticDone
            ? 'bg-emerald-500/12 border-emerald-400/45'
            : draftDone
              ? 'bg-white/[0.06] border-cyan-400/40'
              : 'bg-white/[0.02] border-white/10 opacity-55'
        }`}>
          <div className="flex items-center gap-3.5">
            {criticDone ? (
              <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
            ) : draftDone ? (
              <Loader2 size={22} className="text-cyan-300 animate-spin shrink-0" />
            ) : (
              <ShieldCheck size={22} className="text-white/40 shrink-0" />
            )}
            <p className="text-base sm:text-lg font-bold text-white">
              {locale === 'en' ? 'Quality check' : 'Проверка качества'}
            </p>
          </div>
          {state.critic && (
            <motion.span
              initial={{ scale: 0.75, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="px-4 py-1.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-base font-black text-emerald-200"
            >
              {state.critic.overallScore.toFixed(1)} / 10
            </motion.span>
          )}
        </div>
      </div>

      {onCancel && isRunning && (
        <div className="relative z-10 flex justify-center">
          <button
            type="button"
            onClick={onCancel}
            className="text-sm font-bold text-white/55 hover:text-white px-5 py-2.5 rounded-xl hover:bg-white/5 transition-all"
          >
            {locale === 'en' ? 'Stop' : 'Остановить'}
          </button>
        </div>
      )}
    </motion.div>
  );
}
