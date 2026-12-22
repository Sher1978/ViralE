import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  LearnedRule,
  PacingMetrics,
  SkillBrandAsset,
  SkillDesignTokens,
  UserMontageSkill,
} from '@/lib/types/montageSkill';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';
import { SYSTEM_SKILL_PRESETS, findSystemPreset } from './systemPresets';

export function buildDemoTimelineForSkill(skill: UserMontageSkill): ViraliTimeline {
  const words = [
    { word: 'Так', startSec: 0.1, endSec: 0.45, accent: false },
    { word: 'будет', startSec: 0.45, endSec: 0.85, accent: false },
    { word: 'выглядеть', startSec: 0.85, endSec: 1.45, accent: true },
    { word: 'ваш', startSec: 1.45, endSec: 1.85, accent: false },
    { word: 'монтаж', startSec: 1.85, endSec: 2.5, accent: true },
    { word: 'с', startSec: 2.5, endSec: 2.7, accent: false },
    { word: 'ростом', startSec: 2.7, endSec: 3.3, accent: true },
    { word: 'удержания', startSec: 3.3, endSec: 4.1, accent: true },
    { word: '+320%', startSec: 4.1, endSec: 4.9, accent: true },
  ];

  return {
    version: '1.0',
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 7.5,
    inputMode: 'ai_voice',
    skillId: skill.id,
    watermark: false,
    includeSubtitles: true,
    designTokens: skill.design_tokens,
    words,
    audio: {
      masterAudioUrl: '',
      musicVolume: 0.25,
      duckingLevel: 0.3,
      sfxEvents: [
        { id: 'demo_sfx_1', timeSec: 0.1, type: 'whoosh', volume: 0.6 },
        { id: 'demo_sfx_2', timeSec: 2.5, type: 'pop', volume: 0.65 },
        { id: 'demo_sfx_3', timeSec: 5.0, type: 'click', volume: 0.6 },
      ],
    },
    cameraTrack: [
      { id: 'demo_cam_1', startSec: 0, durationSec: 7.5, action: 'micro_zoom', targetScale: 1.05 },
    ],
    bRollTrack: [],
    overlayScenes: [
      {
        id: 'demo_quote_1',
        startSec: 0.15,
        endSec: 2.45,
        type: 'kinetic_quote',
        layoutMode: 'floating_hud',
        visualSeed: 14,
        props: {
          title: 'ВАШ СТИЛЬ',
          quoteText: skill.name || 'Ваш фирменный стиль',
          author: skill.design_tokens?.styleName || 'Virali Studio',
          highlightKeywords: ['стиль', 'фирменный'],
        },
      },
      {
        id: 'demo_chart_1',
        startSec: 2.55,
        endSec: 4.95,
        type: 'chart',
        layoutMode: 'split_screen',
        chartVariant: 'radial_gauge',
        visualSeed: 52,
        props: {
          title: 'УДЕРЖАНИЕ',
          values: [84],
          labels: ['до конца'],
          statLabel: `Ритм ~${skill.pacing_metrics?.avgCutIntervalSec || 3.5}с`,
        },
      },
      {
        id: 'demo_cmp_1',
        startSec: 5.05,
        endSec: 7.4,
        type: 'comparison_card',
        layoutMode: 'floating_hud',
        visualSeed: 83,
        props: {
          title: 'ДО / ПОСЛЕ',
          beforeTitle: 'Вручную',
          beforeValue: '4 часа',
          afterTitle: 'Авто',
          afterValue: '5 минут',
        },
      },
    ],
  };
}

export async function getSkillWithAssets(
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  skillId?: string | null
): Promise<{ skill: UserMontageSkill; brandAssets: SkillBrandAsset[] }> {
  if (!skillId || skillId.startsWith('preset_')) {
    return { skill: findSystemPreset(skillId), brandAssets: [] };
  }

  const { data: skill, error } = await supabase
    .from('user_montage_skills')
    .select('*')
    .eq('id', skillId)
    .or(`user_id.eq.${userId},is_public.eq.true`)
    .single();

  if (error || !skill) {
    return { skill: SYSTEM_SKILL_PRESETS[0], brandAssets: [] };
  }

  const { data: assets } = await supabase
    .from('media_assets')
    .select('id, public_url, asset_type, tags, description')
    .eq('skill_id', skill.id);

  return {
    skill: skill as UserMontageSkill,
    brandAssets: (assets || []) as SkillBrandAsset[],
  };
}

