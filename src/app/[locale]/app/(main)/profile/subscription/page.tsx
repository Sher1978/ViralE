'use client';
import { trackEvent } from '@/lib/analytics';
import { useState, useEffect, useRef } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { 
  Zap, 
  Sparkles, 
  Rocket, 
  CheckCircle2, 
  Plus, 
  ArrowRight,
  ShieldCheck,
  CreditCard,
  Lock,
  X,
  Loader2,
  Coins,
  QrCode,
  ArrowLeft
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { profileService, Profile } from '@/lib/services/profileService';
import { supabase } from '@/lib/supabase';
import { useRouter } from '@/navigation';
import { PLANS, TOP_UP_PACKAGES, normalizePlanId } from '@/lib/pricing';

export default function SubscriptionPage() {
  const t = useTranslations('profile');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams?.get('returnUrl') || null;
  
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [updateLoading, setUpdateLoading] = useState<string | null>(null);
  
  // Payment modal state
  const [selectedTier, setSelectedTier] = useState<string | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'stars' | 'tribute' | 'paybio' | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<'idle' | 'processing' | 'success'>('idle');
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  
  const pollingRef = useRef<any>(null);

  useEffect(() => {
    fetchProfile();
    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, []);

  const fetchProfile = async () => {
    const p = await profileService.getOrCreateProfile();
    setProfile(p);
    setIsLoading(false);
  };

  const handleTopUpStars = async (topUpIndex: number, creditsAmount: number) => {
    if (!profile) return;
    setUpdateLoading(`topup-${topUpIndex}`);
    setSelectedTier(`+${creditsAmount} CR`);
    setIsPaymentModalOpen(true);
    setPaymentStatus('processing');
    setInvoiceUrl(null);

    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }

    const tg = (globalThis as any).window?.Telegram?.WebApp;
    const isTgWebApp = Boolean(tg && typeof tg.openInvoice === 'function');
    const payWin = !isTgWebApp ? (globalThis as any).window?.open('about:blank', '_blank') : null;

    try {
      trackEvent('payment_attempt', {
        type: 'topup',
        topUpIndex,
        creditsAmount,
      }, {
        notifyAdmin: true,
        title: 'ПОПЫТКА ПОПОЛНЕНИЯ КРЕДИТОВ (СТРАНИЦА ПОДПИСКИ)',
        description: `Пользователь выбрал пакет +${creditsAmount} CR`
      });

      const res = await fetch('/api/billing/telegram-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'topup',
          id: topUpIndex,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Invoice error');

      setInvoiceUrl(data.invoiceLink);

      if (isTgWebApp) {
        tg.openInvoice(data.invoiceLink, async (status: string) => {
          if (status === 'paid') {
            await new Promise((r) => setTimeout(r, 1500));
            await fetchProfile();
            setPaymentStatus('success');
          } else {
            setPaymentStatus('idle');
            setIsPaymentModalOpen(false);
          }
        });
      } else {
        if (payWin && !payWin.closed) {
          payWin.location.href = data.invoiceLink;
        }
        const initialBalance = profile.credits_balance || 0;
        let attempts = 0;
        const maxAttempts = 60;
        pollingRef.current = setInterval(async () => {
          attempts++;
          if (attempts > maxAttempts) {
            if (pollingRef.current) {
              clearInterval(pollingRef.current);
              pollingRef.current = null;
            }
            setPaymentStatus('idle');
            return;
          }
          try {
            const u = await profileService.getOrCreateProfile();
            if (u && u.credits_balance > initialBalance) {
              setProfile(u);
              setPaymentStatus('success');
              if (pollingRef.current) {
                clearInterval(pollingRef.current);
                pollingRef.current = null;
              }
            }
          } catch (pollErr) {
            console.error('[Telegram Stars TopUp Polling] Fetch error:', pollErr);
          }
        }, 3000);
      }
    } catch (err) {
      if (payWin && !payWin.closed) payWin.close();
      console.error('[Subscription TopUp] Error:', err);
      setPaymentStatus('idle');
      setIsPaymentModalOpen(false);
      (globalThis as any).alert?.(locale === 'ru' ? 'Не удалось создать счёт на пополнение' : 'Failed to create top-up invoice');
    } finally {
      setUpdateLoading(null);
    }
  };

  const handleOpenPaymentModal = (tierId: string) => {
    setSelectedTier(tierId);
    setIsPaymentModalOpen(true);
    setPaymentStatus('idle');
    setPaymentMethod(null);
    setInvoiceUrl(null);
  };

  const startStarsPayment = async () => {
    if (!selectedTier || !profile) return;
    setPaymentStatus('processing');
    setInvoiceUrl(null);
    
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }

    const tg = (globalThis as any).window?.Telegram?.WebApp;
    const isTgWebApp = Boolean(tg && typeof tg.openInvoice === 'function');
    const payWindow = !isTgWebApp ? (globalThis as any).window?.open('about:blank', '_blank') : null;

    try {
      trackEvent('payment_attempt', {
        type: 'plan',
        planId: selectedTier,
      }, {
        notifyAdmin: true,
        title: 'ПОПЫТКА ОПЛАТЫ ТАРИФА (СТРАНИЦА ПОДПИСКИ)',
        description: `Пользователь запросил оплату тарифа ${selectedTier?.toUpperCase()}`
      });

      const res = await fetch('/api/billing/telegram-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'plan',
          id: selectedTier,
          locale,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate payment link');
      }

      const invoiceLink = data.invoiceLink;
      setInvoiceUrl(invoiceLink);
      
      if (isTgWebApp) {
        tg.openInvoice(invoiceLink, async (status: string) => {
          if (status === 'paid') {
            setPaymentStatus('processing');
            await new Promise((resolve) => setTimeout(resolve, 1500));
            await fetchProfile();
            setPaymentStatus('success');
          } else {
            setPaymentStatus('idle');
          }
        });
      } else {
        if (payWindow && !payWindow.closed) {
          payWindow.location.href = invoiceLink;
        }

        const initialBalance = profile.credits_balance || 0;
        let attempts = 0;
        const maxAttempts = 60; 

        pollingRef.current = setInterval(async () => {
          attempts++;
          if (attempts > maxAttempts) {
            if (pollingRef.current) {
              clearInterval(pollingRef.current);
              pollingRef.current = null;
            }
            setPaymentStatus('idle');
            return;
          }

          try {
            const u = await profileService.getOrCreateProfile();
            if (u && (u.credits_balance > initialBalance || u.tier === selectedTier)) {
              setProfile(u);
              setPaymentStatus('success');
              if (pollingRef.current) {
                clearInterval(pollingRef.current);
                pollingRef.current = null;
              }
            }
          } catch (pollErr) {
            console.error('[Telegram Stars Polling] Fetch profile error:', pollErr);
          }
        }, 3000);
      }
    } catch (err: any) {
      if (payWindow && !payWindow.closed) payWindow.close();
      console.error('[Telegram Stars Payment] Initiation failed:', err);
      setPaymentStatus('idle');
      (globalThis as any).alert?.(locale === 'ru' ? 'Ошибка генерации счета' : 'Error generating invoice');
    }
  };


  const PLANS_CONFIG = [
    {
      id: 'creator',
      name: PLANS.creator.name,
      price: `$${PLANS.creator.priceUsd}`,
      stars: `${PLANS.creator.starsPrice} Stars`,
      icon: Zap,
      color: 'from-slate-400 to-slate-600',
      features: {
        ru: [
          `${PLANS.creator.monthlyCredits.toLocaleString()} кредитов /мес (~18–20 видео)`,
          `${PLANS.creator.maxSkills} персональных скилла монтажа`,
          '1080p Full HD без водяного знака + авто-паузы',
          'Режимы: Видео, Только голос, OpenAI TTS'
        ],
        en: [
          `${PLANS.creator.monthlyCredits.toLocaleString()} credits /mo (~18–20 videos)`,
          `${PLANS.creator.maxSkills} custom montage skills`,
          '1080p Full HD no watermark + auto jump-cut',
          'Video, Voice-Only & OpenAI TTS modes'
        ]
      },
      popular: false
    },
    {
      id: 'pro',
      name: PLANS.pro.name,
      price: `$${PLANS.pro.priceUsd}`,
      stars: `${PLANS.pro.starsPrice} Stars`,
      icon: Sparkles,
      color: 'from-purple-500 to-indigo-600',
      features: {
        ru: [
          `${PLANS.pro.monthlyCredits.toLocaleString()} кредитов /мес (~50 видео)`,
          `${PLANS.pro.maxSkills} персональных скиллов + чат-доработка`,
          'ElevenLabs + клонирование голоса + AI Flux B-Roll',
          '1080p / 60fps + приоритетная очередь рендера'
        ],
        en: [
          `${PLANS.pro.monthlyCredits.toLocaleString()} credits /mo (~50 videos)`,
          `${PLANS.pro.maxSkills} custom skills + chat refinement`,
          'ElevenLabs + Voice Clone + AI Flux B-Roll',
          '1080p / 60fps + priority render queue'
        ]
      },
      popular: true
    },
    {
      id: 'agency',
      name: PLANS.agency.name,
      price: `$${PLANS.agency.priceUsd}`,
      stars: `${PLANS.agency.starsPrice} Stars`,
      icon: Rocket,
      color: 'from-amber-400 to-orange-600',
      features: {
        ru: [
          `${PLANS.agency.monthlyCredits.toLocaleString()} кредитов /мес (~170 видео)`,
          `${PLANS.agency.maxSkills} скиллов под разных клиентов`,
          '4K / 60fps + AI-видео B-Roll + BYOK ключи',
          'Кастомные HTML/GSAP-сцены (Уровень 2) + Batch'
        ],
        en: [
          `${PLANS.agency.monthlyCredits.toLocaleString()} credits /mo (~170 videos)`,
          `${PLANS.agency.maxSkills} client montage skills`,
          '4K / 60fps + AI video B-Roll + BYOK keys',
          'Custom HTML/GSAP scenes (Level 2) + Batch'
        ]
      },
      popular: false
    }
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-12 h-12 border-4 border-purple-500/20 border-t-purple-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-32">
      {returnUrl && (
        <div className="flex items-center justify-between pb-2">
          <button
            onClick={() => router.push(returnUrl)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 active:scale-95 transition-all text-xs font-bold text-white/80"
          >
            <ArrowLeft size={16} className="text-purple-400" />
            <span>{locale === 'ru' ? '← Вернуться к работе' : '← Return to Work'}</span>
          </button>
          <span className="text-[10px] text-white/30 uppercase tracking-widest font-mono">
            {locale === 'ru' ? 'Возврат на предыдущий экран' : 'Return after plan activation'}
          </span>
        </div>
      )}
      {/* Header */}
      <div className="text-center space-y-4">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/20 mb-2">
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            <span className="text-[10px] font-black uppercase tracking-widest text-purple-400">Secure Billing Lab</span>
        </div>
        <h1 className="text-4xl font-black uppercase tracking-tighter italic">
           Power up your <span className="gradient-text-purple">Engine</span>
        </h1>
        <p className="text-white/40 text-xs max-w-xs mx-auto uppercase tracking-widest font-bold">
           {locale === 'ru' ? 'Выберите подходящий тариф для создания контента' : 'Switch plans or top up your virtual resources'}
        </p>
      </div>

      {/* Credit Status Card */}
      <div className="glass-premium rounded-[2.5rem] p-8 border border-white/10 relative overflow-hidden group">
         <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:scale-110 transition-transform duration-1000">
            <CreditCard size={120} />
         </div>
         
         <div className="relative z-10 flex flex-col md:flex-row justify-between items-center gap-8 text-center md:text-left">
            <div>
               <p className="text-[10px] font-black uppercase tracking-[0.3em] text-white/30 mb-1">Available Resources</p>
               <div className="text-5xl font-black tabular-nums tracking-tighter flex items-end gap-2">
                  {profile?.credits_balance || 0}
                  <span className="text-lg text-purple-400 mb-1">CR</span>
               </div>
               <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10">
                  <span className="text-[9px] font-black uppercase tracking-wider opacity-60">System Tier: </span>
                  <span className="text-[9px] font-black uppercase tracking-wider text-purple-400">{profile?.tier?.toUpperCase() || 'FREE'}</span>
                  {profile?.subscription_status === 'active' && (
                    <span className="text-[8px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded font-black uppercase">Active</span>
                  )}
                  {profile?.subscription_status === 'expired' && (
                    <span className="text-[8px] bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded font-black uppercase">Expired</span>
                  )}
               </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3">
               {TOP_UP_PACKAGES.slice(0, 2).map((pkg, idx) => (
                 <button
                   key={pkg.id}
                   onClick={() => handleTopUpStars(idx, pkg.credits)}
                   disabled={!!updateLoading}
                   className={idx === 1
                     ? "px-6 py-3.5 rounded-2xl bg-purple-600 text-white shadow-xl shadow-purple-600/20 hover:bg-purple-500 active:scale-95 transition-all text-[11px] font-black uppercase tracking-widest flex flex-col items-center"
                     : "px-5 py-3.5 rounded-2xl bg-white/5 border border-white/10 hover:border-purple-500/40 hover:bg-white/10 active:scale-95 transition-all text-[11px] font-black uppercase tracking-widest flex flex-col items-center"
                   }
                 >
                   <span className="flex items-center gap-1.5">
                     {idx === 1 && <Plus size={13} strokeWidth={3} />}
                     {updateLoading === `topup-${idx}` ? '...' : `+${pkg.credits} CR (~${pkg.approxVideos} видео)`}
                   </span>
                   <span className={idx === 1 ? "text-[9px] text-yellow-300 font-bold" : "text-[9px] text-amber-400 font-bold"}>
                     ${pkg.priceUsd} · {pkg.starsPrice} ⭐
                   </span>
                 </button>
               ))}
            </div>
         </div>
      </div>

      {/* Tiers Grid (Horizontal) */}
      <div className="grid grid-cols-1 gap-6">
        {PLANS_CONFIG.map((tier) => {
          const isCurrent = normalizePlanId(profile?.tier) === tier.id && profile?.subscription_status === 'active';
          const Icon = tier.icon;
          
          return (
            <div 
              key={tier.id}
              className={`relative rounded-[2.5rem] p-8 md:p-10 border transition-all duration-500 flex flex-col md:flex-row items-start md:items-center gap-8 ${
                isCurrent 
                  ? 'bg-white/5 border-purple-500/50 shadow-2xl shadow-purple-500/10' 
                  : 'bg-black/20 border-white/5 hover:border-white/20'
              }`}
            >
              {tier.popular && (
                <div className="absolute top-0 right-8 -translate-y-1/2 bg-purple-600 px-6 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest shadow-xl">
                   Recommended
                </div>
              )}

              <div className="flex items-center gap-6 md:w-[30%] shrink-0">
                <div className={`w-16 h-16 shrink-0 rounded-2xl bg-gradient-to-br ${tier.color} flex items-center justify-center shadow-lg`}>
                   <Icon className="text-white w-8 h-8" />
                </div>
                <div>
                  <h2 className="text-3xl font-black uppercase tracking-tighter mb-1">{tier.name}</h2>
                  <div className="flex items-baseline gap-1">
                     <span className="text-4xl font-black">{tier.price}</span>
                     <span className="text-[10px] uppercase font-bold text-white/20">/ month</span>
                  </div>
                </div>
              </div>

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                 {tier.features[locale === 'ru' ? 'ru' : 'en'].map(f => (
                   <div key={f} className="flex items-center gap-3">
                      <CheckCircle2 size={18} className={isCurrent ? 'text-purple-400 shrink-0' : 'text-white/20 shrink-0'} />
                      <span className="text-xs font-bold text-white/70">{f}</span>
                   </div>
                 ))}
              </div>

              <div className="w-full md:w-auto mt-2 md:mt-0 shrink-0">
                <button
                  onClick={() => handleOpenPaymentModal(tier.id)}
                  disabled={isCurrent}
                  className={`w-full md:w-48 py-5 rounded-3xl text-[11px] font-black uppercase tracking-widest transition-all ${
                    isCurrent 
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 cursor-default'
                      : 'bg-white text-black hover:scale-105 active:scale-95'
                  }`}
                >
                  {isCurrent ? (locale === 'ru' ? 'Активный тариф' : 'Active Plan') : (locale === 'ru' ? 'Выбрать тариф' : 'Select Plan')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Industrial Footer Info */}
      <div className="p-8 rounded-[2.5rem] bg-white/[0.02] border border-white/5 text-center">
         <div className="flex items-center justify-center gap-3 opacity-20 mb-3">
            <Lock size={12} />
            <span className="text-[9px] font-black uppercase tracking-[0.4em]">Secure Checkout Node</span>
         </div>
         <p className="text-[10px] text-white/30 font-bold uppercase leading-relaxed max-w-sm mx-auto">
            {locale === 'ru' 
              ? 'Все платежи проводятся через безопасные шлюзы Telegram. Подписки автоматически продлеваются.' 
              : 'Payments are processed securely via Telegram-native endpoints. Subscriptions recur monthly.'}
         </p>
      </div>

      {/* --- PAYMENT METHOD MODAL --- */}
      <AnimatePresence>
        {isPaymentModalOpen && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (paymentStatus !== 'processing') setIsPaymentModalOpen(false);
              }}
              className="absolute inset-0 bg-black/85 backdrop-blur-lg"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 30 }}
              className="relative w-full max-w-sm overflow-hidden border border-white/10 bg-black/80 p-8 shadow-[0_0_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl transition-all duration-300 rounded-[2.5rem]"
            >
              {/* Close Button */}
              <button
                onClick={() => {
                  if (pollingRef.current) {
                    clearInterval(pollingRef.current);
                    pollingRef.current = null;
                  }
                  setPaymentStatus('idle');
                  setIsPaymentModalOpen(false);
                }}
                className="absolute right-6 top-6 rounded-full p-2 text-white/20 hover:bg-white/5 hover:text-white transition-all z-20"
              >
                <X size={18} />
              </button>

              {paymentStatus === 'processing' ? (
                <div className="py-8 flex flex-col items-center justify-center space-y-4 text-center">
                  <Loader2 className="w-10 h-10 text-purple-400 animate-spin" />
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-white">
                    {locale === 'ru' ? 'ОЖИДАНИЕ ОПЛАТЫ...' : 'WAITING FOR PAYMENT...'}
                  </p>
                  <p className="text-[11px] text-white/60 leading-relaxed max-w-[240px]">
                    {locale === 'ru' 
                      ? 'Пожалуйста, завершите платеж через Telegram Stars. Если окно не открылось автоматически — нажмите кнопку ниже:' 
                      : 'Please complete the payment in Telegram. If the window did not open automatically, click below:'}
                  </p>
                  {invoiceUrl && (
                    <a
                      href={invoiceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-purple-600 to-blue-600 text-white text-xs font-black uppercase tracking-wider hover:brightness-110 transition-all shadow-lg flex items-center justify-center gap-2"
                    >
                      <span>{locale === 'ru' ? '⭐ Открыть счёт в Telegram →' : '⭐ Open Invoice in Telegram →'}</span>
                    </a>
                  )}
                  <button
                    onClick={() => {
                      if (pollingRef.current) {
                        clearInterval(pollingRef.current);
                        pollingRef.current = null;
                      }
                      setPaymentStatus('idle');
                    }}
                    className="text-[10px] font-bold uppercase tracking-widest text-white/40 hover:text-white pt-2 transition-all"
                  >
                    {locale === 'ru' ? '← Отмена / Назад' : '← Cancel / Back'}
                  </button>
                </div>
              ) : paymentStatus === 'success' ? (
                <div className="text-center py-6 space-y-6">
                  <div className="flex justify-center">
                    <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.2)]">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-lg font-black uppercase italic tracking-tighter text-white">
                      {locale === 'ru' ? 'Доступ активирован!' : 'Access Activated!'}
                    </h3>
                    <p className="text-[11px] leading-relaxed text-white/60 px-2">
                      {locale === 'ru' 
                        ? `Ваш тариф успешно повышен до ${selectedTier?.toUpperCase()}. Настройки обновлены.`
                        : `Successfully upgraded to ${selectedTier?.toUpperCase()} plan. Settings synced.`}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setIsPaymentModalOpen(false);
                      if (returnUrl) {
                        router.push(returnUrl);
                      }
                    }}
                    className="w-full py-4 rounded-2xl bg-white text-black text-xs font-black uppercase tracking-widest hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2"
                  >
                    {returnUrl 
                      ? (locale === 'ru' ? 'Вернуться к работе →' : 'Return to Work →') 
                      : (locale === 'ru' ? 'Отлично' : 'Perfect')}
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="text-center">
                     <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-400 mb-1">
                       {locale === 'ru' ? 'Выбор способа оплаты подписки' : 'Select Subscription Payment Method'}
                     </p>
                     <h3 className="text-2xl font-black uppercase tracking-tighter italic text-white">
                       {selectedTier?.toUpperCase()} PLAN
                     </h3>
                  </div>

                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-center space-y-2">
                      <Coins className="w-8 h-8 text-amber-400 mx-auto" />
                      <p className="text-xs font-black text-white">{locale === 'ru' ? 'Оплата через Звёзды Telegram' : 'Pay with Telegram Stars'}</p>
                      <p className="text-[10px] text-white/60 leading-relaxed">
                        {locale === 'ru' 
                          ? 'Это самый безопасный и быстрый способ оплаты внутри Telegram. Пакет будет активирован мгновенно.' 
                          : 'The safest and fastest native Telegram payment. Your plan will be activated instantly.'}
                      </p>
                    </div>

                    {/* Stars Method */}
                    <button
                      onClick={() => {
                        setPaymentMethod('stars');
                        startStarsPayment();
                      }}
                      className="w-full flex items-center justify-between p-5 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-2xl transition-all group active:scale-[0.98] shadow-xl shadow-purple-500/20"
                    >
                      <div className="flex items-center gap-3">
                        <div className="text-left">
                          <p className="text-sm font-black uppercase tracking-wider">{locale === 'ru' ? 'Оплатить' : 'Pay'}</p>
                        </div>
                      </div>
                      <span className="text-lg font-black text-yellow-300 flex items-center gap-1.5">
                        {PLANS_CONFIG.find(p => p.id === selectedTier)?.stars} <Coins size={16} />
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
