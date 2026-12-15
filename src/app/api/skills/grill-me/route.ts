import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { checkPlanEntitlement } from '@/lib/pricing';
import {
  buildDemoTimelineForSkill,
  sanitizeDesignTokens,
  sanitizePacingMetrics,
} from '@/lib/skills/skillService';
import { SYSTEM_SKILL_PRESETS } from '@/lib/skills/systemPresets';
import type { PacingMetrics, SkillDesignTokens, UserMontageSkill } from '@/lib/types/montageSkill';

export interface GrillMeQuestion {
  id: string;
  question: string;
  options: Array<{ id: string; label: string; recommended?: boolean }>;
  allowCustom?: boolean;
}

const ROUND_1_QUESTIONS: GrillMeQuestion[] = [
  {
    id: 'niche_format',
    question: 'Какой основной формат ваших роликов?',
    allowCustom: true,
    options: [
      { id: 'expert_talk', label: 'Экспертный разбор / Бизнес', recommended: true },
      { id: 'viral_hooks', label: 'Динамичный маркетинг (Hormozi)' },
      { id: 'faceless_story', label: 'Без лица: голос + B-Roll и графика' },
      { id: 'luxury_editorial', label: 'Премиум / Эстетика / Недвижимость' },
    ],
  },
  {
    id: 'visual_vibe',
    question: 'Какая визуальная подача ближе вашему бренду?',
    allowCustom: true,
    options: [
      { id: 'glass_modern', label: 'Apple-минимализм и матовое стекло', recommended: true },
      { id: 'bold_contrast', label: 'Жёсткий контраст и крупные цифры' },
      { id: 'cyber_tech', label: 'IT / Неоновый HUD / Технологии' },
      { id: 'warm_editorial', label: 'Тёплая журнальная палитра' },
    ],
  },
  {
    id: 'captions_style',
    question: 'Как оформляем субтитры на экране?',
    allowCustom: false,
    options: [
      { id: 'karaoke_clean', label: 'Караоке по 2-3 слова с подсветкой акцента', recommended: true },
      { id: 'hormozi_pop', label: 'Крупный CAPS с жёлтым/ярким поп-эффектом' },
      { id: 'minimal_glow', label: 'Спокойные нижние титры без подложки' },
      { id: 'off', label: 'Без субтитров (только инфографика)' },
    ],
  },
  {
    id: 'palette_choice',
    question: 'Главный акцентный цвет бренда:',
    allowCustom: true,
    options: [
      { id: 'sky_cyan', label: 'Неоновый голубой (#38BDF8)', recommended: true },
      { id: 'punch_yellow', label: 'Энергичный жёлтый (#FACC15)' },
      { id: 'emerald', label: 'Изумрудный финтех (#10B981)' },
      { id: 'luxury_gold', label: 'Шампанское золото (#D4AF37)' },
    ],
  },
];

const ROUND_2_QUESTIONS: GrillMeQuestion[] = [
  {
    id: 'pacing_speed',
    question: 'Какой темп склеек и смены кадров предпочитаете?',
    allowCustom: false,
    options: [
      { id: 'fast_25', label: 'Высокое удержание: акцент каждые 2.5 сек', recommended: true },
      { id: 'balanced_4', label: 'Сбалансированный: каждые 4 сек' },
      { id: 'calm_6', label: 'Спокойный экспертный: каждые 5–6 сек' },
    ],
  },
  {
    id: 'motion_curve',
    question: 'Характер анимации карточек и графиков:',
    allowCustom: false,
    options: [
      { id: 'snappy', label: 'Упругая пружина (Snappy Spring)', recommended: true },
      { id: 'smooth', label: 'Плавное кинематографичное выплывание' },
      { id: 'elastic', label: 'Энергичный отскок (Kinetic Bounce)' },
    ],
  },
  {
    id: 'sfx_density',
    question: 'Звуковые акценты (Whoosh, Pop, Click) на переходах:',
    allowCustom: false,
    options: [
      { id: 'medium', label: 'Умеренно: только на ключевых карточках', recommended: true },
      { id: 'high', label: 'Плотно: на каждом зуме и появлении' },
      { id: 'low', label: 'Едва заметно (чистый голос)' },
    ],
  },
  {
    id: 'taboo_rules',
    question: 'Чего точно НЕ должно быть в вашем монтаже?',
    allowCustom: true,
    options: [
      { id: 'no_memes', label: 'Без мемных гифок и лишнего шума', recommended: true },
      { id: 'no_circle_pip', label: 'Не сжимать спикера в кружок' },
      { id: 'no_glitch', label: 'Без глитч-эффектов и мигания' },
      { id: 'all_allowed', label: 'Ограничений нет — максимум динамики' },
    ],
  },
];

