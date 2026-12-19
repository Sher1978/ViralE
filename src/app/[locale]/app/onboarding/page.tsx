'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getTrafficData } from '@/lib/analytics/trafficTracker';
import { VoiceMicButton } from '@/components/ui/VoiceMicButton';
import type { ExpertProfile } from '@/lib/types/expertProfile';

interface InterviewAnswers {
  sphere: string;
  audience: string;
  painPoint: string;
  proof: string;
  approach: string;
  tone: string;
  advantage: string;
}

export default function OnboardingPage() {
  const common = useTranslations('common');
  const locale = useLocale();

  const [step, setStep] = useState(0); // 0..4: Interview, 5: Review, 6: Parsed Portrait
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [parsedExpert, setParsedExpert] = useState<ExpertProfile | null>(null);
  const [answers, setAnswers] = useState<InterviewAnswers>({
    sphere: '',
    audience: '',
    painPoint: '',
    proof: '',
    approach: '',
    tone: '',
    advantage: '',
  });

  const questions: {
    id: keyof InterviewAnswers;
    label: string;
    question: string;
    placeholder: string;
    hint: string;
  }[] =
    locale === 'ru'
      ? [
          {
            id: 'sphere',
            label: '1 из 5 · О вас',
            question: 'Чем вы занимаетесь и кому помогаете?',
            placeholder: 'Просто расскажите своими словами: напр. помогаю владельцам студий beauty расти в доходе без выгорания…',
            hint: 'Можно наговорить голосом, как в голосовом сообщении другу.',
          },
          {
            id: 'painPoint',
            label: '2 из 5 · Боль клиентов',
            question: 'С какой главной проблемой или вопросом к вам приходят чаще всего?',
            placeholder: 'Что клиент говорит дословно? Например: «Снимаю рилсы, а заявок ноль»…',
            hint: 'Живые фразы клиентов потом превратятся в цепляющие хуки.',
          },
          {
            id: 'proof',
            label: '3 из 5 · Кейс или история',
            question: 'Вспомните 1–2 реальных кейса, цифру или свой личный провал.',
            placeholder: 'Например: клиент за 2 месяца вырос с 300к до 900к, либо история вашей дорогой ошибки…',
            hint: 'ИИ не будет выдумывать цифры — он возьмёт только то, что вы расскажете.',
          },
          {
            id: 'approach',
            label: '4 из 5 · Ваш взгляд',
            question: 'В чём ваша фишка и какой совет конкурентов вас бесит?',
            placeholder: 'Чем ваш подход отличается? Что на рынке все делают неправильно?',
            hint: 'Это даст сценариям характер и позицию без банальностей.',
          },
          {
            id: 'advantage',
            label: '5 из 5 · Тон и призыв',
            question: 'Как вы обычно общаетесь со зрителем и куда зовёте в конце ролика?',
            placeholder: 'Например: общаюсь прямо и с иронией; зову писать слово «ПЛАН» за разбором или чеклистом…',
            hint: 'Если не знаете кодовое слово — просто пропустите, ИИ предложит сам.',
          },
        ]
      : [
          {
            id: 'sphere',
            label: '1 of 5 · About you',
            question: 'What do you do and who do you help?',
            placeholder: 'Tell in your own words: e.g. I help small studio owners grow revenue without burnout...',
            hint: 'Feel free to hit the mic and talk like a voice note.',
          },
          {
            id: 'painPoint',
            label: '2 of 5 · Client pain',
            question: 'What main problem or question do clients bring to you most often?',
            placeholder: 'What do they literally say? E.g.: “I post reels every week and get zero leads”...',
            hint: 'Real client words become high-retention hooks.',
          },
          {
            id: 'proof',
            label: '3 of 5 · Proof & story',
            question: 'Share 1–2 real client results, numbers, or a personal failure.',
            placeholder: 'E.g.: doubled inquiries in 6 weeks, or a costly mistake you learned from...',
            hint: 'AI only uses facts you provide — no made-up statistics.',
          },
          {
            id: 'approach',
            label: '4 of 5 · Your take',
            question: 'What makes your method different, or what common advice do you disagree with?',
            placeholder: 'What does everyone in your niche get wrong?',
            hint: 'This gives your scripts a recognizable point of view.',
          },
          {
            id: 'advantage',
            label: '5 of 5 · Voice & CTA',
            question: 'How do you usually speak on camera, and where do you invite viewers at the end?',
            placeholder: 'E.g.: direct, friendly, light humor; ask to comment “PLAN” for a free guide...',
            hint: 'You can skip the CTA if you are not sure yet.',
          },
        ];

  const currentQuestion = questions[step];
  const isSummaryStep = step === questions.length;
  const isDoneStep = step === questions.length + 1;

  const handleTextChange = (value: string) => {
    if (step < questions.length) {
      setVoiceError(null);
      setAnswers((prev) => ({
        ...prev,
        [currentQuestion.id]: value,
      }));
    }
  };

  const handleVoiceAppend = (text: string) => {
    setVoiceError(null);
    if (step < questions.length) {
      setAnswers((prev) => ({
        ...prev,
        [currentQuestion.id]: prev[currentQuestion.id].trim()
          ? `${prev[currentQuestion.id].trim()} ${text}`
          : text,
      }));
    }
  };

  const goNext = () => {
    if (step < questions.length) setStep((s) => s + 1);
  };

  const goBack = () => {
    if (step > 0 && step <= questions.length) setStep((s) => s - 1);
  };

  const handleSkipAll = () => {
    const glob = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
    const msg =
      locale === 'ru'
        ? 'Без интервью стиль сценариев будет универсальным. Вы всегда сможете пройти его позже. Пропустить?'
        : 'Without the interview, scripts will use a general style. You can complete it anytime later. Skip?';
    if (glob?.confirm && glob.confirm(msg)) {
      setIsSubmitting(true);
      const trafficData = getTrafficData();
      fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale, trafficData }),
      })
        .then((res) => {
          if (res.ok) (globalThis as any).window.location.href = `/${locale}/app/ideas`;
        })
        .finally(() => setIsSubmitting(false));
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setVoiceError(null);
    try {
      const trafficData = getTrafficData();
      // Map interview into both legacy DNA fields and rich raw transcript for ExpertProfile v2
      const legacyAnswers = {
        sphere: answers.sphere,
        audience: answers.sphere,
        painPoint: answers.painPoint,
        approach: [answers.approach, answers.proof].filter(Boolean).join('\n\n'),
        goal: answers.advantage,
        tone: answers.advantage,
        advantage: answers.advantage,
      };

      const fullTranscript = [
        answers.sphere && `НИША И АУДИТОРИЯ:\n${answers.sphere}`,
        answers.painPoint && `ГЛАВНЫЕ БОЛИ И ЦИТАТЫ КЛИЕНТОВ:\n${answers.painPoint}`,
        answers.proof && `КЕЙСЫ, ЦИФРЫ И ЛИЧНЫЕ ИСТОРИИ (PROOF BANK):\n${answers.proof}`,
        answers.approach && `АВТОРСКИЙ ПОДХОД И С ЧЕМ БОРЕТСЯ:\n${answers.approach}`,
        answers.advantage && `ТОН ГОЛОСА, ОФФЕР И КОДОВОЕ СЛОВО:\n${answers.advantage}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      // 1. Complete onboarding (preserves welcome bonus, cookie, Telegram notification)
      const onboardingPromise = fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: legacyAnswers,
          trafficData,
          locale,
        }),
      });

      // 2. Simultaneously parse interview into structured ExpertProfile v2
      const parsePromise =
        fullTranscript.length >= 20
          ? fetch('/api/experts/parse', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ rawText: fullTranscript, mode: 'merge' }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null);

      const [onboardingRes, parseData] = await Promise.all([onboardingPromise, parsePromise]);

      if (!onboardingRes.ok) {
        const errorData = await onboardingRes.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to finalize onboarding');
      }

      if (parseData?.expert) {
        setParsedExpert(parseData.expert);
        setStep(questions.length + 1);
      } else {
        (globalThis as any).window.location.href = `/${locale}/app/ideas`;
      }
    } catch (err: any) {
      setVoiceError(err?.message || (locale === 'ru' ? 'Ошибка сохранения' : 'Save error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const percent =
    step >= questions.length ? 100 : Math.round(((step + 1) / questions.length) * 100);

  return (
    <div className="flex flex-col min-h-screen py-6 px-4 md:px-8 space-y-6 animate-fade-in justify-center max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/5 pb-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-600/20 to-cyan-500/20 border border-purple-500/30 flex items-center justify-center shadow-[0_0_30px_rgba(168,85,247,0.2)]">
            {isDoneStep ? (
              <UserCheck className="w-5 h-5 text-emerald-400" />
            ) : (
              <Mic className="w-5 h-5 text-purple-300" />
            )}
          </div>
          <div>
            <h1 className="text-base font-black text-white">
              {locale === 'ru' ? 'Короткое интервью (1 раз)' : 'Quick Interview (Once)'}
            </h1>
            <p className="text-xs text-white/60 font-semibold leading-none mt-1">
              {isDoneStep
                ? locale === 'ru'
                  ? 'Портрет эксперта готов'
                  : 'Expert portrait ready'
                : isSummaryStep
                  ? locale === 'ru'
                    ? 'Проверьте перед сборкой портрета'
                    : 'Review before building portrait'
                  : currentQuestion.label}
            </p>
          </div>
        </div>

        {!isSummaryStep && !isDoneStep && (
          <button
            onClick={handleSkipAll}
            className="text-sm font-semibold text-white/50 hover:text-white transition-colors"
          >
            {locale === 'ru' ? 'Пропустить' : 'Skip'}
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden relative shrink-0">
        <motion.div
          animate={{ width: `${percent}%` }}
          transition={{ duration: 0.4, ease: 'easeInOut' }}
          className="h-full bg-gradient-to-r from-purple-500 via-fuchsia-500 to-cyan-400 shadow-[0_0_15px_rgba(168,85,247,0.5)]"
        />
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col justify-center min-h-[380px]">
        <AnimatePresence mode="wait">
          {step < questions.length ? (
            <motion.div
              key={`q-${step}`}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.25 }}
              className="space-y-5"
            >
              <div className="space-y-2.5">
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-snug">
                  {currentQuestion.question}
                </h2>
                <p className="text-sm sm:text-base text-white/60 leading-relaxed">{currentQuestion.hint}</p>
              </div>

              <div className="relative group">
                <div className="absolute -inset-0.5 rounded-[2rem] bg-gradient-to-r from-purple-500/20 to-cyan-500/20 opacity-40 blur-lg group-focus-within:opacity-100 transition-opacity" />
                <textarea
                  autoFocus
                  value={answers[currentQuestion.id]}
                  onChange={(e) => handleTextChange((e.target as any).value)}
                  placeholder={currentQuestion.placeholder}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) goNext();
                  }}
                  className="w-full min-h-[190px] bg-[#06091A]/90 border border-white/15 rounded-[2rem] p-5 pr-6 pb-20 text-base sm:text-lg leading-relaxed text-white placeholder:text-white/30 focus:outline-none focus:ring-1 focus:ring-purple-400/60 resize-none font-medium relative z-10"
                />
                <div className="absolute left-5 bottom-4 right-5 flex items-center justify-between z-20">
                  <VoiceMicButton
                    locale={locale}
                    size="lg"
                    label={locale === 'ru' ? 'Ответить голосом' : 'Speak answer'}
                    recordingLabel={locale === 'ru' ? 'Запись' : 'Rec'}
                    onTranscript={handleVoiceAppend}
                    onError={(msg) => setVoiceError(msg)}
                  />
                  <span className="text-xs text-white/45 font-medium hidden sm:inline">
                    {locale === 'ru' ? 'или просто печатайте' : 'or type freely'}
                  </span>
                </div>
              </div>

              {voiceError && (
                <p className="text-xs text-red-300 px-2">{voiceError}</p>
              )}
            </motion.div>
          ) : isSummaryStep ? (
            <motion.div
              key="summary"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-5"
            >
              <div className="text-center space-y-1.5">
                <h2 className="text-2xl font-black text-white">
                  {locale === 'ru' ? 'Отлично! Превращаю в ваш портрет?' : 'Ready to build your portrait?'}
                </h2>
                <p className="text-xs text-white/50">
                  {locale === 'ru'
                    ? 'ИИ сам структурирует ваши ответы в базу фактов, стиль речи и оффер. Дальше вам не придётся заполнять формы.'
                    : 'AI will organize your answers into facts, voice style, and offer automatically.'}
                </p>
              </div>

              <div className="grid gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                {questions.map((q, idx) => (
                  <button
                    key={q.id}
                    onClick={() => setStep(idx)}
                    className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-purple-400/40 text-left transition-all"
                  >
                    <p className="text-xs font-bold text-purple-300 mb-1">
                      {q.question}
                    </p>
                    <p className="text-sm text-white/85 line-clamp-2">
                      {answers[q.id] || (locale === 'ru' ? 'Пропущено (нажмите, чтобы добавить)' : 'Skipped (tap to add)')}
                    </p>
                  </button>
                ))}
              </div>

              {voiceError && <p className="text-xs text-red-300">{voiceError}</p>}
            </motion.div>
          ) : (
            <motion.div
              key="parsed-done"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-bold">
                  <CheckCircle2 size={15} />
                  <span>
                    {locale === 'ru'
                      ? `Портрет собран (${parsedExpert?.completeness_score || 0}%)`
                      : `Portrait ready (${parsedExpert?.completeness_score || 0}%)`}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-white">
                  {locale === 'ru' ? 'Вот как я вас понял' : 'Here is what I learned about you'}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                  <p className="text-xs font-bold text-cyan-400">
                    {locale === 'ru' ? 'Ниша' : 'Niche'}
                  </p>
                  <p className="text-sm text-white/95 leading-relaxed">
                    {parsedExpert?.niche || (locale === 'ru' ? 'Определится по темам' : 'Will adapt to topics')}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                  <p className="text-xs font-bold text-purple-300">
                    {locale === 'ru' ? 'Тон и стиль' : 'Voice & Tone'}
                  </p>
                  <p className="text-sm text-white/95 leading-relaxed">
                    {parsedExpert?.voice_profile?.tone || parsedExpert?.voice_profile?.speakingStyle || (locale === 'ru' ? 'Живой разговорный' : 'Natural conversational')}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                  <p className="text-xs font-bold text-amber-300">
                    {locale === 'ru' ? 'База фактов' : 'Proof Bank'}
                  </p>
                  <p className="text-sm text-white/95 leading-relaxed">
                    {parsedExpert?.proof_bank?.length
                      ? parsedExpert.proof_bank.map((p) => p.title || p.metricOrDetail).slice(0, 2).join(' · ')
                      : locale === 'ru'
                        ? 'Добавим по ходу работы'
                        : 'Will expand as you create'}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                  <p className="text-xs font-bold text-emerald-300">
                    {locale === 'ru' ? 'Призыв (CTA)' : 'Offer / CTA'}
                  </p>
                  <p className="text-sm text-white/95 leading-relaxed">
                    {parsedExpert?.offer?.keywordCta || parsedExpert?.offer?.leadMagnet || parsedExpert?.offer?.mainProduct || (locale === 'ru' ? 'Мягкое вовлечение' : 'Soft engagement')}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    (globalThis as any).window.location.href = `/${locale}/app/reels-studio`;
                  }}
                  className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 text-white font-black text-base flex items-center justify-center gap-2 shadow-xl"
                >
                  <Sparkles size={18} />
                  <span>{locale === 'ru' ? 'Создать первый Reels' : 'Create my first Reel'}</span>
                  <ArrowRight size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    (globalThis as any).window.location.href = `/${locale}/app/ideas`;
                  }}
                  className="px-6 py-4 rounded-2xl bg-white/[0.06] hover:bg-white/12 border border-white/15 text-white font-bold text-sm"
                >
                  {locale === 'ru' ? 'Банк идей' : 'Idea bank'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer Nav */}
      {!isDoneStep && (
        <div className="flex gap-3 shrink-0 pt-4 border-t border-white/5">
          {step > 0 && (
            <button
              onClick={goBack}
              disabled={isSubmitting}
              className="flex items-center justify-center gap-1.5 px-5 py-4 rounded-2xl bg-white/[0.06] border border-white/15 text-white/75 hover:text-white font-bold text-sm transition-all"
            >
              <ChevronLeft size={14} />
              {common('back')}
            </button>
          )}

          {step < questions.length ? (
            <button
              onClick={goNext}
              className="flex-1 flex items-center justify-center gap-2 py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-black text-base shadow-lg transition-all hover:brightness-110 active:scale-[0.99]"
            >
              <span>{step === questions.length - 1 ? (locale === 'ru' ? 'К обзору' : 'Review') : common('next')}</span>
              <ChevronRight size={18} />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex-1 flex items-center justify-center gap-2 py-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 text-white font-black text-base shadow-xl disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>{locale === 'ru' ? 'Собираю портрет…' : 'Building portrait...'}</span>
                </>
              ) : (
                <>
                  <Sparkles size={18} />
                  <span>{locale === 'ru' ? 'Собрать портрет и продолжить' : 'Build portrait & continue'}</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
