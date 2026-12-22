export type SourceReferenceType = 'youtube_url' | 'screenshot' | 'video_clip';

export interface SourceReference {
  type: SourceReferenceType;
  url: string;
  title?: string;
}

export interface PacingMetrics {
  avgCutIntervalSec: number;
  speakerOnCameraRatio: number; // 0.0 - 1.0
  zoomFrequencyPerMin: number;
  sfxDensity: 'none' | 'low' | 'medium' | 'high';
  minPauseToCutSec: number;
  anticipationMs: number;
}

export type CaptionAnimationStyle = 'pop' | 'karaoke' | 'typewriter' | 'glow';
export type GsapEasePreset = 'back.out(1.7)' | 'power3.out' | 'elastic.out(1, 0.5)';
export type SfxProfile = 'minimal' | 'punchy' | 'cinematic' | 'none';

export interface SkillDesignTokens {
  themeMode: 'dark' | 'light' | 'glass_translucent' | 'neon_high_contrast';
  palette: {
    backgroundPrimary: string;
    backgroundSecondary: string;
    cardSurface: string;
    cardBorder: string;
    accentPrimary: string;
    accentSecondary: string;
    textPrimary: string;
    textMuted: string;
  };
  googleFonts: {
    heading: string;
    body: string;
    captions: string;
  };
  captionStyle: {
    positionY: number; // percentage from top, e.g. 78-84
    fontSize: number; // px on 1080x1920 canvas
    activeWordColor: string;
    inactiveWordColor: string;
    boxBg: string;
    animation: CaptionAnimationStyle;
    uppercase: boolean;
  };
  cardGeometry: 'rounded_modern' | 'sharp_brutalist' | 'pill_soft' | 'minimal_borderless' | 'hud_tech';
  backgroundPattern:
    | 'aurora_ring'
    | 'tech_grid'
    | 'minimal_dots'
    | 'clean_gradient'
    | 'diagonal_mesh'
    | 'mesh_gradient'
    | 'film_grain'
    | 'paper_texture'
    | 'concentric_waves'
    | 'spotlight_studio';
  gsapEase: GsapEasePreset;
  sfxProfile: SfxProfile;
  styleName?: string;
}

export interface SkillSceneRecipe {
  id: string;
  intentCategory: string;
  triggerKeywords: string[];
  elementType:
    | 'kinetic_quote'
    | 'chart'
    | 'list'
    | 'stat_callout'
    | 'comparison_card'
    | 'tweet_card'
    | 'icon_badge';
  layoutMode: 'floating_hud' | 'split_screen' | 'pip_side_card' | 'full_slide';
  cameraAction?: 'micro_zoom' | 'punch_zoom' | 'scale_to_circle' | 'move_left' | 'split_top_bottom' | 'pip_right' | 'full_screen';
  sfx?: 'whoosh' | 'pop' | 'click' | 'riser' | 'glitch';
  exampleDescription: string;
}

export interface SkillLayoutGrammar {
  talkingHeadModes: Array<'full_screen' | 'pip_circle_left' | 'split_top_bottom' | 'floating_hud' | 'move_left' | 'pip_right'>;
  facelessStrategy: 'ai_broll' | 'stock_broll' | 'motion_typography' | 'hybrid';
  allowReactionGifs: boolean;
}

export type LearnedRuleCategory = 'layout' | 'typography' | 'pacing' | 'audio' | 'broll' | 'colors';

export interface LearnedRule {
  id: string;
  date: string; // ISO date YYYY-MM-DD
  rule: string;
  category: LearnedRuleCategory;
  sourceProjectId?: string;
}

export interface SkillBrandAsset {
  id: string;
  public_url: string;
  asset_type: 'video' | 'audio' | 'image';
  tags?: string[];
  description?: string;
}

export interface UserMontageSkill {
  id: string;
  user_id: string;
  name: string;
  description?: string | null;
  thumbnail_url?: string | null;
  source_refs: SourceReference[];
  skill_markdown: string;
  pacing_metrics: PacingMetrics;
  design_tokens: SkillDesignTokens;
  scene_recipes: SkillSceneRecipe[];
  layout_grammar: SkillLayoutGrammar;
  learned_rules: LearnedRule[];
  brand_asset_ids: string[];
  is_default: boolean;
  is_public: boolean;
  share_slug?: string | null;
  cloned_from_skill_id?: string | null;
  usage_count: number;
  is_system_preset?: boolean;
  created_at?: string;
  updated_at?: string;
}
