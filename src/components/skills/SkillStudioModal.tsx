'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Link2,
  ImagePlus,
  Sparkles,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  Wand2,
  FolderOpen,
  Brain,
  Palette,
  Save,
} from 'lucide-react';
import { HyperFramesPreview } from '@/components/studio/HyperFramesPreview';
import { SYSTEM_SKILL_PRESETS } from '@/lib/skills/systemPresets';
import type { UserMontageSkill, SkillBrandAsset, SkillDesignTokens } from '@/lib/types/montageSkill';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

interface SkillStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSkill?: UserMontageSkill | null;
  onSkillSaved: (skill: UserMontageSkill) => void;
}

type StudioTab = 'references' | 'style' | 'grill_me' | 'assets' | 'memory';

const CYRILLIC_FONT_OPTIONS = [
  'Manrope',
  'Inter',
  'Onest',
  'Unbounded',
  'Montserrat',
  'Space Grotesk',
  'Playfair Display',
  'Cormorant Garamond',
  'JetBrains Mono',
  'Oswald',
];

const BACKGROUND_PATTERN_OPTIONS: Array<{ value: SkillDesignTokens['backgroundPattern']; label: string }> = [
  { value: 'mesh_gradient', label: 'Mesh-градиент' },
  { value: 'paper_texture', label: 'Бумага (журнальный)' },
  { value: 'film_grain', label: 'Плёночное зерно' },
  { value: 'spotlight_studio', label: 'Студийный свет' },
  { value: 'concentric_waves', label: 'Мягкие волны' },
  { value: 'aurora_ring', label: 'Аврора' },
  { value: 'minimal_dots', label: 'Минимал-точки' },
  { value: 'tech_grid', label: 'Тонкая сетка' },
  { value: 'diagonal_mesh', label: 'Диагональ' },
  { value: 'clean_gradient', label: 'Чистый градиент' },
];

const CARD_GEOMETRY_OPTIONS: Array<{ value: SkillDesignTokens['cardGeometry']; label: string }> = [
  { value: 'rounded_modern', label: 'Мягкие карточки' },
  { value: 'minimal_borderless', label: 'Воздушный (без рамок)' },
  { value: 'pill_soft', label: 'Округлые pill' },
  { value: 'sharp_brutalist', label: 'Строгие углы' },
  { value: 'hud_tech', label: 'Tech HUD' },
];

const MAX_VERCEL_UPLOAD_BYTES = 1.2 * 1024 * 1024;

function getSafePreviewUrl(url: string): string {
  if (!url || url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  if (
    url.includes('.r2.dev/') ||
    url.includes('.r2.cloudflarestorage.com/') ||
    url.includes('.supabase.co/')
  ) {
    return `/api/media/proxy?url=${encodeURIComponent(url)}`;
  }
  return url;
}

async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= MAX_VERCEL_UPLOAD_BYTES) {
    return file;
  }
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.82)
      );
      if (!blob) return file;
      const safeName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
      return new File([blob], safeName, { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

async function parseUploadResponse(res: Response): Promise<{ url?: string; error?: string }> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 413) {
      return { error: 'Файл слишком большой (макс. 4 МБ). Попробуйте сжать скриншот.' };
    }
    return { error: `Ошибка сервера (${res.status})` };
  }
}

