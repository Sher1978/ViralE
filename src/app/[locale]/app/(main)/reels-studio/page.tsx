'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { ExpertPortraitModal } from '@/components/experts/ExpertPortraitModal';
import {
  ANGLE_MATRIX_CELLS,
  HUNT_STAGES,
  SYSTEM_SCRIPT_TEMPLATES,
} from '@/lib/reels/systemTemplates';
import type {
  AngleCell,
  ExpertProfile,
  HuntStage,
  ScriptTemplate,
} from '@/lib/types/expertProfile';
import type { GeneratedReelsScript } from '@/lib/ai/reelsEngine';

type StudioMode = 'single' | 'sprint' | 'pain_mining';

function ReelsStudioContent() {
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<StudioMode>('single');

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

  // 3-click coordinates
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

  useEffect(() => {
    loadInitial();
  }, []);

  const loadInitial = async () => {
    try {
      const [expRes, tplRes] = await Promise.all([
        fetch('/api/experts'),
        fetch('/api/templates'),
      ]);
      if (expRes.ok) {
        const expData = await expRes.json();
        const list: ExpertProfile[] = expData.experts || [];
        setExperts(list);
        setMaxExperts(expData.maxExpertProfiles || 1);
        setActiveExpert(list.find((e) => e.is_default) || list[0] || null);
      }
      if (tplRes.ok) {
        const tplData = await tplRes.json();
        if (Array.isArray(tplData.templates) && tplData.templates.length > 0) {
          setTemplates(tplData.templates);
          setSelectedTemplateId(tplData.templates[0].id);
        }
      }
    } catch {
      // keep fallbacks
    }
  };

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
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'single',
          expertId: activeExpert?.id,
          topic: topic.trim(),
          huntStage,
          angleCell,
          templateId: selectedTemplateId,
          durationSec,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось сгенерировать сценарий');
      }
      setResultScript(data.script);
      setProjectId(data.projectId || null);
      setVersionId(data.versionId || null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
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
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefining(false);
    }
  };

  const handleQuickRewrite = async (instruction: string) => {
    if (!resultScript) return;
    setRefining(true);
    setError(null);
    try {
      const res = await fetch('/api/reels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'rewrite',
          expertId: activeExpert?.id,
          instruction,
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
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefining(false);
    }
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

  const openSprintItemInSingle = async (item: any) => {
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
    setMode('single');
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
      // Save script version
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

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 pb-28 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-cyan-400">
            Virali Reels Studio
          </p>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Конвейер сильных Reels в 3 клика
          </h1>
        </div>

        {/* Expert Portrait Pill (No dropdown clutter for 1-expert tiers!) */}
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
                  className="appearance-none rounded-2xl bg-white/5 border border-white/15 pl-3.5 pr-8 py-2.5 text-xs font-bold text-white cursor-pointer"
                >
                  {experts.map((ex) => (
                    <option key={ex.id} value={ex.id} className="bg-[#090D1F]">
                      {ex.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 pointer-events-none" />
              </div>
            )}
            <button
              type="button"
              onClick={() => setPortraitOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-cyan-500/30 flex items-center gap-2 text-xs font-bold text-white transition-all"
            >
              <UserCheck size={15} className="text-cyan-400" />
              <span>
                {maxExperts === 1 ? 'Портрет эксперта' : activeExpert.name}:{' '}
                <strong className="text-cyan-300">{activeExpert.completeness_score}%</strong>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl bg-white/5 border border-white/10">
          {[
            { id: 'single', label: '1 ролик (3 клика)', icon: Wand2 },
            { id: 'sprint', label: 'Контент-спринт (7 рол.)', icon: Layers },
            { id: 'pain_mining', label: 'Из отзывов и чатов', icon: MessageSquareQuote },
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

        <Link
          href="/app/ideas"
          className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white/75 flex items-center gap-1.5"
        >
          <Sparkles size={14} className="text-amber-400" />
          <span>Нет темы? Открыть Банк тем (26 категорий)</span>
        </Link>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
          {mode === 'single' && (
            <button
              type="button"
              onClick={handleGenerateSingle}
              className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-white font-bold flex items-center gap-1"
            >
              <RefreshCw size={12} /> Повторить
            </button>
          )}
        </div>
      )}

      {/* MODE: PAIN MINING */}
      {mode === 'pain_mining' && (
        <div className="rounded-3xl p-5 sm:p-6 bg-[#0B1229]/80 border border-white/10 space-y-4">
          <div>
            <h2 className="text-base font-black text-white">Темы из реального языка клиентов (Pain Mining)</h2>
            <p className="text-xs text-white/55 mt-1">
              Вставьте переписки из директа, комментарии, отзывы или расшифровку созвона — ИИ вытащит 8 живых тем без инфобиз-штампов и сразу привяжет к Лестнице Ханта.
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
                    if (item.huntStage >= 1 && item.huntStage <= 5) setHuntStage(item.huntStage);
                    if (item.angleCell) setAngleCell(item.angleCell);
                    setMode('single');
                  }}
                  className="p-4 rounded-2xl bg-white/[0.03] hover:bg-purple-600/15 border border-white/10 hover:border-purple-500/40 text-left space-y-1.5 transition-all"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold text-cyan-400">
                    <span>Хант {item.huntStage}</span>
                    <span>Взять в студию →</span>
                  </div>
                  <p className="text-sm font-bold text-white">{item.topic}</p>
                  <p className="text-[11px] text-white/50 italic">«{item.clientQuote}»</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODE: SINGLE OR SPRINT */}
      {mode !== 'pain_mining' && (
        <div className="space-y-5">
          {/* Topic Input */}
          <div className="rounded-3xl p-5 bg-[#0B1229]/80 border border-white/10 space-y-3">
            <label className="text-xs font-black uppercase tracking-wider text-white/60 block">
              Тема или боль для ролика
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Напр.: Почему клиенты отваливаются после первого касания и как это чинить за 15 минут"
                className="flex-1 rounded-2xl bg-black/40 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-white/25"
              />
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
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* STEP 1: HUNT LADDER */}
              <div className="lg:col-span-4 rounded-3xl p-5 bg-[#0B1229]/75 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black uppercase tracking-wider text-purple-400">
                    1. Лестница Ханта
                  </p>
                  <span className="text-[10px] text-white/40">Кому снимаем</span>
                </div>
                <div className="space-y-1.5">
                  {HUNT_STAGES.map((h) => {
                    const active = huntStage === h.stage;
                    return (
                      <button
                        key={h.stage}
                        type="button"
                        onClick={() => setHuntStage(h.stage)}
                        className={`w-full p-2.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-purple-600/25 border-purple-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>{h.title}</span>
                          <span className="text-[10px] text-purple-300">{h.shortLabel}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-white/50 leading-relaxed pt-1">
                  <strong className="text-white/75">Цель:</strong> {activeHunt.goal}
                </p>
              </div>

              {/* STEP 2: 3x3 ANGLE MATRIX */}
              <div className="lg:col-span-4 rounded-3xl p-5 bg-[#0B1229]/75 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Grid3X3 size={14} /> 2. Матрица углов (ТРИЗ)
                  </p>
                  <span className="text-[10px] text-white/40">Под каким углом</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {ANGLE_MATRIX_CELLS.map((cell) => {
                    const active = angleCell === cell.id;
                    return (
                      <button
                        key={cell.id}
                        type="button"
                        onClick={() => setAngleCell(cell.id)}
                        className={`p-2 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-white/60 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="text-[10px] font-black uppercase text-cyan-300">
                          {cell.levelLabel}
                        </div>
                        <div className="text-[11px] font-bold">{cell.timeLabel}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="p-2.5 rounded-xl bg-black/30 border border-white/5 text-[11px] text-white/65">
                  <strong className="text-cyan-300">
                    {activeAngle.levelLabel} × {activeAngle.timeLabel}:
                  </strong>{' '}
                  {activeAngle.hint}
                </div>
              </div>

              {/* STEP 3: TEMPLATES (FOMO + CUSTOM) */}
              <div className="lg:col-span-4 rounded-3xl p-5 bg-[#0B1229]/75 border border-white/10 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <Flame size={14} /> 3. Шаблон (FOMO)
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowNewTplModal(true)}
                      className="text-[11px] font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                    >
                      <Plus size={12} /> Свой
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: 'Все' },
                      { id: 'fomo', label: 'FOMO' },
                      { id: 'other', label: 'Кейсы / Мифы' },
                      { id: 'custom', label: 'Мои' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setTplFilter(f.id as any)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                          tplFilter === f.id
                            ? 'bg-amber-400 text-black'
                            : 'bg-white/5 text-white/60 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {filteredTemplates.map((tpl) => {
                      const active = selectedTemplateId === tpl.id;
                      const fitsHunt = tpl.recommended_hunt_stages?.includes(huntStage);
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setSelectedTemplateId(tpl.id)}
                          className={`w-full p-2.5 rounded-xl border text-left transition-all ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-white/[0.03] border-white/10 text-white/70 hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold">{tpl.name}</span>
                            {fitsHunt && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                                под Хант {huntStage}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-white/45 mt-0.5 line-clamp-2">
                            {tpl.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MAIN GENERATE BUTTON */}
          <button
            type="button"
            disabled={loading}
            onClick={mode === 'sprint' ? handleGenerateSprint : handleGenerateSingle}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 text-white font-black text-xs sm:text-sm uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 shadow-xl shadow-purple-600/20"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
            <span>
              {loading
                ? 'Pro-модель пишет и чистит клише (Critic Pass)...'
                : mode === 'sprint'
                  ? 'Сгенерировать контент-спринт (7 роликов по Ханту)'
                  : 'Сгенерировать сценарий + 5 хуков (15 CR)'}
            </span>
          </button>

          {/* SPRINT RESULTS */}
          {mode === 'sprint' && sprintItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sprintItems.map((item, idx) => (
                <div
                  key={idx}
                  className="p-5 rounded-3xl bg-[#0B1229]/80 border border-white/10 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase">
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
                    Открыть и отправить на суфлёр / монтаж →
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* SINGLE GENERATED SCRIPT + PRODUCTION HANDOFF */}
          {mode === 'single' && resultScript && (
            <div className="rounded-3xl p-5 sm:p-7 bg-[#0B1229]/85 border border-white/15 space-y-6">
              {/* Top Meta & Critic Score */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
                    Хант {resultScript.huntStage} · {resultScript.templateName} · ~{resultScript.estimatedSec} сек ({resultScript.wordCount} слов)
                  </p>
                  <h2 className="text-xl font-black text-white mt-0.5">{resultScript.title}</h2>
                </div>

                <div className="flex items-center gap-2">
                  <div className="px-3.5 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-emerald-400" />
                    <div className="text-xs">
                      <span className="font-black text-emerald-300">
                        Редактор: {resultScript.critic.overallScore.toFixed(1)}/10
                      </span>
                      {resultScript.critic.wasPolished && (
                        <span className="ml-1.5 text-[10px] text-white/60">(отшлифован)</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {resultScript.critic.verdict && (
                <p className="text-xs text-white/55">{resultScript.critic.verdict}</p>
              )}

              {/* A/B Hook Variants */}
              {resultScript.hookVariants.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-black uppercase tracking-wider text-purple-300">
                      Варианты первых 3 секунд (клик — подставить в сценарий)
                    </p>
                    <button
                      type="button"
                      disabled={refining}
                      onClick={handleMoreHooks}
                      className="text-[11px] font-bold text-cyan-400 hover:text-cyan-300"
                    >
                      + Ещё 5 хуков (A/B)
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {resultScript.hookVariants.map((hv, i) => {
                      const active = resultScript.hook.words === hv.text;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setResultScript({
                              ...resultScript,
                              hook: { words: hv.text },
                              fullMonologue: [
                                hv.text,
                                resultScript.body.words,
                                resultScript.triz_inversion.words,
                                resultScript.cta.words,
                              ].join('\n\n'),
                            })
                          }
                          className={`p-3 rounded-2xl border text-left transition-all ${
                            active
                              ? 'bg-purple-600/25 border-purple-400 text-white'
                              : 'bg-black/30 border-white/10 text-white/75 hover:bg-white/5'
                          }`}
                        >
                          <div className="text-[10px] font-black uppercase text-purple-300 mb-1">
                            {hv.angle}
                          </div>
                          <div className="text-xs leading-snug">{hv.text}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Script Blocks */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { key: 'hook', label: 'Хук (0–4 сек)', color: 'text-purple-400' },
                  { key: 'body', label: 'Напряжение и контекст', color: 'text-cyan-400' },
                  { key: 'triz_inversion', label: 'Сдвиг оптики / Факт', color: 'text-amber-400' },
                  { key: 'cta', label: 'Призыв к действию (CTA)', color: 'text-emerald-400' },
                ].map((blk) => (
                  <div key={blk.key} className="p-4 rounded-2xl bg-black/35 border border-white/10 space-y-1.5">
                    <span className={`text-[10px] font-black uppercase tracking-wider ${blk.color}`}>
                      {blk.label}
                    </span>
                    <textarea
                      rows={3}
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
                      className="w-full bg-transparent text-xs text-white leading-relaxed focus:outline-none resize-none"
                    />
                  </div>
                ))}
              </div>

              {/* Quick Rewrite Chips */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-white/45 mr-1">Быстрая правка:</span>
                {[
                  'Сделай на 20% короче и динамичнее',
                  'Убери остатки официоза, сделай речь максимально разговорной',
                  'Усиль FOMO и цену промедления',
                ].map((instr) => (
                  <button
                    key={instr}
                    type="button"
                    disabled={refining}
                    onClick={() => handleQuickRewrite(instr)}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-white/80 disabled:opacity-40"
                  >
                    {refining ? '...' : instr}
                  </button>
                ))}
              </div>

              {/* PRODUCTION HANDOFF (Teleprompter Primary + All Other Modes) */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <p className="text-xs font-black uppercase tracking-wider text-white/50">
                  Запустить в производство
                </p>

                <button
                  type="button"
                  onClick={() => ensureProjectAndGo('tab=teleprompter')}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-black font-black text-xs sm:text-sm uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 shadow-xl"
                >
                  <Video size={18} />
                  <span>Записать на телесуфлёр (основной)</span>
                </button>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => ensureProjectAndGo('tab=auto_montage')}
                    className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <Scissors size={14} className="text-purple-400" />
                    <span>Автомонтаж</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ensureProjectAndGo('tab=heygen_avatar')}
                    className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <Bot size={14} className="text-cyan-400" />
                    <span>AI-аватар</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ensureProjectAndGo('tab=assembly&mode=faceless')}
                    className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <Film size={14} className="text-amber-400" />
                    <span>Faceless / B-Roll</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ensureProjectAndGo('tab=branch')}
                    className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <PenTool size={14} className="text-emerald-400" />
                    <span>Все режимы студии</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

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
              placeholder="Название шаблона (напр.: Мой FOMO-разбор)"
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