function compileGrillMeAnswers(answers: Record<string, string>, customName?: string) {
  const base = JSON.parse(JSON.stringify(SYSTEM_SKILL_PRESETS[0])) as UserMontageSkill;

  const paletteMap: Record<string, { accent: string; secondary: string; bg: string }> = {
    sky_cyan: { accent: '#38BDF8', secondary: '#818CF8', bg: '#0F172A' },
    punch_yellow: { accent: '#FACC15', secondary: '#22D3EE', bg: '#09090B' },
    emerald: { accent: '#10B981', secondary: '#06B6D4', bg: '#050B14' },
    luxury_gold: { accent: '#D4AF37', secondary: '#E2E8F0', bg: '#0A110D' },
  };

  const pChoice = paletteMap[answers.palette_choice] || paletteMap.sky_cyan;
  const customHex = /^#[0-9a-f]{6}$/i.test(answers.palette_choice || '') ? answers.palette_choice : null;

  const pacing: PacingMetrics = {
    avgCutIntervalSec: answers.pacing_speed === 'fast_25' ? 2.5 : answers.pacing_speed === 'calm_6' ? 5.5 : 3.8,
    speakerOnCameraRatio: answers.niche_format === 'faceless_story' ? 0.0 : 0.65,
    zoomFrequencyPerMin: answers.pacing_speed === 'fast_25' ? 14 : answers.pacing_speed === 'calm_6' ? 5 : 9,
    sfxDensity: (['low', 'medium', 'high'].includes(answers.sfx_density) ? answers.sfx_density : 'medium') as any,
    minPauseToCutSec: answers.pacing_speed === 'fast_25' ? 0.35 : 0.45,
    anticipationMs: 150,
  };

  const designTokens: SkillDesignTokens = sanitizeDesignTokens({
    ...base.design_tokens,
    themeMode: answers.visual_vibe === 'cyber_tech' ? 'neon_high_contrast' : answers.visual_vibe === 'bold_contrast' ? 'dark' : 'glass_translucent',
    palette: {
      ...base.design_tokens.palette,
      backgroundPrimary: pChoice.bg,
      accentPrimary: customHex || pChoice.accent,
      accentSecondary: pChoice.secondary,
      cardBorder: `${customHex || pChoice.accent}55`,
    },
    googleFonts: {
      heading: answers.visual_vibe === 'bold_contrast' ? 'Bebas Neue' : answers.visual_vibe === 'cyber_tech' ? 'JetBrains Mono' : 'Space Grotesk',
      body: 'Inter',
      captions: answers.captions_style === 'hormozi_pop' ? 'Montserrat' : 'Space Grotesk',
    },
    captionStyle: {
      ...base.design_tokens.captionStyle,
      activeWordColor: customHex || pChoice.accent,
      fontSize: answers.captions_style === 'hormozi_pop' ? 62 : 52,
      animation: answers.captions_style === 'hormozi_pop' ? 'pop' : answers.captions_style === 'minimal_glow' ? 'glow' : 'karaoke',
      uppercase: answers.captions_style === 'hormozi_pop',
    },
    cardGeometry: answers.visual_vibe === 'bold_contrast' ? 'sharp_brutalist' : answers.visual_vibe === 'cyber_tech' ? 'hud_tech' : 'rounded_modern',
    backgroundPattern: answers.visual_vibe === 'cyber_tech' ? 'tech_grid' : 'aurora_ring',
    gsapEase: answers.motion_curve === 'smooth' ? 'power3.out' : answers.motion_curve === 'elastic' ? 'elastic.out(1, 0.5)' : 'back.out(1.7)',
    sfxProfile: answers.sfx_density === 'high' ? 'punchy' : answers.sfx_density === 'low' ? 'minimal' : 'cinematic',
    styleName: customName || 'Brand Design System',
  });

  const tabooText =
    answers.taboo_rules === 'no_memes'
      ? 'Строго запрещены мемные гифки; только чистая графика и релевантный B-Roll.'
      : answers.taboo_rules === 'no_circle_pip'
        ? 'Запрещено сжимать спикера в кружок (используй floating_hud или split_screen).'
        : answers.taboo_rules === 'no_glitch'
          ? 'Запрещены глитч-эффекты и мигающие переходы.'
          : answers.taboo_rules || 'Соблюдать чистоту кадра и Safe Zones.';

  const talkingHeadModes =
    answers.taboo_rules === 'no_circle_pip'
      ? (['full_screen', 'split_top_bottom', 'floating_hud'] as const)
      : (['full_screen', 'pip_circle_left', 'split_top_bottom', 'floating_hud'] as const);

  const skillMarkdown = `## Brand Design System: ${customName || 'Персональный стиль'}
- Формат: ${answers.niche_format || 'expert_talk'}
- Визуальный код: ${answers.visual_vibe || 'glass_modern'}, акцент ${designTokens.palette.accentPrimary}
- Целевой темп: смена плана каждые ${pacing.avgCutIntervalSec}с, упреждение -${pacing.anticipationMs}ms
- Оформление субтитров: ${answers.captions_style || 'karaoke_clean'}
- Ограничения (Табу): ${tabooText}`;

  return {
    name: customName || `Мой стиль (${designTokens.googleFonts.heading})`,
    description: `Создано через Brand Grill Me · ритм ${pacing.avgCutIntervalSec}с`,
    pacing_metrics: sanitizePacingMetrics(pacing),
    design_tokens: designTokens,
    layout_grammar: {
      talkingHeadModes: [...talkingHeadModes],
      facelessStrategy: answers.niche_format === 'faceless_story' ? 'hybrid' : 'motion_typography',
      allowReactionGifs: answers.taboo_rules !== 'no_memes',
    },
    skill_markdown: skillMarkdown,
    scene_recipes: base.scene_recipes,
  };
}

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();
    const step = body?.step || 'round_1';

    if (step === 'round_1') {
      return NextResponse.json({
        success: true,
        step: 'round_1',
        totalRounds: 2,
        questions: ROUND_1_QUESTIONS,
      });
    }

    if (step === 'round_2') {
      return NextResponse.json({
        success: true,
        step: 'round_2',
        totalRounds: 2,
        questions: ROUND_2_QUESTIONS,
      });
    }

    if (step === 'finalize') {
      const answers = body?.answers || {};
      const customName = String(body?.name || '').trim();

      const [{ data: profile }, { count }] = await Promise.all([
        supabase.from('profiles').select('tier').eq('id', user.id).single(),
        supabase
          .from('user_montage_skills')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id),
      ]);

      const entitlement = checkPlanEntitlement(profile, 'create_skill', {
        currentSkillsCount: count ?? 0,
      });
      if (!entitlement.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: entitlement.reason,
            requiredPlan: entitlement.requiredPlan,
            code: 'PLAN_ENTITLEMENT_REQUIRED',
          },
          { status: 403 }
        );
      }

      const compiled = compileGrillMeAnswers(answers, customName);
      const { data: created, error } = await supabase
        .from('user_montage_skills')
        .insert({
          user_id: user.id,
          ...compiled,
          source_refs: [],
          learned_rules: [],
        })
        .select('*')
        .single();

      if (error || !created) {
        throw error || new Error('Failed to save Grill Me skill');
      }

      return NextResponse.json({
        success: true,
        skill: created,
        demoTimeline: buildDemoTimelineForSkill(created as UserMontageSkill),
      });
    }

    return NextResponse.json({ success: false, error: 'Invalid Grill Me step' }, { status: 400 });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
