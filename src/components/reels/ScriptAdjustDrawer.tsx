'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  Flame,
  Grid3X3,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  Wand2,
  X,
} from 'lucide-react';
import { ANGLE_MATRIX_CELLS, HUNT_STAGES } from '@/lib/reels/systemTemplates';
import { VoiceMicButton } from '@/components/ui/VoiceMicButton';
import type { AngleCell, HuntStage, ScriptTemplate } from '@/lib/types/expertProfile';
import type { MagicAdjustTarget } from './MagicGenerationTheater';

interface ScriptAdjustDrawerProps {
  isOpen: boolean;
  target: MagicAdjustTarget;
  onClose: () => void;
  locale?: string;
  topic: string;
  huntStage: HuntStage;
  angleCell: AngleCell;
  templateId: string;
  durationSec: 15 | 30 | 45 | 60;
  templates: ScriptTemplate[];
  hookVariants: Array<{ angle: string; text: string }>;
  activeHookText: string;
  isBusy?: boolean;
  onSelectHookInstant: (hookText: string) => void;
  onGenerateMoreHooks: () => void;
  onVoiceRewrite: (instruction: string) => void;
  onRebuild: (params: {
    topic: string;
    huntStage: HuntStage;
    angleCell: AngleCell;
    templateId: string;
    durationSec: 15 | 30 | 45 | 60;
    changedTopic: boolean;
  }) => void;
}

const QUICK_REWRITES_RU = [
  'Сделай на 20% короче и динамичнее',
  'Убери официоз, говори проще и живее',
  'Усиль FOMO и цену бездействия',
  'Сделай подачу мягче и эмпатичнее',
  'Добавь конкретный бытовой пример',
];

const QUICK_REWRITES_EN = [
  'Make it 20% shorter and punchier',
  'Make it sound more natural and conversational',
  'Strengthen FOMO and cost of inaction',
  'Make the tone warmer and more empathetic',
  'Add a concrete everyday example',
];

