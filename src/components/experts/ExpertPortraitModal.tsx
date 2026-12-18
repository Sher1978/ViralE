'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Upload,
  FileText,
  Sparkles,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  UserCheck,
  ShieldBan,
  Award,
  Mic,
} from 'lucide-react';
import {
  DEFAULT_ANTI_SLOP_WORDS,
  type AudienceSegment,
  type ExpertProfile,
  type ObjectionItem,
  type ProofItem,
} from '@/lib/types/expertProfile';

interface ExpertPortraitModalProps {
  isOpen: boolean;
  onClose: () => void;
  expert: ExpertProfile | null;
  experts: ExpertProfile[];
  maxExpertProfiles: number;
  onSaved: (updated: ExpertProfile) => void;
  onSelectExpert?: (expertId: string) => void;
  onUpgradeRequired?: (reason: string) => void;
}

type PortraitTab = 'import' | 'form' | 'proof' | 'voice';

export const ExpertPortraitModal: React.FC<ExpertPortraitModalProps> = ({
  isOpen,
  onClose,
  expert,
  experts,
  maxExpertProfiles,
  onSaved,
  onSelectExpert,
  onUpgradeRequired,
}) => {
  const [tab, setTab] = useState<PortraitTab>('import');
  const [draft, setDraft] = useState<ExpertProfile | null>(expert);
  const [saving, setSaving] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Import state
  const [rawText, setRawText] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  // Helper inputs
  const [newStopWord, setNewStopWord] = useState('');
  const [newTranscript, setNewTranscript] = useState('');
  const [newQuoteBySeg, setNewQuoteBySeg] = useState<Record<string, string>>({});

  useEffect(() => {
    setDraft(expert);
    setError(null);
    setSuccessMsg(null);
  }, [expert, isOpen]);

  if (!isOpen || !draft) return null;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/experts/${draft.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось сохранить портрет');
      }
      setDraft(data.expert);
      onSaved(data.expert);
      setSuccessMsg('Портрет эксперта сохранён');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleParseImport = async (file?: File | null) => {
    if (!file && rawText.trim().length < 20) {
      setError('Загрузите файл (.pdf, .docx, .txt, .md) или вставьте текст от 20 символов.');
      return;
    }
    setParsing(true);
    setError(null);
    setSuccessMsg(null);
    try {
      let res: Response;
      if (file) {
        const form = new FormData();
        form.append('file', file);
        form.append('expertId', draft.id);
        form.append('mode', importMode);
        if (rawText.trim()) form.append('rawText', rawText.trim());
        res = await fetch('/api/experts/parse', { method: 'POST', body: form });
      } else {
        res = await fetch('/api/experts/parse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expertId: draft.id, mode: importMode, rawText }),
        });
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось разобрать материал');
      }
      setDraft(data.expert);
      onSaved(data.expert);
      setRawText('');
      setSuccessMsg('Портрет обновлён на основе загруженного материала!');
      setTab('form');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setParsing(false);
    }
  };

  const handleCreateNewExpert = async () => {
    setCreatingNew(true);
    setError(null);
    try {
      const res = await fetch('/api/experts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Эксперт #${experts.length + 1}` }),
      });
      const data = await res.json();
      if (res.status === 403 && data.code === 'PLAN_ENTITLEMENT_REQUIRED') {
        if (onUpgradeRequired) onUpgradeRequired(data.error);
        else setError(data.error);
        return;
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Не удалось создать профиль');
      }
      setDraft(data.expert);
      onSaved(data.expert);
      onSelectExpert?.(data.expert.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCreatingNew(false);
    }
  };

  const addAudienceSegment = () => {
    const next: AudienceSegment = {
      id: `aud_${Date.now()}`,
      label: '',
      pains: '',
      desires: '',
      clientQuotes: [],
    };
    setDraft({ ...draft, audience_segments: [...draft.audience_segments, next] });
  };

  const addProofItem = () => {
    const next: ProofItem = {
      id: `proof_${Date.now()}`,
      type: 'case',
      title: '',
      metricOrDetail: '',
      context: '',
    };
    setDraft({ ...draft, proof_bank: [...draft.proof_bank, next] });
  };

  const addObjection = () => {
    const next: ObjectionItem = {
      id: `obj_${Date.now()}`,
      objection: '',
      reframe: '',
    };
    setDraft({ ...draft, objections: [...draft.objections, next] });
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl">
      <div className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#090D1F] border border-white/15 p-5 sm:p-7 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <UserCheck size={14} className="text-cyan-400" />
              <p className="text-[10px] font-black uppercase tracking-[0.25em] text-cyan-400">
                Портрет эксперта и база фактов
              </p>
            </div>
            <h2 className="text-xl font-black text-white">{draft.name}</h2>
            <div className="flex items-center gap-3">
              <div className="w-36 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all"
                  style={{ width: `${draft.completeness_score || 0}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-white/60">
                Заполнено: {draft.completeness_score || 0}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {maxExpertProfiles > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {experts.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => onSelectExpert?.(ex.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                      ex.id === draft.id
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                    }`}
                  >
                    {ex.name}
                  </button>
                ))}
                {experts.length < maxExpertProfiles && (
                  <button
                    type="button"
                    disabled={creatingNew}
                    onClick={handleCreateNewExpert}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-purple-600/20 border border-purple-500/40 text-purple-200 hover:bg-purple-600/30 flex items-center gap-1"
                  >
                    {creatingNew ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
                    <span>Эксперт</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: 'import', label: 'Импорт (Файл / Текст)', icon: Upload },
            { id: 'form', label: 'Анкета (ЦА и Оффер)', icon: FileText },
            { id: 'proof', label: `Факты и кейсы (${draft.proof_bank.length})`, icon: Award },
            { id: 'voice', label: 'Голос и стоп-лист', icon: Mic },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as PortraitTab)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                  active
                    ? 'bg-purple-600/25 border-purple-500 text-white'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                }`}
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 size={14} />
            <span>{successMsg}</span>
          </div>
        )}

        {/* TAB 1: IMPORT */}
        {tab === 'import' && (
          <div className="space-y-4">
            <p className="text-xs text-white/60 leading-relaxed">
              Загрузите презентацию, бриф, StoryBrand-документ, расшифровку интервью или вставьте заметки о проекте. ИИ извлечёт нишу, сегменты ЦА, реальные кейсы с цифрами, возражения и манеру речи без сжатия в общие слова.
            </p>

            <div className="flex gap-2">
              {[
                { id: 'merge', label: 'Дополнить текущий портрет' },
                { id: 'replace', label: 'Перезаписать с нуля' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setImportMode(m.id as 'merge' | 'replace')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                    importMode === m.id
                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                      : 'bg-white/5 border-white/10 text-white/60'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border border-dashed border-white/25 bg-white/[0.02] hover:bg-white/[0.05] cursor-pointer text-center">
              {parsing ? <Loader2 size={24} className="animate-spin text-cyan-400" /> : <Upload size={24} className="text-cyan-400" />}
              <span className="text-xs font-bold text-white">
                {parsing ? 'Разбираем документ и извлекаем факты...' : 'Загрузить файл (.pdf, .docx, .txt, .md)'}
              </span>
              <span className="text-[11px] text-white/40">до 8 МБ</span>
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md,application/pdf,text/plain"
                disabled={parsing}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleParseImport(file);
                }}
              />
            </label>

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-white/60 block">
                Или вставьте текст (бриф, посты, транскрипт лучших роликов, заметки о ЦА)
              </label>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={6}
                placeholder="Вставьте сюда описание продукта, боли клиентов, кейсы с цифрами или примеры ваших постов/роликов..."
                className="w-full rounded-2xl bg-black/40 border border-white/10 px-4 py-3 text-xs text-white placeholder:text-white/25"
              />
              <button
                type="button"
                disabled={parsing || rawText.trim().length < 20}
                onClick={() => handleParseImport(null)}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {parsing ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                <span>Извлечь портрет из текста</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: STRUCTURED FORM */}
        {tab === 'form' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-white/60 block mb-1">Имя эксперта / проекта</label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-white/60 block mb-1">Ниша и специализация</label>
                <input
                  value={draft.niche}
                  onChange={(e) => setDraft({ ...draft, niche: e.target.value })}
                  placeholder="Напр.: B2B-маркетинг для клиник эстетической медицины"
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Offer */}
            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
              <p className="text-xs font-black uppercase tracking-wider text-cyan-400">Оффер и воронка</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={draft.offer.mainProduct}
                  onChange={(e) => setDraft({ ...draft, offer: { ...draft.offer, mainProduct: e.target.value } })}
                  placeholder="Основной продукт / услуга"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  value={draft.offer.leadMagnet}
                  onChange={(e) => setDraft({ ...draft, offer: { ...draft.offer, leadMagnet: e.target.value } })}
                  placeholder="Лид-магнит (чеклист, разбор, гайд)"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  value={draft.offer.keywordCta}
                  onChange={(e) => setDraft({ ...draft, offer: { ...draft.offer, keywordCta: e.target.value } })}
                  placeholder="Кодовое слово для CTA (напр.: РАЗБОР)"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  value={draft.offer.mainEnemy}
                  onChange={(e) => setDraft({ ...draft, offer: { ...draft.offer, mainEnemy: e.target.value } })}
                  placeholder="Главный «враг» ниши (устаревший подход)"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <input
                value={draft.offer.fomoTrigger}
                onChange={(e) => setDraft({ ...draft, offer: { ...draft.offer, fomoTrigger: e.target.value } })}
                placeholder="FOMO-фактор: почему выгодно действовать сейчас (окно, рост стоимости клика и т.д.)"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>

            {/* Audience segments */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black uppercase tracking-wider text-purple-400">
                  Сегменты аудитории и живые цитаты клиентов
                </p>
                <button
                  type="button"
                  onClick={addAudienceSegment}
                  className="px-3 py-1 rounded-lg bg-purple-600/20 border border-purple-500/40 text-[11px] font-bold text-purple-200 flex items-center gap-1"
                >
                  <Plus size={12} /> Сегмент
                </button>
              </div>
              {draft.audience_segments.map((seg, idx) => (
                <div key={seg.id} className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      value={seg.label}
                      onChange={(e) => {
                        const next = [...draft.audience_segments];
                        next[idx] = { ...seg, label: e.target.value };
                        setDraft({ ...draft, audience_segments: next });
                      }}
                      placeholder="Кто это (напр.: Владелец кофейни с 2 точками)"
                      className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          audience_segments: draft.audience_segments.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-2 rounded-xl bg-white/5 text-white/40 hover:text-red-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <textarea
                      rows={2}
                      value={seg.pains}
                      onChange={(e) => {
                        const next = [...draft.audience_segments];
                        next[idx] = { ...seg, pains: e.target.value };
                        setDraft({ ...draft, audience_segments: next });
                      }}
                      placeholder="Конкретные боли и проблемы"
                      className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <textarea
                      rows={2}
                      value={seg.desires}
                      onChange={(e) => {
                        const next = [...draft.audience_segments];
                        next[idx] = { ...seg, desires: e.target.value };
                        setDraft({ ...draft, audience_segments: next });
                      }}
                      placeholder="Желаемый результат"
                      className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  {/* Client quotes */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {(seg.clientQuotes || []).map((q, qi) => (
                        <span
                          key={qi}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-white/80"
                        >
                          «{q}»
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...draft.audience_segments];
                              next[idx] = {
                                ...seg,
                                clientQuotes: seg.clientQuotes.filter((_, j) => j !== qi),
                              };
                              setDraft({ ...draft, audience_segments: next });
                            }}
                            className="text-white/40 hover:text-red-400"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={newQuoteBySeg[seg.id] || ''}
                        onChange={(e) => setNewQuoteBySeg({ ...newQuoteBySeg, [seg.id]: e.target.value })}
                        placeholder="Добавить живую цитату/вопрос клиента из директа..."
                        className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = (newQuoteBySeg[seg.id] || '').trim();
                          if (!val) return;
                          const next = [...draft.audience_segments];
                          next[idx] = { ...seg, clientQuotes: [...(seg.clientQuotes || []), val] };
                          setDraft({ ...draft, audience_segments: next });
                          setNewQuoteBySeg({ ...newQuoteBySeg, [seg.id]: '' });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white/10 text-[11px] font-bold text-white"
                      >
                        + Цитата
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Objections */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black uppercase tracking-wider text-amber-400">Возражения клиентов</p>
                <button
                  type="button"
                  onClick={addObjection}
                  className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-200 flex items-center gap-1"
                >
                  <Plus size={12} /> Возражение
                </button>
              </div>
              {draft.objections.map((obj, idx) => (
                <div key={obj.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                  <input
                    value={obj.objection}
                    onChange={(e) => {
                      const next = [...draft.objections];
                      next[idx] = { ...obj, objection: e.target.value };
                      setDraft({ ...draft, objections: next });
                    }}
                    placeholder="Возражение («дорого», «нет времени»)"
                    className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                  <input
                    value={obj.reframe}
                    onChange={(e) => {
                      const next = [...draft.objections];
                      next[idx] = { ...obj, reframe: e.target.value };
                      setDraft({ ...draft, objections: next });
                    }}
                    placeholder="Как вы это переупаковываете"
                    className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, objections: draft.objections.filter((_, i) => i !== idx) })
                    }
                    className="p-2 rounded-xl bg-white/5 text-white/40 hover:text-red-400"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: PROOF BANK */}
        {tab === 'proof' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-white/60">
                Сюда добавляются реальные кейсы, цифры, личные провалы и факты. ИИ берёт аргументы <strong>только отсюда</strong> и не выдумывает фейковую статистику.
              </p>
              <button
                type="button"
                onClick={addProofItem}
                className="px-3.5 py-2 rounded-xl bg-purple-600 text-xs font-bold text-white flex items-center gap-1 shrink-0"
              >
                <Plus size={14} /> Добавить факт
              </button>
            </div>

            {draft.proof_bank.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-white/15 text-center text-xs text-white/40">
                Пока нет кейсов или фактов. Добавьте хотя бы 2–3 — качество сценариев вырастет кратно.
              </div>
            )}

            <div className="space-y-3">
              {draft.proof_bank.map((item, idx) => (
                <div key={item.id} className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={item.type}
                      onChange={(e) => {
                        const next = [...draft.proof_bank];
                        next[idx] = { ...item, type: e.target.value as ProofItem['type'] };
                        setDraft({ ...draft, proof_bank: next });
                      }}
                      className="rounded-xl bg-[#090D1F] border border-white/15 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="case">Кейс с цифрами</option>
                      <option value="personal_story">Личная история</option>
                      <option value="failure">Провал / антикейс</option>
                      <option value="fact">Наблюдение / факт</option>
                    </select>
                    <input
                      value={item.title}
                      onChange={(e) => {
                        const next = [...draft.proof_bank];
                        next[idx] = { ...item, title: e.target.value };
                        setDraft({ ...draft, proof_bank: next });
                      }}
                      placeholder="Короткий заголовок"
                      className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, proof_bank: draft.proof_bank.filter((_, i) => i !== idx) })
                      }
                      className="p-2 rounded-xl bg-white/5 text-white/40 hover:text-red-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={item.metricOrDetail}
                      onChange={(e) => {
                        const next = [...draft.proof_bank];
                        next[idx] = { ...item, metricOrDetail: e.target.value };
                        setDraft({ ...draft, proof_bank: next });
                      }}
                      placeholder="Точная цифра / результат (напр.: +42 заявки за 14 дней)"
                      className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={item.context}
                      onChange={(e) => {
                        const next = [...draft.proof_bank];
                        next[idx] = { ...item, context: e.target.value };
                        setDraft({ ...draft, proof_bank: next });
                      }}
                      placeholder="Что именно поменяли / контекст"
                      className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: VOICE & ANTI-SLOP */}
        {tab === 'voice' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-white/60 block mb-1">Тон голоса</label>
                <input
                  value={draft.voice_profile.tone}
                  onChange={(e) =>
                    setDraft({ ...draft, voice_profile: { ...draft.voice_profile, tone: e.target.value } })
                  }
                  placeholder="Напр.: Прямой практик, без пафоса, лёгкая самоирония"
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-white/60 block mb-1">Манера подачи</label>
                <input
                  value={draft.voice_profile.speakingStyle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      voice_profile: { ...draft.voice_profile, speakingStyle: e.target.value },
                    })
                  }
                  placeholder="Короткие рубленые фразы, обращение на «ты», примеры из практики"
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Sample transcripts */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-white/60 block">
                Примеры живой речи эксперта (транскрипты удачных роликов/постов — до 6 шт.)
              </label>
              <div className="space-y-2">
                {draft.voice_profile.sampleTranscripts.map((tr, idx) => (
                  <div key={idx} className="flex items-start gap-2 p-3 rounded-xl bg-black/30 border border-white/10">
                    <p className="flex-1 text-xs text-white/80 whitespace-pre-wrap">{tr}</p>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          voice_profile: {
                            ...draft.voice_profile,
                            sampleTranscripts: draft.voice_profile.sampleTranscripts.filter((_, i) => i !== idx),
                          },
                        })
                      }
                      className="text-white/40 hover:text-red-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <textarea
                  rows={2}
                  value={newTranscript}
                  onChange={(e) => setNewTranscript(e.target.value)}
                  placeholder="Вставьте 3–5 предложений того, как эксперт реально говорит на камеру..."
                  className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTranscript.trim()) return;
                    setDraft({
                      ...draft,
                      voice_profile: {
                        ...draft.voice_profile,
                        sampleTranscripts: [...draft.voice_profile.sampleTranscripts, newTranscript.trim()].slice(0, 6),
                      },
                    });
                    setNewTranscript('');
                  }}
                  className="px-4 rounded-xl bg-purple-600 text-xs font-bold text-white shrink-0"
                >
                  Добавить
                </button>
              </div>
            </div>

            {/* Anti-slop */}
            <div className="space-y-2 p-4 rounded-2xl bg-red-500/5 border border-red-500/20">
              <div className="flex items-center gap-2 text-xs font-bold text-red-300">
                <ShieldBan size={14} />
                <span>Стоп-лист клише (ИИ никогда не использует эти фразы)</span>
              </div>
              <p className="text-[11px] text-white/45">
                По умолчанию уже заблокированы: {DEFAULT_ANTI_SLOP_WORDS.slice(0, 7).join(', ')} и др.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {draft.anti_slop_list.map((w, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/15 border border-red-500/30 text-[11px] text-red-200"
                  >
                    {w}
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          anti_slop_list: draft.anti_slop_list.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newStopWord}
                  onChange={(e) => setNewStopWord(e.target.value)}
                  placeholder="Добавить своё запрещённое слово или штамп..."
                  className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const val = newStopWord.trim();
                    if (!val) return;
                    setDraft({ ...draft, anti_slop_list: Array.from(new Set([...draft.anti_slop_list, val])) });
                    setNewStopWord('');
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white"
                >
                  + Стоп-слово
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer Save */}
        <div className="flex justify-end gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-white/70"
          >
            Закрыть
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 hover:brightness-110 disabled:opacity-50"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            <span>Сохранить портрет</span>
          </button>
        </div>
      </div>
    </div>
  );
};
