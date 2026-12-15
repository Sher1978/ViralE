import type { UserMontageSkill } from '@/lib/types/montageSkill';

export const SYSTEM_SKILL_PRESETS: UserMontageSkill[] = [
  {
    id: 'preset_apple_clean',
    user_id: 'system',
    name: 'Apple Keynote Minimal',
    description: 'Чистая светлая или тёмно-графитовая типографика, плавные пружинные карточки, акценты на цифрах.',
    source_refs: [],
    skill_markdown: `## Правила монтажа: Apple Keynote Minimal
1. Первые 2 секунды — плавный punch-zoom (1.0 -> 1.08) и лаконичный хук-заголовок сверху.
2. Каждые 4.5 секунды — смена плана (micro-zoom или карточка инфографики).
3. Все списки и графики выводятся с антисипацией -150ms до произнесения ключевого слова.
4. Табу: кислотные цвета, мигающий глитч, агрессивные красные рамки.`,
    pacing_metrics: {
      avgCutIntervalSec: 4.5,
      speakerOnCameraRatio: 0.65,
      zoomFrequencyPerMin: 8,
      sfxDensity: 'low',
      minPauseToCutSec: 0.45,
      anticipationMs: 150,
    },
    design_tokens: {
      themeMode: 'glass_translucent',
      palette: {
        backgroundPrimary: '#0F172A',
        backgroundSecondary: '#020617',
        cardSurface: 'rgba(15, 23, 42, 0.88)',
        cardBorder: 'rgba(56, 189, 248, 0.35)',
        accentPrimary: '#38BDF8',
        accentSecondary: '#818CF8',
        textPrimary: '#F8FAFC',
        textMuted: '#94A3B8',
      },
      googleFonts: {
        heading: 'Space Grotesk',
        body: 'Inter',
        captions: 'Space Grotesk',
      },
      captionStyle: {
        positionY: 80,
        fontSize: 54,
        activeWordColor: '#38BDF8',
        inactiveWordColor: '#FFFFFF',
        boxBg: 'rgba(2, 6, 23, 0.78)',
        animation: 'karaoke',
        uppercase: false,
      },
      cardGeometry: 'rounded_modern',
      backgroundPattern: 'aurora_ring',
      gsapEase: 'power3.out',
      sfxProfile: 'minimal',
      styleName: 'Apple Keynote Minimal',
    },
    scene_recipes: [
      {
        id: 'recipe_apple_stat',
        intentCategory: 'statistic_callout',
        triggerKeywords: ['%', 'раз', 'рост', 'миллион', 'тысяч', 'x'],
        elementType: 'stat_callout',
        layoutMode: 'floating_hud',
        cameraAction: 'micro_zoom',
        sfx: 'pop',
        exampleDescription: 'Крупная стеклянная карточка с метрикой и плавным появлением.',
      },
      {
        id: 'recipe_apple_list',
        intentCategory: 'list_step',
        triggerKeywords: ['шаг', 'правило', 'три', 'причины', 'во-первых'],
        elementType: 'list',
        layoutMode: 'split_screen',
        cameraAction: 'split_top_bottom',
        sfx: 'whoosh',
        exampleDescription: 'Split-screen со списком из 3 пунктов.',
      },
    ],
    layout_grammar: {
      talkingHeadModes: ['full_screen', 'pip_circle_left', 'split_top_bottom', 'floating_hud'],
      facelessStrategy: 'motion_typography',
      allowReactionGifs: false,
    },
    learned_rules: [],
    brand_asset_ids: [],
    is_default: true,
    is_public: true,
    usage_count: 0,
    is_system_preset: true,
  },
  {
    id: 'preset_hormozi_viral',
    user_id: 'system',
    name: 'Hormozi High Retention',
    description: 'Максимально плотный ритм каждые 2.5с, жёлто-белые поп-субтитры, быстрые зумы и B-Roll.',
    source_refs: [],
    skill_markdown: `## Правила монтажа: Hormozi High Retention
1. Хук 0-3 сек: мгновенный punch-zoom (1.12x), крупная цитата и звук whoosh.
2. Каждые 2.5 секунды — смена визуального акцента (зум, B-roll или stat_callout).
3. Каждое число или сравнение "было/стало" обязательно выносить карточкой.
4. Субтитры крупные, в верхнем регистре, с подсветкой активного слова жёлтым #FACC15.`,
    pacing_metrics: {
      avgCutIntervalSec: 2.5,
      speakerOnCameraRatio: 0.5,
      zoomFrequencyPerMin: 16,
      sfxDensity: 'high',
      minPauseToCutSec: 0.35,
      anticipationMs: 150,
    },
    design_tokens: {
      themeMode: 'dark',
      palette: {
        backgroundPrimary: '#09090B',
        backgroundSecondary: '#18181B',
        cardSurface: 'rgba(24, 24, 27, 0.96)',
        cardBorder: 'rgba(250, 204, 21, 0.65)',
        accentPrimary: '#FACC15',
        accentSecondary: '#22D3EE',
        textPrimary: '#FFFFFF',
        textMuted: '#A1A1AA',
      },
      googleFonts: {
        heading: 'Bebas Neue',
        body: 'Inter',
        captions: 'Montserrat',
      },
      captionStyle: {
        positionY: 79,
        fontSize: 64,
        activeWordColor: '#FACC15',
        inactiveWordColor: '#FFFFFF',
        boxBg: 'rgba(0, 0, 0, 0.85)',
        animation: 'pop',
        uppercase: true,
      },
      cardGeometry: 'sharp_brutalist',
      backgroundPattern: 'diagonal_mesh',
      gsapEase: 'back.out(1.7)',
      sfxProfile: 'punchy',
      styleName: 'Hormozi High Retention',
    },
    scene_recipes: [
      {
        id: 'recipe_hormozi_compare',
        intentCategory: 'contrarian_myth',
        triggerKeywords: ['ошибка', 'вместо', 'было', 'стало', 'миф'],
        elementType: 'comparison_card',
        layoutMode: 'split_screen',
        cameraAction: 'split_top_bottom',
        sfx: 'whoosh',
        exampleDescription: 'Контрастное сравнение Было / Стало.',
      },
    ],
    layout_grammar: {
      talkingHeadModes: ['full_screen', 'split_top_bottom', 'pip_circle_left'],
      facelessStrategy: 'hybrid',
      allowReactionGifs: true,
    },
    learned_rules: [],
    brand_asset_ids: [],
    is_default: false,
    is_public: true,
    usage_count: 0,
    is_system_preset: true,
  },
  {
    id: 'preset_editorial_luxury',
    user_id: 'system',
    name: 'Editorial Luxury',
    description: 'Премиальный изумрудно-золотой стиль, спокойный кинематографичный ритм и мягкие переходы.',
    source_refs: [],
    skill_markdown: `## Правила монтажа: Editorial Luxury
1. Плавное дыхание камеры (micro-zoom 1.0 -> 1.03), никаких резких дёрганий.
2. Склейки каждые 4.5–5.5 секунд, переходы через мягкий fade.
3. Тонкие золотые рамки (#D4AF37), спокойные субтитры с тёплой подсветкой.`,
    pacing_metrics: {
      avgCutIntervalSec: 5.0,
      speakerOnCameraRatio: 0.7,
      zoomFrequencyPerMin: 6,
      sfxDensity: 'low',
      minPauseToCutSec: 0.55,
      anticipationMs: 150,
    },
    design_tokens: {
      themeMode: 'dark',
      palette: {
        backgroundPrimary: '#0A110D',
        backgroundSecondary: '#050806',
        cardSurface: 'rgba(10, 17, 13, 0.94)',
        cardBorder: 'rgba(212, 175, 55, 0.45)',
        accentPrimary: '#D4AF37',
        accentSecondary: '#E2E8F0',
        textPrimary: '#F8FAFC',
        textMuted: '#94A3B8',
      },
      googleFonts: {
        heading: 'Space Grotesk',
        body: 'Inter',
        captions: 'Inter',
      },
      captionStyle: {
        positionY: 82,
        fontSize: 50,
        activeWordColor: '#D4AF37',
        inactiveWordColor: '#F8FAFC',
        boxBg: 'rgba(10, 17, 13, 0.85)',
        animation: 'glow',
        uppercase: false,
      },
      cardGeometry: 'rounded_modern',
      backgroundPattern: 'clean_gradient',
      gsapEase: 'power3.out',
      sfxProfile: 'cinematic',
      styleName: 'Editorial Luxury',
    },
    scene_recipes: [],
    layout_grammar: {
      talkingHeadModes: ['full_screen', 'floating_hud', 'pip_circle_left'],
      facelessStrategy: 'stock_broll',
      allowReactionGifs: false,
    },
    learned_rules: [],
    brand_asset_ids: [],
    is_default: false,
    is_public: true,
    usage_count: 0,
    is_system_preset: true,
  },
];

export function findSystemPreset(id?: string | null): UserMontageSkill {
  if (!id) return SYSTEM_SKILL_PRESETS[0];
  return SYSTEM_SKILL_PRESETS.find((s) => s.id === id) || SYSTEM_SKILL_PRESETS[0];
}
