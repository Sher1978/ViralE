export interface AudienceSegment {
  id: string;
  label: string;
  pains: string;
  desires: string;
  clientQuotes: string[];
}

export interface ProofItem {
  id: string;
  type: 'case' | 'personal_story' | 'failure' | 'fact';
  title: string;
  metricOrDetail: string;
  context: string;
}

export interface VoiceProfile {
  tone: string;
  speakingStyle: string;
  signaturePhrases: string[];
  sampleTranscripts: string[];
}

export interface ObjectionItem {
  id: string;
  objection: string;
  reframe: string;
}

export interface ExpertOffer {
  leadMagnet: string;
  keywordCta: string;
  mainProduct: string;
  fomoTrigger: string;
  mainEnemy: string;
}

export interface RawSourceMeta {
  id: string;
  kind: 'file' | 'text' | 'legacy_storybrand' | 'legacy_dna';
  filename?: string;
  addedAt: string;
  excerpt: string;
}

export interface ExpertProfile {
  id: string;
  user_id: string;
  name: string;
  is_default: boolean;
  niche: string;
  audience_segments: AudienceSegment[];
  proof_bank: ProofItem[];
  voice_profile: VoiceProfile;
  anti_slop_list: string[];
  objections: ObjectionItem[];
  offer: ExpertOffer;
  raw_sources: RawSourceMeta[];
  completeness_score: number;
  created_at?: string;
  updated_at?: string;
}

export type HuntStage = 1 | 2 | 3 | 4 | 5;

export type TrizLevel = 'detail' | 'system' | 'market';
export type TrizTime = 'past' | 'present' | 'future';
export type AngleCell = `${TrizLevel}_${TrizTime}`;

export type TemplateCategory =
  | 'fomo'
  | 'case'
  | 'myth'
  | 'provocation'
  | 'listicle'
  | 'story'
  | 'explainer'
  | 'objection';

export interface ScriptTemplate {
  id: string;
  user_id?: string | null;
  is_system: boolean;
  slug?: string | null;
  category: TemplateCategory;
  name: string;
  description: string;
  recommended_hunt_stages: HuntStage[];
  structure_json: {
    hook_formula?: string;
    tension?: string;
    reveal?: string;
    proof_slot?: string;
    cta_formula?: string;
  };
  example_hook: string;
  usage_count?: number;
}

export const DEFAULT_ANTI_SLOP_WORDS: string[] = [
  'в 2026 году',
  '90% экспертов',
  'учёные доказали',
  'ученые доказали',
  'подписывайся',
  'привет, друзья',
  'в этом видео я расскажу',
  'секретный секрет',
  'волшебная таблетка',
  'позвольте объяснить',
  'шизоидная',
  'истероид',
];
