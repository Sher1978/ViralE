import { describe, it, expect } from 'vitest';
import { isAllowedHttpsUrl, sanitizeCustomHtmlBlock, validateAndFixTimeline } from './qaValidator';
import { SYSTEM_SKILL_PRESETS } from '@/lib/skills/systemPresets';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

describe('QA Validator & Security Sanitizer', () => {
  it('blocks private IPs, localhost, and untrusted hosts for SSRF protection', () => {
    expect(isAllowedHttpsUrl('https://images.pexels.com/photos/123.jpeg')).toBe(true);
    expect(isAllowedHttpsUrl('http://images.pexels.com/photos/123.jpeg')).toBe(false);
    expect(isAllowedHttpsUrl('https://localhost:3000/secret')).toBe(false);
    expect(isAllowedHttpsUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedHttpsUrl('https://10.0.0.5/internal')).toBe(false);
    expect(isAllowedHttpsUrl('https://evil-attacker.xyz/payload.mp4')).toBe(false);
  });

  it('blocks unsafe patterns in customHtmlBlock', () => {
    const bad = sanitizeCustomHtmlBlock({
      html: '<div onclick="alert(1)">Hi</div><script>fetch("/steal")</script>',
      css: '.x { color: red; }',
      gsapScript: 'document.cookie',
    });
    expect(bad.safe).toBe(false);
    expect(bad.violations.length).toBeGreaterThanOrEqual(2);

    const good = sanitizeCustomHtmlBlock({
      html: '<div class="badge">+300%</div>',
      css: '.badge { color: #FACC15; font-size: 64px; }',
      gsapScript: 'tl.from(root.querySelector(".badge"), { scale: 0.8, duration: 0.4 });',
    });
    expect(good.safe).toBe(true);
  });

  it('drops empty overlays, prevents overlaps, and fills faceless visual gaps', () => {
    const preset = SYSTEM_SKILL_PRESETS[0];
    const timeline: ViraliTimeline = {
      version: '1.0',
      width: 1080,
      height: 1920,
      fps: 30,
      durationSec: 8,
      inputMode: 'ai_voice',
      watermark: false,
      includeSubtitles: true,
      designTokens: preset.design_tokens,
      words: [
        { word: 'Первый', startSec: 0.2, endSec: 0.6 },
        { word: 'тезис', startSec: 0.6, endSec: 1.0 },
        { word: 'ролика', startSec: 3.5, endSec: 4.1 },
      ],
      audio: { masterAudioUrl: 'https://pub-1.r2.dev/a.mp3', musicVolume: 0.2, duckingLevel: 0.3, sfxEvents: [] },
      cameraTrack: [],
      bRollTrack: [],
      overlayScenes: [
        { id: 'empty_list', startSec: 0.5, endSec: 2, type: 'list', layoutMode: 'floating_hud', visualSeed: 1, props: { items: [] } },
        { id: 'stat_1', startSec: 1.0, endSec: 3.0, type: 'stat_callout', layoutMode: 'floating_hud', visualSeed: 2, props: { statValue: '10x', statLabel: 'Speed' } },
        { id: 'stat_2', startSec: 2.0, endSec: 4.0, type: 'stat_callout', layoutMode: 'floating_hud', visualSeed: 3, props: { statValue: '99%', statLabel: 'Accuracy' } },
      ],
    };

    const validated = validateAndFixTimeline(timeline, preset.pacing_metrics);
    expect(validated.overlayScenes.some((s) => s.id === 'empty_list')).toBe(false);
    const s1 = validated.overlayScenes.find((s) => s.id === 'stat_1')!;
    const s2 = validated.overlayScenes.find((s) => s.id === 'stat_2')!;
    expect(s2.startSec).toBeGreaterThanOrEqual(s1.endSec);
    expect(validated.qaReport?.autoFixed.length).toBeGreaterThan(0);
  });
});
