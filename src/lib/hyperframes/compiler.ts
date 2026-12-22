import type { ViraliTimeline, WordTiming } from '@/lib/types/viraliTimeline';
import { renderOverlaySceneHtml } from './templates/overlayTemplates';
import { escapeHtml } from './templates/utils';

export interface CompileOptions {
  mode?: 'preview' | 'render';
}

interface CaptionChunk {
  id: string;
  startSec: number;
  endSec: number;
  words: WordTiming[];
}

const DANGLING_WORDS = new Set([
  'в', 'во', 'на', 'с', 'со', 'к', 'ко', 'о', 'об', 'у', 'и', 'а', 'но', 'не', 'ни',
  'по', 'за', 'из', 'от', 'до', 'для', 'при', 'без', 'под', 'над', 'про', 'как', 'что',
  'a', 'an', 'the', 'to', 'in', 'of', 'at', 'on', 'or', 'by', 'as', 'is', 'if', 'and', 'but',
]);

function groupWordsIntoCaptionChunks(
  words: WordTiming[],
  maxWordsPerChunk = 4,
  maxCharsPerChunk = 24
): CaptionChunk[] {
  if (!Array.isArray(words) || words.length === 0) return [];
  const chunks: CaptionChunk[] = [];
  let buf: WordTiming[] = [];
  let bufChars = 0;

  const flush = () => {
    if (buf.length === 0) return;
    chunks.push({
      id: `cap_${chunks.length}`,
      startSec: buf[0].startSec,
      endSec: buf[buf.length - 1].endSec,
      words: buf,
    });
    buf = [];
    bufChars = 0;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const wordText = String(w.word || '').trim();
    if (!wordText) continue;
    const nextLen = wordText.length + (buf.length > 0 ? 1 : 0);

    // Flush before adding if adding this word would overflow char budget (unless current buffer is empty)
    if (buf.length > 0 && bufChars + nextLen > maxCharsPerChunk) {
      const lastWord = buf[buf.length - 1];
      const cleanLast = lastWord.word.toLowerCase().replace(/[.,!?;:«»"'—-]/g, '');
      // Avoid leaving a dangling preposition/conjunction at the end of a caption chunk
      if (buf.length >= 2 && DANGLING_WORDS.has(cleanLast)) {
        const carry = buf.pop()!;
        flush();
        buf.push(carry);
        bufChars = carry.word.length;
      } else {
        flush();
      }
    }

    buf.push(w);
    bufChars += wordText.length + (buf.length > 1 ? 1 : 0);

    const next = words[i + 1];
    const gap = next ? next.startSec - w.endSec : 99;
    const endsSentence = /[.!?…]$/.test(wordText);
    const cleanCur = wordText.toLowerCase().replace(/[.,!?;:«»"'—-]/g, '');
    const isDangling = DANGLING_WORDS.has(cleanCur);

    if (endsSentence || gap > 0.45 || (buf.length >= maxWordsPerChunk && !isDangling)) {
      flush();
    } else if (buf.length >= maxWordsPerChunk + 1) {
      flush();
    }
  }

  flush();
  return chunks;
}

function buildBackgroundPatternCss(pattern: string, accent: string, secondary: string, isLight = false): string {
  const lineAlpha = isLight ? '16' : '14';
  switch (pattern) {
    case 'tech_grid':
      return `background-image: linear-gradient(${accent}${lineAlpha} 1px, transparent 1px), linear-gradient(90deg, ${accent}${lineAlpha} 1px, transparent 1px); background-size: 64px 64px;`;
    case 'minimal_dots':
      return `background-image: radial-gradient(${accent}${isLight ? '33' : '28'} 2px, transparent 2px); background-size: 40px 40px;`;
    case 'diagonal_mesh':
      return `background-image: repeating-linear-gradient(45deg, ${accent}10 0, ${accent}10 2px, transparent 2px, transparent 36px);`;
    case 'aurora_ring':
      return `background: radial-gradient(circle at 50% 30%, ${accent}${isLight ? '26' : '28'} 0%, transparent 52%), radial-gradient(circle at 80% 80%, ${secondary}${isLight ? '22' : '20'} 0%, transparent 45%);`;
    case 'mesh_gradient':
      return `background: radial-gradient(at 18% 18%, ${accent}${isLight ? '38' : '30'} 0%, transparent 52%), radial-gradient(at 84% 26%, ${secondary}${isLight ? '34' : '28'} 0%, transparent 50%), radial-gradient(at 52% 84%, ${accent}${isLight ? '26' : '22'} 0%, transparent 55%);`;
    case 'film_grain':
      return `background-image: radial-gradient(${isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.045)'} 1px, transparent 0); background-size: 3px 3px; opacity: 0.9;`;
    case 'paper_texture':
      return `background: radial-gradient(circle at 25% 20%, ${accent}14 0%, transparent 48%), repeating-linear-gradient(0deg, ${isLight ? 'rgba(120,90,60,0.035)' : 'rgba(255,255,255,0.025)'} 0px, transparent 1px, transparent 4px);`;
    case 'concentric_waves':
      return `background: repeating-radial-gradient(circle at 50% 42%, transparent 0, transparent 78px, ${accent}${isLight ? '18' : '15'} 80px, transparent 82px);`;
    case 'spotlight_studio':
      return `background: conic-gradient(from 180deg at 50% -10%, transparent 140deg, ${accent}${isLight ? '22' : '20'} 180deg, transparent 220deg), radial-gradient(circle at 50% 0%, ${accent}${isLight ? '28' : '24'} 0%, transparent 58%);`;
    case 'clean_gradient':
    default:
      return '';
  }
}

export function compileTimelineToHyperframesHtml(
  timeline: ViraliTimeline,
  options: CompileOptions = {}
): string {
  const mode = options.mode || 'preview';
  const tokens = timeline.designTokens;
  const fonts = Array.from(
    new Set([tokens.googleFonts.heading, tokens.googleFonts.body, tokens.googleFonts.captions].filter(Boolean))
  );
  const googleFontsHref =
    fonts.length > 0
      ? `https://fonts.googleapis.com/css2?${fonts
          .map((f) => `family=${encodeURIComponent(f)}:wght@500;700;800;900`)
          .join('&')}&display=swap`
      : '';

  const isLightTheme = tokens.themeMode === 'light';
  const patternCss = buildBackgroundPatternCss(
    tokens.backgroundPattern,
    tokens.palette.accentPrimary,
    tokens.palette.accentSecondary,
    isLightTheme
  );

  // Layer 0: B-Roll HTML
  const bRollHtml = (timeline.bRollTrack || [])
    .map((clip) => {
      const start = Math.max(0, clip.startSec).toFixed(3);
      const duration = Math.max(0.4, clip.endSec - clip.startSec).toFixed(3);
      const layoutStyle =
        clip.layout === 'split_top'
          ? 'top: 0; left: 0; right: 0; height: 50%;'
          : clip.layout === 'pip_card'
            ? 'top: 120px; left: 64px; right: 64px; height: 680px; border-radius: 28px;'
            : 'inset: 0;';

      const mediaTag =
        clip.mediaType === 'video'
          ? `<video class="broll-media" src="${escapeHtml(clip.url)}" muted playsinline preload="auto" style="width:100%;height:100%;object-fit:cover;"></video>`
          : `<img class="broll-media" src="${escapeHtml(clip.url)}" crossorigin="anonymous" style="width:100%;height:100%;object-fit:cover;" />`;

      return `
        <div
          class="broll-clip"
          data-broll-id="${escapeHtml(clip.id)}"
          data-start="${start}"
          data-duration="${duration}"
          data-ken-burns="${escapeHtml(clip.kenBurns || 'zoom_in')}"
          data-transition="${escapeHtml(clip.transitionIn || 'fade')}"
          style="position: absolute; ${layoutStyle} overflow: hidden; opacity: 0; z-index: 6;"
        >
          ${mediaTag}
          <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.12) 50%, rgba(0,0,0,0.55) 100%);pointer-events:none;"></div>
        </div>
      `;
    })
    .join('\n');

  // Layer 1: Overlays HTML (pass sceneIndex so every scene gets a unique slot, style & entrance)
  const overlaysHtml = (timeline.overlayScenes || [])
    .map((scene, idx) => renderOverlaySceneHtml(scene, tokens, idx))
    .join('\n');

  // Layer 2: Word-level Captions HTML
  const captionChunks = timeline.includeSubtitles ? groupWordsIntoCaptionChunks(timeline.words || []) : [];
  const capStyle = tokens.captionStyle;
  const captionsHtml = captionChunks
    .map((chunk) => {
      const start = Math.max(0, chunk.startSec).toFixed(3);
      const dur = Math.max(0.2, chunk.endSec - chunk.startSec).toFixed(3);
      const wordsHtml = chunk.words
        .map((w, idx) => {
          const wordStart = w.startSec.toFixed(3);
          const wordEnd = w.endSec.toFixed(3);
          return `<span class="cap-word" data-word-start="${wordStart}" data-word-end="${wordEnd}" data-idx="${idx}" style="display:inline-block;margin:0 8px;transition:transform 0.12s ease,color 0.1s ease;color:${escapeHtml(
            capStyle.inactiveWordColor
          )};">${escapeHtml(capStyle.uppercase ? w.word.toUpperCase() : w.word)}</span>`;
        })
        .join('');

      return `
        <div
          class="caption-chunk"
          data-start="${start}"
          data-duration="${dur}"
          style="position:absolute;left:54px;right:54px;top:${capStyle.positionY}%;transform:translateY(-50%);display:flex;justify-content:center;opacity:0;pointer-events:none;z-index:40;"
        >
          <div style="background:${escapeHtml(capStyle.boxBg)};padding:16px 32px;border-radius:22px;border:${isLightTheme ? '1.5px' : '2px'} solid ${escapeHtml(
        tokens.palette.cardBorder
      )};backdrop-filter:blur(14px);font-family:'${escapeHtml(
        tokens.googleFonts.captions
      )}',sans-serif;font-size:${capStyle.fontSize}px;font-weight:900;line-height:1.22;text-align:center;box-shadow:${
        isLightTheme ? '0 14px 36px rgba(15,23,42,0.12)' : '0 18px 45px rgba(0,0,0,0.58)'
      };text-shadow:${isLightTheme ? 'none' : '0 3px 10px rgba(0,0,0,0.72)'};">
            ${wordsHtml}
          </div>
        </div>
      `;
    })
    .join('\n');

  // Safe serialized timeline payload for the client controller & render-worker
  const serializedTimeline = JSON.stringify({
    durationSec: timeline.durationSec,
    fps: timeline.fps,
    inputMode: timeline.inputMode,
    gsapEase: tokens.gsapEase,
    captionAnimation: capStyle.animation,
    activeWordColor: capStyle.activeWordColor,
    inactiveWordColor: capStyle.inactiveWordColor,
    keepSegments: timeline.audio?.keepSegments || [],
    cameraTrack: timeline.cameraTrack || [],
    bRollTrack: (timeline.bRollTrack || []).map((b) => ({
      id: b.id,
      startSec: b.startSec,
      endSec: b.endSec,
      kenBurns: b.kenBurns,
      transitionIn: b.transitionIn,
    })),
    overlayScenes: (timeline.overlayScenes || []).map((o) => ({
      id: o.id,
      startSec: o.startSec,
      endSec: o.endSec,
      type: o.type,
      customGsap: o.customHtmlBlock?.gsapScript || '',
    })),
    captionChunks: captionChunks.map((c) => ({
      id: c.id,
      startSec: c.startSec,
      endSec: c.endSec,
      words: c.words,
    })),
    sfxEvents: timeline.audio?.sfxEvents || [],
  }).replace(/<\/script>/gi, '<\\/script>');

  const masterVideoTag =
    timeline.inputMode === 'talking_head' && timeline.audio?.masterVideoUrl
      ? `<video id="master-video" src="${escapeHtml(timeline.audio.masterVideoUrl)}" ${
          mode === 'render' ? 'muted' : ''
        } playsinline preload="auto" crossorigin="anonymous" style="width:100%;height:100%;object-fit:cover;object-position:center 20%;transform-origin:center 28%;"></video>`
      : '';

  const masterAudioTag =
    mode === 'preview' && timeline.inputMode !== 'talking_head' && timeline.audio?.masterAudioUrl
      ? `<audio id="master-audio" src="${escapeHtml(timeline.audio.masterAudioUrl)}" preload="auto" crossorigin="anonymous"></audio>`
      : '';

  const watermarkHtml = timeline.watermark
    ? `<div style="position:absolute;top:36px;right:36px;z-index:60;padding:10px 20px;border-radius:999px;background:rgba(0,0,0,0.65);border:1px solid rgba(255,255,255,0.2);color:rgba(255,255,255,0.85);font-family:Inter,sans-serif;font-size:22px;font-weight:800;letter-spacing:0.06em;">VIRALI AI</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Virali HyperFrames Composition</title>
  ${googleFontsHref ? `<link rel="stylesheet" href="${googleFontsHref}" />` : ''}
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${escapeHtml(isLightTheme ? tokens.palette.backgroundPrimary : '#020408')};
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: '${escapeHtml(tokens.googleFonts.body)}', Inter, sans-serif;
    }
    #stage-root {
      position: relative;
      width: 1080px;
      height: 1920px;
      overflow: hidden;
      background: linear-gradient(180deg, ${escapeHtml(tokens.palette.backgroundPrimary)} 0%, ${escapeHtml(
    tokens.palette.backgroundSecondary
  )} 100%);
      transform-origin: center center;
      flex-shrink: 0;
    }
    #bg-pattern {
      position: absolute;
      inset: 0;
      pointer-events: none;
      ${patternCss}
    }
    #speaker-layer {
      position: absolute;
      inset: 0;
      z-index: 4;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      transform-origin: center 28%;
      will-change: transform, clip-path;
      clip-path: inset(0% 0% 0% 0% round 0px);
    }
  </style>
</head>
<body data-mode="${mode}" data-duration="${timeline.durationSec.toFixed(3)}" data-fps="${timeline.fps}">
  <div id="stage-root" data-composition-id="root" data-theme-mode="${escapeHtml(tokens.themeMode)}" data-width="1080" data-height="1920" data-fps="${timeline.fps}" data-duration="${timeline.durationSec.toFixed(3)}">
    <div id="bg-pattern"></div>
    <div id="ambient-orb-1" style="position:absolute;top:140px;left:-140px;width:540px;height:540px;border-radius:999px;background:${escapeHtml(tokens.palette.accentPrimary)};opacity:${isLightTheme ? '0.16' : '0.2'};filter:blur(130px);pointer-events:none;z-index:2;"></div>
    <div id="ambient-orb-2" style="position:absolute;bottom:220px;right:-160px;width:580px;height:580px;border-radius:999px;background:${escapeHtml(tokens.palette.accentSecondary)};opacity:${isLightTheme ? '0.14' : '0.17'};filter:blur(140px);pointer-events:none;z-index:2;"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 45%, transparent 50%, ${isLightTheme ? 'rgba(15,23,42,0.06)' : 'rgba(0,0,0,0.42)'} 100%);pointer-events:none;z-index:3;"></div>
    <div id="reel-progress-bar" style="position:absolute;top:0;left:0;height:8px;width:100%;transform-origin:left center;transform:scaleX(0);background:linear-gradient(90deg, ${escapeHtml(tokens.palette.accentPrimary)}, ${escapeHtml(tokens.palette.accentSecondary)});z-index:55;pointer-events:none;"></div>
    <div id="speaker-layer">
      ${masterVideoTag}
    </div>
    ${bRollHtml}
    ${overlaysHtml}
    ${captionsHtml}
    ${watermarkHtml}
    ${masterAudioTag}
  </div>

  <script type="application/json" id="virali-timeline-data">${serializedTimeline}</script>
  <script>
    (function () {
      const dataEl = document.getElementById('virali-timeline-data');
      const cfg = JSON.parse(dataEl.textContent || '{}');
      const mode = document.body.dataset.mode || 'preview';
      const stage = document.getElementById('stage-root');
      const speakerLayer = document.getElementById('speaker-layer');
      const masterVideo = document.getElementById('master-video');
      const masterAudio = document.getElementById('master-audio');
      const activeClockMedia = masterVideo || masterAudio;

      // Responsive scaling in preview mode so 1080x1920 fits cleanly in any mobile/desktop viewport
      function fitStage() {
        if (mode === 'render') return;
        const scaleX = window.innerWidth / 1080;
        const scaleY = window.innerHeight / 1920;
        const scale = Math.min(scaleX, scaleY);
        stage.style.transform = 'scale(' + scale + ')';
      }
      fitStage();
      window.addEventListener('resize', fitStage);

      // Map virtual timeline time -> source video time when jump-cuts exist
      function mapTimelineToSourceSec(tSec) {
        const segs = cfg.keepSegments || [];
        if (!segs.length) return tSec;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (tSec >= s.timelineStartSec && tSec <= s.timelineEndSec) {
            return s.sourceStartSec + (tSec - s.timelineStartSec);
          }
        }
        const last = segs[segs.length - 1];
        return tSec >= last.timelineEndSec ? last.sourceEndSec : segs[0].sourceStartSec;
      }

      // Build deterministic GSAP master timeline
      const masterTl = gsap.timeline({ paused: true });
      window.__timelines = window.__timelines || {};
      window.__timelines["root"] = masterTl;
      const easeName = cfg.gsapEase || 'back.out(1.7)';

      // 0. Living ambient background + full-reel progress bar
      const totalDur = Math.max(1, cfg.durationSec || 15);
      const orb1 = document.getElementById('ambient-orb-1');
      const orb2 = document.getElementById('ambient-orb-2');
      const progressBar = document.getElementById('reel-progress-bar');
      if (orb1) {
        masterTl.fromTo(orb1, { x: 0, y: 0, scale: 1 }, { x: 180, y: 260, scale: 1.25, duration: totalDur, ease: 'sine.inOut' }, 0);
      }
      if (orb2) {
        masterTl.fromTo(orb2, { x: 0, y: 0, scale: 1.1 }, { x: -200, y: -240, scale: 0.9, duration: totalDur, ease: 'sine.inOut' }, 0);
      }
      if (progressBar) {
        masterTl.fromTo(progressBar, { scaleX: 0 }, { scaleX: 1, duration: totalDur, ease: 'none' }, 0);
      }

      // 1. Smooth continuous camera cuts on speaker layer (no oval distortion, no snap-to-1.0 jitter)
      const sortedCuts = (cfg.cameraTrack || []).slice().sort((a, b) => a.startSec - b.startSec);
      let camScale = 1;
      sortedCuts.forEach((cut) => {
        const dur = Math.max(0.35, cut.durationSec || 2.5);
        const st = Math.max(0, cut.startSec || 0);
        if (cut.action === 'micro_zoom') {
          const targetS = Math.min(1.07, Math.max(1.01, cut.targetScale || 1.04));
          masterTl.to(
            speakerLayer,
            { scale: targetS, xPercent: 0, yPercent: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: dur, ease: 'sine.inOut', force3D: true },
            st
          );
          camScale = targetS;
        } else if (cut.action === 'punch_zoom') {
          const targetS = Math.min(1.12, Math.max(1.04, cut.targetScale || 1.09));
          masterTl.to(
            speakerLayer,
            { scale: targetS, xPercent: 0, yPercent: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: Math.min(0.48, dur * 0.45), ease: 'power2.out', force3D: true },
            st
          );
          camScale = targetS;
        } else if (cut.action === 'scale_to_circle') {
          // Crisp rounded frame via clipPath — never distorts 9:16 video into an oval
          masterTl.to(
            speakerLayer,
            { scale: 0.92, xPercent: 0, yPercent: 26, clipPath: 'inset(24% 12% 36% 12% round 44px)', duration: 0.48, ease: 'power3.out', force3D: true },
            st
          );
          masterTl.to(
            speakerLayer,
            { scale: 1, xPercent: 0, yPercent: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: 0.42, ease: 'power2.inOut', force3D: true },
            st + Math.max(0.55, dur - 0.42)
          );
          camScale = 1;
        } else if (cut.action === 'split_top_bottom') {
          masterTl.to(
            speakerLayer,
            { yPercent: 22, scale: 0.96, clipPath: 'inset(0% 2% 48% 2% round 28px)', duration: 0.45, ease: 'power3.out', force3D: true },
            st
          );
          masterTl.to(
            speakerLayer,
            { yPercent: 0, scale: 1, clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: 0.4, ease: 'power2.inOut', force3D: true },
            st + Math.max(0.55, dur - 0.4)
          );
          camScale = 1;
        } else if (cut.action === 'move_left' || cut.action === 'pip_right') {
          const xOff = cut.action === 'move_left' ? -10 : 10;
          masterTl.to(
            speakerLayer,
            { scale: 0.92, xPercent: xOff, yPercent: 24, clipPath: 'inset(20% 10% 36% 10% round 38px)', duration: 0.45, ease: 'power3.out', force3D: true },
            st
          );
          masterTl.to(
            speakerLayer,
            { scale: 1, xPercent: 0, yPercent: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: 0.4, ease: 'power2.inOut', force3D: true },
            st + Math.max(0.55, dur - 0.4)
          );
          camScale = 1;
        } else if (cut.action === 'full_screen' && camScale !== 1) {
          masterTl.to(
            speakerLayer,
            { scale: 1, xPercent: 0, yPercent: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: 0.4, ease: 'power2.out', force3D: true },
            st
          );
          camScale = 1;
        }
      });

      // 2. B-Roll clips + Ken Burns
      document.querySelectorAll('.broll-clip').forEach((el) => {
        const start = parseFloat(el.dataset.start || '0');
        const dur = parseFloat(el.dataset.duration || '3');
        const kb = el.dataset.kenBurns || 'zoom_in';
        const media = el.querySelector('.broll-media');

        masterTl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out' }, start);
        masterTl.to(el, { opacity: 0, duration: 0.22, ease: 'power2.in' }, Math.max(start + 0.25, start + dur - 0.22));

        if (media && kb !== 'none') {
          const fromVars = kb === 'zoom_out' ? { scale: 1.14 } : { scale: 1.0 };
          const toVars =
            kb === 'zoom_out'
              ? { scale: 1.0, duration: dur, ease: 'none' }
              : kb === 'pan_left'
                ? { scale: 1.08, xPercent: -4, duration: dur, ease: 'none' }
                : kb === 'pan_right'
                  ? { scale: 1.08, xPercent: 4, duration: dur, ease: 'none' }
                  : { scale: 1.12, duration: dur, ease: 'none' };
          masterTl.fromTo(media, fromVars, toVars, start);
        }
      });

      // 3. Varied Overlay scenes entrance/exit + subtle idle float
      document.querySelectorAll('.overlay-scene').forEach((el) => {
        const start = parseFloat(el.dataset.start || '0');
        const dur = parseFloat(el.dataset.duration || '3');
        const sceneId = el.dataset.sceneId;
        const entrance = el.dataset.entrance || 'rise_bottom';

        if (entrance === 'slide_left') {
          masterTl.fromTo(el, { opacity: 0, x: -120, rotate: -2, scale: 0.96 }, { opacity: 1, x: 0, rotate: 0, scale: 1, duration: 0.42, ease: easeName }, start);
          masterTl.to(el, { opacity: 0, x: 80, duration: 0.25, ease: 'power2.in' }, Math.max(start + 0.45, start + dur - 0.25));
        } else if (entrance === 'slide_right') {
          masterTl.fromTo(el, { opacity: 0, x: 120, rotate: 2, scale: 0.96 }, { opacity: 1, x: 0, rotate: 0, scale: 1, duration: 0.42, ease: easeName }, start);
          masterTl.to(el, { opacity: 0, x: -80, duration: 0.25, ease: 'power2.in' }, Math.max(start + 0.45, start + dur - 0.25));
        } else if (entrance === 'drop_top') {
          masterTl.fromTo(el, { opacity: 0, y: -90, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: easeName }, start);
          masterTl.to(el, { opacity: 0, y: -40, duration: 0.25, ease: 'power2.in' }, Math.max(start + 0.45, start + dur - 0.25));
        } else if (entrance === 'pop_scale') {
          masterTl.fromTo(el, { opacity: 0, scale: 0.72 }, { opacity: 1, scale: 1, duration: 0.4, ease: easeName }, start);
          masterTl.to(el, { opacity: 0, scale: 1.08, duration: 0.24, ease: 'power2.in' }, Math.max(start + 0.45, start + dur - 0.24));
        } else if (entrance === 'clip_reveal') {
          masterTl.fromTo(el, { opacity: 1, clipPath: 'inset(0% 100% 0% 0%)' }, { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.48, ease: 'power3.out' }, start);
          masterTl.to(el, { opacity: 0, y: -20, duration: 0.25, ease: 'power2.in' }, Math.max(start + 0.5, start + dur - 0.25));
        } else {
          masterTl.fromTo(el, { opacity: 0, y: 80, scale: 0.93 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: easeName }, start);
          masterTl.to(el, { opacity: 0, y: -32, scale: 0.96, duration: 0.25, ease: 'power2.in' }, Math.max(start + 0.45, start + dur - 0.25));
        }

        // Gentle breathing drift while card sits on screen
        const cardInner = el.querySelector('.ov-card');
        if (cardInner && dur > 1.2) {
          masterTl.to(cardInner, { y: -10, duration: Math.max(0.8, dur - 0.6), ease: 'sine.inOut' }, start + 0.35);
        }

        // Stagger list rows or chart bars if present
        const rows = el.querySelectorAll('.list-row');
        if (rows.length > 0) {
          masterTl.fromTo(
            rows,
            { opacity: 0, x: -36 },
            { opacity: 1, x: 0, duration: 0.32, stagger: 0.12, ease: easeName },
            start + 0.12
          );
        }

        const barsV = el.querySelectorAll('.chart-bar-v');
        if (barsV.length > 0) {
          masterTl.fromTo(
            barsV,
            { scaleY: 0, transformOrigin: 'bottom center' },
            { scaleY: 1, duration: 0.48, stagger: 0.09, ease: easeName },
            start + 0.12
          );
        }

        const barsH = el.querySelectorAll('.chart-bar-h');
        if (barsH.length > 0) {
          barsH.forEach((b, bIdx) => {
            const target = b.dataset.target || '80%';
            masterTl.fromTo(b, { width: '0%' }, { width: target, duration: 0.55, ease: 'power3.out' }, start + 0.14 + bIdx * 0.1);
          });
        }

        const gaugeArc = el.querySelector('.radial-gauge-arc');
        if (gaugeArc) {
          const circ = parseFloat(gaugeArc.dataset.circ || '704');
          const offset = parseFloat(gaugeArc.dataset.targetOffset || '120');
          masterTl.fromTo(gaugeArc, { strokeDashoffset: circ }, { strokeDashoffset: offset, duration: 0.75, ease: 'power3.out' }, start + 0.12);
        }

        const underlinePath = el.querySelector('.editorial-underline-path');
        if (underlinePath) {
          masterTl.fromTo(underlinePath, { strokeDashoffset: 400 }, { strokeDashoffset: 0, duration: 0.6, ease: 'power2.out' }, start + 0.18);
        }

        // Custom HTML L2 GSAP script
        const customMeta = (cfg.overlayScenes || []).find((o) => o.id === sceneId);
        if (customMeta && customMeta.customGsap) {
          try {
            const subTl = gsap.timeline();
            const fn = new Function('tl', 'root', 'gsap', customMeta.customGsap);
            fn(subTl, el, gsap);
            masterTl.add(subTl, start);
          } catch (err) {
            console.warn('[HyperFrames] Custom GSAP error:', err);
          }
        }

        // Click to jump & patch
        el.addEventListener('click', function () {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: 'SCENE_CLICK', sceneId: sceneId, timeSec: start }, '*');
          }
        });
      });

      // 4. Kinetic Captions visibility
      document.querySelectorAll('.caption-chunk').forEach((el) => {
        const start = parseFloat(el.dataset.start || '0');
        const dur = parseFloat(el.dataset.duration || '1');
        masterTl.fromTo(el, { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.12, ease: 'back.out(1.7)' }, start);
        masterTl.to(el, { opacity: 0, duration: 0.08 }, Math.max(start + 0.12, start + dur - 0.05));
      });

      // Highlight active word at timeSec
      function updateWordHighlights(timeSec) {
        document.querySelectorAll('.cap-word').forEach((span) => {
          const ws = parseFloat(span.dataset.wordStart || '0');
          const we = parseFloat(span.dataset.wordEnd || '0');
          const isActive = timeSec >= ws && timeSec <= we + 0.05;
          span.style.color = isActive ? (cfg.activeWordColor || '#FACC15') : (cfg.inactiveWordColor || '#FFFFFF');
          span.style.transform = isActive && cfg.captionAnimation === 'pop' ? 'scale(1.12)' : 'scale(1)';
        });
      }

      let currentVirtualTime = 0;
      let isPlaying = false;
      let rafId = null;
      let lastWallClock = 0;
      let sfxMuted = false;
      let audioCtx = null;
      const triggeredSfx = new Set();

      // Synthesized WebAudio SFX for preview mode (zero external files, zero CORS issues)
      function ensureAudioCtx() {
        if (mode !== 'preview' || sfxMuted) return null;
        if (!audioCtx) {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) return null;
          try { audioCtx = new Ctx(); } catch (e) { return null; }
        }
        if (audioCtx.state === 'suspended') {
          try { audioCtx.resume(); } catch (e) {}
        }
        return audioCtx;
      }

      function playSfx(type, volume) {
        const ctx = ensureAudioCtx();
        if (!ctx) return;
        const now = ctx.currentTime;
        const vol = Math.min(0.45, Math.max(0.05, Number(volume) || 0.25)) * 0.45;
        try {
          if (type === 'pop') {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(520, now);
            osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);
            gain.gain.setValueAtTime(vol, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.14);
          } else if (type === 'click') {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(1400, now);
            osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
            gain.gain.setValueAtTime(vol * 0.9, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.05);
          } else if (type === 'riser') {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sawtooth';
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(220, now);
            filter.frequency.exponentialRampToValueAtTime(2200, now + 0.35);
            osc.frequency.setValueAtTime(140, now);
            osc.frequency.exponentialRampToValueAtTime(560, now + 0.35);
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(vol * 0.5, now + 0.25);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
            osc.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.4);
          } else {
            // whoosh / glitch: short filtered noise sweep
            const len = Math.floor(ctx.sampleRate * 0.22);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const ch = buf.getChannelData(0);
            for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(type === 'glitch' ? 1800 : 380, now);
            filter.frequency.exponentialRampToValueAtTime(type === 'glitch' ? 420 : 1900, now + 0.2);
            filter.Q.value = type === 'glitch' ? 5 : 1.4;
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(vol * 0.85, now + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
            src.start(now);
          }
        } catch (e) {}
      }

      function checkSfxCues(prevT, nextT) {
        if (mode !== 'preview' || sfxMuted) return;
        const events = cfg.sfxEvents || [];
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          const key = ev.id || (ev.type + '_' + i);
          if (triggeredSfx.has(key)) continue;
          if (ev.timeSec >= prevT - 0.04 && ev.timeSec <= nextT + 0.03) {
            triggeredSfx.add(key);
            playSfx(ev.type, ev.volume);
          }
        }
      }

      // Deterministic seek API for both HyperFrames CLI render & browser preview scrubber
      window.__viraliSeek = function (timeSec) {
        const clamped = Math.max(0, Math.min(cfg.durationSec || 15, Number(timeSec) || 0));
        currentVirtualTime = clamped;
        masterTl.time(clamped, false);
        updateWordHighlights(clamped);

        const srcTime = mapTimelineToSourceSec(clamped);
        if (masterVideo && Math.abs((masterVideo.currentTime || 0) - srcTime) > 0.06) {
          try { masterVideo.currentTime = srcTime; } catch (e) {}
        }
        if (masterAudio && Math.abs((masterAudio.currentTime || 0) - clamped) > 0.08) {
          try { masterAudio.currentTime = clamped; } catch (e) {}
        }
        // Sync any active B-Roll video elements
        document.querySelectorAll('.broll-clip').forEach((el) => {
          const v = el.querySelector('video');
          if (!v) return;
          const st = parseFloat(el.dataset.start || '0');
          const dur = parseFloat(el.dataset.duration || '3');
          if (clamped >= st && clamped <= st + dur) {
            const rel = clamped - st;
            if (Math.abs((v.currentTime || 0) - rel) > 0.08) {
              try { v.currentTime = rel; } catch (e) {}
            }
          }
        });
      };

      // HyperFrames / Playwright frame hook compatibility
      window.seekToTime = window.__viraliSeek;

      function tick(now) {
        if (!isPlaying) return;
        const dt = lastWallClock ? (now - lastWallClock) / 1000 : 0;
        lastWallClock = now;

        // On mobile/iOS Safari, derive clock from active audio/video if playing
        if (activeClockMedia && !activeClockMedia.paused && isFinite(activeClockMedia.currentTime)) {
          if (masterVideo && (cfg.keepSegments || []).length > 0) {
            // Check if masterVideo crossed end of current keepSegment
            const segs = cfg.keepSegments;
            const curSrc = masterVideo.currentTime;
            const activeSegIdx = segs.findIndex((s) => currentVirtualTime >= s.timelineStartSec && currentVirtualTime <= s.timelineEndSec + 0.05);
            if (activeSegIdx >= 0) {
              const seg = segs[activeSegIdx];
              if (curSrc >= seg.sourceEndSec - 0.03) {
                const nextSeg = segs[activeSegIdx + 1];
                if (nextSeg) {
                  masterVideo.currentTime = nextSeg.sourceStartSec;
                  currentVirtualTime = nextSeg.timelineStartSec;
                } else {
                  currentVirtualTime = cfg.durationSec;
                }
              } else {
                currentVirtualTime = seg.timelineStartSec + Math.max(0, curSrc - seg.sourceStartSec);
              }
            } else {
              currentVirtualTime += dt;
            }
          } else {
            currentVirtualTime = activeClockMedia.currentTime;
          }
        } else {
          currentVirtualTime += dt;
        }

        if (currentVirtualTime >= (cfg.durationSec || 15)) {
          currentVirtualTime = 0;
          isPlaying = false;
          triggeredSfx.clear();
          if (activeClockMedia) { try { activeClockMedia.pause(); } catch (e) {} }
          window.__viraliSeek(0);
          window.parent.postMessage({ type: 'ENDED' }, '*');
          return;
        }

        const prevTimeForSfx = lastSfxTime;
        lastSfxTime = currentVirtualTime;
        checkSfxCues(prevTimeForSfx, currentVirtualTime);

        masterTl.time(currentVirtualTime, false);
        updateWordHighlights(currentVirtualTime);
        window.parent.postMessage({ type: 'TIME_UPDATE', timeSec: currentVirtualTime }, '*');
        rafId = requestAnimationFrame(tick);
      }

      let lastSfxTime = 0;

      window.addEventListener('message', function (ev) {
        const msg = ev.data || {};
        if (msg.type === 'SEEK') {
          triggeredSfx.clear();
          lastSfxTime = Number(msg.timeSec) || 0;
          window.__viraliSeek(msg.timeSec);
        } else if (msg.type === 'SET_MUTE') {
          sfxMuted = Boolean(msg.muted);
        } else if (msg.type === 'PLAY') {
          isPlaying = true;
          lastWallClock = performance.now();
          lastSfxTime = currentVirtualTime;
          ensureAudioCtx();
          if (activeClockMedia) {
            activeClockMedia.play().catch(function () {});
          }
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(tick);
        } else if (msg.type === 'PAUSE') {
          isPlaying = false;
          if (activeClockMedia) {
            try { activeClockMedia.pause(); } catch (e) {}
          }
          if (rafId) cancelAnimationFrame(rafId);
        }
      });

      // Notify parent when fonts/frame are ready so preview hides loading shimmer smoothly
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () {
          window.parent.postMessage({ type: 'READY' }, '*');
        }).catch(function () {
          window.parent.postMessage({ type: 'READY' }, '*');
        });
      } else {
        window.parent.postMessage({ type: 'READY' }, '*');
      }

      // Initial seek to frame 0
      window.__viraliSeek(0);
    })();
  </script>
</body>
</html>`;
}
