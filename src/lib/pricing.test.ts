import { describe, it, expect } from 'vitest';
import {
  PLANS,
  OPERATION_COSTS,
  calculateRenderCost,
  checkPlanEntitlement,
  getOperationCost,
  normalizePlanId,
} from './pricing';

describe('Pricing & Unit Margin Protection', () => {
  it('normalizes legacy plan aliases cleanly', () => {
    expect(normalizePlanId('starter')).toBe('creator');
    expect(normalizePlanId('scale')).toBe('agency');
    expect(normalizePlanId('superadmin')).toBe('agency');
    expect(normalizePlanId('pro')).toBe('pro');
    expect(normalizePlanId('unknown')).toBe('free');
  });

  it('applies ~38% Telegram Stars markup to preserve net margin', () => {
    expect(PLANS.creator.starsPrice).toBeGreaterThan(PLANS.creator.priceUsd * 70);
    expect(PLANS.pro.starsPrice).toBeGreaterThan(PLANS.pro.priceUsd * 70);
    expect(PLANS.agency.starsPrice).toBeGreaterThan(PLANS.agency.priceUsd * 70);
  });

  it('calculates modular render costs for all 3 modes and addons', () => {
    const talkingHead = calculateRenderCost(
      {
        inputMode: 'talking_head',
        durationSec: 55,
        bRollTrack: [],
        overlayScenes: [],
        audio: { masterAudioUrl: '', musicVolume: 0.2, duckingLevel: 0.3, sfxEvents: [] },
      },
      'creator'
    );
    expect(talkingHead.totalCredits).toBe(OPERATION_COSTS.RENDER_TALKING_HEAD_60S);

    const voiceWithFluxAndEleven = calculateRenderCost(
      {
        inputMode: 'ai_voice',
        durationSec: 85, // +30s extra surcharge
        bRollTrack: [
          {
            id: 'b1',
            startSec: 0,
            endSec: 5,
            mediaType: 'image',
            url: 'https://cdn.example.com/a.webp',
            source: 'flux_ai',
            layout: 'full_screen',
          },
        ],
        overlayScenes: [],
        audio: { masterAudioUrl: '', ttsTier: 'premium', musicVolume: 0.2, duckingLevel: 0.3, sfxEvents: [] },
      },
      'pro',
      { elevenlabs: false }
    );
    expect(voiceWithFluxAndEleven.totalCredits).toBe(
      OPERATION_COSTS.RENDER_VOICE_AI_IMAGES_60S +
        OPERATION_COSTS.EXTRA_30S_SURCHARGE +
        OPERATION_COSTS.ADDON_TTS_ELEVENLABS
    );

    const byokDiscount = calculateRenderCost(
      {
        inputMode: 'ai_voice',
        durationSec: 45,
        bRollTrack: [],
        overlayScenes: [],
        audio: { masterAudioUrl: '', ttsTier: 'premium', musicVolume: 0.2, duckingLevel: 0.3, sfxEvents: [] },
      },
      'pro',
      { elevenlabs: true }
    );
    expect(byokDiscount.totalCredits).toBe(OPERATION_COSTS.RENDER_VOICE_STOCK_60S);
  });

  it('enforces maxSkills quota and plan entitlements', () => {
    expect(checkPlanEntitlement({ tier: 'free' }, 'create_skill', { currentSkillsCount: 0 }).allowed).toBe(false);
    expect(checkPlanEntitlement({ tier: 'creator' }, 'create_skill', { currentSkillsCount: 1 }).allowed).toBe(true);
    expect(checkPlanEntitlement({ tier: 'creator' }, 'create_skill', { currentSkillsCount: 2 }).allowed).toBe(false);
    expect(checkPlanEntitlement({ tier: 'pro' }, 'custom_html_scene').allowed).toBe(false);
    expect(checkPlanEntitlement({ tier: 'agency' }, 'custom_html_scene').allowed).toBe(true);
    expect(getOperationCost('director_patch', 'creator')).toBe(2);
    expect(getOperationCost('director_patch', 'pro')).toBe(0);
  });

  it('enforces maxExpertProfiles quota per plan', () => {
    expect(checkPlanEntitlement({ tier: 'free' }, 'create_expert', { currentExpertsCount: 0 }).allowed).toBe(true);
    expect(checkPlanEntitlement({ tier: 'free' }, 'create_expert', { currentExpertsCount: 1 }).allowed).toBe(false);
    expect(checkPlanEntitlement({ tier: 'creator' }, 'create_expert', { currentExpertsCount: 1 }).allowed).toBe(false);
    expect(checkPlanEntitlement({ tier: 'pro' }, 'create_expert', { currentExpertsCount: 2 }).allowed).toBe(true);
    expect(checkPlanEntitlement({ tier: 'pro' }, 'create_expert', { currentExpertsCount: 3 }).allowed).toBe(false);
    expect(checkPlanEntitlement({ tier: 'agency' }, 'create_expert', { currentExpertsCount: 9 }).allowed).toBe(true);
  });
});
