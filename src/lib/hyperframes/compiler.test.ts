import { describe, it, expect } from 'vitest';
import { compileTimelineToHyperframesHtml } from './compiler';
import { SYSTEM_SKILL_PRESETS } from '@/lib/skills/systemPresets';
import { buildDemoTimelineForSkill } from '@/lib/skills/skillService';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

describe('HyperFrames Compiler', () => {
  it('compiles a valid 1080x1920 HyperFrames HTML document with GSAP and seek hooks', () => {
    const preset = SYSTEM_SKILL_PRESETS[1]; // Hormozi
    const demo = buildDemoTimelineForSkill(preset);
    const html = compileTimelineToHyperframesHtml(demo, { mode: 'render' });

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('data-composition-id="root"');
    expect(html).toContain('window.__timelines["root"]');
    expect(html).toContain('width: 1080px');
    expect(html).toContain('height: 1920px');
    expect(html).toContain('gsap.min.js');
    expect(html).toContain('window.__viraliSeek');
    expect(html).toContain('data-start=');
    expect(html).toContain('data-duration=');
    expect(html).toContain('caption-chunk');
    expect(html).not.toContain('VIRALI AI</div>');
  });

  it('includes watermark for free tier and all 7 overlay templates', () => {
    const preset = SYSTEM_SKILL_PRESETS[0];
    const fullTimeline: ViraliTimeline = {
      version: '1.0',
      width: 1080,
      height: 1920,
      fps: 30,
      durationSec: 12,
      inputMode: 'talking_head',
      watermark: true,
      includeSubtitles: true,
      designTokens: preset.design_tokens,
      words: [{ word: 'Привет', startSec: 0.1, endSec: 0.5 }],
      audio: {
        masterAudioUrl: 'https://pub-1.r2.dev/v.mp4',
        masterVideoUrl: 'https://pub-1.r2.dev/v.mp4',
        musicVolume: 0.2,
        duckingLevel: 0.3,
        sfxEvents: [],
      },
      cameraTrack: [{ id: 'c1', startSec: 0, durationSec: 3, action: 'punch_zoom', targetScale: 1.12 }],
      bRollTrack: [],
      overlayScenes: [
        { id: 'o1', startSec: 0.2, endSec: 1.5, type: 'kinetic_quote', layoutMode: 'floating_hud', visualSeed: 1, props: { quoteText: 'Quote' } },
        { id: 'o2', startSec: 1.6, endSec: 3.0, type: 'chart', layoutMode: 'split_screen', visualSeed: 2, props: { title: 'Chart', values: [20, 80] } },
        { id: 'o3', startSec: 3.1, endSec: 4.5, type: 'list', layoutMode: 'floating_hud', visualSeed: 3, props: { items: ['A', 'B'] } },
        { id: 'o4', startSec: 4.6, endSec: 6.0, type: 'stat_callout', layoutMode: 'floating_hud', visualSeed: 4, props: { statValue: '5x', statLabel: 'ROI' } },
        { id: 'o5', startSec: 6.1, endSec: 7.5, type: 'comparison_card', layoutMode: 'split_screen', visualSeed: 5, props: { beforeValue: '10h', afterValue: '5m' } },
        { id: 'o6', startSec: 7.6, endSec: 9.0, type: 'tweet_card', layoutMode: 'floating_hud', visualSeed: 6, props: { text: 'Post', author: 'Ali' } },
        { id: 'o7', startSec: 9.1, endSec: 10.5, type: 'icon_badge', layoutMode: 'floating_hud', visualSeed: 7, props: { title: 'Fast' } },
      ],
    };

    const html = compileTimelineToHyperframesHtml(fullTimeline, { mode: 'preview' });
    expect(html).toContain('VIRALI AI</div>');
    expect(html).toContain('id="master-video"');
    expect(html).toContain('data-type="chart"');
    expect(html).toContain('data-type="comparison_card"');
    expect(html).toContain('data-type="tweet_card"');
    expect(html).not.toContain("borderRadius: '50%'");
  });

  it('renders light theme presets cleanly without hardcoded dark body or overlay fallbacks', () => {
    const lightPreset = SYSTEM_SKILL_PRESETS.find((p) => p.design_tokens.themeMode === 'light')!;
    expect(lightPreset).toBeTruthy();
    const demo = buildDemoTimelineForSkill(lightPreset);
    const html = compileTimelineToHyperframesHtml(demo, { mode: 'preview' });

    expect(html).toContain('data-theme-mode="light"');
    expect(html).toContain(`background: ${lightPreset.design_tokens.palette.backgroundPrimary}`);
    expect(html).not.toContain('rgba(4,7,18,0.58)');
    expect(html).not.toContain("borderRadius: '50%'");
  });

  it('supports new procedural background patterns across presets', () => {
    const patterns = ['mesh_gradient', 'film_grain', 'paper_texture', 'concentric_waves', 'spotlight_studio'] as const;
    for (const pattern of patterns) {
      const base = SYSTEM_SKILL_PRESETS[0];
      const timeline = buildDemoTimelineForSkill({
        ...base,
        design_tokens: { ...base.design_tokens, backgroundPattern: pattern },
      });
      const html = compileTimelineToHyperframesHtml(timeline, { mode: 'preview' });
      expect(html).toContain('#bg-pattern');
      expect(html.length).toBeGreaterThan(2000);
    }
  });

  it('avoids leaving dangling Russian prepositions at the end of caption chunks', () => {
    const base = SYSTEM_SKILL_PRESETS[0];
    const timeline: ViraliTimeline = {
      ...buildDemoTimelineForSkill(base),
      words: [
        { word: 'Мы', startSec: 0.1, endSec: 0.3 },
        { word: 'работаем', startSec: 0.3, endSec: 0.8 },
        { word: 'с', startSec: 0.8, endSec: 0.9 },
        { word: 'масштабированием', startSec: 0.9, endSec: 1.6 },
        { word: 'бизнеса', startSec: 1.6, endSec: 2.1 },
      ],
    };
    const html = compileTimelineToHyperframesHtml(timeline, { mode: 'preview' });
    // Extract caption chunk JSON payload inside #virali-timeline-data
    const match = html.match(/id="virali-timeline-data">([\s\S]*?)<\/script>/);
    expect(match).toBeTruthy();
    const payload = JSON.parse(match![1]);
    expect(payload.captionChunks.length).toBeGreaterThanOrEqual(2);
    const firstChunkLastWord = payload.captionChunks[0].words[payload.captionChunks[0].words.length - 1].word.toLowerCase();
    expect(firstChunkLastWord).not.toBe('с');
  });

  it('includes WebAudio SFX playback and READY handshake hooks for preview mode', () => {
    const preset = SYSTEM_SKILL_PRESETS[0];
    const demo = buildDemoTimelineForSkill(preset);
    const html = compileTimelineToHyperframesHtml(demo, { mode: 'preview' });
    expect(html).toContain('function playSfx(');
    expect(html).toContain('function checkSfxCues(');
    expect(html).toContain("msg.type === 'SET_MUTE'");
    expect(html).toContain("type: 'READY'");
  });
});
