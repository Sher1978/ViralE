import type { OverlayLayoutMode, OverlaySceneType } from '@/lib/types/viraliTimeline';

export type EntranceStyle =
  | 'slide_left'
  | 'slide_right'
  | 'drop_top'
  | 'pop_scale'
  | 'rise_bottom'
  | 'clip_reveal';

export type CardVariant =
  | 'glass_spotlight'
  | 'editorial_ribbon'
  | 'bold_poster'
  | 'tilted_sticker'
  | 'hud_frame'
  | 'floating_typography'
  | 'lower_third_strip'
  | 'editorial_underline';

export interface ScenePlacement {
  wrapperStyle: string;
  entrance: EntranceStyle;
  slotName: string;
  cardVariant: CardVariant;
  tiltDeg: number;
}

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Safe-zone slots (1080x1920) — clear of speaker face center, bottom subtitles (y >= 1420), and right UI chrome
const FLOATING_SLOTS: Array<{ name: string; style: string; entrance: EntranceStyle }> = [
  {
    name: 'top_crown',
    style: 'top: 120px; left: 60px; right: 60px;',
    entrance: 'drop_top',
  },
  {
    name: 'lower_third_safe',
    style: 'top: 1120px; left: 56px; right: 110px;',
    entrance: 'rise_bottom',
  },
  {
    name: 'top_left_editorial',
    style: 'top: 150px; left: 56px; width: 820px;',
    entrance: 'slide_left',
  },
  {
    name: 'upper_mid_band',
    style: 'top: 290px; left: 60px; right: 60px;',
    entrance: 'clip_reveal',
  },
  {
    name: 'lower_mid_band',
    style: 'top: 1020px; left: 56px; right: 56px;',
    entrance: 'rise_bottom',
  },
  {
    name: 'top_right_offset',
    style: 'top: 185px; right: 90px; width: 790px;',
    entrance: 'slide_right',
  },
];

// Favor clean, airy modern Reels styles (floating typography & editorial accents) alongside cards
const TEXT_VARIANTS: CardVariant[] = [
  'floating_typography',
  'editorial_underline',
  'lower_third_strip',
  'glass_spotlight',
  'bold_poster',
  'editorial_ribbon',
];

const DATA_VARIANTS: CardVariant[] = [
  'glass_spotlight',
  'editorial_ribbon',
  'hud_frame',
  'tilted_sticker',
];

export function pickScenePlacement(
  layoutMode: OverlayLayoutMode,
  sceneType: OverlaySceneType,
  visualSeed: number,
  sceneIndex: number
): ScenePlacement {
  const seed = Math.abs(Math.round(visualSeed || 0));
  const isTextCentric = sceneType === 'kinetic_quote' || sceneType === 'icon_badge';

  if (layoutMode === 'full_slide') {
    return {
      wrapperStyle:
        'inset: 0; display: flex; align-items: center; justify-content: center; padding: 140px 68px 360px 68px;',
      entrance: sceneIndex % 2 === 0 ? 'pop_scale' : 'clip_reveal',
      slotName: 'full_slide',
      cardVariant:
        sceneType === 'kinetic_quote'
          ? sceneIndex % 2 === 0
            ? 'editorial_underline'
            : 'bold_poster'
          : 'glass_spotlight',
      tiltDeg: 0,
    };
  }

  if (layoutMode === 'split_screen') {
    const topHalf = sceneIndex % 2 === 0;
    return {
      wrapperStyle: topHalf
        ? 'top: 110px; left: 56px; right: 56px; max-height: 740px;'
        : 'top: 110px; left: 56px; right: 56px; max-height: 780px;',
      entrance: topHalf ? 'drop_top' : 'clip_reveal',
      slotName: topHalf ? 'split_upper' : 'split_upper_alt',
      cardVariant: isTextCentric ? 'editorial_underline' : 'editorial_ribbon',
      tiltDeg: 0,
    };
  }

  if (layoutMode === 'pip_side_card') {
    const alignTop = sceneIndex % 2 === 0;
    return {
      wrapperStyle: alignTop
        ? 'top: 180px; left: 56px; right: 56px;'
        : 'top: 230px; left: 56px; right: 100px;',
      entrance: alignTop ? 'drop_top' : 'slide_left',
      slotName: alignTop ? 'pip_header' : 'pip_card_left',
      cardVariant: isTextCentric ? 'lower_third_strip' : 'glass_spotlight',
      tiltDeg: 0,
    };
  }

  // floating_hud: cycle cleanly across safe zones avoiding the center face area
  const pool = isTextCentric ? TEXT_VARIANTS : DATA_VARIANTS;
  const variant = pool[(sceneIndex + seed) % pool.length];

  // Anchor lower_third_strip always in the lower safe band
  if (variant === 'lower_third_strip') {
    return {
      wrapperStyle: 'top: 1160px; left: 56px; right: 120px;',
      entrance: 'slide_left',
      slotName: 'lower_third_safe',
      cardVariant: variant,
      tiltDeg: 0,
    };
  }

  // Anchor floating_typography cleanly above head or in upper band
  if (variant === 'floating_typography' || variant === 'editorial_underline') {
    const upper = sceneIndex % 2 === 0;
    return {
      wrapperStyle: upper
        ? 'top: 155px; left: 60px; right: 60px;'
        : 'top: 1060px; left: 60px; right: 90px;',
      entrance: upper ? 'clip_reveal' : 'rise_bottom',
      slotName: upper ? 'typo_top' : 'typo_lower',
      cardVariant: variant,
      tiltDeg: 0,
    };
  }

  const slotIdx = (sceneIndex * 2 + (seed % FLOATING_SLOTS.length)) % FLOATING_SLOTS.length;
  const slot = FLOATING_SLOTS[slotIdx];
  const rawTilt = ((seed + sceneIndex * 7) % 5) - 2; // subtle -2..+2
  const tiltDeg = variant === 'tilted_sticker' ? rawTilt * 0.9 : 0;

  return {
    wrapperStyle: slot.style,
    entrance: slot.entrance,
    slotName: slot.name,
    cardVariant: variant,
    tiltDeg,
  };
}

export function getLayoutWrapperStyle(layoutMode: OverlayLayoutMode): string {
  return pickScenePlacement(layoutMode, 'kinetic_quote', 11, 0).wrapperStyle;
}

export function getCardRadiusPx(geometry: string): number {
  switch (geometry) {
    case 'sharp_brutalist':
      return 10;
    case 'pill_soft':
      return 44;
    case 'minimal_borderless':
      return 16;
    case 'hud_tech':
      return 16;
    case 'rounded_modern':
    default:
      return 28;
  }
}
