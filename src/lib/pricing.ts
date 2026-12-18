import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

export type PlanId = 'free' | 'creator' | 'pro' | 'agency';
export type LegacyPlanId = PlanId | 'starter' | 'scale' | 'superadmin' | string;

export interface PlanConfig {
  id: PlanId;
  name: string;
  priceUsd: number;
  starsPrice: number; // Includes ~38% Telegram/AppStore commission adjustment
  monthlyCredits: number;
  maxSkills: number;
  maxExpertProfiles: number;
  maxResolution: '720p' | '1080p' | '4k';
  maxFps: 30 | 60;
  watermark: boolean;
  features: {
    voiceMode: boolean;
    aiImagesBroll: boolean;
    aiVideoBroll: boolean;
    elevenLabsTts: boolean;
    skillChatRefine: boolean;
    customHtmlSceneL2: boolean;
    byok: boolean;
    priorityQueue: boolean;
  };
  popular?: boolean;
}

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    priceUsd: 0,
    starsPrice: 0,
    monthlyCredits: 60,
    maxSkills: 0, // Only built-in system presets
    maxExpertProfiles: 1,
    maxResolution: '720p',
    maxFps: 30,
    watermark: true,
    features: {
      voiceMode: false,
      aiImagesBroll: false,
      aiVideoBroll: false,
      elevenLabsTts: false,
      skillChatRefine: false,
      customHtmlSceneL2: false,
      byok: false,
      priorityQueue: false,
    },
  },
  creator: {
    id: 'creator',
    name: 'Creator',
    priceUsd: 19,
    starsPrice: 1450,
    monthlyCredits: 600,
    maxSkills: 2,
    maxExpertProfiles: 1,
    maxResolution: '1080p',
    maxFps: 30,
    watermark: false,
    features: {
      voiceMode: true,
      aiImagesBroll: false,
      aiVideoBroll: false,
      elevenLabsTts: false,
      skillChatRefine: true,
      customHtmlSceneL2: false,
      byok: false,
      priorityQueue: false,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro Studio',
    priceUsd: 49,
    starsPrice: 3750,
    monthlyCredits: 1800,
    maxSkills: 10,
    maxExpertProfiles: 3,
    maxResolution: '1080p',
    maxFps: 60,
    watermark: false,
    popular: true,
    features: {
      voiceMode: true,
      aiImagesBroll: true,
      aiVideoBroll: false,
      elevenLabsTts: true,
      skillChatRefine: true,
      customHtmlSceneL2: false,
      byok: true,
      priorityQueue: true,
    },
  },
  agency: {
    id: 'agency',
    name: 'Agency / Team',
    priceUsd: 149,
    starsPrice: 11400,
    monthlyCredits: 6000,
    maxSkills: 50,
    maxExpertProfiles: 10,
    maxResolution: '4k',
    maxFps: 60,
    watermark: false,
    features: {
      voiceMode: true,
      aiImagesBroll: true,
      aiVideoBroll: true,
      elevenLabsTts: true,
      skillChatRefine: true,
      customHtmlSceneL2: true,
      byok: true,
      priorityQueue: true,
    },
  },
};

export interface TopUpPackage {
  id: string;
  credits: number;
  priceUsd: number;
  starsPrice: number;
  approxVideos: number;
}

export const TOP_UP_PACKAGES: TopUpPackage[] = [
  { id: 'topup_250', credits: 250, priceUsd: 9, starsPrice: 700, approxVideos: 7 },
  { id: 'topup_750', credits: 750, priceUsd: 24, starsPrice: 1850, approxVideos: 22 },
  { id: 'topup_2500', credits: 2500, priceUsd: 69, starsPrice: 5300, approxVideos: 75 },
];

export const OPERATION_COSTS = {
  SKILL_EXTRACT: 15,
  SKILL_CHAT_REFINE: 2,
  DIRECTOR_PATCH: 2,
  RENDER_TALKING_HEAD_60S: 30,
  RENDER_VOICE_STOCK_60S: 35,
  RENDER_VOICE_AI_IMAGES_60S: 55,
  EXTRA_30S_SURCHARGE: 15,
  ADDON_TTS_STANDARD: 10,
  ADDON_TTS_ELEVENLABS: 25,
  ADDON_AI_VIDEO_BROLL_CLIP: 25,
  CUSTOM_HTML_SCENE_L2: 100,
} as const;

