'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  Mic,
  Bot,
  Sparkles,
  Loader2,
  Play,
  Download,
  Plus,
  Upload,
  Wand2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { HyperFramesPreview } from './HyperFramesPreview';
import { SkillStudioModal } from '@/components/skills/SkillStudioModal';
import type { UserMontageSkill } from '@/lib/types/montageSkill';
import type { InputMode, ViraliTimeline } from '@/lib/types/viraliTimeline';

interface AutoMontageHubProps {
  projectId: string;
  defaultVideoUrl?: string | null;
  defaultScriptText?: string;
}

export const AutoMontageHub: React.FC<AutoMontageHubProps> = ({
  projectId,
  defaultVideoUrl,
  defaultScriptText = '',
}) => {
  const [inputMode, setInputMode] = useState<InputMode>(defaultVideoUrl ? 'talking_head' : 'ai_voice');
  const [videoUrl, setVideoUrl] = useState(defaultVideoUrl || '');
  const [audioUrl, setAudioUrl] = useState('');
  const [scriptText, setScriptText] = useState(defaultScriptText);
  const [ttsTier, setTtsTier] = useState<'standard' | 'premium'>('standard');
  const [voiceId, setVoiceId] = useState('alloy');
  const [enableJumpCut, setEnableJumpCut] = useState(true);
  const [includeSubtitles, setIncludeSubtitles] = useState(true);

  const [skills, setSkills] = useState<UserMontageSkill[]>([]);
  const [presets, setPresets] = useState<UserMontageSkill[]>([]);
  const [selectedSkillId, setSelectedSkillId] = useState<string>('preset_apple_clean');
  const [skillModalOpen, setSkillModalOpen] = useState(false);

  const [uploadingSource, setUploadingSource] = useState(false);
  const [step, setStep] = useState<'setup' | 'clarify' | 'preview'>('setup');
  const [preparedSource, setPreparedSource] = useState<any>(null);
  const [clarifyQuestions, setClarifyQuestions] = useState<any[]>([]);
  const [clarifyAnswers, setClarifyAnswers] = useState<Record<string, string>>({});
  const [timeline, setTimeline] = useState<ViraliTimeline | null>(null);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Cloud export state
  const [renderJob, setRenderJob] = useState<any>(null);
  const pollRef = useRef<any>(null);

  const loadSkills = async () => {
    try {
      const res = await fetch('/api/skills');
      if (res.ok) {
        const data = await res.json();
        const userSkills: UserMontageSkill[] = data.skills || [];
        const sysPresets: UserMontageSkill[] = data.systemPresets || [];
        setSkills(userSkills);
        setPresets(sysPresets);
        if (userSkills.length > 0 && selectedSkillId.startsWith('preset_')) {
          const defaultSkill = userSkills.find((s) => s.is_default) || userSkills[0];
          setSelectedSkillId(defaultSkill.id);
        }
      }
    } catch { /* ignore */ }
  };

  const renderStorageKey = `virali_hf_job_${projectId || 'global'}`;

  const startPollingJob = (jobId: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const stRes = await fetch(`/api/render/hyperframes?jobId=${encodeURIComponent(jobId)}`);
        const stData = await stRes.json();
        if (stRes.ok && stData.job) {
          setRenderJob(stData.job);
          if (stData.job.status === 'completed' || stData.job.status === 'failed') {
            clearInterval(pollRef.current);
            pollRef.current = null;
          }
        }
      } catch { /* ignore */ }
    }, 2500);
  };

  useEffect(() => {
    loadSkills();

    // Resume last cloud render job after page reload
    const savedJobId = typeof window !== 'undefined' ? window.localStorage.getItem(renderStorageKey) : null;
    const restoreUrl = savedJobId
      ? `/api/render/hyperframes?jobId=${encodeURIComponent(savedJobId)}`
      : projectId
        ? `/api/render/hyperframes?projectId=${encodeURIComponent(projectId)}`
        : null;

    if (restoreUrl) {
      fetch(restoreUrl)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.job) {
            setRenderJob(data.job);
            if (data.job.status === 'queued' || data.job.status === 'processing') {
              startPollingJob(data.job.id);
            }
          }
        })
        .catch(() => {});
    }

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [projectId]);

  const handleFileUpload = async (file: File, kind: 'video' | 'audio') => {
    setUploadingSource(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('path', `${projectId}/${kind}_${Date.now()}_${file.name}`);
      const res = await fetch('/api/storage/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || 'Ошибка загрузки файла');
      if (kind === 'video') setVideoUrl(data.url);
      else setAudioUrl(data.url);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploadingSource(false);
    }
  };

  const handlePrepareAndClarify = async () => {
    setError(null);
    setLoadingMsg('Готовим аудио/таймкоды и вырезаем паузы...');
    try {
      const prepRes = await fetch('/api/timeline/prepare-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: inputMode,
          videoUrl: videoUrl.trim(),
          audioUrl: audioUrl.trim(),
          scriptText: scriptText.trim(),
          voiceId,
          ttsTier,
          skillId: selectedSkillId,
          enableJumpCut,
          projectId,
        }),
      });
      const prepData = await prepRes.json();
      if (!prepRes.ok || !prepData.success) {
        throw new Error(prepData.error || 'Ошибка подготовки исходника');
      }
      setPreparedSource(prepData);

      setLoadingMsg('Режиссёр готовит 2-3 уточняющих вопроса (Don\'t Guess)...');
      const clarRes = await fetch('/api/director/clarify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words: prepData.words,
          inputMode,
          skillId: selectedSkillId,
        }),
      });
      const clarData = await clarRes.json();
      setClarifyQuestions(clarData.questions || []);
      setStep('clarify');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoadingMsg(null);
    }
  };

  const handleGenerateTimeline = async (skipClarifications = false) => {
    if (!preparedSource) return;
    setError(null);
    setLoadingMsg('AI-режиссёр собирает монтаж по вашему скиллу...');
    try {
      const res = await fetch('/api/director/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputMode: preparedSource.inputMode,
          durationSec: preparedSource.durationSec,
          words: preparedSource.words,
          masterAudioUrl: preparedSource.masterAudioUrl,
          masterVideoUrl: preparedSource.masterVideoUrl,
          keepSegments: preparedSource.keepSegments,
          ttsTier: preparedSource.ttsTier,
          skillId: selectedSkillId,
          clarifications: skipClarifications ? {} : clarifyAnswers,
          includeSubtitles,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось сгенерировать таймлайн');
      }
      setTimeline(data.timeline);
      setStep('preview');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoadingMsg(null);
    }
  };

  const handlePatchTimeline = async (payload: {
    timestampSec: number;
    sceneId?: string;
    userNote: string;
    saveAsLearnedRule: boolean;
  }) => {
    if (!timeline) return;
    setError(null);
    const res = await fetch('/api/director/patch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timeline,
        projectId,
        skillId: selectedSkillId,
        ...payload,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      setError(data.error || 'Ошибка патча сцены');
      return;
    }
    setTimeline(data.timeline);
  };

  const handleCloudRender = async () => {
    if (!timeline) return;
    setError(null);
    setLoadingMsg('Отправляем задачу на облачный рендер (1080p)...');
    try {
      const res = await fetch('/api/render/hyperframes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, timeline }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось запустить рендер');
      }
      if (typeof window !== 'undefined' && data.jobId) {
        try { window.localStorage.setItem(renderStorageKey, data.jobId); } catch { /* ignore */ }
      }
      setRenderJob({ id: data.jobId, status: 'queued', progress: 0, status_message: 'В очереди...' });
      startPollingJob(data.jobId);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoadingMsg(null);
    }
  };

  const allSkills = [...skills, ...presets];

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-purple-400">
            HyperFrames Skill Engine
          </p>
          <h2 className="text-2xl font-black text-white">Автомонтаж по персональному скиллу</h2>
        </div>

        <button
          type="button"
          onClick={() => setSkillModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5"
        >
          <Plus size={14} className="text-purple-400" />
          <span>Создать скилл из референсов</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center gap-2 text-xs text-red-200">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loadingMsg && (
        <div className="p-4 rounded-2xl bg-purple-600/15 border border-purple-500/30 flex items-center gap-3 text-xs font-bold text-purple-200">
          <Loader2 size={16} className="animate-spin text-purple-400 shrink-0" />
          <span>{loadingMsg}</span>
        </div>
      )}

      {/* STEP 1: SETUP */}
      {step === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4 rounded-3xl p-5 bg-[#0B1229]/70 border border-white/10">
            <p className="text-xs font-black uppercase tracking-wider text-white/60">1. Режим исходника</p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'talking_head', label: 'Видео человека', icon: Video },
                { id: 'user_voice', label: 'Только голос', icon: Mic },
                { id: 'ai_voice', label: 'Авто-голос TTS', icon: Bot },
              ].map((m) => {
                const Icon = m.icon;
                const active = inputMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setInputMode(m.id as InputMode)}
                    className={`p-3 rounded-2xl border text-center flex flex-col items-center gap-1.5 transition-all ${
                      active
                        ? 'bg-purple-600/25 border-purple-500 text-white'
                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                    }`}
                  >
                    <Icon size={18} />
                    <span className="text-[11px] font-bold">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {inputMode === 'talking_head' && (
              <div className="space-y-2">
                <label className="text-[11px] text-white/60 block">Видео с говорящей головой</label>
                <input
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="URL видео (или загрузите файл ниже)"
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <label className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-white/20 cursor-pointer text-xs text-white/70 hover:bg-white/5">
                  {uploadingSource ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  <span>Загрузить видео (.mp4 / .mov)</span>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], 'video')}
                  />
                </label>
              </div>
            )}

            {inputMode === 'user_voice' && (
              <div className="space-y-2">
                <label className="text-[11px] text-white/60 block">Голосовая запись клиента</label>
                <input
                  value={audioUrl}
                  onChange={(e) => setAudioUrl(e.target.value)}
                  placeholder="URL аудио (или загрузите файл ниже)"
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <label className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-white/20 cursor-pointer text-xs text-white/70 hover:bg-white/5">
                  {uploadingSource ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  <span>Загрузить аудио (.mp3 / .m4a / .wav)</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], 'audio')}
                  />
                </label>
              </div>
            )}

            {inputMode === 'ai_voice' && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-white/60 block mb-1">Текст для озвучки</label>
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={4}
                    placeholder="Вставьте сценарий ролика..."
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTtsTier('standard');
                      setVoiceId('alloy');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs ${
                      ttsTier === 'standard' ? 'bg-cyan-500/15 border-cyan-400 text-white' : 'bg-white/5 border-white/10 text-white/60'
                    }`}
                  >
                    <div className="font-bold">Standard TTS (+10 CR)</div>
                    <div className="text-[10px] opacity-70">OpenAI gpt-4o-mini-tts</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTtsTier('premium');
                      setVoiceId('EXAVITQu4vr4xnSDxMaL');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs ${
                      ttsTier === 'premium' ? 'bg-purple-500/20 border-purple-400 text-white' : 'bg-white/5 border-white/10 text-white/60'
                    }`}
                  >
                    <div className="font-bold">Premium (+25 CR)</div>
                    <div className="text-[10px] opacity-70">ElevenLabs / Voice Clone</div>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 pt-2">
              {inputMode !== 'ai_voice' && (
                <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableJumpCut}
                    onChange={(e) => setEnableJumpCut(e.target.checked)}
                    className="accent-purple-500"
                  />
                  <span>Авто-вырезка пауз (Jump-Cut)</span>
                </label>
              )}
              <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSubtitles}
                  onChange={(e) => setIncludeSubtitles(e.target.checked)}
                  className="accent-purple-500"
                />
                <span>Кинетические субтитры</span>
              </label>
            </div>
          </div>

          <div className="space-y-4 rounded-3xl p-5 bg-[#0B1229]/70 border border-white/10 flex flex-col justify-between">
            <div className="space-y-3">
              <p className="text-xs font-black uppercase tracking-wider text-white/60">
                2. Выберите Скилл (Стиль монтажа)
              </p>

              {skills.length === 0 && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-amber-200">
                    Создайте свой персональный скилл из 1–3 YouTube или скриншотов за 60 сек.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSkillModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-black text-[10px] font-black shrink-0"
                  >
                    Создать
                  </button>
                </div>
              )}

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {allSkills.map((sk) => {
                  const active = selectedSkillId === sk.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => setSelectedSkillId(sk.id)}
                      className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                        active
                          ? 'bg-purple-600/20 border-purple-500 text-white'
                          : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ background: sk.design_tokens?.palette?.accentPrimary || '#38BDF8' }}
                          />
                          <span className="text-xs font-bold">{sk.name}</span>
                        </div>
                        <p className="text-[10px] text-white/50 mt-0.5">
                          Ритм ~{sk.pacing_metrics?.avgCutIntervalSec || 3.5}с · Правил: {(sk.learned_rules || []).length}
                        </p>
                      </div>
                      {sk.is_system_preset && (
                        <span className="text-[9px] uppercase font-mono px-2 py-0.5 rounded bg-white/10 text-white/60">
                          Preset
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={!!loadingMsg}
              onClick={handlePrepareAndClarify}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50"
            >
              <Wand2 size={16} />
              <span>Смонтировать по скиллу →</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: DON'T GUESS CLARIFY */}
      {step === 'clarify' && (
        <div className="rounded-3xl p-6 bg-[#0B1229]/80 border border-white/10 space-y-5 max-w-2xl mx-auto">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">Шаг Don&apos;t Guess</p>
            <h3 className="text-lg font-black text-white">Уточните детали перед сборкой</h3>
            {preparedSource?.removedPauseSec > 0 && (
              <p className="text-xs text-emerald-400 mt-1">
                Вырезано пауз: {preparedSource.removedPauseSec}с (итоговая длина {preparedSource.durationSec.toFixed(1)}с)
              </p>
            )}
          </div>

          <div className="space-y-4">
            {clarifyQuestions.map((q) => (
              <div key={q.id} className="space-y-2">
                <p className="text-xs font-bold text-white">{q.question}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(q.options || []).map((opt: any) => {
                    const selected = clarifyAnswers[q.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setClarifyAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                        className={`p-3 rounded-xl text-left text-xs border transition-all ${
                          selected
                            ? 'bg-purple-600/25 border-purple-400 text-white'
                            : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleGenerateTimeline(false)}
              className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-xs uppercase tracking-wider"
            >
              Собрать превью монтажа
            </button>
            <button
              type="button"
              onClick={() => handleGenerateTimeline(true)}
              className="px-4 py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 text-xs font-bold text-white/70"
            >
              На усмотрение ИИ
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: HYPERFRAMES PREVIEW + CLOUD EXPORT */}
      {step === 'preview' && timeline && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          <div className="lg:col-span-3">
            <HyperFramesPreview timeline={timeline} onPatchTimeline={handlePatchTimeline} />
          </div>

          <div className="lg:col-span-2 space-y-4 rounded-3xl p-5 bg-[#0B1229]/80 border border-white/10">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">Мгновенная примерка</p>
              <h3 className="text-sm font-black text-white mt-0.5">Сменить стиль без перезапуска ИИ</h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                {allSkills.map((sk) => {
                  const active = (timeline.skillId || selectedSkillId) === sk.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => {
                        setSelectedSkillId(sk.id);
                        setTimeline((prev) =>
                          prev
                            ? {
                                ...prev,
                                skillId: sk.id,
                                designTokens: sk.design_tokens,
                              }
                            : prev
                        );
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all ${
                        active
                          ? 'bg-purple-600/30 border-purple-400 text-white'
                          : 'bg-white/5 border-white/10 text-white/70 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: sk.design_tokens?.palette?.accentPrimary || '#38BDF8' }}
                      />
                      <span className="truncate max-w-[140px]">{sk.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-white/10" />

            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-purple-400">Экспорт 1080p MP4</p>
              <h3 className="text-lg font-black text-white">Финальный облачный рендер</h3>
              <p className="text-xs text-white/50 mt-1">
                Превью и патчи бесплатны. Кредиты спишутся только при запуске финального рендера, и автоматически вернутся при любом сбое.
              </p>
            </div>

            <button
              type="button"
              disabled={renderJob?.status === 'queued' || renderJob?.status === 'processing'}
              onClick={handleCloudRender}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-black font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50"
            >
              <Play size={15} />
              <span>Экспортировать 1080p MP4</span>
            </button>

            {renderJob && (
              <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2.5">
                <div className="flex justify-between text-xs font-bold text-white">
                  <span>{renderJob.status_message || renderJob.status}</span>
                  <span>{renderJob.progress || 0}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 transition-all duration-300"
                    style={{ width: `${renderJob.progress || 0}%` }}
                  />
                </div>

                {renderJob.status === 'completed' && renderJob.output_url && (
                  <a
                    href={renderJob.output_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 rounded-xl bg-white text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 mt-2"
                  >
                    <Download size={14} />
                    <span>Скачать готовый MP4</span>
                  </a>
                )}

                {renderJob.status === 'failed' && (
                  <p className="text-[11px] text-red-300">
                    {renderJob.error_log || 'Ошибка рендера. Кредиты возвращены на баланс.'}
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setStep('setup')}
              className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-white/60"
            >
              ← Вернуться к настройкам исходника
            </button>
          </div>
        </div>
      )}

      <SkillStudioModal
        isOpen={skillModalOpen}
        onClose={() => setSkillModalOpen(false)}
        onSkillSaved={(saved) => {
          loadSkills();
          setSelectedSkillId(saved.id);
        }}
      />
    </div>
  );
};