export const SkillStudioModal: React.FC<SkillStudioModalProps> = ({
  isOpen,
  onClose,
  initialSkill = null,
  onSkillSaved,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>(initialSkill ? 'assets' : 'references');
  const [activeSkill, setActiveSkill] = useState<UserMontageSkill | null>(initialSkill);
  const [demoTimeline, setDemoTimeline] = useState<ViraliTimeline | null>(null);
  const [error, setError] = useState<string | null>(null);

  // References state
  const [skillName, setSkillName] = useState('');
  const [youtubeUrls, setYoutubeUrls] = useState<string[]>(['']);
  const [screenshotUrls, setScreenshotUrls] = useState<string[]>([]);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const [isDraggingScreens, setIsDraggingScreens] = useState(false);
  const [userNotes, setUserNotes] = useState('');
  const [uploadingScreens, setUploadingScreens] = useState(false);
  const [extracting, setExtracting] = useState(false);

  // Grill Me state
  const [grillRound, setGrillRound] = useState<'round_1' | 'round_2' | 'done'>('round_1');
  const [grillQuestions, setGrillQuestions] = useState<any[]>([]);
  const [grillAnswers, setGrillAnswers] = useState<Record<string, string>>({});
  const [grillLoading, setGrillLoading] = useState(false);

  // Assets & Memory state
  const [assets, setAssets] = useState<SkillBrandAsset[]>([]);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [newRuleText, setNewRuleText] = useState('');

  // Custom Brand Style editor state (saved per user in user_montage_skills)
  const [styleDraft, setStyleDraft] = useState<SkillDesignTokens | null>(null);
  const [styleMarkdown, setStyleMarkdown] = useState('');
  const [styleIsDefault, setStyleIsDefault] = useState(false);
  const [savingStyle, setSavingStyle] = useState(false);
  const [styleSavedNotice, setStyleSavedNotice] = useState(false);

  useEffect(() => {
    setActiveSkill(initialSkill);
    if (initialSkill) {
      setSkillName(initialSkill.name);
      setStyleDraft(initialSkill.design_tokens ? JSON.parse(JSON.stringify(initialSkill.design_tokens)) : null);
      setStyleMarkdown(initialSkill.skill_markdown || '');
      setStyleIsDefault(Boolean(initialSkill.is_default));
      loadSkillDetails(initialSkill.id);
    } else {
      setStyleDraft(JSON.parse(JSON.stringify(SYSTEM_SKILL_PRESETS[0].design_tokens)));
      setStyleMarkdown('');
      setStyleIsDefault(false);
    }
  }, [initialSkill]);

  useEffect(() => {
    if (activeSkill?.design_tokens) {
      setStyleDraft(JSON.parse(JSON.stringify(activeSkill.design_tokens)));
      setStyleMarkdown(activeSkill.skill_markdown || '');
      setStyleIsDefault(Boolean(activeSkill.is_default));
    }
  }, [activeSkill?.id]);

  const handleSaveCustomStyle = async () => {
    if (!styleDraft) return;
    setSavingStyle(true);
    setError(null);
    setStyleSavedNotice(false);
    try {
      const isPresetOrNew = !activeSkill || activeSkill.id.startsWith('preset_');
      const finalName = skillName.trim() || (activeSkill ? `${activeSkill.name} (Мой стиль)` : 'Мой фирменный стиль');

      const res = isPresetOrNew
        ? await fetch('/api/skills', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: finalName,
              description: activeSkill?.description || 'Персональный фирменный стиль',
              skill_markdown: styleMarkdown,
              pacing_metrics: activeSkill?.pacing_metrics,
              design_tokens: styleDraft,
              scene_recipes: activeSkill?.scene_recipes || [],
              layout_grammar: activeSkill?.layout_grammar,
              learned_rules: activeSkill?.learned_rules || [],
              is_default: styleIsDefault,
            }),
          })
        : await fetch(`/api/skills/${activeSkill.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: finalName,
              skill_markdown: styleMarkdown,
              design_tokens: styleDraft,
              is_default: styleIsDefault,
            }),
          });

      const data = await res.json();
      if (!res.ok || !data.success || !data.skill) {
        throw new Error(data.error || 'Не удалось сохранить стиль');
      }
      setActiveSkill(data.skill);
      setSkillName(data.skill.name);
      if (data.demoTimeline) {
        setDemoTimeline(data.demoTimeline);
      } else {
        loadSkillDetails(data.skill.id);
      }
      setStyleSavedNotice(true);
      onSkillSaved(data.skill);
    } catch (e: any) {
      setError(e.message || 'Ошибка сохранения стиля');
    } finally {
      setSavingStyle(false);
    }
  };

  const updatePaletteField = (field: keyof SkillDesignTokens['palette'], value: string) => {
    setStyleDraft((prev) => (prev ? { ...prev, palette: { ...prev.palette, [field]: value } } : prev));
    setStyleSavedNotice(false);
  };

  const loadSkillDetails = async (id: string) => {
    try {
      const [skRes, asRes] = await Promise.all([
        fetch(`/api/skills/${id}`),
        id.startsWith('preset_') ? Promise.resolve(null) : fetch(`/api/skills/${id}/assets`),
      ]);
      if (skRes.ok) {
        const d = await skRes.json();
        if (d.demoTimeline) setDemoTimeline(d.demoTimeline);
      }
      if (asRes && asRes.ok) {
        const a = await asRes.json();
        setAssets(a.assets || []);
      }
    } catch { /* ignore */ }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'grill_me' && grillQuestions.length === 0) {
      loadGrillStep('round_1');
    }
  }, [isOpen, activeTab, grillQuestions.length]);

  const loadGrillStep = async (step: 'round_1' | 'round_2') => {
    setGrillLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/skills/grill-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step }),
      });
      const data = await res.json();
      if (res.ok && data.questions) {
        setGrillQuestions(data.questions);
        setGrillRound(step);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setGrillLoading(false);
    }
  };

  const handleScreenshotUpload = async (files: FileList | File[] | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|avif)$/i.test(f.name));
    if (list.length === 0) {
      setError('Выберите файл изображения (PNG, JPG, WebP).');
      return;
    }
    const remaining = 5 - screenshotUrls.length;
    if (remaining <= 0) {
      setError('Можно загрузить максимум 5 скриншотов.');
      return;
    }
    setUploadingScreens(true);
    setError(null);
    const errors: string[] = [];
    try {
      const next: string[] = [...screenshotUrls];
      const nextPreviews: Record<string, string> = { ...localPreviews };
      for (const rawFile of list.slice(0, remaining)) {
        const file = await compressImageIfNeeded(rawFile);
        const safeName = (file.name || 'screenshot.png').replace(/[^a-zA-Z0-9._-]/g, '_');
        const uploadFile = safeName === file.name ? file : new File([file], safeName, { type: file.type || 'image/png' });
        const form = new FormData();
        form.append('file', uploadFile);
        form.append('path', `skills/refs/${Date.now()}_${safeName}`);
        const res = await fetch('/api/storage/upload', { method: 'POST', body: form });
        const data = await parseUploadResponse(res);
        if (res.ok && data.url) {
          next.push(data.url);
          try {
            nextPreviews[data.url] = URL.createObjectURL(uploadFile);
          } catch {
            // fallback to proxied remote url
          }
        } else {
          errors.push(`${rawFile.name}: ${data.error || 'не удалось загрузить'}`);
        }
      }
      setLocalPreviews(nextPreviews);
      setScreenshotUrls(next);
      if (errors.length > 0) {
        setError(`Ошибка загрузки скриншотов — ${errors.join('; ')}`);
      }
    } catch (e: any) {
      setError(e.message || 'Ошибка загрузки скриншотов');
    } finally {
      setUploadingScreens(false);
    }
  };

  // Support Ctrl+V paste of screenshots right into the modal!
  useEffect(() => {
    if (!isOpen || activeTab !== 'references') return;
    const onPaste = (ev: ClipboardEvent) => {
      const items = ev.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) pastedImages.push(f);
        }
      }
      if (pastedImages.length > 0) {
        ev.preventDefault();
        handleScreenshotUpload(pastedImages);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleExtractSkill = async () => {
    setExtracting(true);
    setError(null);
    try {
      const cleanYt = youtubeUrls.map((u) => u.trim()).filter(Boolean);
      const res = await fetch('/api/skills/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: skillName.trim() || undefined,
          youtubeUrls: cleanYt,
          screenshotUrls,
          userNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось извлечь скилл');
      }
      setActiveSkill(data.skill);
      setDemoTimeline(data.demoTimeline);
      onSkillSaved(data.skill);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExtracting(false);
    }
  };

  const handleFinalizeGrill = async () => {
    setGrillLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/skills/grill-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'finalize',
          name: skillName.trim() || undefined,
          answers: grillAnswers,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось создать скилл');
      }
      setActiveSkill(data.skill);
      setDemoTimeline(data.demoTimeline);
      setGrillRound('done');
      onSkillSaved(data.skill);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setGrillLoading(false);
    }
  };

  const handleUploadBrandAsset = async (files: FileList | null) => {
    if (!files || !activeSkill || activeSkill.id.startsWith('preset_')) return;
    setUploadingAsset(true);
    setError(null);
    const errors: string[] = [];
    try {
      for (const rawFile of Array.from(files).slice(0, 3)) {
        const file = await compressImageIfNeeded(rawFile);
        const form = new FormData();
        form.append('file', file);
        form.append('path', `skills/${activeSkill.id}/assets/${Date.now()}_${file.name}`);
        const upRes = await fetch('/api/storage/upload', { method: 'POST', body: form });
        const upData = await parseUploadResponse(upRes);
        if (!upRes.ok || !upData.url) {
          errors.push(`${rawFile.name}: ${upData.error || 'не удалось загрузить'}`);
          continue;
        }

        const assetType = file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'image';
        const linkRes = await fetch(`/api/skills/${activeSkill.id}/assets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ publicUrl: upData.url, assetType }),
        });
        const linkData = await linkRes.json();
        if (linkRes.ok && linkData.asset) {
          setAssets((prev) => [linkData.asset, ...prev]);
        } else {
          errors.push(`${rawFile.name}: ${linkData.error || 'не удалось сохранить ассет'}`);
        }
      }
      if (errors.length > 0) {
        setError(`Ошибка загрузки ассетов — ${errors.join('; ')}`);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleAddRule = async () => {
    if (!activeSkill || !newRuleText.trim() || activeSkill.id.startsWith('preset_')) return;
    const res = await fetch(`/api/skills/${activeSkill.id}/learn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rule: newRuleText.trim(), category: 'layout' }),
    });
    const data = await res.json();
    if (res.ok && data.skill) {
      setActiveSkill(data.skill);
      setNewRuleText('');
      onSkillSaved(data.skill);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!activeSkill || activeSkill.id.startsWith('preset_')) return;
    const res = await fetch(`/api/skills/${activeSkill.id}/learn?ruleId=${encodeURIComponent(ruleId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && data.skill) {
      setActiveSkill(data.skill);
      onSkillSaved(data.skill);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl">
      <div className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#090D1F] border border-white/15 p-5 sm:p-7 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-purple-400">Virali Skill Studio</p>
            <h2 className="text-xl font-black text-white">
              {activeSkill ? activeSkill.name : 'Создать персональный скилл монтажа'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            { id: 'references', label: 'Референсы', icon: Link2 },
            { id: 'style', label: 'Стиль и цвета', icon: Palette, disabled: !styleDraft },
            { id: 'grill_me', label: 'Grill Me', icon: Wand2 },
            { id: 'assets', label: 'Ассеты', icon: FolderOpen, disabled: !activeSkill || activeSkill.id.startsWith('preset_') },
            { id: 'memory', label: 'Память', icon: Brain, disabled: !activeSkill || activeSkill.id.startsWith('preset_') },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={tab.disabled}
                onClick={() => setActiveTab(tab.id as StudioTab)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                  active
                    ? 'bg-purple-600/20 border-purple-500 text-white'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-white disabled:opacity-30'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 space-y-4">
            {activeTab === 'references' && (
              <div className="space-y-4">
                <div>
                  <label className="text-[11px] font-bold text-white/60 block mb-1">Название скилла</label>
                  <input
                    value={skillName}
                    onChange={(e) => setSkillName(e.target.value)}
                    placeholder="Напр.: Динамика как у канала X"
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-white/60">Ссылки на YouTube / Shorts (до 3 шт.)</label>
                    {youtubeUrls.length < 3 && (
                      <button
                        type="button"
                        onClick={() => setYoutubeUrls([...youtubeUrls, ''])}
                        className="text-[11px] text-purple-400 hover:text-purple-300 flex items-center gap-1"
                      >
                        <Plus size={12} /> Добавить ссылку
                      </button>
                    )}
                  </div>
                  {youtubeUrls.map((url, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        value={url}
                        onChange={(e) => {
                          const next = [...youtubeUrls];
                          next[idx] = e.target.value;
                          setYoutubeUrls(next);
                        }}
                        placeholder="https://youtube.com/shorts/..."
                        className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                      />
                      {youtubeUrls.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setYoutubeUrls(youtubeUrls.filter((_, i) => i !== idx))}
                          className="p-2 rounded-xl bg-white/5 text-white/50 hover:text-red-400"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-white/75 block">Скриншоты референса (до 5 шт. · можно перетащить или Ctrl+V)</label>
                  <label
                    onDragOver={(e) => { e.preventDefault(); setIsDraggingScreens(true); }}
                    onDragLeave={() => setIsDraggingScreens(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingScreens(false);
                      handleScreenshotUpload(e.dataTransfer.files);
                    }}
                    className={`flex items-center justify-center gap-2.5 p-5 rounded-2xl border-2 border-dashed cursor-pointer text-sm font-medium transition-all ${
                      isDraggingScreens
                        ? 'border-purple-400 bg-purple-500/20 text-white'
                        : 'border-white/25 bg-white/[0.03] hover:bg-white/[0.06] text-white/80'
                    }`}
                  >
                    {uploadingScreens ? <Loader2 size={18} className="animate-spin text-purple-300" /> : <ImagePlus size={18} className="text-purple-300" />}
                    <span>{uploadingScreens ? 'Загружаю скриншот…' : `Загрузить скриншоты (${screenshotUrls.length}/5)`}</span>
                    <input
                      type="file"
                      accept="image/*,.heic,.avif,.webp"
                      multiple
                      disabled={uploadingScreens || screenshotUrls.length >= 5}
                      className="hidden"
                      onChange={(e) => {
                        const selected = e.target.files;
                        handleScreenshotUpload(selected);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {screenshotUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      {screenshotUrls.map((src, i) => (
                        <div key={`${src}-${i}`} className="relative w-20 h-28 rounded-xl overflow-hidden border border-white/20 bg-black/50 shadow-lg">
                          <img
                            src={localPreviews[src] || getSafePreviewUrl(src)}
                            alt={`Референс ${i + 1}`}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (!img.dataset.proxied) {
                                img.dataset.proxied = '1';
                                img.src = `/api/media/proxy?url=${encodeURIComponent(src)}`;
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setScreenshotUrls(screenshotUrls.filter((_, idx) => idx !== i))}
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/85 hover:bg-red-500 text-white text-xs font-bold flex items-center justify-center"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-[11px] font-bold text-white/60 block mb-1">Комментарий для нейросети (опционально)</label>
                  <textarea
                    value={userNotes}
                    onChange={(e) => setUserNotes(e.target.value)}
                    rows={2}
                    placeholder="Напр.: оставь такие же жёлтые субтитры и ритм склеек, но замени фон на тёмно-синий"
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                </div>

                <button
                  type="button"
                  disabled={extracting}
                  onClick={handleExtractSkill}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50"
                >
                  {extracting ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  <span>{extracting ? 'Анализируем референсы...' : 'Создать скилл (15 CR)'}</span>
                </button>
              </div>
            )}

            {activeTab === 'style' && styleDraft && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-white/60 block mb-1">Название вашего стиля</label>
                    <input
                      value={skillName}
                      onChange={(e) => {
                        setSkillName(e.target.value);
                        setStyleSavedNotice(false);
                      }}
                      placeholder="Мой фирменный стиль"
                      className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-white/60 block mb-1">Режим темы</label>
                    <select
                      value={styleDraft.themeMode}
                      onChange={(e) => {
                        setStyleDraft({ ...styleDraft, themeMode: e.target.value as SkillDesignTokens['themeMode'] });
                        setStyleSavedNotice(false);
                      }}
                      className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    >
                      <option value="light">Светлая (журнальная / чистая)</option>
                      <option value="dark">Тёмная (классика / кино)</option>
                      <option value="glass_translucent">Стеклянная (Glass)</option>
                      <option value="neon_high_contrast">Яркий контраст (Neon)</option>
                    </select>
                  </div>
                </div>

                {/* Color Palette */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {([
                    { key: 'accentPrimary', label: 'Главный акцент' },
                    { key: 'accentSecondary', label: 'Второй акцент' },
                    { key: 'backgroundPrimary', label: 'Фон (верх)' },
                    { key: 'backgroundSecondary', label: 'Фон (низ)' },
                    { key: 'textPrimary', label: 'Основной текст' },
                    { key: 'textMuted', label: 'Вторичный текст' },
                  ] as const).map((item) => (
                    <div key={item.key} className="rounded-xl bg-white/[0.03] border border-white/10 p-2 space-y-1">
                      <span className="text-[10px] font-semibold text-white/60 block">{item.label}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={/^#[0-9a-f]{6}$/i.test(styleDraft.palette[item.key]) ? styleDraft.palette[item.key] : '#38bdf8'}
                          onChange={(e) => updatePaletteField(item.key, e.target.value)}
                          className="w-7 h-7 rounded-md cursor-pointer bg-transparent border-0 p-0"
                        />
                        <input
                          value={styleDraft.palette[item.key]}
                          onChange={(e) => updatePaletteField(item.key, e.target.value)}
                          className="w-full min-w-0 bg-transparent text-[11px] font-mono text-white focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Fonts */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {([
                    { key: 'heading', label: 'Шрифт заголовков' },
                    { key: 'body', label: 'Основной шрифт' },
                    { key: 'captions', label: 'Шрифт субтитров' },
                  ] as const).map((f) => (
                    <div key={f.key}>
                      <label className="text-[10px] font-bold text-white/60 block mb-1">{f.label}</label>
                      <select
                        value={styleDraft.googleFonts[f.key]}
                        onChange={(e) => {
                          setStyleDraft({
                            ...styleDraft,
                            googleFonts: { ...styleDraft.googleFonts, [f.key]: e.target.value },
                          });
                          setStyleSavedNotice(false);
                        }}
                        className="w-full rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 text-xs text-white"
                      >
                        {CYRILLIC_FONT_OPTIONS.map((font) => (
                          <option key={font} value={font}>{font}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {/* Background & Geometry */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-white/60 block mb-1">Фон / текстура</label>
                    <select
                      value={styleDraft.backgroundPattern}
                      onChange={(e) => {
                        setStyleDraft({
                          ...styleDraft,
                          backgroundPattern: e.target.value as SkillDesignTokens['backgroundPattern'],
                        });
                        setStyleSavedNotice(false);
                      }}
                      className="w-full rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 text-xs text-white"
                    >
                      {BACKGROUND_PATTERN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/60 block mb-1">Стиль карточек / акцентов</label>
                    <select
                      value={styleDraft.cardGeometry}
                      onChange={(e) => {
                        setStyleDraft({
                          ...styleDraft,
                          cardGeometry: e.target.value as SkillDesignTokens['cardGeometry'],
                        });
                        setStyleSavedNotice(false);
                      }}
                      className="w-full rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 text-xs text-white"
                    >
                      {CARD_GEOMETRY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Subtitles quick customization */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-white/60 block mb-1">Анимация субтитров</label>
                    <select
                      value={styleDraft.captionStyle.animation}
                      onChange={(e) => {
                        setStyleDraft({
                          ...styleDraft,
                          captionStyle: {
                            ...styleDraft.captionStyle,
                            animation: e.target.value as SkillDesignTokens['captionStyle']['animation'],
                          },
                        });
                        setStyleSavedNotice(false);
                      }}
                      className="w-full rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="karaoke">Karaoke</option>
                      <option value="pop">Pop</option>
                      <option value="glow">Glow</option>
                      <option value="typewriter">Typewriter</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/60 block mb-1">Цвет активного слова</label>
                    <div className="flex items-center gap-2 rounded-xl bg-black/40 border border-white/10 px-2 py-1.5">
                      <input
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(styleDraft.captionStyle.activeWordColor) ? styleDraft.captionStyle.activeWordColor : '#facc15'}
                        onChange={(e) => {
                          setStyleDraft({
                            ...styleDraft,
                            captionStyle: { ...styleDraft.captionStyle, activeWordColor: e.target.value },
                          });
                          setStyleSavedNotice(false);
                        }}
                        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0 p-0"
                      />
                      <span className="text-[11px] font-mono text-white">{styleDraft.captionStyle.activeWordColor}</span>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-white/80 pt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={styleDraft.captionStyle.uppercase}
                      onChange={(e) => {
                        setStyleDraft({
                          ...styleDraft,
                          captionStyle: { ...styleDraft.captionStyle, uppercase: e.target.checked },
                        });
                        setStyleSavedNotice(false);
                      }}
                      className="rounded border-white/20"
                    />
                    CAPS субтитры
                  </label>
                </div>

                {/* Personal instructions saved in skill memory */}
                <div>
                  <label className="text-[10px] font-bold text-white/60 block mb-1">Личные правила монтажа (запомнятся для всех ваших роликов)</label>
                  <textarea
                    value={styleMarkdown}
                    onChange={(e) => {
                      setStyleMarkdown(e.target.value);
                      setStyleSavedNotice(false);
                    }}
                    rows={3}
                    placeholder="Напр.: без графиков и таблиц, только крупные акценты и чистый спикер, мягкие переходы..."
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={styleIsDefault}
                    onChange={(e) => {
                      setStyleIsDefault(e.target.checked);
                      setStyleSavedNotice(false);
                    }}
                    className="rounded border-white/20"
                  />
                  Использовать этот стиль по умолчанию для всех моих новых роликов
                </label>

                <button
                  type="button"
                  disabled={savingStyle}
                  onClick={handleSaveCustomStyle}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-emerald-500 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50"
                >
                  {savingStyle ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  <span>
                    {savingStyle
                      ? 'Сохраняем...'
                      : !activeSkill || activeSkill.id.startsWith('preset_')
                        ? 'Сохранить как мой персональный стиль'
                        : 'Сохранить стиль и цвета'}
                  </span>
                </button>
                {styleSavedNotice && (
                  <p className="text-xs text-emerald-400 font-semibold text-center">
                    Сохранено в вашей памяти стиля — превью справа обновлено!
                  </p>
                )}
              </div>
            )}

            {activeTab === 'grill_me' && (
              <div className="space-y-4">
                <div>
                  <label className="text-[11px] font-bold text-white/60 block mb-1">Название вашего стиля</label>
                  <input
                    value={skillName}
                    onChange={(e) => setSkillName(e.target.value)}
                    placeholder="Напр.: Мой экспертный стиль"
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                {grillLoading ? (
                  <div className="py-12 flex flex-col items-center gap-3 text-white/60 text-xs">
                    <Loader2 size={24} className="animate-spin text-purple-400" />
                    <span>Готовим интервью...</span>
                  </div>
                ) : grillRound === 'done' ? (
                  <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
                    <CheckCircle2 size={28} className="text-emerald-400 mx-auto" />
                    <p className="text-sm font-bold text-white">Скилл создан и готов к авто-монтажу!</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {grillQuestions.map((q) => (
                      <div key={q.id} className="space-y-2">
                        <p className="text-xs font-bold text-white">{q.question}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt: any) => {
                            const selected = grillAnswers[q.id] === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setGrillAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                                className={`p-2.5 rounded-xl text-left text-xs border transition-all ${
                                  selected
                                    ? 'bg-purple-600/25 border-purple-400 text-white'
                                    : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                                }`}
                              >
                                {opt.label}
                                {opt.recommended && <span className="ml-1.5 text-[10px] text-cyan-400">★</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    <div className="flex gap-2 pt-2">
                      {grillRound === 'round_1' ? (
                        <button
                          type="button"
                          onClick={() => loadGrillStep('round_2')}
                          className="w-full py-3 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs uppercase tracking-wider"
                        >
                          Далее (Раунд 2 из 2) →
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleFinalizeGrill}
                          className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-emerald-500 text-white font-black text-xs uppercase tracking-wider"
                        >
                          Собрать мой стиль бесплатно
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'assets' && activeSkill && (
              <div className="space-y-4">
                <label className="flex items-center justify-center gap-2 p-4 rounded-2xl border border-dashed border-white/20 bg-white/[0.02] hover:bg-white/[0.05] cursor-pointer text-xs text-white/70">
                  {uploadingAsset ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
                  <span>Загрузить логотип, скрины продукта или B-Roll для этого скилла</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    disabled={uploadingAsset}
                    className="hidden"
                    onChange={(e) => {
                      const selected = e.target.files;
                      handleUploadBrandAsset(selected);
                      e.target.value = '';
                    }}
                  />
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {assets.map((asset) => (
                    <div key={asset.id} className="rounded-xl bg-black/40 border border-white/10 p-2 space-y-1.5">
                      <img
                        src={getSafePreviewUrl(asset.public_url)}
                        alt=""
                        crossOrigin="anonymous"
                        className="w-full h-24 object-cover rounded-lg"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (!img.dataset.proxied) {
                            img.dataset.proxied = '1';
                            img.src = `/api/media/proxy?url=${encodeURIComponent(asset.public_url)}`;
                          }
                        }}
                      />
                      <p className="text-[10px] text-white/70 line-clamp-2">{asset.description}</p>
                    </div>
                  ))}
                  {assets.length === 0 && (
                    <p className="col-span-full text-xs text-white/40 text-center py-6">
                      Ассеты ещё не загружены. ИИ будет использовать стоки Pexels и моушн-карточки.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'memory' && activeSkill && (
              <div className="space-y-3">
                <p className="text-xs text-white/60">
                  Правила, которые ИИ запомнил из ваших правок. Они автоматически применяются к каждому новому ролику:
                </p>
                <div className="flex gap-2">
                  <input
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="Добавить правило вручную..."
                    className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="px-4 py-2 rounded-xl bg-purple-600 text-xs font-bold text-white"
                  >
                    Добавить
                  </button>
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {(activeSkill.learned_rules || []).map((r) => (
                    <div key={r.id} className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
                      <div>
                        <span className="text-[10px] font-mono text-purple-400">{r.date} · {r.category}</span>
                        <p className="text-xs text-white mt-0.5">{r.rule}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(r.id)}
                        className="text-white/40 hover:text-red-400"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {(activeSkill.learned_rules || []).length === 0 && (
                    <p className="text-xs text-white/40 text-center py-6">
                      Пока правил нет — они появятся автоматически, когда вы исправите любую секунду в превью.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right column: Instant 5s Demo Preview */}
          <div className="lg:col-span-2 flex flex-col items-center justify-start">
            {demoTimeline ? (
              <div className="w-full space-y-2 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
                  Живое превью стиля (5 сек)
                </p>
                <HyperFramesPreview timeline={demoTimeline} compact />
              </div>
            ) : (
              <div className="w-full max-w-[230px] aspect-[9/16] rounded-[2rem] border border-dashed border-white/15 bg-white/[0.02] flex flex-col items-center justify-center p-6 text-center gap-2">
                <Sparkles size={24} className="text-purple-400/60" />
                <p className="text-xs text-white/40">
                  После анализа референсов или Grill Me здесь сразу появится 5-сек превью вашего скилла.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
