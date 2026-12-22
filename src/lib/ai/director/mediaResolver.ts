import { fal } from '@fal-ai/client';
import { pexelsService } from '@/lib/services/pexelsService';
import { storageService } from '@/lib/services/storageService';
import { getProviderKeyPool, reportPaidModelFallback, runWithKeyPool } from '@/lib/ai/keyPool';
import type { SkillBrandAsset, SkillDesignTokens } from '@/lib/types/montageSkill';
import type { BRollClip, BRollKenBurns, BRollLayout, BRollSource, TransitionType } from '@/lib/types/viraliTimeline';

export interface RawBRollRequest {
  id: string;
  startSec: number;
  endSec: number;
  source: 'brand_asset' | 'pexels_search' | 'flux_generate' | 'ai_video';
  queryOrPrompt: string;
  assetId?: string;
  layout?: BRollLayout;
  kenBurns?: BRollKenBurns;
  transitionIn?: TransitionType;
}

async function generateCloudflareFluxImage(styledPrompt: string): Promise<string | null> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!accountId || getProviderKeyPool('cloudflare').length === 0) return null;

  try {
    const { result } = await runWithKeyPool({
      provider: 'cloudflare',
      tier: 'free',
      operation: 'Генерация B-Roll (Cloudflare Flux)',
      fn: async (token) => {
        const res = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ prompt: styledPrompt, num_steps: 4 }),
          }
        );
        if (!res.ok) {
          const err: any = new Error(`Cloudflare AI (${res.status})`);
          err.status = res.status;
          throw err;
        }
        const data = await res.json();
        const b64 = data?.result?.image;
        if (!b64) throw new Error('Cloudflare returned empty image');
        const buf = Buffer.from(b64, 'base64');
        const blob = new Blob([buf], { type: 'image/png' });
        const stored = await storageService.uploadFileDirect(blob, `broll/cf_flux_${Date.now()}.png`, 'media');
        if (!stored) throw new Error('Failed to store Cloudflare Flux image');
        return stored;
      },
    });
    return result;
  } catch (err: any) {
    console.warn('[MediaResolver] Cloudflare Flux free tier failed:', err?.message || err);
    return null;
  }
}

async function generateFluxPortraitImage(
  prompt: string,
  designTokens?: SkillDesignTokens
): Promise<string | null> {
  const accent = designTokens?.palette?.accentPrimary || '#38BDF8';
  const mood = designTokens?.themeMode === 'light' ? 'clean bright Apple minimal' : 'cinematic dark moody studio lighting';
  const styledPrompt = `${prompt}, vertical 9:16 composition, ${mood}, subtle accent color ${accent}, ultra sharp photography, no text, no watermark`;

  // 1. Try FREE Cloudflare Workers AI Flux first (if configured)
  const cfAttempted = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && getProviderKeyPool('cloudflare').length > 0);
  if (cfAttempted) {
    const cfUrl = await generateCloudflareFluxImage(styledPrompt);
    if (cfUrl) return cfUrl;
  }

  // 2. Paid Fal.ai Flux fallback
  const falKey = process.env.FAL_KEY;
  if (!falKey) return null;

  if (cfAttempted) {
    reportPaidModelFallback({
      operation: 'Генерация AI B-Roll картинки',
      freeProvider: 'Cloudflare Flux',
      paidProvider: 'Fal.ai',
      paidModel: 'fal-ai/flux/schnell',
      reason: 'Бесплатный пул Cloudflare исчерпан или недоступен',
    });
  }

  try {
    const result: any = await fal.subscribe('fal-ai/flux/schnell', {
      input: {
        prompt: styledPrompt,
        image_size: 'portrait_16_9',
        num_inference_steps: 4,
      },
    });

    const tempUrl = result?.data?.images?.[0]?.url || result?.images?.[0]?.url;
    if (!tempUrl) return null;

    // Persist to R2 so URL never expires
    const res = await fetch(tempUrl);
    if (!res.ok) return tempUrl;
    const blob = await res.blob();
    const stored = await storageService.uploadFileDirect(blob, `broll/flux_${Date.now()}.webp`, 'media');
    return stored || tempUrl;
  } catch (err) {
    console.warn('[MediaResolver] Flux generation failed, falling back to Pexels:', err);
    return null;
  }
}

