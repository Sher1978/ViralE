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

function groupWordsIntoCaptionChunks(words: WordTiming[], maxWordsPerChunk = 3): CaptionChunk[] {
  if (!Array.isArray(words) || words.length === 0) return [];
  const chunks: CaptionChunk[] = [];
  let buf: WordTiming[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    buf.push(w);
    const next = words[i + 1];
    const gap = next ? next.startSec - w.endSec : 99;
    const endsSentence = /[.!?]$/.test(w.word);

    if (buf.length >= maxWordsPerChunk || gap > 0.45 || endsSentence) {
      chunks.push({
        id: `cap_${chunks.length}`,
        startSec: buf[0].startSec,
        endSec: buf[buf.length - 1].endSec,
        words: buf,
      });
      buf = [];
    }
  }

  if (buf.length > 0) {
    chunks.push({
      id: `cap_${chunks.length}`,
      startSec: buf[0].startSec,
      endSec: buf[buf.length - 1].endSec,
      words: buf,
    });
  }

  return chunks;
}

function buildBackgroundPatternCss(pattern: string, accent: string, secondary: string): string {
  switch (pattern) {
    case 'tech_grid':
      return `background-image: linear-gradient(${accent}14 1px, transparent 1px), linear-gradient(90deg, ${accent}14 1px, transparent 1px); background-size: 64px 64px;`;
    case 'minimal_dots':
      return `background-image: radial-gradient(${accent}28 2px, transparent 2px); background-size: 40px 40px;`;
    case 'diagonal_mesh':
      return `background-image: repeating-linear-gradient(45deg, ${accent}0d 0, ${accent}0d 2px, transparent 2px, transparent 36px);`;
    case 'aurora_ring':
      return `background: radial-gradient(circle at 50% 30%, ${accent}24 0%, transparent 52%), radial-gradient(circle at 80% 80%, ${secondary}1e 0%, transparent 45%);`;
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

  const patternCss = buildBackgroundPatternCss(
    tokens.backgroundPattern,
    tokens.palette.accentPrimary,
    tokens.palette.accentSecondary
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

  // Layer 1: Overlays HTML
  const overlaysHtml = (timeline.overlayScenes || [])
    .map((scene) => renderOverlaySceneHtml(scene, tokens))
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
          <div style="background:${escapeHtml(capStyle.boxBg)};padding:18px 34px;border-radius:24px;border:2px solid ${escapeHtml(
        tokens.palette.cardBorder
      )};backdrop-filter:blur(12px);font-family:'${escapeHtml(
        tokens.googleFonts.captions
      )}',sans-serif;font-size:${capStyle.fontSize}px;font-weight:900;line-height:1.22;text-align:center;box-shadow:0 18px 45px rgba(0,0,0,0.65);text-shadow:0 3px 10px rgba(0,0,0,0.75);">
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
        } playsinline preload="auto" crossorigin="anonymous" style="width:100%;height:100%;object-fit:cover;transform-origin:center center;"></video>`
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
      background: #020408;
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
      transform-origin: center center;
    }
  </style>
</head>
<body data-mode="${mode}" data-duration="${timeline.durationSec.toFixed(3)}" data-fps="${timeline.fps}">
  <div id="stage-root" data-composition-id="root" data-width="1080" data-height="1920" data-fps="${timeline.fps}" data-duration="${timeline.durationSec.toFixed(3)}">
    <div id="bg-pattern"></div>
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

      // 1. Camera cuts on speaker layer
      (cfg.cameraTrack || []).forEach((cut) => {
        const dur = Math.max(0.25, cut.durationSec || 2.5);
        if (cut.action === 'micro_zoom') {
          masterTl.fromTo(
            speakerLayer,
            { scale: 1, xPercent: 0, borderRadius: '0px' },
            { scale: cut.targetScale || 1.03, xPercent: 0, borderRadius: '0px', duration: dur, ease: 'none' },
            cut.startSec
          );
        } else if (cut.action === 'punch_zoom') {
          masterTl.fromTo(
            speakerLayer,
            { scale: 1, xPercent: 0, borderRadius: '0px' },
            { scale: cut.targetScale || 1.12, xPercent: 0, borderRadius: '0px', duration: Math.min(0.45, dur), ease: easeName },
            cut.startSec
          );
        } else if (cut.action === 'scale_to_circle') {
          masterTl.to(
            speakerLayer,
            { scale: 0.44, xPercent: -24, borderRadius: '50%', duration: 0.45, ease: easeName },
            cut.startSec
          );
          masterTl.to(
            speakerLayer,
            { scale: 1, xPercent: 0, borderRadius: '0px', duration: 0.35, ease: 'power2.out' },
            cut.startSec + Math.max(0.5, dur - 0.35)
          );
        } else if (cut.action === 'split_top_bottom') {
          masterTl.to(
            speakerLayer,
            { yPercent: 24, scale: 0.92, borderRadius: '28px', duration: 0.4, ease: easeName },
            cut.startSec
          );
          masterTl.to(
            speakerLayer,
            { yPercent: 0, scale: 1, borderRadius: '0px', duration: 0.35, ease: 'power2.out' },
            cut.startSec + Math.max(0.5, dur - 0.35)
          );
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

      // 3. Overlay scenes entrance/exit
      document.querySelectorAll('.overlay-scene').forEach((el) => {
        const start = parseFloat(el.dataset.start || '0');
        const dur = parseFloat(el.dataset.duration || '3');
        const sceneId = el.dataset.sceneId;

        masterTl.fromTo(
          el,
          { opacity: 0, y: 42, scale: 0.92 },
          { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: easeName },
          start
        );
        masterTl.to(
          el,
          { opacity: 0, y: -24, scale: 0.96, duration: 0.25, ease: 'power2.in' },
          Math.max(start + 0.4, start + dur - 0.25)
        );

        // Stagger list rows or chart bars if present
        const rows = el.querySelectorAll('.list-row');
        if (rows.length > 0) {
          masterTl.fromTo(
            rows,
            { opacity: 0, x: -30 },
            { opacity: 1, x: 0, duration: 0.3, stagger: 0.12, ease: easeName },
            start + 0.1
          );
        }

        const barsV = el.querySelectorAll('.chart-bar-v');
        if (barsV.length > 0) {
          masterTl.fromTo(
            barsV,
            { scaleY: 0, transformOrigin: 'bottom center' },
            { scaleY: 1, duration: 0.45, stagger: 0.08, ease: easeName },
            start + 0.1
          );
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
          if (activeClockMedia) { try { activeClockMedia.pause(); } catch (e) {} }
          window.__viraliSeek(0);
          window.parent.postMessage({ type: 'ENDED' }, '*');
          return;
        }

        masterTl.time(currentVirtualTime, false);
        updateWordHighlights(currentVirtualTime);
        window.parent.postMessage({ type: 'TIME_UPDATE', timeSec: currentVirtualTime }, '*');
        rafId = requestAnimationFrame(tick);
      }

      window.addEventListener('message', function (ev) {
        const msg = ev.data || {};
        if (msg.type === 'SEEK') {
          window.__viraliSeek(msg.timeSec);
        } else if (msg.type === 'PLAY') {
          isPlaying = true;
          lastWallClock = performance.now();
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

      // Initial seek to frame 0
      window.__viraliSeek(0);
    })();
  </script>
</body>
</html>`;
}
