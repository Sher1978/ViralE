'use client';

import { useEffect, useState } from 'react';
import { Check, CreditCard } from 'lucide-react';
import { CreditBadge } from '@/components/ui/CreditBadge';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from '@/navigation';
import { PLANS, TOP_UP_PACKAGES } from '@/lib/pricing';

const UI_PLANS = [
  {
    ...PLANS.creator,
    price: String(PLANS.creator.priceUsd),
    credits: PLANS.creator.monthlyCredits,
    packs: Math.round(PLANS.creator.monthlyCredits / 30),
    icon: '🌱',
    color: '#4D9EFF',
    featureLabels: {
      ru: ['600 CR / мес (~18–20 видео)', '2 персональных скилла монтажа', '1080p без watermark + авто-паузы', 'Режимы: Видео, Голос, OpenAI TTS'],
      en: ['600 CR / mo (~18–20 videos)', '2 custom montage skills', '1080p no watermark + jump-cut', 'Video, Voice & OpenAI TTS modes'],
    },
  },
  {
    ...PLANS.pro,
    price: String(PLANS.pro.priceUsd),
    credits: PLANS.pro.monthlyCredits,
    packs: Math.round(PLANS.pro.monthlyCredits / 35),
    icon: '⚡',
    color: '#00FFCC',
    popular: true,
    featureLabels: {
      ru: ['1 800 CR / мес (~50 роликов)', '10 персональных скиллов', 'ElevenLabs + клон голоса + Flux AI B-Roll', 'Чат-доработка и самообучение скилла'],
      en: ['1,800 CR / mo (~50 videos)', '10 custom montage skills', 'ElevenLabs + Voice Clone + Flux AI B-Roll', 'Skill chat refine & self-learning rules'],
    },
  },
  {
    ...PLANS.agency,
    price: String(PLANS.agency.priceUsd),
    credits: PLANS.agency.monthlyCredits,
    packs: Math.round(PLANS.agency.monthlyCredits / 35),
    icon: '🚀',
    color: '#9B5FFF',
    featureLabels: {
      ru: ['6 000 CR / мес (~170 роликов)', '50 скиллов для клиентов', '4K / 60fps + AI-видео B-Roll + BYOK', 'Кастомные HTML/GSAP-сцены (Уровень 2)'],
      en: ['6,000 CR / mo (~170 videos)', '50 client montage skills', '4K / 60fps + AI video B-Roll + BYOK', 'Custom HTML/GSAP scenes (Level 2)'],
    },
  },
];