export const LEGACY_PLAN_CREDITS = {
  starter: PLANS.creator.monthlyCredits,
  creator: PLANS.creator.monthlyCredits,
  pro: PLANS.pro.monthlyCredits,
  scale: PLANS.agency.monthlyCredits,
  agency: PLANS.agency.monthlyCredits,
} as const;

export function normalizePlanId(rawTier?: LegacyPlanId | null): PlanId {
  const tier = String(rawTier || 'free').toLowerCase().trim();
  if (tier === 'superadmin' || tier === 'scale' || tier === 'agency') return 'agency';
  if (tier === 'pro' || tier === 'premium') return 'pro';
  if (tier === 'starter' || tier === 'creator') return 'creator';
  return 'free';
}

export function getPlanConfig(rawTier?: LegacyPlanId | null): PlanConfig {
  return PLANS[normalizePlanId(rawTier)];
}

export function isSuperAdminTier(rawTier?: LegacyPlanId | null): boolean {
  return String(rawTier || '').toLowerCase().trim() === 'superadmin';
}

export interface ByokFlags {
  elevenlabs?: boolean;
  openai?: boolean;
  anthropic?: boolean;
  gemini?: boolean;
}

export interface RenderCostResult {
  totalCredits: number;
  breakdown: Record<string, number>;
}

/**
 * Computes exact credit cost for rendering a ViraliTimeline, protecting unit margins
 * against heavy AI media addons (Flux images, ElevenLabs TTS, AI video B-roll, L2 custom HTML).
 */
export function calculateRenderCost(
  timeline: Pick<ViraliTimeline, 'inputMode' | 'durationSec' | 'bRollTrack' | 'overlayScenes' | 'audio'>,
  rawTier?: LegacyPlanId | null,
  hasByok: ByokFlags = {}
): RenderCostResult {
  if (isSuperAdminTier(rawTier)) {
    return { totalCredits: 0, breakdown: { superadmin: 0 } };
  }

  const breakdown: Record<string, number> = {};
  const bRolls = timeline.bRollTrack || [];
  const overlays = timeline.overlayScenes || [];

  const hasFluxImages = bRolls.some((b) => b.source === 'flux_ai');
  const aiVideoClips = bRolls.filter((b) => b.source === 'ai_video').length;
  const customHtmlScenes = overlays.filter((o) => o.type === 'custom_html' && o.customHtmlBlock).length;

  let baseRender: number = OPERATION_COSTS.RENDER_TALKING_HEAD_60S;
  if (timeline.inputMode !== 'talking_head') {
    baseRender = hasFluxImages
      ? OPERATION_COSTS.RENDER_VOICE_AI_IMAGES_60S
      : OPERATION_COSTS.RENDER_VOICE_STOCK_60S;
  }
  breakdown.baseRender = baseRender;

  const extraBlocks = Math.max(0, Math.ceil((Math.max(0, timeline.durationSec - 60)) / 30));
  if (extraBlocks > 0) {
    breakdown.extraDuration = extraBlocks * OPERATION_COSTS.EXTRA_30S_SURCHARGE;
  }

  if (timeline.inputMode === 'ai_voice') {
    if (timeline.audio?.ttsTier === 'premium') {
      breakdown.tts = hasByok.elevenlabs ? 0 : OPERATION_COSTS.ADDON_TTS_ELEVENLABS;
    } else if (timeline.audio?.ttsTier !== 'byok') {
      breakdown.tts = OPERATION_COSTS.ADDON_TTS_STANDARD;
    }
  }

  if (aiVideoClips > 0) {
    breakdown.aiVideoBroll = aiVideoClips * OPERATION_COSTS.ADDON_AI_VIDEO_BROLL_CLIP;
  }

  if (customHtmlScenes > 0) {
    breakdown.customHtmlScenes = customHtmlScenes * OPERATION_COSTS.CUSTOM_HTML_SCENE_L2;
  }

  const totalCredits = Object.values(breakdown).reduce((sum, v) => sum + v, 0);
  return { totalCredits, breakdown };
}

export function getOperationCost(
  operation: 'skill_extract' | 'skill_chat_refine' | 'director_patch',
  rawTier?: LegacyPlanId | null
): number {
  if (isSuperAdminTier(rawTier)) return 0;
  const planId = normalizePlanId(rawTier);

  if (operation === 'skill_extract') return OPERATION_COSTS.SKILL_EXTRACT;
  if (operation === 'skill_chat_refine') {
    return planId === 'pro' || planId === 'agency' ? 0 : OPERATION_COSTS.SKILL_CHAT_REFINE;
  }
  if (operation === 'director_patch') {
    return planId === 'pro' || planId === 'agency' ? 0 : OPERATION_COSTS.DIRECTOR_PATCH;
  }
  return 0;
}

