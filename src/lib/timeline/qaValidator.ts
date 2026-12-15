import type { PacingMetrics } from '@/lib/types/montageSkill';
import type {
  CustomHtmlBlock,
  MotionOverlayScene,
  TimelineQaReport,
  ViraliTimeline,
} from '@/lib/types/viraliTimeline';

const DEFAULT_ALLOWED_HOSTS = [
  'pexels.com',
  'images.pexels.com',
  'videos.pexels.com',
  'supabase.co',
  'r2.dev',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'fal.media',
  'v3.fal.media',
];

export function getAllowedMediaHosts(): string[] {
  const envHosts = (process.env.ALLOWED_MEDIA_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_HOSTS, ...envHosts]));
}

export function isAllowedHttpsUrl(rawUrl: string, allowedHosts = getAllowedMediaHosts()): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();

    // Block localhost and private IP literals
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }

    return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

const FORBIDDEN_HTML_PATTERNS: RegExp[] = [
  /<script\b/i,
  /<iframe\b/i,
  /<object\b/i,
  /<embed\b/i,
  /\bon[a-z]+\s*=/i,
  /javascript\s*:/i,
  /\bfetch\s*\(/i,
  /\bXMLHttpRequest\b/i,
  /\blocalStorage\b/i,
  /\bsessionStorage\b/i,
  /document\s*\.\s*cookie/i,
  /window\s*\.\s*(top|parent|opener)/i,
  /\beval\s*\(/i,
  /\bnew\s+Function\s*\(/i,
  /\bimport\s*\(/i,
];

export function sanitizeCustomHtmlBlock(block: CustomHtmlBlock): {
  safe: boolean;
  sanitized: CustomHtmlBlock;
  violations: string[];
} {
  const violations: string[] = [];
  const combined = `${block.html || ''}\n${block.css || ''}\n${block.gsapScript || ''}`;

  for (const pat of FORBIDDEN_HTML_PATTERNS) {
    if (pat.test(combined)) {
      violations.push(`Blocked unsafe pattern: ${pat.source}`);
    }
  }

  // Verify any external URLs inside CSS/HTML belong to allowed hosts
  const urlMatches = combined.match(/https?:\/\/[^\s"'`<>)]+/gi) || [];
  for (const foundUrl of urlMatches) {
    if (!isAllowedHttpsUrl(foundUrl)) {
      violations.push(`Blocked non-whitelisted URL: ${foundUrl}`);
    }
  }

  if (violations.length > 0) {
    return {
      safe: false,
      violations,
      sanitized: { html: '', css: '', gsapScript: '' },
    };
  }

  return {
    safe: true,
    violations: [],
    sanitized: {
      html: String(block.html || ''),
      css: String(block.css || ''),
      gsapScript: String(block.gsapScript || ''),
    },
  };
}

function hasValidOverlayProps(scene: MotionOverlayScene): boolean {
  const p = scene.props || {};
  switch (scene.type) {
    case 'list':
      return Array.isArray(p.items) && p.items.length > 0;
    case 'chart':
      return Array.isArray(p.values) && p.values.length > 0;
    case 'stat_callout':
      return Boolean(p.statValue);
    case 'comparison_card':
      return Boolean(p.beforeValue || p.beforeText || p.afterValue || p.afterText);
    case 'kinetic_quote':
    case 'tweet_card':
      return Boolean(p.quoteText || p.text || p.title);
    case 'icon_badge':
      return Boolean(p.title || p.iconName);
    case 'custom_html':
      return Boolean(scene.customHtmlBlock?.html);
    default:
      return true;
  }
}

export function validateAndFixTimeline(
  timeline: ViraliTimeline,
  pacing?: Partial<PacingMetrics>,
  options: { applyAnticipation?: boolean } = {}
): ViraliTimeline {
  const issues: string[] = [];
  const autoFixed: string[] = [];
  const durationSec = Math.max(2, Number(timeline.durationSec) || 15);
  const anticipationSec = options.applyAnticipation === false ? 0 : (pacing?.anticipationMs ?? 150) / 1000;
  const avgCutSec = Math.max(1.5, Number(pacing?.avgCutIntervalSec) || 3.5);

  // 1. Validate & sanitize overlay scenes
  const validOverlays: MotionOverlayScene[] = [];
  for (const rawScene of timeline.overlayScenes || []) {
    if (!hasValidOverlayProps(rawScene)) {
      issues.push(`Dropped empty overlay scene ${rawScene.id} (${rawScene.type})`);
      continue;
    }

    let scene = { ...rawScene };
    if (scene.type === 'custom_html' && scene.customHtmlBlock) {
      const check = sanitizeCustomHtmlBlock(scene.customHtmlBlock);
      if (!check.safe) {
        issues.push(`Sanitizer blocked custom_html ${scene.id}: ${check.violations.join('; ')}`);
        continue;
      }
      scene.customHtmlBlock = check.sanitized;
    }

    const startSec = Math.max(0, Number(scene.startSec) - anticipationSec);
    const endSec = Math.min(durationSec, Math.max(startSec + 1.2, Number(scene.endSec)));
    if (startSec >= durationSec - 0.3) continue;

    // Prevent overlap with previous overlay
    const prev = validOverlays[validOverlays.length - 1];
    if (prev && startSec < prev.endSec) {
      const shiftedStart = Number((prev.endSec + 0.08).toFixed(2));
      if (shiftedStart + 1.0 <= durationSec) {
        autoFixed.push(`Shifted overlapping overlay ${scene.id} to ${shiftedStart}s`);
        scene.startSec = shiftedStart;
        scene.endSec = Math.min(durationSec, Math.max(shiftedStart + 1.4, endSec));
      } else {
        issues.push(`Dropped overlapping overlay ${scene.id}`);
        continue;
      }
    } else {
      scene.startSec = Number(startSec.toFixed(3));
      scene.endSec = Number(endSec.toFixed(3));
    }

    validOverlays.push(scene);
  }

  // 2. Validate B-Roll URLs and bounds
  const validBRolls = (timeline.bRollTrack || [])
    .filter((clip) => {
      if (!clip.url) return false;
      const start = Math.max(0, Number(clip.startSec) || 0);
      const end = Math.min(durationSec, Number(clip.endSec) || start + 3);
      return end > start + 0.2;
    })
    .map((clip) => ({
      ...clip,
      startSec: Number(Math.max(0, clip.startSec).toFixed(3)),
      endSec: Number(Math.min(durationSec, clip.endSec).toFixed(3)),
    }))
    .sort((a, b) => a.startSec - b.startSec);

  // 3. Enforce pacing on cameraTrack in talking_head mode (never leave long static stretches)
  const cameraTrack = [...(timeline.cameraTrack || [])]
    .filter((c) => c.startSec < durationSec && c.durationSec > 0.2)
    .sort((a, b) => a.startSec - b.startSec);

  if (timeline.inputMode === 'talking_head') {
    let cursor = 0;
    const filledCuts = [...cameraTrack];
    while (cursor < durationSec - 1.5) {
      const covered = filledCuts.some(
        (c) => cursor >= c.startSec - 0.3 && cursor < c.startSec + c.durationSec
      );
      if (!covered) {
        const segDur = Math.min(avgCutSec, durationSec - cursor);
        filledCuts.push({
          id: `auto_cam_${Math.round(cursor * 10)}`,
          startSec: Number(cursor.toFixed(2)),
          durationSec: Number(segDur.toFixed(2)),
          action: cursor === 0 ? 'punch_zoom' : 'micro_zoom',
          targetScale: cursor === 0 ? 1.1 : 1.03,
        });
        autoFixed.push(`Added pacing camera motion at ${cursor.toFixed(1)}s`);
      }
      cursor += avgCutSec;
    }
    filledCuts.sort((a, b) => a.startSec - b.startSec);
    cameraTrack.splice(0, cameraTrack.length, ...filledCuts);
  }

  // 4. In faceless modes (user_voice / ai_voice), ensure no dead visual holes > 2s
  if (timeline.inputMode !== 'talking_head') {
    let t = 0;
    while (t < durationSec - 1.0) {
      const hasBRoll = validBRolls.some((b) => t >= b.startSec && t < b.endSec);
      const hasFullOverlay = validOverlays.some(
        (o) => t >= o.startSec && t < o.endSec && (o.layoutMode === 'full_slide' || o.layoutMode === 'floating_hud')
      );
      if (!hasBRoll && !hasFullOverlay) {
        // Insert kinetic quote from nearest spoken words so screen is never empty
        const segEnd = Math.min(durationSec, t + Math.min(3.5, avgCutSec));
        const wordsInWindow = (timeline.words || [])
          .filter((w) => w.startSec >= t && w.startSec <= segEnd)
          .slice(0, 5)
          .map((w) => w.word);
        if (wordsInWindow.length > 0) {
          validOverlays.push({
            id: `auto_gap_quote_${Math.round(t * 10)}`,
            startSec: Number(t.toFixed(2)),
            endSec: Number(segEnd.toFixed(2)),
            type: 'kinetic_quote',
            layoutMode: 'floating_hud',
            visualSeed: Math.round(t * 13) % 100,
            props: {
              quoteText: wordsInWindow.join(' '),
              highlightKeywords: [wordsInWindow[wordsInWindow.length - 1]],
            },
          });
          autoFixed.push(`Filled faceless visual gap at ${t.toFixed(1)}s-${segEnd.toFixed(1)}s`);
        }
      }
      t += 2.0;
    }
    validOverlays.sort((a, b) => a.startSec - b.startSec);
  }

  // 5. Clamp SFX timings
  const sfxEvents = (timeline.audio?.sfxEvents || [])
    .filter((s) => s.timeSec >= 0 && s.timeSec <= durationSec)
    .map((s) => ({
      ...s,
      timeSec: Number(Math.max(0, s.timeSec - anticipationSec).toFixed(3)),
    }));

  const score = Math.max(0, 100 - issues.length * 15);
  const qaReport: TimelineQaReport = {
    passed: issues.length === 0,
    score,
    issues,
    autoFixed,
  };

  return {
    ...timeline,
    durationSec,
    cameraTrack,
    bRollTrack: validBRolls,
    overlayScenes: validOverlays,
    audio: {
      ...timeline.audio,
      sfxEvents,
    },
    qaReport,
  };
}
