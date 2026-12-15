import type { SkillDesignTokens } from './montageSkill';

export type InputMode = 'talking_head' | 'user_voice' | 'ai_voice';

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
  accent?: boolean;
  sourceStartSec?: number;
  sourceEndSec?: number;
}

export interface KeepSegment {
  sourceStartSec: number;
  sourceEndSec: number;
  timelineStartSec: number;
  timelineEndSec: number;
}

export type CameraAction =
  | 'micro_zoom'
  | 'punch_zoom'
  | 'scale_to_circle'
  | 'move_left'
  | 'split_top_bottom'
  | 'pip_right'
  | 'full_screen';

export interface CameraTrackEvent {
  id: string;
  startSec: number;
  durationSec: number;
  action: CameraAction;
  targetScale: number;
  ease?: string;
}

export type BRollSource = 'brand_asset' | 'pexels' | 'flux_ai' | 'ai_video';
export type BRollKenBurns = 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'none';
export type BRollLayout = 'full_screen' | 'split_top' | 'pip_card';
export type TransitionType = 'fade' | 'slide_up' | 'wipe_left' | 'zoom_blur' | 'cut';

export interface BRollClip {
  id: string;
  startSec: number;
  endSec: number;
  mediaType: 'video' | 'image' | 'gif';
  url: string;
  source: BRollSource;
  queryOrPrompt?: string;
  assetId?: string;
  kenBurns?: BRollKenBurns;
  layout: BRollLayout;
  transitionIn?: TransitionType;
}

export type OverlaySceneType =
  | 'kinetic_quote'
  | 'chart'
  | 'list'
  | 'stat_callout'
  | 'comparison_card'
  | 'tweet_card'
  | 'icon_badge'
  | 'custom_html';

export type OverlayLayoutMode = 'floating_hud' | 'split_screen' | 'pip_side_card' | 'full_slide';

export interface CustomHtmlBlock {
  html: string;
  css: string;
  gsapScript: string;
}

export interface MotionOverlayScene {
  id: string;
  startSec: number;
  endSec: number;
  type: OverlaySceneType;
  layoutMode: OverlayLayoutMode;
  visualSeed: number;
  chartVariant?: 'vertical_bars' | 'horizontal_progress' | 'radial_gauge';
  props: {
    title?: string;
    subtitle?: string;
    items?: string[];
    values?: number[];
    labels?: string[];
    iconName?: string;
    author?: string;
    handle?: string;
    avatarUrl?: string;
    text?: string;
    quoteText?: string;
    highlightKeywords?: string[];
    statValue?: string;
    statLabel?: string;
    beforeTitle?: string;
    beforeValue?: string;
    beforeText?: string;
    afterTitle?: string;
    afterValue?: string;
    afterText?: string;
  };
  customHtmlBlock?: CustomHtmlBlock;
}

export type SfxType = 'whoosh' | 'pop' | 'click' | 'riser' | 'glitch';

export interface SfxEvent {
  id: string;
  timeSec: number;
  type: SfxType;
  volume: number; // 0.0 - 1.0
}

export interface AudioConfig {
  masterAudioUrl: string;
  masterVideoUrl?: string;
  keepSegments?: KeepSegment[];
  ttsTier?: 'standard' | 'premium' | 'byok';
  musicUrl?: string;
  musicVolume: number;
  duckingLevel: number;
  sfxEvents: SfxEvent[];
}

export interface TimelineQaReport {
  passed: boolean;
  score: number;
  issues: string[];
  autoFixed: string[];
}

export interface ViraliTimeline {
  version: '1.0';
  width: 1080;
  height: 1920;
  fps: 30 | 60;
  durationSec: number;
  inputMode: InputMode;
  skillId?: string;
  watermark: boolean;
  includeSubtitles: boolean;
  designTokens: SkillDesignTokens;
  words: WordTiming[];
  audio: AudioConfig;
  cameraTrack: CameraTrackEvent[];
  bRollTrack: BRollClip[];
  overlayScenes: MotionOverlayScene[];
  qaReport?: TimelineQaReport;
}
