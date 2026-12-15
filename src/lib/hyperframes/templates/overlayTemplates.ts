import type { SkillDesignTokens } from '@/lib/types/montageSkill';
import type { MotionOverlayScene } from '@/lib/types/viraliTimeline';
import { escapeHtml, getCardRadiusPx, getLayoutWrapperStyle } from './utils';

export function renderOverlaySceneHtml(scene: MotionOverlayScene, tokens: SkillDesignTokens): string {
  const duration = Math.max(0.5, scene.endSec - scene.startSec).toFixed(3);
  const start = Math.max(0, scene.startSec).toFixed(3);
  const jitterDeg = ((scene.visualSeed || 42) % 9) - 4; // -4..+4 deg anti-template tilt
  const radius = getCardRadiusPx(tokens.cardGeometry);
  const wrapperPos = getLayoutWrapperStyle(scene.layoutMode);
  const isFullSlide = scene.layoutMode === 'full_slide';
  const isBorderless = tokens.cardGeometry === 'minimal_borderless';

  const baseCardStyle = `
    background: ${isBorderless ? 'transparent' : tokens.palette.cardSurface};
    border: ${isBorderless ? 'none' : `2px solid ${tokens.palette.cardBorder}`};
    border-radius: ${radius}px;
    backdrop-filter: blur(22px);
    -webkit-backdrop-filter: blur(22px);
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55);
    transform: rotate(${(jitterDeg * 0.35).toFixed(2)}deg);
    padding: 44px;
    width: 100%;
    box-sizing: border-box;
  `;

  let innerHtml = '';
  const p = scene.props || {};

  if (scene.type === 'custom_html' && scene.customHtmlBlock) {
    innerHtml = `
      <div class="virali-custom-scene" data-custom-id="${escapeHtml(scene.id)}">
        <style>${scene.customHtmlBlock.css}</style>
        ${scene.customHtmlBlock.html}
      </div>
    `;
  } else if (scene.type === 'kinetic_quote') {
    const rawText = p.quoteText || p.text || p.title || 'Ключевой инсайт';
    const highlights = new Set((p.highlightKeywords || []).map((k) => k.toLowerCase()));
    const wordsHtml = rawText
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => {
        const clean = w.toLowerCase().replace(/[.,!?;:«»"']/g, '');
        const isHl = highlights.has(clean);
        return `<span class="kq-word" style="${
          isHl
            ? `color: ${tokens.palette.accentPrimary}; text-shadow: 0 0 28px ${tokens.palette.accentPrimary}66;`
            : `color: ${tokens.palette.textPrimary};`
        }">${escapeHtml(w)}</span>`;
      })
      .join(' ');

    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        <div style="font-size: 56px; line-height: 1; color: ${tokens.palette.accentPrimary}; font-weight: 900; margin-bottom: 14px;">“</div>
        <div style="font-family: '${escapeHtml(tokens.googleFonts.heading)}', sans-serif; font-size: 50px; font-weight: 900; line-height: 1.18; letter-spacing: -0.02em;">
          ${wordsHtml}
        </div>
        ${
          p.author
            ? `<div style="margin-top: 24px; font-size: 26px; font-weight: 700; color: ${tokens.palette.accentSecondary};">— ${escapeHtml(p.author)}</div>`
            : ''
        }
      </div>
    `;
  } else if (scene.type === 'stat_callout') {
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}; text-align: center;">
        <div class="stat-val" style="font-family: '${escapeHtml(tokens.googleFonts.heading)}', sans-serif; font-size: 132px; font-weight: 900; line-height: 1; color: ${tokens.palette.accentPrimary}; text-shadow: 0 0 42px ${tokens.palette.accentPrimary}55;">
          ${escapeHtml(p.statValue || '+300%')}
        </div>
        <div style="margin-top: 20px; font-size: 36px; font-weight: 700; color: ${tokens.palette.textPrimary}; line-height: 1.25;">
          ${escapeHtml(p.statLabel || p.title || 'Рост показателя')}
        </div>
      </div>
    `;
  } else if (scene.type === 'list') {
    const items = (p.items || []).slice(0, 4);
    const itemsHtml = items
      .map(
        (item, idx) => `
      <div class="list-row" style="display: flex; align-items: center; gap: 22px; padding: 22px 26px; border-radius: ${Math.max(10, radius - 8)}px; background: rgba(255,255,255,0.06); border: 1px solid ${tokens.palette.cardBorder};">
        <div style="width: 48px; height: 48px; border-radius: 999px; background: ${tokens.palette.accentPrimary}; color: #050810; font-weight: 900; font-size: 26px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">${idx + 1}</div>
        <div style="font-size: 34px; font-weight: 700; color: ${tokens.palette.textPrimary}; line-height: 1.25;">${escapeHtml(item)}</div>
      </div>`
      )
      .join('');

    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        ${
          p.title
            ? `<div style="font-family: '${escapeHtml(tokens.googleFonts.heading)}', sans-serif; font-size: 40px; font-weight: 900; color: ${tokens.palette.accentPrimary}; margin-bottom: 24px; text-transform: uppercase;">${escapeHtml(p.title)}</div>`
            : ''
        }
        <div style="display: flex; flex-direction: column; gap: 16px;">${itemsHtml}</div>
      </div>
    `;
  } else if (scene.type === 'chart') {
    const vals = (p.values && p.values.length > 0 ? p.values : [35, 62, 84, 98]).slice(0, 6);
    const maxVal = Math.max(100, ...vals);
    const labels = p.labels || vals.map((_, i) => `Шаг ${i + 1}`);
    const variant = scene.chartVariant || 'vertical_bars';

    let chartBody = '';
    if (variant === 'horizontal_progress') {
      chartBody = `<div style="display: flex; flex-direction: column; gap: 20px;">
        ${vals
          .map((v, idx) => {
            const pct = Math.min(100, Math.max(8, Math.round((v / maxVal) * 100)));
            return `<div>
              <div style="display: flex; justify-content: space-between; font-size: 28px; font-weight: 700; margin-bottom: 8px; color: ${tokens.palette.textPrimary};">
                <span>${escapeHtml(labels[idx] || '')}</span>
                <span style="color: ${tokens.palette.accentPrimary};">${v}%</span>
              </div>
              <div style="height: 24px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden;">
                <div class="chart-bar-h" data-target="${pct}%" style="width: ${pct}%; height: 100%; border-radius: 999px; background: linear-gradient(90deg, ${tokens.palette.accentPrimary}, ${tokens.palette.accentSecondary});"></div>
              </div>
            </div>`;
          })
          .join('')}
      </div>`;
    } else {
      chartBody = `<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; height: 320px; padding-top: 32px;">
        ${vals
          .map((v, idx) => {
            const hPct = Math.min(100, Math.max(12, Math.round((v / maxVal) * 100)));
            return `<div style="flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; gap: 10px;">
              <div style="font-size: 28px; font-weight: 900; color: ${tokens.palette.accentPrimary};">${v}%</div>
              <div class="chart-bar-v" style="width: 100%; height: ${hPct}%; border-radius: 14px 14px 6px 6px; background: linear-gradient(180deg, ${tokens.palette.accentPrimary}, ${tokens.palette.accentSecondary}); box-shadow: 0 0 24px ${tokens.palette.accentPrimary}44;"></div>
              <div style="font-size: 22px; font-weight: 700; color: ${tokens.palette.textMuted};">${escapeHtml(labels[idx] || '')}</div>
            </div>`;
          })
          .join('')}
      </div>`;
    }

    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px;">
          <div style="font-family: '${escapeHtml(tokens.googleFonts.heading)}', sans-serif; font-size: 38px; font-weight: 900; color: ${tokens.palette.textPrimary};">
            ${escapeHtml(p.title || 'Динамика роста')}
          </div>
          ${
            p.statValue
              ? `<div style="padding: 8px 18px; border-radius: 999px; background: ${tokens.palette.accentPrimary}; color: #050810; font-size: 26px; font-weight: 900;">${escapeHtml(p.statValue)}</div>`
              : ''
          }
        </div>
        ${chartBody}
      </div>
    `;
  } else if (scene.type === 'comparison_card') {
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 22px;">
          <div style="padding: 28px; border-radius: ${Math.max(12, radius - 6)}px; background: rgba(239,68,68,0.14); border: 2px solid rgba(239,68,68,0.5);">
            <div style="font-size: 26px; font-weight: 900; color: #F87171; margin-bottom: 12px;">✕ ${escapeHtml(p.beforeTitle || 'Было')}</div>
            <div style="font-size: 34px; font-weight: 800; color: ${tokens.palette.textPrimary}; line-height: 1.25;">${escapeHtml(p.beforeValue || p.beforeText || '')}</div>
          </div>
          <div style="padding: 28px; border-radius: ${Math.max(12, radius - 6)}px; background: rgba(16,185,129,0.16); border: 2px solid ${tokens.palette.accentPrimary};">
            <div style="font-size: 26px; font-weight: 900; color: ${tokens.palette.accentPrimary}; margin-bottom: 12px;">✓ ${escapeHtml(p.afterTitle || 'Стало')}</div>
            <div style="font-size: 34px; font-weight: 800; color: ${tokens.palette.textPrimary}; line-height: 1.25;">${escapeHtml(p.afterValue || p.afterText || '')}</div>
          </div>
        </div>
      </div>
    `;
  } else if (scene.type === 'tweet_card') {
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        <div style="display: flex; align-items: center; gap: 18px; margin-bottom: 20px;">
          <div style="width: 64px; height: 64px; border-radius: 999px; background: linear-gradient(135deg, ${tokens.palette.accentPrimary}, ${tokens.palette.accentSecondary}); display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 28px; color: #050810;">
            ${escapeHtml((p.author || 'V')[0].toUpperCase())}
          </div>
          <div>
            <div style="font-size: 30px; font-weight: 900; color: ${tokens.palette.textPrimary};">${escapeHtml(p.author || 'Expert')}</div>
            <div style="font-size: 24px; color: ${tokens.palette.textMuted};">${escapeHtml(p.handle || '@virali_ai')}</div>
          </div>
        </div>
        <div style="font-size: 36px; font-weight: 600; color: ${tokens.palette.textPrimary}; line-height: 1.35;">
          ${escapeHtml(p.text || p.quoteText || '')}
        </div>
      </div>
    `;
  } else {
    // icon_badge fallback
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}; display: flex; align-items: center; gap: 26px;">
        <div style="width: 84px; height: 84px; border-radius: 22px; background: ${tokens.palette.accentPrimary}; color: #050810; display: flex; align-items: center; justify-content: center; font-size: 44px; font-weight: 900; flex-shrink: 0;">⚡</div>
        <div>
          <div style="font-size: 40px; font-weight: 900; color: ${tokens.palette.textPrimary};">${escapeHtml(p.title || 'Ключевой тезис')}</div>
          ${p.subtitle ? `<div style="font-size: 28px; color: ${tokens.palette.textMuted}; margin-top: 6px;">${escapeHtml(p.subtitle)}</div>` : ''}
        </div>
      </div>
    `;
  }

  return `
    <div
      class="overlay-scene ${isFullSlide ? 'overlay-full-slide' : ''}"
      data-scene-id="${escapeHtml(scene.id)}"
      data-start="${start}"
      data-duration="${duration}"
      data-type="${escapeHtml(scene.type)}"
      style="position: absolute; ${wrapperPos}; opacity: 0; pointer-events: auto; cursor: pointer; z-index: ${isFullSlide ? 18 : 25}; ${
        isFullSlide
          ? `background: radial-gradient(circle at 50% 35%, ${tokens.palette.backgroundSecondary}, ${tokens.palette.backgroundPrimary});`
          : ''
      }"
    >
      ${innerHtml}
    </div>
  `;
}
