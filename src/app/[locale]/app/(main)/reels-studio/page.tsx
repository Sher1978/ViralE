'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useRouter, Link } from '@/navigation';
import {
  Sparkles,
  Loader2,
  UserCheck,
  Flame,
  Layers,
  Grid3X3,
  Video,
  Scissors,
  Bot,
  Film,
  PenTool,
  Wand2,
  Plus,
  CheckCircle2,
  AlertCircle,
  MessageSquareQuote,
  RefreshCw,
  BookmarkPlus,
  ChevronDown,
  SlidersHorizontal,
  Clock,
  Target,
  Mic,
} from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { ExpertPortraitModal } from '@/components/experts/ExpertPortraitModal';
import { VoiceMicButton } from '@/components/ui/VoiceMicButton';
import {
  MagicGenerationTheater,
  type MagicAdjustTarget,
  type MagicStreamState,
} from '@/components/reels/MagicGenerationTheater';
import { ScriptAdjustDrawer } from '@/components/reels/ScriptAdjustDrawer';
import {
  ANGLE_MATRIX_CELLS,
  HUNT_STAGES,
  SYSTEM_SCRIPT_TEMPLATES,
} from '@/lib/reels/systemTemplates';
import { trackEvent } from '@/lib/analytics';
import type {
  AngleCell,
  ExpertProfile,
  HuntStage,
  ScriptTemplate,
} from '@/lib/types/expertProfile';
import type {
  AutoDirectorPlan,
  GeneratedReelsScript,
  ReelsProgressEvent,
} from '@/lib/ai/reelsEngine';

type StudioMode = 'magic' | 'single' | 'sprint' | 'pain_mining';

const INITIAL_MAGIC_STATE: MagicStreamState = {
  phase: 'idle',
  topic: '',
  profileHighlights: [],
  hooks: [],
  stopHits: [],
};