export type EntitlementAction =
  | 'create_skill'
  | 'create_expert'
  | 'voice_mode'
  | 'ai_images_broll'
  | 'ai_video_broll'
  | 'elevenlabs_tts'
  | 'skill_chat_refine'
  | 'custom_html_scene'
  | 'byok';

export interface EntitlementCheckResult {
  allowed: boolean;
  reason?: string;
  requiredPlan?: PlanId;
}

export function checkPlanEntitlement(
  profile: { tier?: LegacyPlanId | null } | null | undefined,
  action: EntitlementAction,
  context: { currentSkillsCount?: number; currentExpertsCount?: number; hasByokElevenlabs?: boolean } = {}
): EntitlementCheckResult {
  if (isSuperAdminTier(profile?.tier)) {
    return { allowed: true };
  }

  const plan = getPlanConfig(profile?.tier);

  switch (action) {
    case 'create_skill': {
      const current = context.currentSkillsCount ?? 0;
      if (plan.maxSkills === 0) {
        return {
          allowed: false,
          requiredPlan: 'creator',
          reason: 'Персональные скиллы доступны начиная с тарифа Creator ($19/мес).',
        };
      }
      if (current >= plan.maxSkills) {
        return {
          allowed: false,
          requiredPlan: plan.id === 'creator' ? 'pro' : 'agency',
          reason: `Достигнут лимит персональных скиллов для тарифа ${plan.name} (${current}/${plan.maxSkills}).`,
        };
      }
      return { allowed: true };
    }
    case 'create_expert': {
      const current = context.currentExpertsCount ?? 0;
      if (current >= plan.maxExpertProfiles) {
        return {
          allowed: false,
          requiredPlan: plan.id === 'pro' ? 'agency' : 'pro',
          reason:
            plan.maxExpertProfiles === 1
              ? `На тарифе ${plan.name} доступен 1 экспертный профиль. Перейдите на Pro Studio (до 3) или Agency (до 10).`
              : `Достигнут лимит экспертных профилей для тарифа ${plan.name} (${current}/${plan.maxExpertProfiles}).`,
        };
      }
      return { allowed: true };
    }
    case 'voice_mode':
      return plan.features.voiceMode
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'creator', reason: 'Режимы «Только голос» и «Авто-голос» доступны с тарифа Creator.' };
    case 'ai_images_broll':
      return plan.features.aiImagesBroll
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'pro', reason: 'AI-генерация B-roll иллюстраций доступна на тарифе Pro Studio.' };
    case 'ai_video_broll':
      return plan.features.aiVideoBroll
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'agency', reason: 'AI-видео B-roll доступно на тарифе Agency / Team.' };
    case 'elevenlabs_tts':
      if (context.hasByokElevenlabs && plan.features.byok) return { allowed: true };
      return plan.features.elevenLabsTts
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'pro', reason: 'Премиум-озвучка ElevenLabs доступна с тарифа Pro Studio.' };
    case 'skill_chat_refine':
      return plan.features.skillChatRefine
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'creator', reason: 'Доработка скилла в чате доступна начиная с тарифа Creator.' };
    case 'custom_html_scene':
      return plan.features.customHtmlSceneL2
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'agency', reason: 'Генерация кастомных HTML/GSAP-сцен доступна на тарифе Agency / Team.' };
    case 'byok':
      return plan.features.byok
        ? { allowed: true }
        : { allowed: false, requiredPlan: 'pro', reason: 'Подключение своих API-ключей (BYOK) доступно с тарифа Pro Studio.' };
    default:
      return { allowed: true };
  }
}

export function assertPlanEntitlement(
  profile: { tier?: LegacyPlanId | null } | null | undefined,
  action: EntitlementAction,
  context: { currentSkillsCount?: number; currentExpertsCount?: number; hasByokElevenlabs?: boolean } = {}
): void {
  const result = checkPlanEntitlement(profile, action, context);
  if (!result.allowed) {
    const err: any = new Error(result.reason || 'PLAN_ENTITLEMENT_REQUIRED');
    err.code = 'PLAN_ENTITLEMENT_REQUIRED';
    err.requiredPlan = result.requiredPlan;
    err.status = 403;
    throw err;
  }
}
