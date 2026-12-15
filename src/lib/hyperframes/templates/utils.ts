import type { OverlayLayoutMode } from '@/lib/types/viraliTimeline';

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getLayoutWrapperStyle(layoutMode: OverlayLayoutMode): string {
  switch (layoutMode) {
    case 'split_screen':
      return 'top: 96px; left: 64px; right: 64px; height: 740px;';
    case 'pip_side_card':
      return 'top: 240px; right: 56px; width: 540px;';
    case 'full_slide':
      return 'inset: 0; display: flex; align-items: center; justify-content: center; padding: 120px 64px 360px 64px;';
    case 'floating_hud':
    default:
      return 'top: 120px; left: 64px; right: 64px;';
  }
}

export function getCardRadiusPx(geometry: string): number {
  switch (geometry) {
    case 'sharp_brutalist':
      return 10;
    case 'pill_soft':
      return 44;
    case 'minimal_borderless':
      return 0;
    case 'hud_tech':
      return 16;
    case 'rounded_modern':
    default:
      return 28;
  }
}