export function compactLearnedRules(rules: LearnedRule[], maxRules = 30): LearnedRule[] {
  if (!Array.isArray(rules)) return [];
  // Deduplicate by normalized rule text keeping newest
  const seen = new Set<string>();
  const reversed = [...rules].reverse();
  const deduped: LearnedRule[] = [];
  for (const item of reversed) {
    const key = String(item.rule || '').toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped.reverse().slice(-maxRules);
}

export function sanitizePacingMetrics(raw: any): PacingMetrics {
  const avgCut = Number(raw?.avgCutIntervalSec);
  const ratio = Number(raw?.speakerOnCameraRatio);
  const zooms = Number(raw?.zoomFrequencyPerMin);
  const minPause = Number(raw?.minPauseToCutSec);
  const anticipation = Number(raw?.anticipationMs);

  return {
    avgCutIntervalSec: Number.isFinite(avgCut) && avgCut >= 1.2 && avgCut <= 12 ? avgCut : 3.5,
    speakerOnCameraRatio: Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 ? ratio : 0.6,
    zoomFrequencyPerMin: Number.isFinite(zooms) && zooms >= 0 && zooms <= 40 ? zooms : 8,
    sfxDensity: ['none', 'low', 'medium', 'high'].includes(raw?.sfxDensity) ? raw.sfxDensity : 'medium',
    minPauseToCutSec: Number.isFinite(minPause) && minPause >= 0.2 && minPause <= 2 ? minPause : 0.45,
    anticipationMs: Number.isFinite(anticipation) && anticipation >= 0 && anticipation <= 400 ? anticipation : 150,
  };
}

export function sanitizeDesignTokens(raw: any): SkillDesignTokens {
  const base = SYSTEM_SKILL_PRESETS[0].design_tokens;
  return {
    themeMode: ['dark', 'light', 'glass_translucent', 'neon_high_contrast'].includes(raw?.themeMode)
      ? raw.themeMode
      : base.themeMode,
    palette: {
      backgroundPrimary: raw?.palette?.backgroundPrimary || base.palette.backgroundPrimary,
      backgroundSecondary: raw?.palette?.backgroundSecondary || base.palette.backgroundSecondary,
      cardSurface: raw?.palette?.cardSurface || base.palette.cardSurface,
      cardBorder: raw?.palette?.cardBorder || base.palette.cardBorder,
      accentPrimary: raw?.palette?.accentPrimary || base.palette.accentPrimary,
      accentSecondary: raw?.palette?.accentSecondary || base.palette.accentSecondary,
      textPrimary: raw?.palette?.textPrimary || base.palette.textPrimary,
      textMuted: raw?.palette?.textMuted || base.palette.textMuted,
    },
    googleFonts: {
      heading: raw?.googleFonts?.heading || base.googleFonts.heading,
      body: raw?.googleFonts?.body || base.googleFonts.body,
      captions: raw?.googleFonts?.captions || base.googleFonts.captions,
    },
    captionStyle: {
      positionY: Number(raw?.captionStyle?.positionY) || base.captionStyle.positionY,
      fontSize: Number(raw?.captionStyle?.fontSize) || base.captionStyle.fontSize,
      activeWordColor: raw?.captionStyle?.activeWordColor || raw?.palette?.accentPrimary || base.captionStyle.activeWordColor,
      inactiveWordColor: raw?.captionStyle?.inactiveWordColor || base.captionStyle.inactiveWordColor,
      boxBg: raw?.captionStyle?.boxBg || base.captionStyle.boxBg,
      animation: ['pop', 'karaoke', 'typewriter', 'glow'].includes(raw?.captionStyle?.animation)
        ? raw.captionStyle.animation
        : base.captionStyle.animation,
      uppercase: typeof raw?.captionStyle?.uppercase === 'boolean' ? raw.captionStyle.uppercase : base.captionStyle.uppercase,
    },
    cardGeometry: ['rounded_modern', 'sharp_brutalist', 'pill_soft', 'minimal_borderless', 'hud_tech'].includes(raw?.cardGeometry)
      ? raw.cardGeometry
      : base.cardGeometry,
    backgroundPattern: [
      'aurora_ring',
      'tech_grid',
      'minimal_dots',
      'clean_gradient',
      'diagonal_mesh',
      'mesh_gradient',
      'film_grain',
      'paper_texture',
      'concentric_waves',
      'spotlight_studio',
    ].includes(raw?.backgroundPattern)
      ? raw.backgroundPattern
      : base.backgroundPattern,
    gsapEase: ['back.out(1.7)', 'power3.out', 'elastic.out(1, 0.5)'].includes(raw?.gsapEase)
      ? raw.gsapEase
      : base.gsapEase,
    sfxProfile: ['minimal', 'punchy', 'cinematic', 'none'].includes(raw?.sfxProfile)
      ? raw.sfxProfile
      : base.sfxProfile,
    styleName: raw?.styleName || 'Custom Style',
  };
}
