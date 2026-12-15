'use client';

import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Share2, Trash2, Check, Loader2, Wand2 } from 'lucide-react';
import { SkillStudioModal } from '@/components/skills/SkillStudioModal';
import type { UserMontageSkill } from '@/lib/types/montageSkill';

export default function SkillsPage() {
  const [skills, setSkills] = useState<UserMontageSkill[]>([]);
  const [presets, setPresets] = useState<UserMontageSkill[]>([]);
  const [quota, setQuota] = useState<{ used: number; max: number; planId: string }>({
    used: 0,
    max: 0,
    planId: 'free',
  });
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<UserMontageSkill | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const loadSkills = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/skills');
      if (res.ok) {
        const data = await res.json();
        setSkills(data.skills || []);
        setPresets(data.systemPresets || []);
        if (data.quota) setQuota(data.quota);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSkills();
  }, []);

  const handleShare = async (skill: UserMontageSkill) => {
    const res = await fetch(`/api/skills/${skill.id}/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublic: true }),
    });
    const data = await res.json();
    if (res.ok && data.shareSlug) {
      const shareUrl = `${window.location.origin}?cloneSkill=${data.shareSlug}`;
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      setCopiedSlug(skill.id);
      setTimeout(() => setCopiedSlug(null), 2500);
    }
  };

  const handleDelete = async (skillId: string) => {
    const res = await fetch(`/api/skills/${skillId}`, { method: 'DELETE' });
    if (res.ok) {
      setSkills((prev) => prev.filter((s) => s.id !== skillId));
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[9px] font-black uppercase tracking-[0.25em] text-purple-400 mb-1">
            AI Montage Skills
          </p>
          <h1 className="text-2xl font-black tracking-tight text-white">Мои стили монтажа</h1>
          <p className="text-xs text-white/50 mt-1">
            Использовано слотов: {quota.used} / {quota.max} ({quota.planId.toUpperCase()})
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingSkill(null);
            setModalOpen(true);
          }}
          className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg hover:brightness-110 active:scale-95 transition-all"
        >
          <Plus size={15} />
          <span>Новый скилл</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 size={26} className="animate-spin text-purple-400" />
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/35">
              Ваши персональные скиллы
            </p>
            {skills.length === 0 ? (
              <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/10 text-center space-y-3">
                <Wand2 size={28} className="text-purple-400 mx-auto" />
                <p className="text-sm font-bold text-white">Персональных скиллов пока нет</p>
                <p className="text-xs text-white/50">
                  Загрузите до 3 YouTube-видео / 5 скриншотов или пройдите Grill Me за 60 секунд.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSkill(null);
                    setModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 text-xs font-bold text-white"
                >
                  Создать первый скилл
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {skills.map((skill) => (
                  <div
                    key={skill.id}
                    className="rounded-2xl p-4 bg-[#0B1229]/70 border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div
                      className="flex-1 cursor-pointer"
                      onClick={() => {
                        setEditingSkill(skill);
                        setModalOpen(true);
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ background: skill.design_tokens?.palette?.accentPrimary || '#38BDF8' }}
                        />
                        <h3 className="font-bold text-sm text-white">{skill.name}</h3>
                      </div>
                      <p className="text-[11px] text-white/50 mt-1">
                        Ритм ~{skill.pacing_metrics?.avgCutIntervalSec || 3.5}с · Правил памяти: {(skill.learned_rules || []).length}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleShare(skill)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-cyan-400"
                        title="Поделиться скиллом"
                      >
                        {copiedSlug === skill.id ? <Check size={14} className="text-emerald-400" /> : <Share2 size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(skill.id)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-red-400"
                        title="Удалить скилл"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/35">
              Системные пресеты (доступны всегда)
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {presets.map((preset) => (
                <div
                  key={preset.id}
                  onClick={() => {
                    setEditingSkill(preset);
                    setModalOpen(true);
                  }}
                  className="rounded-2xl p-4 bg-white/[0.02] border border-white/10 hover:border-white/25 cursor-pointer flex items-center justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles size={13} style={{ color: preset.design_tokens.palette.accentPrimary }} />
                      <span className="font-bold text-sm text-white">{preset.name}</span>
                    </div>
                    <p className="text-[11px] text-white/45 mt-0.5">{preset.description}</p>
                  </div>
                  <span className="text-[10px] font-mono text-white/40">
                    {preset.pacing_metrics.avgCutIntervalSec}s
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <SkillStudioModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        initialSkill={editingSkill}
        onSkillSaved={() => loadSkills()}
      />
    </div>
  );
}