export default function BillingPage() {
  const t = useTranslations('billing');
  const tc = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const [selectedPlan, setSelectedPlan] = useState('pro');
  const [selectedTopUp, setSelectedTopUp] = useState<number | null>(null);
  const [stats, setStats] = useState<{
    creditsBalance: number;
    monthlyLimit: number;
    usedThisMonth: number;
    tier: string;
    maxSkills: number;
  }>({
    creditsBalance: 0,
    monthlyLimit: 60,
    usedThisMonth: 0,
    tier: 'free',
    maxSkills: 0,
  });

  useEffect(() => {
    fetch('/api/billing/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.creditsBalance === 'number') {
          setStats({
            creditsBalance: data.creditsBalance,
            monthlyLimit: data.monthlyLimit || 60,
            usedThisMonth: data.usedThisMonth || 0,
            tier: data.tier || 'free',
            maxSkills: data.maxSkills ?? 0,
          });
        }
      })
      .catch(() => {});
  }, []);

  const isRu = locale === 'ru';
  const approxPacks = Math.floor(stats.creditsBalance / 30);
  const usagePct = Math.min(100, Math.round((stats.usedThisMonth / Math.max(1, stats.monthlyLimit)) * 100));

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[9px] font-black uppercase tracking-[0.25em] text-white/25 mb-1">{t('supertitle')}</p>
          <h1
            className="text-2xl font-black tracking-tighter uppercase gradient-text-gold"
            style={{ fontFamily: 'Space Grotesk, sans-serif' }}
          >
            {t('title')}
          </h1>
        </div>
        <CreditBadge credits={stats.creditsBalance} packs={approxPacks} />
      </div>

      {/* Current balance card */}
      <div
        className="rounded-3xl p-5 space-y-4"
        style={{
          background: 'linear-gradient(135deg, rgba(212,175,55,0.1) 0%, rgba(155,95,255,0.05) 100%)',
          border: '1px solid rgba(212,175,55,0.2)',
        }}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[9px] text-white/30 uppercase tracking-widest">{t('currentBalance')}</p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-4xl font-black text-white">{stats.creditsBalance}</span>
              <span className="text-sm text-white/40">{t('creditsLabel')}</span>
            </div>
            <p className="text-[10px] text-white/30 mt-1">
              {t('packsApprox', { n: approxPacks })} · {stats.tier.toUpperCase()} ({stats.maxSkills} {isRu ? 'скиллов' : 'skills'})
            </p>
          </div>
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl"
            style={{
              background: 'rgba(212,175,55,0.15)',
              border: '1px solid rgba(212,175,55,0.3)',
            }}
          >
            ⚡
          </div>
        </div>

        {/* Progress bar */}
        <div>
          <div className="flex justify-between text-[9px] text-white/30 mb-1.5">
            <span>{t('usedThisMonth', { used: stats.usedThisMonth })}</span>
            <span>{t('proLimit', { limit: stats.monthlyLimit })}</span>
          </div>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${usagePct}%` }} />
          </div>
        </div>
      </div>

      {/* Quick top-up */}
      <div className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/30">
          {t('topUpTitle')}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {TOP_UP_PACKAGES.map((opt, i) => (
            <button
              key={opt.id}
              className="rounded-2xl p-3 text-center transition-all hover:scale-105 active:scale-95"
              style={{
                background: selectedTopUp === i ? 'rgba(0,255,204,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${selectedTopUp === i ? 'rgba(0,255,204,0.3)' : 'rgba(255,255,255,0.07)'}`,
              }}
              onClick={() => setSelectedTopUp(i === selectedTopUp ? null : i)}
            >
              <div className="font-black text-sm text-white">{opt.credits} {tc('credits')}</div>
              <div className="text-[9px] text-white/30">~{opt.approxVideos} {isRu ? 'видео' : 'videos'}</div>
              <div
                className="text-[11px] font-bold mt-1"
                style={{ color: selectedTopUp === i ? '#00FFCC' : 'rgba(255,255,255,0.5)' }}
              >
                ${opt.priceUsd} · {opt.starsPrice}⭐
              </div>
            </button>
          ))}
        </div>
        {selectedTopUp !== null && (
          <button
            onClick={() => router.push('/app/profile/subscription')}
            className="btn-primary w-full rounded-2xl py-4 animate-slide-up"
            style={{ opacity: 1 }}
          >
            <CreditCard className="w-4 h-4" />
            {t('payBtn', {
              credits: TOP_UP_PACKAGES[selectedTopUp].credits,
              price: TOP_UP_PACKAGES[selectedTopUp].priceUsd,
            })}
          </button>
        )}
      </div>

      {/* Plans */}
      <div className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/30">
          {t('plansTitle')}
        </p>
        {UI_PLANS.map((plan) => {
          const isSelected = selectedPlan === plan.id;
          return (
            <div
              key={plan.id}
              className="rounded-2xl p-4 space-y-3 cursor-pointer transition-all hover:scale-[1.01]"
              style={{
                background: isSelected ? `${plan.color}08` : 'rgba(11,18,41,0.5)',
                border: `1.5px solid ${isSelected ? plan.color + '35' : 'rgba(255,255,255,0.07)'}`,
                boxShadow: isSelected ? `0 0 30px ${plan.color}12` : undefined,
              }}
              onClick={() => setSelectedPlan(plan.id)}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl"
                    style={{
                      background: `${plan.color}15`,
                      border: `1px solid ${plan.color}25`,
                    }}
                  >
                    {plan.icon}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm text-white">{plan.name}</span>
                      {plan.popular && (
                        <span
                          className="text-[7px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-full"
                          style={{ background: `${plan.color}20`, color: plan.color }}
                        >
                          {t('popular')}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-white/30">
                      {plan.credits} {tc('credits')} · {plan.maxSkills} {isRu ? 'скиллов' : 'skills'}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-black text-sm text-white">${plan.price}</div>
                  <div className="text-[9px] text-white/20">{plan.starsPrice}⭐ · {t('perMonth')}</div>
                </div>
              </div>

              {isSelected && (
                <div className="space-y-1.5 animate-slide-up" style={{ opacity: 1 }}>
                  {(isRu ? plan.featureLabels.ru : plan.featureLabels.en).map((feat) => (
                    <div key={feat} className="flex items-center gap-2">
                      <Check className="w-3 h-3 shrink-0" style={{ color: plan.color }} />
                      <span className="text-[11px] text-white/50">{feat}</span>
                    </div>
                  ))}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push('/app/profile/subscription');
                    }}
                    className="w-full py-3 rounded-xl font-bold text-xs uppercase tracking-widest mt-3 transition-all hover:scale-[1.02]"
                    style={{
                      background: `linear-gradient(135deg, ${plan.color}CC, ${plan.color})`,
                      color: '#020408',
                      boxShadow: `0 0 25px ${plan.color}35`,
                    }}
                  >
                    {t('subscribeTo', { plan: plan.name })}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
