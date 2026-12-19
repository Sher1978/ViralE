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

  // Animated 3x3 scan cursor while Auto-Director is choosing
  useEffect(() => {
    if (state.strategy || !isRunning) return;
    const t = setInterval(() => {
      setScanCellIdx((i) => (i + 1) % ANGLE_MATRIX_CELLS.length);
    }, 220);
    return () => clearInterval(t);
  }, [state.strategy, isRunning]);

  // Cycle through the real generated hooks once available
  useEffect(() => {
    if (state.hooks.length <= 1 || state.phase === 'done') return;
    const t = setInterval(() => {
      setHookPreviewIdx((i) => (i + 1) % state.hooks.length);
    }, 1800);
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
      case 'profile':
        return 14;
      case 'strategy':
        return 30;
      case 'hooks':
        return 56;
      case 'draft':
        return 70;
      case 'critic':
        return 82;
      case 'polish':
        return 92;
      case 'saving':
        return 96;
      case 'done':
        return 100;
      default:
        return 8;
    }
  })();

  const accentGradient = PHASE_ACCENT[state.phase] || 'from-purple-500 to-cyan-400';

  const phaseHeadline = (() => {
    if (locale === 'en') {
      if (state.phase === 'profile') return 'Tuning into your voice…';
      if (state.phase === 'strategy') return 'Choosing the strongest angle…';
      if (state.phase === 'hooks') return 'Crafting 5 scroll-stopping hooks…';
      if (state.phase === 'draft') return 'Writing your natural script…';
      if (state.phase === 'critic') return 'Polishing away cliches…';
      if (state.phase === 'polish') return 'Sharpening rhythm & punch…';
      if (state.phase === 'saving') return 'Almost ready…';
      return 'Creating your Reel…';
    }
    if (state.phase === 'profile') return 'Настраиваюсь на ваш стиль…';
    if (state.phase === 'strategy') return 'Подбираю лучший угол и формат…';
    if (state.phase === 'hooks') return 'Выбираю самый сильный хук из 5…';
    if (state.phase === 'draft') return 'Пишу живой сценарий без воды…';
    if (state.phase === 'critic') return 'Редактор убирает штампы…';
    if (state.phase === 'polish') return 'Усиливаю ритм и подачу…';
    if (state.phase === 'saving') return 'Почти готово…';
    return 'Создаю ваш сценарий…';
  })();

  const renderEditButton = (target: MagicAdjustTarget, enabled: boolean) => {
    if (!onAdjust || !enabled) return null;
    return (
      <button
        type="button"
        onClick={() => onAdjust(target)}
        className="text-xs font-semibold text-white/75 hover:text-white px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-cyan-500/20 border border-white/15 hover:border-cyan-400/50 transition-all inline-flex items-center gap-1.5 shrink-0"
      >
        <PenLine size={13} />
        <span>{locale === 'en' ? 'Edit' : 'Изменить'}</span>
      </button>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98, y: 16 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: -12 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-[2rem] border border-white/15 bg-gradient-to-b from-[#0D1430]/95 via-[#090E24]/95 to-[#060918]/95 p-6 sm:p-9 space-y-8 shadow-[0_24px_80px_rgba(0,0,0,0.65)] relative overflow-hidden"
    >
      {/* Living Ambient Auroras */}
      <motion.div
        animate={{
          scale: [1, 1.15, 1],
          opacity: [0.35, 0.55, 0.35],
        }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[300px] rounded-full bg-gradient-to-r from-purple-600/35 via-fuchsia-500/25 to-cyan-500/35 blur-[110px]"
      />
      <motion.div
        animate={{ x: [-30, 30, -30], opacity: [0.15, 0.28, 0.15] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -bottom-24 right-0 w-[340px] h-[240px] rounded-full bg-cyan-500/25 blur-[95px]"
      />

      {/* Cinematic Orbital Core + Live Headline */}
      <div className="relative z-10 flex flex-col items-center text-center space-y-5">
        <div className="relative w-28 h-28 flex items-center justify-center">
          {/* Outer Dashed Orbital Ring */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0 rounded-full border-2 border-dashed border-purple-400/35"
          />
          {/* Mid Counter-Rotating Glowing Arc */}
          <motion.div
            animate={{ rotate: -360 }}
            transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-2.5 rounded-full border-2 border-transparent border-t-cyan-300 border-r-purple-400 shadow-[0_0_24px_rgba(34,211,238,0.4)]"
          />
          {/* Soft Breathing Halo */}
          <motion.div
            animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.7, 0.35] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className={`absolute inset-4 rounded-full bg-gradient-to-tr ${accentGradient} blur-xl`}
          />
          {/* Orbiting Sparkle */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0 pointer-events-none"
          >
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-cyan-200 shadow-[0_0_12px_rgba(165,243,252,1)]" />
          </motion.div>
          {/* Central Core */}
          <motion.div
            animate={{ scale: [1, 1.07, 1] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
            className={`relative z-10 w-16 h-16 rounded-2xl bg-gradient-to-br ${accentGradient} flex items-center justify-center shadow-2xl`}
          >
            <Sparkles className="w-8 h-8 text-white drop-shadow-md" />
          </motion.div>
        </div>

        <div className="space-y-2 max-w-xl">
          <AnimatePresence mode="wait">
            <motion.h2
              key={phaseHeadline}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-tight"
            >
              {phaseHeadline}
            </motion.h2>
          </AnimatePresence>
          <p className="text-sm sm:text-base text-white/65 line-clamp-2 leading-relaxed">
            «{state.topic}»
          </p>
        </div>

        {/* Shimmering Progress Bar */}
        <div className="w-full max-w-xl space-y-2">
          <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden relative p-[2px]">
            <motion.div
              className={`h-full rounded-full bg-gradient-to-r ${accentGradient} relative overflow-hidden`}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            >
              <motion.div
                animate={{ x: ['-100%', '200%'] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
            </motion.div>
          </div>
          <div className="flex items-center justify-between text-xs font-semibold text-white/55">
            <span>{elapsedSec} {locale === 'en' ? 'sec' : 'сек'}</span>
            <span className="text-cyan-300 font-bold">{progressPct}%</span>
          </div>
        </div>
      </div>

      {/* Spacious, Readable Live Pipeline Cards */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Expert Portrait */}
        <motion.div
          layout
          className={`p-5 rounded-3xl border transition-all space-y-3 ${
            profileDone
              ? 'bg-white/[0.045] border-emerald-400/30'
              : 'bg-purple-500/12 border-purple-400/45 shadow-[0_0_24px_rgba(168,85,247,0.18)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-bold text-white">
              {profileDone ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : (
                <Loader2 size={18} className="text-purple-300 animate-spin shrink-0" />
              )}
              <UserCheck size={16} className="text-cyan-300 shrink-0" />
              <span>{locale === 'en' ? 'Your style & facts' : 'Ваш стиль и факты'}</span>
            </div>
            {typeof state.completeness === 'number' && (
              <span className="text-xs font-bold text-emerald-300">{state.completeness}%</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {state.profileHighlights.length > 0 ? (
              state.profileHighlights.slice(0, 3).map((h, i) => (
                <span
                  key={i}
                  className="text-xs font-medium px-3 py-1.5 rounded-xl bg-black/35 border border-white/10 text-white/85"
                >
                  {h}
                </span>
              ))
            ) : (
              <p className="text-sm text-white/50">
                {locale === 'en' ? 'Reading your portrait…' : 'Читаю портрет эксперта…'}
              </p>
            )}
          </div>
        </motion.div>

        {/* 2. Hunt Stage */}
        <motion.div
          layout
          className={`p-5 rounded-3xl border transition-all space-y-3 ${
            strategyDone
              ? 'bg-white/[0.045] border-purple-400/35'
              : profileDone
                ? 'bg-purple-500/12 border-purple-400/45 shadow-[0_0_24px_rgba(168,85,247,0.18)]'
                : 'bg-white/[0.02] border-white/10 opacity-60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-bold text-white">
              {strategyDone ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : profileDone ? (
                <Loader2 size={18} className="text-purple-300 animate-spin shrink-0" />
              ) : (
                <Target size={16} className="text-white/40 shrink-0" />
              )}
              <span>{locale === 'en' ? 'Audience stage (Hunt)' : 'Ступень Ханта'}</span>
            </div>
            {renderEditButton('hunt', strategyDone)}
          </div>

          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((st) => {
              const selected = state.strategy?.huntStage === st;
              return (
                <motion.div
                  key={st}
                  animate={selected ? { scaleY: [1, 1.3, 1] } : undefined}
                  transition={selected ? { duration: 1.8, repeat: Infinity } : undefined}
                  className={`flex-1 h-2.5 rounded-full transition-all ${
                    selected
                      ? 'bg-gradient-to-r from-purple-400 to-fuchsia-400 shadow-[0_0_14px_rgba(192,132,252,0.85)]'
                      : 'bg-white/10'
                  }`}
                />
              );
            })}
          </div>

          {activeHunt ? (
            <div className="space-y-1">
              <p className="text-sm font-bold text-purple-200">{activeHunt.title}</p>
              {state.strategy?.reason && (
                <p className="text-xs text-white/65 leading-relaxed">{state.strategy.reason}</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-white/50">
              {locale === 'en' ? 'Matching audience warmth…' : 'Определяю теплоту аудитории…'}
            </p>
          )}
        </motion.div>

        {/* 3. TRIZ 3x3 Matrix */}
        <motion.div
          layout
          className={`p-5 rounded-3xl border transition-all space-y-3 ${
            strategyDone
              ? 'bg-white/[0.045] border-cyan-400/35'
              : profileDone
                ? 'bg-cyan-500/12 border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                : 'bg-white/[0.02] border-white/10 opacity-60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-bold text-white">
              {strategyDone ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : profileDone ? (
                <Loader2 size={18} className="text-cyan-300 animate-spin shrink-0" />
              ) : (
                <Grid3X3 size={16} className="text-white/40 shrink-0" />
              )}
              <span>{locale === 'en' ? 'Angle (TRIZ 3×3)' : 'Матрица ТРИЗ 3×3'}</span>
            </div>
            {renderEditButton('angle', strategyDone)}
          </div>

          <div className="flex items-center gap-4">
            <div className="grid grid-cols-3 gap-1.5 shrink-0">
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
                          ? { scale: 1.12, opacity: 0.9 }
                          : { scale: 1, opacity: 0.28 }
                    }
                    transition={locked ? { repeat: Infinity, duration: 2 } : { duration: 0.2 }}
                    className={`w-5 h-5 rounded-md border ${
                      locked
                        ? 'bg-cyan-400 border-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.95)]'
                        : scanning
                          ? 'bg-cyan-400/70 border-cyan-200'
                          : 'bg-white/10 border-white/15'
                    }`}
                  />
                );
              })}
            </div>
            <div className="min-w-0 space-y-1">
              {activeAngle ? (
                <>
                  <p className="text-sm font-bold text-cyan-200">
                    {activeAngle.levelLabel} × {activeAngle.timeLabel}
                  </p>
                  <p className="text-xs text-white/65 leading-snug">{activeAngle.hint}</p>
                </>
              ) : (
                <p className="text-sm text-white/50">
                  {locale === 'en' ? 'Scanning 9 creative angles…' : 'Сканирую 9 углов подачи…'}
                </p>
              )}
            </div>
          </div>
        </motion.div>

        {/* 4. Format & Duration */}
        <motion.div
          layout
          className={`p-5 rounded-3xl border transition-all space-y-3 ${
            strategyDone
              ? 'bg-white/[0.045] border-amber-400/35'
              : profileDone
                ? 'bg-amber-500/10 border-amber-400/35'
                : 'bg-white/[0.02] border-white/10 opacity-60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-bold text-white">
              {strategyDone ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : profileDone ? (
                <Loader2 size={18} className="text-amber-300 animate-spin shrink-0" />
              ) : (
                <Flame size={16} className="text-white/40 shrink-0" />
              )}
              <span>{locale === 'en' ? 'Format & length' : 'Формат и длина'}</span>
            </div>
            {renderEditButton('template', strategyDone)}
          </div>

          {state.strategy ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-sm font-bold text-amber-200">
                {state.strategy.templateName}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm font-bold text-white/90">
                ~{state.strategy.durationSec} {locale === 'en' ? 'sec' : 'сек'}
              </span>
            </div>
          ) : (
            <p className="text-sm text-white/50">
              {locale === 'en' ? 'Picking viral structure…' : 'Подбираю рабочий формат…'}
            </p>
          )}
        </motion.div>

        {/* 5. Hook Carousel (Full width) */}
        <motion.div
          layout
          className={`p-5 rounded-3xl border transition-all space-y-3 md:col-span-2 ${
            hooksDone
              ? 'bg-white/[0.045] border-fuchsia-400/35'
              : strategyDone
                ? 'bg-fuchsia-500/10 border-fuchsia-400/40 shadow-[0_0_24px_rgba(217,70,239,0.16)]'
                : 'bg-white/[0.02] border-white/10 opacity-60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-bold text-white">
              {hooksDone ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : strategyDone ? (
                <Loader2 size={18} className="text-fuchsia-300 animate-spin shrink-0" />
              ) : (
                <Wand2 size={16} className="text-white/40 shrink-0" />
              )}
              <span>
                {locale === 'en' ? 'Choosing the best opening hook' : 'Лучший хук (первые 3 секунды)'}
              </span>
            </div>
            {hooksDone && (
              <span className="text-xs font-semibold text-emerald-300">
                {locale === 'en' ? '5 ready · free to swap' : '5 вариантов · смена бесплатно'}
              </span>
            )}
          </div>

          <AnimatePresence mode="wait">
            {hooksDone ? (
              <motion.div
                key={hookPreviewIdx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="p-4 rounded-2xl bg-black/45 border border-white/10 space-y-1.5"
              >
                <span className="text-xs font-bold text-fuchsia-300">
                  {state.hooks[hookPreviewIdx]?.angle}
                </span>
                <p className="text-sm sm:text-base text-white leading-relaxed font-medium">
                  «{state.hooks[hookPreviewIdx]?.text}»
                </p>
              </motion.div>
            ) : (
              <p className="text-sm text-white/50">
                {strategyDone
                  ? locale === 'en'
                    ? 'Writing 5 distinct opening lines and your full script…'
                    : 'Пишу 5 сильных начал и полный текст ролика…'
                  : locale === 'en'
                    ? 'Waiting for strategy lock…'
                    : 'Сначала закреплю стратегию ролика…'}
              </p>
            )}
          </AnimatePresence>
        </motion.div>

        {/* 6. Editor Check (Full width) */}
        <motion.div
          layout
          className={`p-5 rounded-3xl border transition-all space-y-2 md:col-span-2 ${
            criticDone
              ? 'bg-emerald-500/12 border-emerald-400/45 shadow-[0_0_30px_rgba(16,185,129,0.18)]'
              : draftDone
                ? 'bg-white/[0.06] border-cyan-400/40'
                : 'bg-white/[0.02] border-white/10 opacity-60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-bold text-white">
              {criticDone ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : draftDone ? (
                <Loader2 size={18} className="text-cyan-300 animate-spin shrink-0" />
              ) : (
                <ShieldCheck size={16} className="text-white/40 shrink-0" />
              )}
              <span>
                {locale === 'en' ? 'Editor quality check' : 'Проверка редактора'}
              </span>
            </div>
            {state.critic && (
              <motion.span
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                className="px-3.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-sm font-black text-emerald-200"
              >
                {state.critic.overallScore.toFixed(1)} / 10
              </motion.span>
            )}
          </div>
          <p className="text-sm text-white/75 leading-relaxed">
            {state.critic
              ? state.polishMessage || state.critic.verdict
              : draftDone
                ? locale === 'en'
                  ? 'Checking natural speech and removing cliches…'
                  : 'Проверяю естественность речи и убираю клише…'
                : locale === 'en'
                  ? 'Will review right after the draft is ready.'
                  : 'Проверю текст сразу после сборки черновика.'}
          </p>
        </motion.div>
      </div>

      {onCancel && isRunning && (
        <div className="relative z-10 flex justify-center">
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-semibold text-white/45 hover:text-white/85 px-4 py-2 rounded-xl hover:bg-white/5 transition-all"
          >
            {locale === 'en' ? 'Cancel generation' : 'Остановить'}
          </button>
        </div>
      )}
    </motion.div>
  );
}