function ReelsStudioContent() {
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<StudioMode>('magic');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Expert profiles state
  const [experts, setExperts] = useState<ExpertProfile[]>([]);
  const [activeExpert, setActiveExpert] = useState<ExpertProfile | null>(null);
  const [maxExperts, setMaxExperts] = useState(1);
  const [portraitOpen, setPortraitOpen] = useState(false);

  // Templates state
  const [templates, setTemplates] = useState<ScriptTemplate[]>(SYSTEM_SCRIPT_TEMPLATES);
  const [tplFilter, setTplFilter] = useState<'all' | 'fomo' | 'other' | 'custom'>('all');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(SYSTEM_SCRIPT_TEMPLATES[0].id);
  const [showNewTplModal, setShowNewTplModal] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplHookFormula, setNewTplHookFormula] = useState('');

  // Coordinates (auto-selected in magic mode, editable in drawer or advanced mode)
  const [topic, setTopic] = useState(() => searchParams.get('topic') || '');
  const [huntStage, setHuntStage] = useState<HuntStage>(() => {
    const p = Number(searchParams.get('hunt'));
    return p >= 1 && p <= 5 ? (p as HuntStage) : 2;
  });
  const [angleCell, setAngleCell] = useState<AngleCell>(() => {
    const a = searchParams.get('angle') as AngleCell | null;
    return a && ANGLE_MATRIX_CELLS.some((c) => c.id === a) ? a : 'system_present';
  });
  const [durationSec, setDurationSec] = useState<15 | 30 | 45 | 60>(45);

  // Magic stream state
  const [magicState, setMagicState] = useState<MagicStreamState>(INITIAL_MAGIC_STATE);
  const [activeStrategy, setActiveStrategy] = useState<AutoDirectorPlan | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<MagicAdjustTarget>('custom');
  const [quickInstruction, setQuickInstruction] = useState('');
  const [scriptView, setScriptView] = useState<'monologue' | 'blocks'>('monologue');
  const abortRef = useRef<AbortController | null>(null);
  const autoStartedRef = useRef(false);

  // Generation state
  const [loading, setLoading] = useState(false);
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultScript, setResultScript] = useState<GeneratedReelsScript | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [versionId, setVersionId] = useState<string | null>(null);

  // Sprint & Pain Mining state
  const [sprintItems, setSprintItems] = useState<any[]>([]);
  const [rawFeedback, setRawFeedback] = useState('');
  const [minedTopics, setMinedTopics] = useState<any[]>([]);

  const loadInitial = useCallback(async () => {
    try {
      const [expRes, tplRes] = await Promise.all([
        fetch('/api/experts'),
        fetch('/api/templates'),
      ]);
      let loadedExperts: ExpertProfile[] = [];
      let loadedActive: ExpertProfile | null = null;
      if (expRes.ok) {
        const expData = await expRes.json();
        loadedExperts = expData.experts || [];
        setExperts(loadedExperts);
        setMaxExperts(expData.maxExpertProfiles || 1);
        loadedActive = loadedExperts.find((e) => e.is_default) || loadedExperts[0] || null;
        setActiveExpert(loadedActive);
      }
      if (tplRes.ok) {
        const tplData = await tplRes.json();
        if (Array.isArray(tplData.templates) && tplData.templates.length > 0) {
          setTemplates(tplData.templates);
          setSelectedTemplateId(tplData.templates[0].id);
        }
      }
      return loadedActive;
    } catch {
      return null;
    }
  }, []);

  const handleRunMagic = useCallback(
    async (opts?: {
      topicOverride?: string;
      expertOverride?: ExpertProfile | null;
      overrides?: {
        huntStage?: HuntStage;
        angleCell?: AngleCell;
        templateId?: string;
        durationSec?: 15 | 30 | 45 | 60;
      };
    }) => {
      const runTopic = (opts?.topicOverride ?? topic).trim();
      if (!runTopic) {
        setError(
          locale === 'en'
            ? 'Enter or dictate a topic for your Reel.'
            : 'Введите или надиктуйте голосом тему для ролика.'
        );
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setMode('magic');
      setShowAdvanced(false);
      setError(null);
      setResultScript(null);
      setLoading(true);
      setTopic(runTopic);
      setMagicState({
        phase: 'profile',
        topic: runTopic,
        profileHighlights: [],
        hooks: [],
        stopHits: [],
      });

      trackEvent('reels_magic_started', {
        hasOverrides: Boolean(opts?.overrides && Object.keys(opts.overrides).length > 0),
        locale,
      });

      try {
        const res = await fetch('/api/reels/generate-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            topic: runTopic,
            expertId: opts?.expertOverride?.id ?? activeExpert?.id,
            overrides: opts?.overrides || {},
            locale,
          }),
        });

        if (!res.ok || !res.body) {
          const errJson = await res.json().catch(() => ({}));
          if (res.status === 402 || res.status === 400 || res.status === 401) {
            throw new Error(errJson?.error || 'Generation failed');
          }
          // Fallback to standard non-stream endpoint
          const fallbackRes = await fetch('/api/reels/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              mode: 'single',
              expertId: opts?.expertOverride?.id ?? activeExpert?.id,
              topic: runTopic,
              huntStage: opts?.overrides?.huntStage ?? huntStage,
              angleCell: opts?.overrides?.angleCell ?? angleCell,
              templateId: opts?.overrides?.templateId ?? selectedTemplateId,
              durationSec: opts?.overrides?.durationSec ?? durationSec,
              locale,
            }),
          });
          const fallbackData = await fallbackRes.json();
          if (!fallbackRes.ok || !fallbackData.success) {
            throw new Error(fallbackData.error || 'Generation failed');
          }
          setResultScript(fallbackData.script);
          setProjectId(fallbackData.projectId || null);
          setVersionId(fallbackData.versionId || null);
          setHuntStage(fallbackData.script.huntStage);
          setAngleCell(fallbackData.script.angleCell);
          setMagicState((s) => ({ ...s, phase: 'done' }));
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let gotDone = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const chunk of parts) {
            const line = chunk
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!line) continue;
            const rawJson = line.replace(/^data:\s*/, '').trim();
            if (!rawJson) continue;

            let event: ReelsProgressEvent;
            try {
              event = JSON.parse(rawJson);
            } catch {
              continue;
            }

            if (event.stage === 'profile') {
              setMagicState((s) => ({
                ...s,
                phase: 'strategy',
                profileMessage: event.message,
                profileHighlights: event.highlights,
                completeness: event.completeness,
              }));
            } else if (event.stage === 'strategy') {
              setActiveStrategy(event.plan);
              setHuntStage(event.plan.huntStage);
              setAngleCell(event.plan.angleCell);
              setSelectedTemplateId(event.plan.templateId);
              setDurationSec(event.plan.durationSec);
              setMagicState((s) => ({
                ...s,
                phase: 'strategy',
                strategy: event.plan,
              }));
            } else if (event.stage === 'hooks') {
              setMagicState((s) => ({
                ...s,
                phase: 'hooks',
                hooks: event.hooks,
                selectedHook: event.selectedHook,
              }));
            } else if (event.stage === 'draft') {
              setMagicState((s) => ({
                ...s,
                phase: 'critic',
                draftTitle: event.title,
                draftWords: event.wordCount,
                draftSec: event.estimatedSec,
              }));
            } else if (event.stage === 'critic') {
              setMagicState((s) => ({
                ...s,
                phase: 'critic',
                critic: event.critic,
                stopHits: event.stopHits,
              }));
            } else if (event.stage === 'polish') {
              setMagicState((s) => ({
                ...s,
                phase: 'polish',
                polishMessage: event.message,
                critic: s.critic
                  ? { ...s.critic, overallScore: event.newScore, wasPolished: true }
                  : s.critic,
              }));
            } else if (event.stage === 'saving') {
              setMagicState((s) => ({ ...s, phase: 'saving' }));
            } else if (event.stage === 'done') {
              gotDone = true;
              setActiveStrategy(event.strategy);
              setHuntStage(event.script.huntStage);
              setAngleCell(event.script.angleCell);
              if (event.script.templateId) setSelectedTemplateId(event.script.templateId);
              setResultScript(event.script);
              setProjectId(event.projectId || null);
              setVersionId(event.versionId || null);
              setMagicState((s) => ({ ...s, phase: 'done' }));
              trackEvent('reels_magic_completed', {
                score: event.script.critic.overallScore,
                huntStage: event.script.huntStage,
                angleCell: event.script.angleCell,
              });
            } else if (event.stage === 'error') {
              throw new Error(event.error || 'Generation failed');
            }
          }
        }

        if (!gotDone && !controller.signal.aborted) {
          throw new Error(
            locale === 'en'
              ? 'Stream ended before finishing. Please try again.'
              : 'Поток генерации прервался. Попробуйте ещё раз.'
          );
        }
      } catch (e: any) {
        if (controller.signal.aborted) {
          setMagicState(INITIAL_MAGIC_STATE);
          return;
        }
        setError(e.message || 'Ошибка генерации');
        setMagicState((s) => ({ ...s, phase: 'error', error: e.message }));
      } finally {
        setLoading(false);
      }
    },
    [activeExpert?.id, angleCell, durationSec, huntStage, locale, selectedTemplateId, topic]
  );

  useEffect(() => {
    let cancelled = false;
    loadInitial().then((loadedExpert) => {
      if (cancelled) return;
      const urlTopic = searchParams.get('topic')?.trim();
      const shouldAutostart = searchParams.get('autostart') === '1';
      if (urlTopic && shouldAutostart && !autoStartedRef.current) {
        autoStartedRef.current = true;
        handleRunMagic({ topicOverride: urlTopic, expertOverride: loadedExpert });
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredTemplates = useMemo(() => {
    return templates.filter((t) => {
      if (tplFilter === 'fomo') return t.category === 'fomo';
      if (tplFilter === 'custom') return !t.is_system;
      if (tplFilter === 'other') return t.category !== 'fomo' && t.is_system;
      return true;
    });
  }, [templates, tplFilter]);

  const handleGenerateSingle = async () => {
    if (!topic.trim()) {
      setError('Введите тему ролика или выберите её из Банка тем.');
      return;
    }
    await handleRunMagic({
      topicOverride: topic.trim(),
      overrides: {
        huntStage,
        angleCell,
        templateId: selectedTemplateId,
        durationSec,
      },
    });
  };

  const handleMoreHooks = async () => {
    if (!resultScript) return;
    setRefining(true);
    setError(null);
    try {
      const res = await fetch('/api/reels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'hooks_ab',
          expertId: activeExpert?.id,
          huntStage,
          currentScript: resultScript,
          projectId,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Ошибка генерации хуков');
      setResultScript({ ...resultScript, hookVariants: data.hooks || [] });
      trackEvent('reels_more_hooks');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefining(false);
    }
  };

  const handleQuickRewrite = async (instruction: string) => {
    if (!resultScript || !instruction.trim()) return;
    setRefining(true);
    setError(null);
    trackEvent('reels_adjust_rewrite', { length: instruction.length });
    try {
      const res = await fetch('/api/reels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'rewrite',
          expertId: activeExpert?.id,
          instruction: instruction.trim(),
          currentScript: {
            hook: resultScript.hook,
            body: resultScript.body,
            triz_inversion: resultScript.triz_inversion,
            cta: resultScript.cta,
          },
          projectId,
          versionId,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Ошибка редактирования');
      const updated = data.script;
      const fullMonologue = [
        updated.hook?.words,
        updated.body?.words,
        updated.triz_inversion?.words,
        updated.cta?.words,
      ]
        .filter(Boolean)
        .join('\n\n');
      const wordCount = fullMonologue.trim().split(/\s+/).filter(Boolean).length;
      setResultScript({
        ...resultScript,
        ...updated,
        fullMonologue,
        wordCount,
        estimatedSec: Math.max(8, Math.round(wordCount / 2.3)),
      });
      setQuickInstruction('');
      setAdjustOpen(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefining(false);
    }
  };

  const handleSelectHookInstant = (hookText: string) => {
    if (!resultScript) return;
    trackEvent('reels_adjust_hook_instant');
    setResultScript({
      ...resultScript,
      hook: { words: hookText },
      fullMonologue: [
        hookText,
        resultScript.body.words,
        resultScript.triz_inversion.words,
        resultScript.cta.words,
      ].join('\n\n'),
    });
  };

  const openAdjust = (target: MagicAdjustTarget) => {
    trackEvent('reels_adjust_open', { target });
    setAdjustTarget(target);
    setAdjustOpen(true);
  };

  const handleGenerateSprint = async () => {
    if (!topic.trim()) {
      setError('Укажите ключевую тему для спринта.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'sprint',
          expertId: activeExpert?.id,
          topic: topic.trim(),
          durationSec,
          count: 7,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Ошибка создания спринта');
      setSprintItems(data.sprint || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePainMining = async () => {
    if (rawFeedback.trim().length < 20) {
      setError('Вставьте переписки, отзывы или комментарии (минимум 20 символов).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/experts/pain-mining', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawFeedback, expertId: activeExpert?.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Ошибка извлечения тем');
      setMinedTopics(data.topics || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCustomTemplate = async () => {
    if (!newTplName.trim()) return;
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newTplName.trim(),
          description: newTplDesc.trim() || 'Пользовательский шаблон',
          category: 'fomo',
          recommended_hunt_stages: [huntStage],
          structure_json: {
            hook_formula: newTplHookFormula.trim() || 'Своя формула хука',
          },
          example_hook: newTplHookFormula.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Не удалось сохранить шаблон');
      setTemplates((prev) => [data.template, ...prev]);
      setSelectedTemplateId(data.template.id);
      setShowNewTplModal(false);
      setNewTplName('');
      setNewTplDesc('');
      setNewTplHookFormula('');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const openSprintItemInSingle = (item: any) => {
    setTopic(item.title || topic);
    setHuntStage((Number(item.huntStage) || 2) as HuntStage);
    if (item.angleCell) setAngleCell(item.angleCell);
    const fullMonologue = [item.hook, item.body, item.triz_inversion, item.cta]
      .filter(Boolean)
      .join('\n\n');
    const wordCount = fullMonologue.trim().split(/\s+/).filter(Boolean).length;
    setResultScript({
      title: item.title,
      hookVariants: [{ angle: item.templateName || 'Спринт', text: item.hook }],
      hook: { words: item.hook },
      body: { words: item.body },
      triz_inversion: { words: item.triz_inversion },
      cta: { words: item.cta },
      fullMonologue,
      wordCount,
      estimatedSec: Math.max(8, Math.round(wordCount / 2.3)),
      broll_prompt: 'Dynamic editorial B-roll',
      social_post: '',
      critic: {
        overallScore: 8.2,
        hookSpecificity: 8,
        antiCliche: 8,
        naturalSpeech: 8,
        huntAndAngleFit: 9,
        factHonesty: 8,
        verdict: 'Сценарий из контент-спринта готов к записи.',
        weaknesses: [],
        wasPolished: false,
      },
      huntStage: (Number(item.huntStage) || 2) as HuntStage,
      angleCell: item.angleCell || 'system_present',
      templateName: item.templateName || 'Спринт',
    });
    setProjectId(null);
    setMode('magic');
    setShowAdvanced(false);
  };

  const ensureProjectAndGo = async (tabQuery: string) => {
    if (projectId) {
      router.push(`/app/projects/${projectId}/studio?${tabQuery}`);
      return;
    }
    if (!resultScript) return;
    setLoading(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: resultScript.title }),
      });
      const data = await res.json();
      const createdId = data?.id || data?.project?.id;
      if (!createdId) throw new Error('Не удалось создать проект');
      await fetch('/api/reels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'rewrite',
          projectId: createdId,
          currentScript: {
            hook: resultScript.hook,
            body: resultScript.body,
            triz_inversion: resultScript.triz_inversion,
            cta: resultScript.cta,
          },
          instruction: 'Сохрани текст без искажения смысла',
          locale,
        }),
      }).catch(() => {});
      setProjectId(createdId);
      router.push(`/app/projects/${createdId}/studio?${tabQuery}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const activeHunt = HUNT_STAGES.find((h) => h.stage === huntStage) || HUNT_STAGES[1];
  const activeAngle = ANGLE_MATRIX_CELLS.find((a) => a.id === angleCell) || ANGLE_MATRIX_CELLS[4];
  const isMagicStreaming =
    mode === 'magic' &&
    magicState.phase !== 'idle' &&
    magicState.phase !== 'done' &&
    magicState.phase !== 'error';

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 pb-32 space-y-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-cyan-400">
            Virali Reels Studio
          </p>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight mt-1">
            {locale === 'en' ? 'One topic → Ready Reel' : 'Одна тема → Готовый сценарий'}
          </h1>
        </div>

        {/* Expert Portrait Pill */}
        {activeExpert && (
          <div className="flex items-center gap-2">
            {maxExperts > 1 && experts.length > 1 && (
              <div className="relative">
                <select
                  value={activeExpert.id}
                  onChange={(e) => {
                    const found = experts.find((ex) => ex.id === e.target.value);
                    if (found) setActiveExpert(found);
                  }}
                  className="appearance-none rounded-2xl bg-white/5 border border-white/15 pl-3.5 pr-8 py-2.5 text-sm font-bold text-white cursor-pointer"
                >
                  {experts.map((ex) => (
                    <option key={ex.id} value={ex.id} className="bg-[#090D1F]">
                      {ex.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/60 pointer-events-none" />
              </div>
            )}
            <button
              type="button"
              onClick={() => setPortraitOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-cyan-500/35 flex items-center gap-2 text-sm font-bold text-white transition-all"
            >
              <UserCheck size={16} className="text-cyan-400" />
              <span>
                {locale === 'en' ? 'Profile' : 'Профиль'}:{' '}
                <strong className="text-cyan-300">{activeExpert.completeness_score}%</strong>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Onboarding hint if expert portrait is almost empty */}
      {activeExpert && (activeExpert.completeness_score || 0) < 30 && !isMagicStreaming && !resultScript && (
        <div className="p-5 rounded-3xl bg-purple-500/12 border border-purple-400/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm sm:text-base text-purple-100 leading-snug">
            <Mic size={20} className="text-purple-300 shrink-0" />
            <span>
              {locale === 'en'
                ? 'Take a 2-minute voice interview once so scripts sound like you.'
                : 'Пройдите короткое голосовое интервью 1 раз — сценарии будут звучать как вы.'}
            </span>
          </div>
          <Link
            href="/app/onboarding"
            className="px-5 py-3 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-black shrink-0"
          >
            {locale === 'en' ? 'Start interview' : 'Пройти интервью'}
          </Link>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => handleRunMagic()}
            className="px-3 py-1.5 rounded-lg bg-red-500/25 hover:bg-red-500/35 text-white font-bold flex items-center gap-1 shrink-0"
          >
            <RefreshCw size={12} /> {locale === 'en' ? 'Retry' : 'Повторить'}
          </button>
        </div>
      )}

      {/* ─── MAGIC DEFAULT FLOW: SIMPLE VOICE/TEXT TOPIC INPUT ─── */}
      {!showAdvanced && !isMagicStreaming && (
        <div className="rounded-[2rem] p-6 sm:p-8 bg-[#0B1229]/90 border border-white/15 space-y-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-lg sm:text-xl font-black text-white">
              {locale === 'en' ? 'What should this Reel be about?' : 'Про что снять ролик?'}
            </label>
            <Link
              href="/app/ideas"
              className="text-sm font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1.5"
            >
              <Sparkles size={15} />
              <span>{locale === 'en' ? 'Pick an idea' : 'Выбрать из идей'}</span>
            </Link>
          </div>

          <div className="relative">
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  handleRunMagic();
                }
              }}
              placeholder={
                locale === 'en'
                  ? 'Type or tap the mic and tell what you want to talk about…'
                  : 'Напишите или нажмите микрофон и расскажите, о чём ролик…'
              }
              className="w-full rounded-2xl bg-black/45 border border-white/15 px-5 py-4 pr-20 pb-16 text-lg text-white placeholder:text-white/30 focus:outline-none focus:border-purple-400 resize-none leading-relaxed"
            />
            <div className="absolute left-4 bottom-3.5">
              <VoiceMicButton
                locale={locale}
                size="lg"
                label={locale === 'en' ? 'Speak topic' : 'Надиктовать тему'}
                recordingLabel={locale === 'en' ? 'Rec' : 'Запись'}
                onTranscript={(txt) =>
                  setTopic((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                }
                onError={(msg) => setError(msg)}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={loading || !topic.trim()}
            onClick={() => handleRunMagic()}
            className="w-full py-5 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 text-white font-black text-base flex items-center justify-center gap-2.5 hover:brightness-110 disabled:opacity-45 shadow-xl shadow-purple-600/25 transition-all"
          >
            <Sparkles size={20} />
            <span>
              {resultScript
                ? locale === 'en'
                  ? 'Create new script · 15 CR'
                  : 'Собрать новый сценарий · 15 CR'
                : locale === 'en'
                  ? 'Create script · 15 CR'
                  : 'Создать сценарий · 15 CR'}
            </span>
          </button>

          <p className="text-sm text-center text-white/55">
            {locale === 'en'
              ? 'AI picks Hunt stage, TRIZ angle, format, and hook automatically.'
              : 'ИИ сам подберёт всё нужное — любое решение потом легко изменить.'}
          </p>
        </div>
      )}

      {/* ─── LIVE MAGIC GENERATION THEATER ─── */}
      <AnimatePresence>
        {isMagicStreaming && (
          <MagicGenerationTheater
            state={magicState}
            locale={locale}
            onCancel={() => abortRef.current?.abort()}
            onAdjust={(target) => openAdjust(target)}
          />
        )}
      </AnimatePresence>

      {/* ─── READY SCRIPT RESULT + INTERVENTION CHIPS ─── */}
      {!isMagicStreaming && !showAdvanced && resultScript && (
        <div className="rounded-3xl p-5 sm:p-7 bg-[#0B1229]/90 border border-white/15 space-y-5 shadow-2xl">
          {/* Title & Critic Score */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
            <div className="space-y-1.5 min-w-0">
              <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                {resultScript.title}
              </h2>
              <p className="text-sm text-white/65 leading-relaxed">
                ~{resultScript.estimatedSec} {locale === 'en' ? 'sec' : 'сек'} · {resultScript.wordCount}{' '}
                {locale === 'en' ? 'words' : 'слов'}
                {(resultScript.strategyReason || activeStrategy?.reason) && (
                  <> · {resultScript.strategyReason || activeStrategy?.reason}</>
                )}
              </p>
            </div>

            <div className="px-4 py-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center gap-2 shrink-0">
              <CheckCircle2 size={18} className="text-emerald-400" />
              <span className="text-sm font-black text-emerald-200">
                {resultScript.critic.overallScore.toFixed(1)} / 10
              </span>
            </div>
          </div>

          {/* Interactive AI Decision Chips */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-white/55">
              {locale === 'en'
                ? 'AI choices — tap to change'
                : 'Выбор ИИ — нажмите, чтобы изменить'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openAdjust('hunt')}
                className="px-3.5 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-sm font-bold text-purple-200 inline-flex items-center gap-2 transition-all"
              >
                <Target size={14} />
                <span>{activeHunt.shortLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => openAdjust('angle')}
                className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-sm font-bold text-cyan-200 inline-flex items-center gap-2 transition-all"
              >
                <Grid3X3 size={14} />
                <span>
                  {activeAngle.levelLabel} × {activeAngle.timeLabel}
                </span>
              </button>
              <button
                type="button"
                onClick={() => openAdjust('template')}
                className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-sm font-bold text-amber-200 inline-flex items-center gap-2 transition-all"
              >
                <Flame size={14} />
                <span>{resultScript.templateName}</span>
              </button>
              <button
                type="button"
                onClick={() => openAdjust('hook')}
                className="px-3.5 py-2 rounded-xl bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/35 text-sm font-bold text-fuchsia-200 inline-flex items-center gap-2 transition-all"
              >
                <Wand2 size={14} />
                <span>
                  {locale === 'en' ? 'Swap hook (0 CR)' : 'Другой хук (0 CR)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => openAdjust('duration')}
                className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/15 text-sm font-bold text-white/90 inline-flex items-center gap-2 transition-all"
              >
                <Clock size={14} />
                <span>~{durationSec}с</span>
              </button>
            </div>
          </div>

          {/* Monologue vs Blocks toggle */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-2xl bg-black/40 border border-white/10">
              <button
                type="button"
                onClick={() => setScriptView('monologue')}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  scriptView === 'monologue' ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'
                }`}
              >
                {locale === 'en' ? 'Clean text' : 'Цельный текст'}
              </button>
              <button
                type="button"
                onClick={() => setScriptView('blocks')}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  scriptView === 'blocks' ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'
                }`}
              >
                {locale === 'en' ? 'By blocks' : 'По блокам'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => openAdjust('topic')}
              className="text-sm font-bold text-white/65 hover:text-white"
            >
              {locale === 'en' ? 'Change topic' : 'Изменить тему'}
            </button>
          </div>

          {scriptView === 'monologue' ? (
            <div className="p-6 rounded-3xl bg-black/40 border border-white/10 text-base sm:text-lg text-white/95 leading-[1.75] whitespace-pre-line font-medium">
              {resultScript.fullMonologue}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { key: 'hook', label: 'Хук (0–4 сек)', color: 'text-purple-300' },
                { key: 'body', label: 'Напряжение и контекст', color: 'text-cyan-300' },
                { key: 'triz_inversion', label: 'Сдвиг оптики / Факт', color: 'text-amber-300' },
                { key: 'cta', label: 'Призыв к действию (CTA)', color: 'text-emerald-300' },
              ].map((blk) => (
                <div key={blk.key} className="p-5 rounded-3xl bg-black/40 border border-white/10 space-y-2">
                  <span className={`text-xs font-black uppercase tracking-wider ${blk.color}`}>
                    {blk.label}
                  </span>
                  <textarea
                    rows={4}
                    value={(resultScript as any)[blk.key]?.words || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const updated = { ...resultScript, [blk.key]: { words: val } };
                      updated.fullMonologue = [
                        updated.hook.words,
                        updated.body.words,
                        updated.triz_inversion.words,
                        updated.cta.words,
                      ].join('\n\n');
                      setResultScript(updated);
                    }}
                    className="w-full bg-transparent text-base text-white leading-relaxed focus:outline-none resize-none"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Voice / Text Flexible Revision Bar */}
          <div className="p-5 rounded-3xl bg-white/[0.04] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-white/90">
                {locale === 'en'
                  ? 'Not quite right? Dictate or type what to fix:'
                  : 'Не зашло? Надиктуйте голосом, что исправить:'}
              </p>
              <button
                type="button"
                onClick={() => openAdjust('custom')}
                className="text-sm font-bold text-cyan-300 hover:text-cyan-200 shrink-0"
              >
                {locale === 'en' ? 'More' : 'Ещё опции'}
              </button>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <input
                value={quickInstruction}
                onChange={(e) => setQuickInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && quickInstruction.trim()) {
                    handleQuickRewrite(quickInstruction);
                  }
                }}
                placeholder={
                  locale === 'en'
                    ? 'E.g.: Make it shorter, add humor, soften CTA…'
                    : 'Например: сделай короче, проще для новичка…'
                }
                className="flex-1 rounded-2xl bg-black/45 border border-white/15 px-4 py-3 text-base text-white placeholder:text-white/35 focus:outline-none focus:border-purple-400"
              />
              <div className="flex items-center gap-2">
                <VoiceMicButton
                  locale={locale}
                  size="lg"
                  onTranscript={(txt) =>
                    setQuickInstruction((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                  }
                  onError={(msg) => setError(msg)}
                />
                <button
                  type="button"
                  disabled={refining || !quickInstruction.trim()}
                  onClick={() => handleQuickRewrite(quickInstruction)}
                  className="flex-1 sm:flex-none px-5 h-12 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-black disabled:opacity-40 shrink-0 inline-flex items-center justify-center gap-2"
                >
                  {refining ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  <span>{locale === 'en' ? 'Fix' : 'Править'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* PRODUCTION HANDOFF */}
          <div className="pt-3 border-t border-white/10 space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => ensureProjectAndGo('tab=teleprompter')}
              className="w-full py-5 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-black font-black text-base flex items-center justify-center gap-2.5 hover:brightness-110 shadow-xl disabled:opacity-50"
            >
              <Video size={20} />
              <span>{locale === 'en' ? 'Record on Teleprompter' : 'Записать на телесуфлёр'}</span>
            </button>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => ensureProjectAndGo('tab=auto_montage')}
                className="p-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-sm font-bold text-white flex items-center justify-center gap-2"
              >
                <Scissors size={16} className="text-purple-400" />
                <span>Автомонтаж</span>
              </button>
              <button
                type="button"
                onClick={() => ensureProjectAndGo('tab=heygen_avatar')}
                className="p-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-sm font-bold text-white flex items-center justify-center gap-2"
              >
                <Bot size={16} className="text-cyan-400" />
                <span>AI-аватар</span>
              </button>
              <button
                type="button"
                onClick={() => ensureProjectAndGo('tab=assembly&mode=faceless')}
                className="p-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-sm font-bold text-white flex items-center justify-center gap-2"
              >
                <Film size={16} className="text-amber-400" />
                <span>Faceless</span>
              </button>
              <button
                type="button"
                onClick={() => ensureProjectAndGo('tab=branch')}
                className="p-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-sm font-bold text-white flex items-center justify-center gap-2"
              >
                <PenTool size={16} className="text-emerald-400" />
                <span>Ещё</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── COLLAPSIBLE ADVANCED / PRO MODE TOGGLE ─── */}
      {!isMagicStreaming && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={() => {
              const next = !showAdvanced;
              setShowAdvanced(next);
              if (next && mode === 'magic') setMode('single');
              if (!next) setMode('magic');
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-sm font-semibold text-white/65 hover:text-white transition-all"
          >
            <SlidersHorizontal size={15} />
            <span>
              {showAdvanced
                ? locale === 'en'
                  ? 'Back to simple Magic Mode'
                  : 'Вернуться в простой режим (Магия)'
                : locale === 'en'
                  ? 'Advanced mode (manual Hunt / TRIZ, Sprint, Pain Mining)'
                  : 'Расширенный режим (вручную: Хант / ТРИЗ, Спринт, Отзывы)'}
            </span>
          </button>
        </div>
      )}

      {/* ─── ADVANCED MODE (EXISTING 3-COL + SPRINT + PAIN MINING) ─── */}
      {showAdvanced && !isMagicStreaming && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-2xl bg-white/5 border border-white/10">
              {[
                { id: 'single', label: '1 ролик (вручную)', icon: Wand2 },
                { id: 'sprint', label: 'Спринт (7 рол.)', icon: Layers },
                { id: 'pain_mining', label: 'Из отзывов', icon: MessageSquareQuote },
              ].map((m) => {
                const Icon = m.icon;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id as StudioMode)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                      active ? 'bg-purple-600 text-white shadow-lg' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'pain_mining' && (
            <div className="rounded-3xl p-5 sm:p-6 bg-[#0B1229]/80 border border-white/10 space-y-4">
              <div>
                <h2 className="text-base font-black text-white">Темы из реального языка клиентов (Pain Mining)</h2>
                <p className="text-xs text-white/55 mt-1">
                  Вставьте переписки, комментарии или отзывы — ИИ вытащит 8 живых тем и привяжет к Лестнице Ханта.
                </p>
              </div>
              <textarea
                rows={5}
                value={rawFeedback}
                onChange={(e) => setRawFeedback(e.target.value)}
                placeholder="Вставьте вопросы, возражения и сообщения клиентов..."
                className="w-full rounded-2xl bg-black/40 border border-white/10 px-4 py-3 text-xs text-white"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handlePainMining}
                className="px-6 py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 disabled:opacity-50"
              >
                {loading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                <span>Найти 8 триггерных тем</span>
              </button>
              {minedTopics.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  {minedTopics.map((item, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setTopic(item.topic);
                        handleRunMagic({
                          topicOverride: item.topic,
                          overrides: {
                            huntStage: item.huntStage >= 1 && item.huntStage <= 5 ? item.huntStage : undefined,
                            angleCell: item.angleCell || undefined,
                          },
                        });
                      }}
                      className="p-4 rounded-2xl bg-white/[0.03] hover:bg-purple-600/15 border border-white/10 hover:border-purple-500/40 text-left space-y-1.5 transition-all"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-cyan-400">
                        <span>Хант {item.huntStage}</span>
                        <span>Запустить магию →</span>
                      </div>
                      <p className="text-base font-bold text-white">{item.topic}</p>
                      <p className="text-sm text-white/65 italic">«{item.clientQuote}»</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {(mode === 'single' || mode === 'sprint') && (
            <div className="space-y-5">
              <div className="rounded-3xl p-5 bg-[#0B1229]/80 border border-white/10 space-y-3">
                <label className="text-xs font-black uppercase tracking-wider text-white/60 block">
                  Тема или боль для ролика
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 relative">
                    <input
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Напр.: Почему клиенты отваливаются после первого касания"
                      className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3 pr-12 text-sm text-white placeholder:text-white/25"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                      <VoiceMicButton
                        locale={locale}
                        size="sm"
                        onTranscript={(txt) => setTopic((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-2xl p-1">
                    {([15, 30, 45, 60] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSec(sec)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                          durationSec === sec ? 'bg-cyan-500 text-black' : 'text-white/60 hover:text-white'
                        }`}
                      >
                        {sec}с
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {mode === 'single' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Hunt */}
                  <div className="rounded-3xl p-4 bg-[#0B1229]/75 border border-white/10 space-y-2">
                    <p className="text-xs font-black uppercase tracking-wider text-purple-400">1. Лестница Ханта</p>
                    <div className="space-y-1.5">
                      {HUNT_STAGES.map((h) => (
                        <button
                          key={h.stage}
                          type="button"
                          onClick={() => setHuntStage(h.stage)}
                          className={`w-full p-2.5 rounded-xl border text-left text-xs font-bold transition-all ${
                            huntStage === h.stage
                              ? 'bg-purple-600/25 border-purple-400 text-white'
                              : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.06]'
                          }`}
                        >
                          {h.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* TRIZ 3x3 */}
                  <div className="rounded-3xl p-4 bg-[#0B1229]/75 border border-white/10 space-y-2">
                    <p className="text-xs font-black uppercase tracking-wider text-cyan-400">2. Матрица ТРИЗ 3×3</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ANGLE_MATRIX_CELLS.map((cell) => (
                        <button
                          key={cell.id}
                          type="button"
                          onClick={() => setAngleCell(cell.id)}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            angleCell === cell.id
                              ? 'bg-cyan-500/20 border-cyan-400 text-white'
                              : 'bg-white/[0.03] border-white/10 text-white/60 hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="text-xs font-bold uppercase text-cyan-300">{cell.levelLabel}</div>
                          <div className="text-xs font-bold">{cell.timeLabel}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Templates */}
                  <div className="rounded-3xl p-4 bg-[#0B1229]/75 border border-white/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-black uppercase tracking-wider text-amber-400">3. Шаблон</p>
                      <button
                        type="button"
                        onClick={() => setShowNewTplModal(true)}
                        className="text-xs font-bold text-cyan-400 inline-flex items-center gap-1"
                      >
                        <Plus size={12} /> Свой
                      </button>
                    </div>
                    <div className="flex gap-1 flex-wrap">
                      {[
                        { id: 'all', label: 'Все' },
                        { id: 'fomo', label: 'FOMO' },
                        { id: 'other', label: 'Кейсы' },
                        { id: 'custom', label: 'Мои' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTplFilter(f.id as any)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${
                            tplFilter === f.id ? 'bg-amber-400 text-black' : 'bg-white/5 text-white/60'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {filteredTemplates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setSelectedTemplateId(tpl.id)}
                          className={`w-full p-2 rounded-xl border text-left text-xs font-bold ${
                            selectedTemplateId === tpl.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-white/[0.03] border-white/10 text-white/70'
                          }`}
                        >
                          {tpl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={mode === 'sprint' ? handleGenerateSprint : handleGenerateSingle}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 text-white font-black text-xs sm:text-sm uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                <span>
                  {mode === 'sprint'
                    ? 'Сгенерировать контент-спринт (7 роликов)'
                    : 'Сгенерировать сценарий с моими настройками (15 CR)'}
                </span>
              </button>

              {mode === 'sprint' && sprintItems.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {sprintItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-5 rounded-3xl bg-[#0B1229]/80 border border-white/10 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold uppercase">
                          <span className="text-purple-400">Хант {item.huntStage}</span>
                          <span className="text-amber-300">{item.templateName}</span>
                        </div>
                        <h3 className="text-sm font-black text-white">{item.title}</h3>
                        <p className="text-xs text-cyan-200 font-semibold">«{item.hook}»</p>
                        <p className="text-xs text-white/65 line-clamp-3">{item.body}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSprintItemInSingle(item)}
                        className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
                      >
                        Открыть и отправить на суфлёр →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Flexible Adjust Drawer */}
      <ScriptAdjustDrawer
        isOpen={adjustOpen}
        target={adjustTarget}
        onClose={() => setAdjustOpen(false)}
        locale={locale}
        topic={topic}
        huntStage={huntStage}
        angleCell={angleCell}
        templateId={selectedTemplateId}
        durationSec={durationSec}
        templates={templates}
        hookVariants={resultScript?.hookVariants || []}
        activeHookText={resultScript?.hook?.words || ''}
        isBusy={refining || loading}
        onSelectHookInstant={handleSelectHookInstant}
        onGenerateMoreHooks={handleMoreHooks}
        onVoiceRewrite={handleQuickRewrite}
        onRebuild={(params) => {
          setTopic(params.topic);
          setHuntStage(params.huntStage);
          setAngleCell(params.angleCell);
          setSelectedTemplateId(params.templateId);
          setDurationSec(params.durationSec);
          handleRunMagic({
            topicOverride: params.topic,
            overrides: params.changedTopic
              ? undefined
              : {
                  huntStage: params.huntStage,
                  angleCell: params.angleCell,
                  templateId: params.templateId,
                  durationSec: params.durationSec,
                },
          });
        }}
      />

      {/* Custom Template Modal */}
      {showNewTplModal && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/80 backdrop-blur-lg">
          <div className="w-full max-w-md rounded-3xl bg-[#090D1F] border border-white/15 p-6 space-y-4">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <BookmarkPlus size={18} className="text-cyan-400" /> Новый шаблон сценария
            </h3>
            <input
              value={newTplName}
              onChange={(e) => setNewTplName(e.target.value)}
              placeholder="Название шаблона"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-xs text-white"
            />
            <input
              value={newTplDesc}
              onChange={(e) => setNewTplDesc(e.target.value)}
              placeholder="Короткое описание логики"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-xs text-white"
            />
            <textarea
              rows={3}
              value={newTplHookFormula}
              onChange={(e) => setNewTplHookFormula(e.target.value)}
              placeholder="Формула хука / структура блоков..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewTplModal(false)}
                className="px-4 py-2 rounded-xl bg-white/5 text-xs font-bold text-white/60"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleCreateCustomTemplate}
                className="px-5 py-2 rounded-xl bg-purple-600 text-xs font-bold text-white"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Expert Portrait Modal */}
      <ExpertPortraitModal
        isOpen={portraitOpen}
        onClose={() => setPortraitOpen(false)}
        expert={activeExpert}
        experts={experts}
        maxExpertProfiles={maxExperts}
        onSaved={(updated) => {
          setActiveExpert(updated);
          setExperts((prev) => {
            const exists = prev.some((e) => e.id === updated.id);
            return exists ? prev.map((e) => (e.id === updated.id ? updated : e)) : [...prev, updated];
          });
        }}
        onSelectExpert={(id) => {
          const found = experts.find((e) => e.id === id);
          if (found) setActiveExpert(found);
        }}
      />
    </div>
  );
}

export default function ReelsStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 size={28} className="animate-spin text-purple-400" />
        </div>
      }
    >
      <ReelsStudioContent />
    </Suspense>
  );
}
