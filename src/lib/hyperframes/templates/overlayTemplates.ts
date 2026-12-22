import type { SkillDesignTokens } from '@/lib/types/montageSkill';
import type { MotionOverlayScene } from '@/lib/types/viraliTimeline';
import { escapeHtml, getCardRadiusPx, pickScenePlacement, type CardVariant } from './utils';

function getContrastTextColor(hexOrColor: string): string {
  const m = String(hexOrColor || '').trim().match(/^#([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return '#0B0F19';
  let hex = m[1];
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#0B0F19' : '#FFFFFF';
}

function renderContextualSvgIcon(iconHint: string, color: string, size = 40): string {
  const hint = String(iconHint || '').toLowerCase();
  let path = '<path d="M12 2L14.9 8.6L22 9.3L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.3L9.1 8.6L12 2Z" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round" fill="none"/>';

  if (/(рост|growth|trend|up|процен|деньг|выруч|продаж|kpi|profit|scale)/.test(hint)) {
    path = `<polyline points="23 6 13.5 15.5 8.5 10.5 1 18" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><polyline points="17 6 23 6 23 12" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  } else if (/(время|clock|time|быстр|минут|час|сек|speed|fast)/.test(hint)) {
    path = `<circle cx="12" cy="12" r="9.5" stroke="${color}" stroke-width="2.2" fill="none"/><polyline points="12 6.5 12 12 16 14.5" stroke="${color}" stroke-width="2.2" stroke-linecap="round" fill="none"/>`;
  } else if (/(ошибк|warning|alert|миф|стоп|danger|риск|нельзя)/.test(hint)) {
    path = `<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" fill="none"/><line x1="12" y1="9" x2="12" y2="13.5" stroke="${color}" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17" r="1.2" fill="${color}"/>`;
  } else if (/(шаг|check|готов|правил|секрет|результ|успех|done|win)/.test(hint)) {
    path = `<circle cx="12" cy="12" r="9.5" stroke="${color}" stroke-width="2.2" fill="none"/><polyline points="8 12.2 10.8 15 16.5 9" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  } else if (/(иде|инсайт|idea|light|brain|мысл|совет|tip)/.test(hint)) {
    path = `<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.2 2.2h4.8c.1-.9.5-1.7 1.2-2.2A6 6 0 0 0 12 3Z" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  } else if (/(цель|target|фокус|главн|focus|goal)/.test(hint)) {
    path = `<circle cx="12" cy="12" r="9" stroke="${color}" stroke-width="2.1" fill="none"/><circle cx="12" cy="12" r="5" stroke="${color}" stroke-width="2.1" fill="none"/><circle cx="12" cy="12" r="1.8" fill="${color}"/>`;
  } else if (/(zap|молн|энерг|хук|hook|boost|power|огон|fire)/.test(hint)) {
    path = `<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" fill="none"/>`;
  } else if (/(защит|shield|safe|безопас|гарант)/.test(hint)) {
    path = `<path d="M12 2.5L4.5 5.5v6c0 4.8 3.2 9.1 7.5 10.5 4.3-1.4 7.5-5.7 7.5-10.5v-6L12 2.5Z" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" fill="none"/>`;
  }

  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${path}</svg>`;
}

function buildCardSurfaceStyle(
  variant: CardVariant,
  tokens: SkillDesignTokens,
  radius: number,
  tiltDeg: number
): string {
  const isLight = tokens.themeMode === 'light';
  const isBorderless = tokens.cardGeometry === 'minimal_borderless' || variant === 'bold_poster';
  const accent = tokens.palette.accentPrimary;
  const accent2 = tokens.palette.accentSecondary;
  const surface = tokens.palette.cardSurface;
  const border = tokens.palette.cardBorder;
  const shadowSoft = isLight
    ? '0 22px 55px rgba(15, 23, 42, 0.14), 0 4px 14px rgba(15, 23, 42, 0.06)'
    : '0 28px 72px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.14)';

  if (variant === 'floating_typography' || variant === 'editorial_underline') {
    return `
      background: transparent;
      border: none;
      padding: 12px 6px;
      width: 100%;
      position: relative;
      box-sizing: border-box;
    `;
  }

  if (variant === 'lower_third_strip') {
    return `
      background: ${surface};
      border: 1.5px solid ${border};
      border-left: 8px solid ${accent};
      border-radius: ${Math.min(radius, 24)}px;
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow: ${shadowSoft};
      padding: 28px 36px;
      width: 100%;
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    `;
  }

  if (isBorderless) {
    const posterBg = isLight
      ? `linear-gradient(135deg, ${surface} 0%, rgba(255,255,255,0.82) 100%)`
      : `linear-gradient(135deg, rgba(10,14,24,0.68) 0%, ${surface} 100%)`;
    return `
      background: ${posterBg};
      border: none;
      border-left: 9px solid ${accent};
      border-radius: ${Math.max(12, Math.min(radius, 24))}px;
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      box-shadow: ${shadowSoft};
      padding: 40px 46px;
      width: 100%;
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    `;
  }

  if (variant === 'tilted_sticker') {
    return `
      background: ${surface};
      border: 2.5px solid ${accent};
      border-radius: ${radius}px;
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow: 10px 12px 0px ${accent}44, ${shadowSoft};
      transform: rotate(${tiltDeg.toFixed(2)}deg);
      padding: 40px 42px;
      width: 100%;
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    `;
  }

  if (variant === 'editorial_ribbon') {
    const gradEnd = isLight ? 'rgba(248, 250, 252, 0.96)' : 'rgba(8, 12, 22, 0.90)';
    return `
      background: linear-gradient(155deg, ${surface}, ${gradEnd});
      border: 1.5px solid ${border};
      border-top: 7px solid ${accent};
      border-radius: ${radius}px;
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      box-shadow: ${shadowSoft};
      padding: 42px 46px;
      width: 100%;
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    `;
  }

  if (variant === 'hud_frame') {
    const gradStart = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(8, 14, 28, 0.88)';
    return `
      background: linear-gradient(160deg, ${gradStart}, ${surface});
      border: 1.5px solid ${accent}66;
      border-radius: ${Math.min(radius, 20)}px;
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      box-shadow: 0 0 0 1px ${accent2}22, ${shadowSoft};
      padding: 40px 44px;
      width: 100%;
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    `;
  }

  // glass_spotlight
  return `
    background: radial-gradient(circle at 90% 10%, ${accent}22 0%, transparent 50%), ${surface};
    border: 1.5px solid ${border};
    border-radius: ${radius}px;
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);
    box-shadow: ${shadowSoft};
    padding: 42px 46px;
    width: 100%;
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
  `;
}

function renderSubtleHeader(label: string | undefined, tokens: SkillDesignTokens): string {
  if (!label) return '';
  return `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px;">
      <span style="width:28px;height:4px;border-radius:999px;background:${tokens.palette.accentPrimary};display:inline-block;"></span>
      <span style="font-family:'${escapeHtml(tokens.googleFonts.body)}',sans-serif;font-size:22px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:${tokens.palette.accentPrimary};">${escapeHtml(label)}</span>
    </div>
  `;
}

export function renderOverlaySceneHtml(
  scene: MotionOverlayScene,
  tokens: SkillDesignTokens,
  sceneIndex = 0
): string {
  const duration = Math.max(0.5, scene.endSec - scene.startSec).toFixed(3);
  const start = Math.max(0, scene.startSec).toFixed(3);
  const radius = getCardRadiusPx(tokens.cardGeometry);
  const placement = pickScenePlacement(
    scene.layoutMode,
    scene.type,
    scene.visualSeed ?? sceneIndex * 37 + 13,
    sceneIndex
  );
  const isFullSlide = scene.layoutMode === 'full_slide';
  const isLight = tokens.themeMode === 'light';
  const baseCardStyle = buildCardSurfaceStyle(placement.cardVariant, tokens, radius, placement.tiltDeg);
  const accent = tokens.palette.accentPrimary;
  const accent2 = tokens.palette.accentSecondary;
  const onAccent = getContrastTextColor(accent);
  const subtleSurface = isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.07)';
  const subtleTrack = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.12)';
  const textShadowOverVideo = isLight
    ? '0 4px 20px rgba(255, 255, 255, 0.72), 0 2px 6px rgba(15, 23, 42, 0.18)'
    : '0 6px 28px rgba(0, 0, 0, 0.85), 0 2px 8px rgba(0, 0, 0, 0.65)';
  const ambientGlow = `<div style="position:absolute;top:-70px;right:-70px;width:220px;height:220px;border-radius:999px;background:${accent};opacity:${isLight ? '0.11' : '0.16'};filter:blur(65px);pointer-events:none;"></div>`;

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
    const rawText = (p.quoteText || p.text || p.title || '').trim();
    if (!rawText) return '';
    const highlights = new Set((p.highlightKeywords || []).map((k) => k.toLowerCase()));
    const isTypoOnly = placement.cardVariant === 'floating_typography' || placement.cardVariant === 'editorial_underline';
    const isFullOrTypo = isFullSlide || isTypoOnly;
    const wordsHtml = rawText
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => {
        const clean = w.toLowerCase().replace(/[.,!?;:«»"']/g, '');
        const isHl = highlights.has(clean);
        return `<span class="kq-word" style="${
          isHl
            ? `display:inline-block;padding:2px 16px 4px;border-radius:14px;background:${accent};color:${onAccent};margin:0 4px;box-shadow:0 10px 26px ${accent}44;`
            : `color:${tokens.palette.textPrimary};`
        }">${escapeHtml(w)}</span>`;
      })
      .join(' ');

    const underlineSvg =
      placement.cardVariant === 'editorial_underline'
        ? `<svg width="380" height="22" viewBox="0 0 380 22" style="display:block;margin-top:14px;overflow:visible;" fill="none">
             <path class="editorial-underline-path" d="M4 15 Q 110 4, 210 13 T 376 11" stroke="${accent}" stroke-width="6" stroke-linecap="round" stroke-dasharray="400" stroke-dashoffset="0"/>
           </svg>`
        : '';

    const typoSize = rawText.length > 52 ? 48 : isFullOrTypo ? 64 : 54;

    if (isTypoOnly && !isFullSlide) {
      innerHtml = `
        <div class="ov-card" style="${baseCardStyle};text-align:${sceneIndex % 2 === 0 ? 'left' : 'center'};">
          ${p.title && p.title !== rawText ? `<div style="font-size:22px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:${accent};margin-bottom:10px;text-shadow:${textShadowOverVideo};">${escapeHtml(p.title)}</div>` : ''}
          <div style="font-family:'${escapeHtml(tokens.googleFonts.heading)}',sans-serif;font-size:${typoSize}px;font-weight:900;line-height:1.16;letter-spacing:-0.025em;text-shadow:${textShadowOverVideo};">
            ${wordsHtml}
          </div>
          ${sceneIndex % 2 === 0 ? underlineSvg : underlineSvg.replace('display:block;', 'display:block;margin-left:auto;margin-right:auto;')}
        </div>
      `;
    } else {
      innerHtml = `
        <div class="ov-card" style="${baseCardStyle}">
          ${!isLight ? ambientGlow : ''}
          ${renderSubtleHeader(p.title && p.title !== rawText ? p.title : undefined, tokens)}
          <div style="font-family:'${escapeHtml(tokens.googleFonts.heading)}',sans-serif;font-size:${typoSize}px;font-weight:900;line-height:1.18;letter-spacing:-0.025em;position:relative;z-index:2;">
            ${wordsHtml}
          </div>
          ${underlineSvg}
          ${
            p.author
              ? `<div style="margin-top:24px;display:flex;align-items:center;gap:14px;font-size:26px;font-weight:800;color:${accent2};position:relative;z-index:2;">
                  <span style="width:32px;height:3px;border-radius:999px;background:${accent2};"></span>
                  <span>${escapeHtml(p.author)}</span>
                </div>`
              : ''
          }
        </div>
      `;
    }
  } else if (scene.type === 'stat_callout') {
    const statValue = (p.statValue || '').trim();
    if (!statValue) return '';
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle};text-align:center;">
        <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 40%, ${accent}${isLight ? '18' : '2c'} 0%, transparent 62%);pointer-events:none;"></div>
        <div style="position:relative;z-index:2;">
          <div class="stat-val" style="font-family:'${escapeHtml(tokens.googleFonts.heading)}',sans-serif;font-size:138px;font-weight:900;line-height:1.0;letter-spacing:-0.04em;color:${accent};">
            ${escapeHtml(statValue)}
          </div>
          <div style="width:120px;height:5px;margin:20px auto;border-radius:999px;background:linear-gradient(90deg, ${accent}, ${accent2});"></div>
          ${
            p.statLabel || p.title
              ? `<div style="font-size:36px;font-weight:800;color:${tokens.palette.textPrimary};line-height:1.25;">${escapeHtml(p.statLabel || p.title)}</div>`
              : ''
          }
        </div>
      </div>
    `;
  } else if (scene.type === 'list') {
    const items = (p.items || []).filter(Boolean).slice(0, 4);
    if (items.length === 0) return '';
    const itemsHtml = items
      .map(
        (item, idx) => `
      <div class="list-row" style="display:flex;align-items:center;gap:22px;padding:20px 24px;border-radius:${Math.max(12, radius - 10)}px;background:${subtleSurface};border:1px solid ${tokens.palette.cardBorder};">
        <div style="width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg, ${accent}, ${accent2});color:${onAccent};font-weight:900;font-size:26px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${idx + 1}</div>
        <div style="font-size:32px;font-weight:800;color:${tokens.palette.textPrimary};line-height:1.25;">${escapeHtml(item)}</div>
      </div>`
      )
      .join('');

    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        ${!isLight ? ambientGlow : ''}
        ${renderSubtleHeader(p.title, tokens)}
        <div style="display:flex;flex-direction:column;gap:14px;position:relative;z-index:2;">${itemsHtml}</div>
      </div>
    `;
  } else if (scene.type === 'chart') {
    const rawVals = Array.isArray(p.values) ? p.values.filter((n) => typeof n === 'number' && Number.isFinite(n)) : [];
    if (rawVals.length === 0) return '';
    const vals = rawVals.slice(0, 6);
    const maxVal = Math.max(1, ...vals);
    const labels = p.labels && p.labels.length > 0 ? p.labels : vals.map((_, i) => `${i + 1}`);
    const variant =
      scene.chartVariant ||
      (vals.length === 1
        ? 'radial_gauge'
        : (['vertical_bars', 'horizontal_progress'][sceneIndex % 2] as any));

    let chartBody = '';
    if (variant === 'radial_gauge') {
      const targetPct = Math.min(100, Math.max(5, vals[vals.length - 1]));
      const r = 112;
      const circ = 2 * Math.PI * r;
      const dashOffset = circ * (1 - targetPct / 100);
      chartBody = `
        <div style="display:flex;align-items:center;justify-content:center;gap:40px;padding:10px 0;">
          <div style="position:relative;width:260px;height:260px;flex-shrink:0;">
            <svg width="260" height="260" viewBox="0 0 260 260" style="transform:rotate(-90deg);">
              <circle cx="130" cy="130" r="${r}" stroke="${subtleTrack}" stroke-width="24" fill="none" />
              <circle class="radial-gauge-arc" data-circ="${circ.toFixed(1)}" data-target-offset="${dashOffset.toFixed(1)}" cx="130" cy="130" r="${r}" stroke="${accent}" stroke-width="24" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" fill="none" />
            </svg>
            <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">
              <span style="font-size:62px;font-weight:900;color:${tokens.palette.textPrimary};line-height:1;">${targetPct}%</span>
              <span style="font-size:22px;font-weight:700;color:${accent};margin-top:6px;">${escapeHtml(labels[labels.length - 1] || '')}</span>
            </div>
          </div>
          ${
            p.statLabel
              ? `<div style="font-size:32px;font-weight:800;color:${tokens.palette.textPrimary};line-height:1.3;">${escapeHtml(p.statLabel)}</div>`
              : ''
          }
        </div>
      `;
    } else if (variant === 'horizontal_progress') {
      chartBody = `<div style="display:flex;flex-direction:column;gap:20px;">
        ${vals
          .map((v, idx) => {
            const pct = Math.min(100, Math.max(6, Math.round((v / maxVal) * 100)));
            return `<div>
              <div style="display:flex;justify-content:space-between;font-size:28px;font-weight:800;margin-bottom:8px;color:${tokens.palette.textPrimary};">
                <span>${escapeHtml(labels[idx] || '')}</span>
                <span style="color:${accent};">${v}${maxVal <= 100 ? '%' : ''}</span>
              </div>
              <div style="height:26px;border-radius:999px;background:${subtleTrack};overflow:hidden;">
                <div class="chart-bar-h" data-target="${pct}%" style="width:${pct}%;height:100%;border-radius:999px;background:linear-gradient(90deg, ${accent}, ${accent2});"></div>
              </div>
            </div>`;
          })
          .join('')}
      </div>`;
    } else {
      chartBody = `<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:20px;height:300px;padding:26px 8px 0 8px;border-bottom:2px solid ${subtleTrack};">
        ${vals
          .map((v, idx) => {
            const hPct = Math.min(100, Math.max(12, Math.round((v / maxVal) * 100)));
            return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:10px;">
              <div style="font-size:28px;font-weight:900;color:${accent};">${v}${maxVal <= 100 ? '%' : ''}</div>
              <div class="chart-bar-v" style="width:100%;height:${hPct}%;border-radius:14px 14px 4px 4px;background:linear-gradient(180deg, ${accent}, ${accent2});"></div>
              <div style="font-size:22px;font-weight:700;color:${tokens.palette.textMuted};margin-top:4px;">${escapeHtml(labels[idx] || '')}</div>
            </div>`;
          })
          .join('')}
      </div>`;
    }

    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        ${!isLight ? ambientGlow : ''}
        ${renderSubtleHeader(p.title, tokens)}
        <div style="position:relative;z-index:2;">${chartBody}</div>
      </div>
    `;
  } else if (scene.type === 'comparison_card') {
    const beforeVal = p.beforeValue || p.beforeText || '';
    const afterVal = p.afterValue || p.afterText || '';
    if (!beforeVal && !afterVal) return '';
    const vsBg = isLight ? '#FFFFFF' : '#0B1120';
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        ${renderSubtleHeader(p.title, tokens)}
        <div style="position:relative;display:grid;grid-template-columns:1fr 1fr;gap:22px;">
          <div style="padding:30px;border-radius:${Math.max(14, radius - 8)}px;background:${isLight ? 'rgba(239,68,68,0.08)' : 'rgba(239,68,68,0.14)'};border:1.5px solid rgba(239,68,68,0.42);">
            <div style="font-size:24px;font-weight:900;color:${isLight ? '#DC2626' : '#FCA5A5'};margin-bottom:12px;">✕ ${escapeHtml(p.beforeTitle || 'Было')}</div>
            <div style="font-size:32px;font-weight:800;color:${tokens.palette.textPrimary};line-height:1.25;">${escapeHtml(beforeVal)}</div>
          </div>
          <div style="padding:30px;border-radius:${Math.max(14, radius - 8)}px;background:${accent}${isLight ? '14' : '1d'};border:1.5px solid ${accent};">
            <div style="font-size:24px;font-weight:900;color:${accent};margin-bottom:12px;">✓ ${escapeHtml(p.afterTitle || 'Стало')}</div>
            <div style="font-size:32px;font-weight:800;color:${tokens.palette.textPrimary};line-height:1.25;">${escapeHtml(afterVal)}</div>
          </div>
          <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:62px;height:62px;border-radius:999px;background:${vsBg};border:2.5px solid ${accent};color:${tokens.palette.textPrimary};font-weight:900;font-size:22px;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 26px rgba(0,0,0,0.28);">VS</div>
        </div>
      </div>
    `;
  } else if (scene.type === 'tweet_card') {
    const bodyText = p.text || p.quoteText || '';
    if (!bodyText) return '';
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle}">
        ${!isLight ? ambientGlow : ''}
        ${
          p.author
            ? `<div style="display:flex;align-items:center;gap:18px;margin-bottom:20px;position:relative;z-index:2;">
                <div style="width:66px;height:66px;border-radius:999px;background:linear-gradient(135deg, ${accent}, ${accent2});display:flex;align-items:center;justify-content:center;font-weight:900;font-size:30px;color:${onAccent};">
                  ${escapeHtml(p.author[0].toUpperCase())}
                </div>
                <div>
                  <div style="display:flex;align-items:center;gap:10px;font-size:30px;font-weight:900;color:${tokens.palette.textPrimary};">
                    <span>${escapeHtml(p.author)}</span>
                    <span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:${accent};color:${onAccent};font-size:16px;font-weight:900;">✓</span>
                  </div>
                  ${p.handle ? `<div style="font-size:22px;color:${tokens.palette.textMuted};">${escapeHtml(p.handle)}</div>` : ''}
                </div>
              </div>`
            : ''
        }
        <div style="font-size:36px;font-weight:700;color:${tokens.palette.textPrimary};line-height:1.35;position:relative;z-index:2;">
          ${escapeHtml(bodyText)}
        </div>
      </div>
    `;
  } else {
    // Sleek editorial badge with contextual vector SVG icon (no generic star spam)
    const label = p.title || '';
    if (!label) return '';
    const svgIcon = renderContextualSvgIcon(`${p.iconName || ''} ${label} ${p.subtitle || ''}`, onAccent, 38);
    innerHtml = `
      <div class="ov-card" style="${baseCardStyle};display:flex;align-items:center;gap:24px;padding:28px 36px;">
        <div style="width:74px;height:74px;border-radius:22px;background:linear-gradient(135deg, ${accent}, ${accent2});display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:0 10px 24px ${accent}40;">${svgIcon}</div>
        <div style="min-width:0;">
          <div style="font-family:'${escapeHtml(tokens.googleFonts.heading)}',sans-serif;font-size:38px;font-weight:900;color:${tokens.palette.textPrimary};line-height:1.18;">${escapeHtml(label)}</div>
          ${p.subtitle ? `<div style="font-size:26px;color:${tokens.palette.textMuted};margin-top:6px;">${escapeHtml(p.subtitle)}</div>` : ''}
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
      data-entrance="${escapeHtml(placement.entrance)}"
      data-slot="${escapeHtml(placement.slotName)}"
      data-variant="${escapeHtml(placement.cardVariant)}"
      style="position:absolute;${placement.wrapperStyle};opacity:0;pointer-events:auto;cursor:pointer;z-index:${isFullSlide ? 18 : 25};${
        isFullSlide
          ? `background:radial-gradient(circle at 50% 35%, ${tokens.palette.backgroundSecondary}, ${tokens.palette.backgroundPrimary});`
          : ''
      }"
    >
      ${innerHtml}
    </div>
  `;
}