async function searchPexelsPortrait(
  query: string,
  minDurationSec: number,
  usedUrls: Set<string>
): Promise<{ url: string; mediaType: 'video' | 'image' } | null> {
  let videos = await pexelsService.searchVideos(query, 10, 'portrait');
  if (!videos.length) {
    videos = await pexelsService.searchVideos(query, 10);
  }
  if (videos.length === 0) return null;

  // Prefer vertical clips, sufficient duration, and never reuse an already chosen URL
  const scored = videos
    .map((v) => {
      const hdVertical = v.video_files?.find((f) => f.quality === 'hd' && f.height >= f.width);
      const hdAny = v.video_files?.find((f) => f.quality === 'hd');
      const file = hdVertical || hdAny || v.video_files?.[0];
      const url = file?.link || v.image || '';
      const mediaType: 'video' | 'image' = file?.link ? 'video' : 'image';
      let score = 0;
      if (v.height >= v.width) score += 4;
      if (hdVertical) score += 3;
      if ((v.duration || 0) >= Math.max(2, minDurationSec)) score += 2;
      if (usedUrls.has(url)) score -= 20;
      return { url, mediaType, score };
    })
    .filter((item) => Boolean(item.url))
    .sort((a, b) => b.score - a.score);

  const pick = scored[0];
  if (!pick) return null;
  usedUrls.add(pick.url);
  return { url: pick.url, mediaType: pick.mediaType };
}

/**
 * Resolves raw B-Roll directives from the AI Director into concrete media URLs
 * in parallel using brand assets, Pexels stocks, or Flux AI images.
 */
export async function resolveBRollRequests(
  requests: RawBRollRequest[],
  options: {
    brandAssets: SkillBrandAsset[];
    designTokens?: SkillDesignTokens;
    allowAiImages: boolean;
    allowAiVideo: boolean;
  }
): Promise<BRollClip[]> {
  if (!requests || requests.length === 0) return [];
  const usedUrls = new Set<string>();

  const results = await Promise.allSettled(
    requests.map(async (req): Promise<BRollClip | null> => {
      // 1. User Brand Asset priority
      if (req.source === 'brand_asset' || req.assetId) {
        const matched =
          options.brandAssets.find((a) => a.id === req.assetId) ||
          options.brandAssets.find((a) =>
            (a.tags || []).some((t) => req.queryOrPrompt.toLowerCase().includes(t.toLowerCase()))
          ) ||
          options.brandAssets[0];

        if (matched) {
          return {
            id: req.id,
            startSec: req.startSec,
            endSec: req.endSec,
            mediaType: matched.asset_type === 'video' ? 'video' : matched.public_url.endsWith('.gif') ? 'gif' : 'image',
            url: matched.public_url,
            source: 'brand_asset',
            assetId: matched.id,
            queryOrPrompt: req.queryOrPrompt,
            kenBurns: req.kenBurns || 'zoom_in',
            layout: req.layout || 'full_screen',
            transitionIn: req.transitionIn || 'fade',
          };
        }
      }

      // 2. Flux AI Image
      if (req.source === 'flux_generate' && options.allowAiImages) {
        const imgUrl = await generateFluxPortraitImage(req.queryOrPrompt, options.designTokens);
        if (imgUrl) {
          return {
            id: req.id,
            startSec: req.startSec,
            endSec: req.endSec,
            mediaType: 'image',
            url: imgUrl,
            source: 'flux_ai',
            queryOrPrompt: req.queryOrPrompt,
            kenBurns: req.kenBurns || 'zoom_in',
            layout: req.layout || 'full_screen',
            transitionIn: req.transitionIn || 'fade',
          };
        }
      }

      // 3. Pexels Stock Search (vertical-first, duration-checked, deduplicated)
      const clipDuration = Math.max(2, (req.endSec || 3) - (req.startSec || 0));
      const pexels = await searchPexelsPortrait(
        req.queryOrPrompt || 'modern business technology',
        clipDuration,
        usedUrls
      );
      if (pexels) {
        const resolvedSource: BRollSource = req.source === 'ai_video' && options.allowAiVideo ? 'ai_video' : 'pexels';
        return {
          id: req.id,
          startSec: req.startSec,
          endSec: req.endSec,
          mediaType: pexels.mediaType,
          url: pexels.url,
          source: resolvedSource,
          queryOrPrompt: req.queryOrPrompt,
          kenBurns: pexels.mediaType === 'image' ? (req.kenBurns || 'zoom_in') : 'none',
          layout: req.layout || 'full_screen',
          transitionIn: req.transitionIn || 'fade',
        };
      }

      return null;
    })
  );

  return results
    .filter((r): r is PromiseFulfilledResult<BRollClip | null> => r.status === 'fulfilled' && r.value !== null)
    .map((r) => r.value!);
}