export function ScriptAdjustDrawer({
  isOpen,
  target,
  onClose,
  locale = 'ru',
  topic,
  huntStage,
  angleCell,
  templateId,
  durationSec,
  templates,
  hookVariants,
  activeHookText,
  isBusy = false,
  onSelectHookInstant,
  onGenerateMoreHooks,
  onVoiceRewrite,
  onRebuild,
}: ScriptAdjustDrawerProps) {
  const [tab, setTab] = useState<MagicAdjustTarget>(target);
  const [draftTopic, setDraftTopic] = useState(topic);
  const [draftHunt, setDraftHunt] = useState<HuntStage>(huntStage);
  const [draftAngle, setDraftAngle] = useState<AngleCell>(angleCell);
  const [draftTpl, setDraftTpl] = useState(templateId);
  const [draftDur, setDraftDur] = useState<15 | 30 | 45 | 60>(durationSec);
  const [instruction, setInstruction] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(target);
      setDraftTopic(topic);
      setDraftHunt(huntStage);
      setDraftAngle(angleCell);
      setDraftTpl(templateId);
      setDraftDur(durationSec);
      setVoiceError(null);
    }
  }, [isOpen, target, topic, huntStage, angleCell, templateId, durationSec]);

  const strategyChanged =
    draftTopic.trim() !== topic.trim() ||
    draftHunt !== huntStage ||
    draftAngle !== angleCell ||
    draftTpl !== templateId ||
    draftDur !== durationSec;

  const tabs: Array<{ id: MagicAdjustTarget; label: string; icon: any }> = [
    { id: 'custom', label: locale === 'en' ? 'Instruction' : 'Своя правка', icon: Sparkles },
    { id: 'hook', label: locale === 'en' ? 'Hook' : 'Хук', icon: Wand2 },
    { id: 'topic', label: locale === 'en' ? 'Topic' : 'Тема', icon: RefreshCw },
    { id: 'hunt', label: locale === 'en' ? 'Hunt' : 'Хант', icon: Target },
    { id: 'angle', label: locale === 'en' ? 'TRIZ' : 'ТРИЗ', icon: Grid3X3 },
    { id: 'template', label: locale === 'en' ? 'Format' : 'Формат', icon: Flame },
    { id: 'duration', label: locale === 'en' ? 'Length' : 'Длина', icon: Clock },
  ];

  const quickRewrites = locale === 'en' ? QUICK_REWRITES_EN : QUICK_REWRITES_RU;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-lg flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#090E24] border border-white/15 p-5 sm:p-6 space-y-5 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
                  {locale === 'en' ? 'Fine-tune AI choice' : 'Гибкая правка'}
                </p>
                <h3 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                  {locale === 'en'
                    ? 'Tell AI what to change'
                    : 'Измените то, что не зашло'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`px-4 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 shrink-0 transition-all border ${
                      active
                        ? 'bg-purple-600/30 border-purple-400 text-white'
                        : 'bg-white/[0.04] border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    <Icon size={15} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {voiceError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-sm text-red-200">
                {voiceError}
              </div>
            )}

            {/* CUSTOM VOICE/TEXT INSTRUCTION */}
            {tab === 'custom' && (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <label className="text-sm font-bold text-white/85 block">
                    {locale === 'en'
                      ? 'Say or write what to fix in the script'
                      : 'Надиктуйте голосом или напишите, что поправить'}
                  </label>
                  <div className="relative">
                    <textarea
                      rows={3}
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      placeholder={
                        locale === 'en'
                          ? 'E.g.: Remove the aggressive tone, add a real-life example, keep it under 30 seconds...'
                          : 'Например: убери жёсткость, добавь живой пример из практики, сделай концовку мягче…'
                      }
                      className="w-full rounded-2xl bg-black/45 border border-white/15 px-4 py-3.5 pr-16 text-base text-white placeholder:text-white/35 focus:outline-none focus:border-purple-400 leading-relaxed"
                    />
                    <div className="absolute right-3 bottom-3">
                      <VoiceMicButton
                        locale={locale}
                        size="md"
                        onTranscript={(txt) =>
                          setInstruction((prev) => (prev ? `${prev.trim()} ${txt}` : txt))
                        }
                        onError={(msg) => setVoiceError(msg)}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {quickRewrites.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setInstruction(q)}
                      className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-purple-500/20 border border-white/10 text-sm text-white/85"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={!instruction.trim() || isBusy}
                  onClick={() => {
                    onVoiceRewrite(instruction.trim());
                    setInstruction('');
                  }}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  {isBusy ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                  <span>
                    {locale === 'en' ? 'Apply edit (2 CR)' : 'Применить правку (2 CR)'}
                  </span>
                </button>
              </div>
            )}

            {/* HOOKS */}
            {tab === 'hook' && (
              <div className="space-y-3">
                <p className="text-sm text-white/70">
                  {locale === 'en'
                    ? 'Switch between ready hooks instantly for free (0 CR).'
                    : 'Мгновенная замена хука из готовых вариантов — бесплатно (0 CR).'}
                </p>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {hookVariants.map((hv, idx) => {
                    const active = hv.text === activeHookText;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          onSelectHookInstant(hv.text);
                          onClose();
                        }}
                        className={`w-full p-4 rounded-2xl border text-left transition-all ${
                          active
                            ? 'bg-purple-600/25 border-purple-400 text-white'
                            : 'bg-white/[0.04] border-white/10 text-white/90 hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-purple-300 mb-1.5">
                          <span>{hv.angle}</span>
                          {active && <span className="text-emerald-300">{locale === 'en' ? 'Active' : 'Выбран'}</span>}
                        </div>
                        <p className="text-sm sm:text-base leading-relaxed">{hv.text}</p>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onGenerateMoreHooks}
                  className="w-full py-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/15 text-sm font-bold text-cyan-300 flex items-center justify-center gap-2"
                >
                  {isBusy ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
                  <span>{locale === 'en' ? 'Generate 5 more hooks (2 CR)' : 'Придумать ещё 5 хуков (2 CR)'}</span>
                </button>
              </div>
            )}

            {/* TOPIC */}
            {tab === 'topic' && (
              <div className="space-y-3">
                <label className="text-sm font-bold text-white/85 block">
                  {locale === 'en'
                    ? 'Edit topic or dictate a new angle'
                    : 'Измените тему или надиктуйте новую голосом'}
                </label>
                <div className="relative">
                  <textarea
                    rows={3}
                    value={draftTopic}
                    onChange={(e) => setDraftTopic(e.target.value)}
                    className="w-full rounded-2xl bg-black/45 border border-white/15 px-4 py-3.5 pr-16 text-base text-white focus:outline-none focus:border-cyan-400 leading-relaxed"
                  />
                  <div className="absolute right-3 bottom-3">
                    <VoiceMicButton
                      locale={locale}
                      size="md"
                      onTranscript={(txt) => setDraftTopic(txt)}
                      onError={(msg) => setVoiceError(msg)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* HUNT */}
            {tab === 'hunt' && (
              <div className="space-y-2.5">
                {HUNT_STAGES.map((h) => {
                  const active = draftHunt === h.stage;
                  return (
                    <button
                      key={h.stage}
                      type="button"
                      onClick={() => setDraftHunt(h.stage)}
                      className={`w-full p-4 rounded-2xl border text-left transition-all ${
                        active
                          ? 'bg-purple-600/25 border-purple-400 text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/85 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-sm font-bold gap-2">
                        <span>{h.title}</span>
                        <span className="text-xs text-purple-300 shrink-0">{h.shortLabel}</span>
                      </div>
                      <p className="text-sm text-white/60 mt-1 leading-snug">{h.goal}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* TRIZ 3x3 */}
            {tab === 'angle' && (
              <div className="grid grid-cols-3 gap-2.5">
                {ANGLE_MATRIX_CELLS.map((cell) => {
                  const active = draftAngle === cell.id;
                  return (
                    <button
                      key={cell.id}
                      type="button"
                      onClick={() => setDraftAngle(cell.id)}
                      className={`p-3.5 rounded-2xl border text-left transition-all ${
                        active
                          ? 'bg-cyan-500/25 border-cyan-300 text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/80 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="text-xs font-black uppercase text-cyan-300">
                        {cell.levelLabel}
                      </div>
                      <div className="text-sm font-bold mt-0.5">{cell.timeLabel}</div>
                      <p className="text-xs text-white/60 mt-1 leading-snug line-clamp-2">{cell.hint}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* TEMPLATE */}
            {tab === 'template' && (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {templates.map((tpl) => {
                  const active = draftTpl === tpl.id;
                  const fitsHunt = tpl.recommended_hunt_stages?.includes(draftHunt);
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setDraftTpl(tpl.id)}
                      className={`w-full p-4 rounded-2xl border text-left transition-all ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/85 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{tpl.name}</span>
                        {fitsHunt && (
                          <span className="text-xs px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold shrink-0">
                            под Хант {draftHunt}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-white/60 mt-1 leading-snug">{tpl.description}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* DURATION */}
            {tab === 'duration' && (
              <div className="grid grid-cols-4 gap-2">
                {([15, 30, 45, 60] as const).map((sec) => {
                  const active = draftDur === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDraftDur(sec)}
                      className={`py-4 rounded-2xl border text-sm font-black transition-all ${
                        active
                          ? 'bg-cyan-500 text-black border-cyan-300'
                          : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/[0.08]'
                      }`}
                    >
                      {sec}с
                    </button>
                  );
                })}
              </div>
            )}

            {/* Footer Rebuild Action for strategy tabs */}
            {tab !== 'custom' && tab !== 'hook' && (
              <button
                type="button"
                disabled={isBusy || !draftTopic.trim()}
                onClick={() => {
                  onRebuild({
                    topic: draftTopic.trim(),
                    huntStage: draftHunt,
                    angleCell: draftAngle,
                    templateId: draftTpl,
                    durationSec: draftDur,
                    changedTopic: draftTopic.trim() !== topic.trim(),
                  });
                  onClose();
                }}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {isBusy ? <Loader2 size={17} className="animate-spin" /> : <RefreshCw size={17} />}
                <span>
                  {strategyChanged
                    ? locale === 'en'
                      ? 'Rebuild script with new choice (15 CR)'
                      : 'Пересобрать сценарий с новым выбором (15 CR)'
                    : locale === 'en'
                      ? 'Rebuild script (15 CR)'
                      : 'Пересобрать заново (15 CR)'}
                </span>
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
