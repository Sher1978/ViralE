import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getAuthContext } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { deductCredits, refundCredits } from '@/lib/credits';
import { checkPlanEntitlement, getOperationCost } from '@/lib/pricing';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import {
  buildDemoTimelineForSkill,
  sanitizeDesignTokens,
  sanitizePacingMetrics,
} from '@/lib/skills/skillService';
import type { SourceReference, UserMontageSkill } from '@/lib/types/montageSkill';

export const maxDuration = 60;

const EXTRACTION_PROMPT = `Ты — Senior Motion Director & Design Systems Architect сервиса Virali AI.
Проанализируй переданные референсы (YouTube-видео, короткие ролики и/или скриншоты) и извлеки из них ЕДИНЫЙ воспроизводимый Скилл Монтажа (UserMontageSkill).

ЗАДАЧА:
1. Математически оцени ритм монтажа:
   - avgCutIntervalSec (средний интервал склейки / смены плана в секундах, напр. 2.5 или 4.2)
   - speakerOnCameraRatio (доля времени спикера в кадре от 0.0 до 1.0)
   - zoomFrequencyPerMin (сколько зум-акцентов в минуту)
   - sfxDensity ("none" | "low" | "medium" | "high")
   - minPauseToCutSec (порог паузы для вырезки, 0.35 - 0.7)
   - anticipationMs (упреждение графики, обычно 150)
2. Извлеки точные визуальные токены (design_tokens):
   - themeMode ("dark" | "light" | "glass_translucent" | "neon_high_contrast")
   - palette (точные HEX: backgroundPrimary, backgroundSecondary, cardSurface rgba, cardBorder rgba, accentPrimary, accentSecondary, textPrimary, textMuted)
   - googleFonts (heading, body, captions — выбирай шрифты с кириллицей: "Space Grotesk", "Inter", "Montserrat", "Manrope", "Onest", "Unbounded", "Playfair Display", "Cormorant Garamond", "JetBrains Mono", "Oswald")
   - captionStyle (positionY 75-85, fontSize 44-64, activeWordColor HEX, inactiveWordColor HEX, boxBg rgba, animation: "pop" | "karaoke" | "typewriter" | "glow", uppercase boolean)
   - cardGeometry ("rounded_modern" | "sharp_brutalist" | "pill_soft" | "minimal_borderless" | "hud_tech")
   - backgroundPattern ("mesh_gradient" | "film_grain" | "paper_texture" | "concentric_waves" | "spotlight_studio" | "aurora_ring" | "tech_grid" | "minimal_dots" | "clean_gradient" | "diagonal_mesh")
   - gsapEase ("back.out(1.7)" | "power3.out" | "elastic.out(1, 0.5)")
   - sfxProfile ("minimal" | "punchy" | "cinematic" | "none")
   - styleName (короткое название стиля)
3. Сформируй 3-5 scene_recipes (конкретные приёмы сцен из референсов: статистика, цитаты, списки, сравнения).
4. Напиши подробный skill_markdown (инструкция для ИИ-режиссёра: как строить хук, как чередовать говорящую голову и B-Roll, какие переходы использовать, чего избегать).

Верни СТРОГО валидный JSON:
{
  "name": "Короткое название стиля",
  "description": "1-2 предложения описания",
  "pacing_metrics": { ... },
  "design_tokens": { ... },
  "scene_recipes": [
    {
      "id": "recipe_1",
      "intentCategory": "hook | statistic_callout | list_step | contrarian_myth | growth_metric",
      "triggerKeywords": ["слово1", "слово2"],
      "elementType": "kinetic_quote | chart | list | stat_callout | comparison_card | tweet_card | icon_badge",
      "layoutMode": "floating_hud | split_screen | pip_side_card | full_slide",
      "cameraAction": "micro_zoom | punch_zoom | scale_to_circle | move_left | split_top_bottom | full_screen",
      "sfx": "whoosh | pop | click | riser | glitch",
      "exampleDescription": "Описание приёма"
    }
  ],
  "layout_grammar": {
    "talkingHeadModes": ["full_screen", "split_top_bottom", "floating_hud"],
    "facelessStrategy": "ai_broll | stock_broll | motion_typography | hybrid",
    "allowReactionGifs": false
  },
  "skill_markdown": "..."
}`;

function isValidYoutubeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.hostname.includes('youtube.com') ||
      u.hostname.includes('youtu.be')
    );
  } catch {
    return false;
  }
}

async function uploadClipToGeminiFiles(url: string, apiKey: string): Promise<{ fileUri: string; mimeType: string } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const mimeType = res.headers.get('content-type') || 'video/mp4';
    const nodeBuffer = Buffer.from(await res.arrayBuffer());
    if (nodeBuffer.byteLength > 25 * 1024 * 1024) return null;

    const boundary = `----ViraliSkillBoundary${Date.now()}`;
    const metaPart = JSON.stringify({ file: { mimeType, displayName: 'skill_ref_clip' } });
    const metaBytes = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
    );
    const endBytes = Buffer.from(`\r\n--${boundary}--`);
    const body = Buffer.concat([metaBytes, nodeBuffer, endBytes]);

    const uploadRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=multipart&key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
          'X-Goog-Upload-Protocol': 'multipart',
        },
        body,
      }
    );
    if (!uploadRes.ok) return null;
    const uploadData = await uploadRes.json();
    const fileUri = uploadData.file?.uri;
    if (!fileUri) return null;

    const fileName = fileUri.split('/files/')[1];
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const stateRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/files/${fileName}?key=${apiKey}`
      );
      const stateData = await stateRes.json();
      if (stateData.state === 'ACTIVE') {
        return { fileUri, mimeType };
      }
      if (stateData.state === 'FAILED') return null;
    }
    return { fileUri, mimeType };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  let chargedUserId: string | null = null;
  let chargedAmount = 0;

  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const youtubeUrls: string[] = Array.isArray(body?.youtubeUrls)
      ? body.youtubeUrls.map((u: any) => String(u).trim()).filter(Boolean)
      : [];
    const screenshotUrls: string[] = Array.isArray(body?.screenshotUrls)
      ? body.screenshotUrls.map((u: any) => String(u).trim()).filter(Boolean)
      : [];
    const videoClipUrls: string[] = Array.isArray(body?.videoClipUrls)
      ? body.videoClipUrls.map((u: any) => String(u).trim()).filter(Boolean)
      : [];
    const userNotes = String(body?.userNotes || '').trim();
    const customName = String(body?.name || '').trim();

    if (youtubeUrls.length + videoClipUrls.length > 3) {
      return NextResponse.json(
        { success: false, error: 'Максимум 3 видео-референса (YouTube или MP4), чтобы стиль не размывался.' },
        { status: 400 }
      );
    }
    if (screenshotUrls.length > 5) {
      return NextResponse.json(
        { success: false, error: 'Максимум 5 скриншотов за один анализ.' },
        { status: 400 }
      );
    }
    if (youtubeUrls.length === 0 && screenshotUrls.length === 0 && videoClipUrls.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Добавьте хотя бы 1 YouTube-ссылку, видеоклип или скриншот.' },
        { status: 400 }
      );
    }
    for (const yt of youtubeUrls) {
      if (!isValidYoutubeUrl(yt)) {
        return NextResponse.json({ success: false, error: `Некорректная YouTube-ссылка: ${yt}` }, { status: 400 });
      }
    }

    const [{ data: profile }, { count }] = await Promise.all([
      supabase.from('profiles').select('tier, credits_balance').eq('id', user.id).single(),
      supabase
        .from('user_montage_skills')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id),
    ]);

    const entitlement = checkPlanEntitlement(profile, 'create_skill', {
      currentSkillsCount: count ?? 0,
    });
    if (!entitlement.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: entitlement.reason,
          requiredPlan: entitlement.requiredPlan,
          code: 'PLAN_ENTITLEMENT_REQUIRED',
        },
        { status: 403 }
      );
    }

    const cost = getOperationCost('skill_extract', profile?.tier);
    if (cost > 0) {
      await deductCredits(supabaseAdmin, user.id, cost, 'SKILL_EXTRACT', undefined, false, {
        youtubeCount: youtubeUrls.length,
        screenshotCount: screenshotUrls.length,
      });
      chargedUserId = user.id;
      chargedAmount = cost;
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured');
    }

    const parts: any[] = [
      {
        text: `${EXTRACTION_PROMPT}\n\n${userNotes ? `Пожелания клиента: ${userNotes}` : ''}`,
      },
    ];

    const sourceRefs: SourceReference[] = [];

    for (const yt of youtubeUrls) {
      sourceRefs.push({ type: 'youtube_url', url: yt });
      parts.push({
        fileData: {
          mimeType: 'video/mp4',
          fileUri: yt,
        },
      });
    }

    for (const imgUrl of screenshotUrls) {
      sourceRefs.push({ type: 'screenshot', url: imgUrl });
      try {
        const { storageService } = await import('@/lib/services/storageService');
        const readableUrl = await storageService.getSignedUrlIfNeeded(imgUrl);
        const res = await fetch(readableUrl);
        if (res.ok) {
          let mimeType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (!mimeType || mimeType === 'application/octet-stream' || mimeType === 'binary/octet-stream') {
            const lower = imgUrl.toLowerCase();
            mimeType = lower.includes('.jpg') || lower.includes('.jpeg')
              ? 'image/jpeg'
              : lower.includes('.webp')
                ? 'image/webp'
                : lower.includes('.gif')
                  ? 'image/gif'
                  : 'image/png';
          }
          const base64 = Buffer.from(await res.arrayBuffer()).toString('base64');
          parts.push({ inlineData: { mimeType, data: base64 } });
        } else {
          console.warn('[SkillExtract] Screenshot fetch non-OK:', res.status, imgUrl);
        }
      } catch (e) {
        console.warn('[SkillExtract] Failed to fetch screenshot:', imgUrl, e);
      }
    }

    for (const clipUrl of videoClipUrls) {
      sourceRefs.push({ type: 'video_clip', url: clipUrl });
      const uploaded = await uploadClipToGeminiFiles(clipUrl, apiKey);
      if (uploaded) {
        parts.push({ fileData: uploaded });
      }
    }

    const ai = new GoogleGenAI({ apiKey });
    const candidates = getCandidateModels('pro', process.env.GEMINI_MODEL_PRO);

    let extractedJson: any = null;
    let lastError: any = null;

    for (const rawModel of candidates) {
      const modelName = normalizeModelName(rawModel);
      try {
        const result = await ai.models.generateContent({
          model: modelName,
          contents: parts,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.35,
          },
        });
        const text = result.text || '';
        if (text) {
          const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          extractedJson = JSON.parse(cleaned);
          break;
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`[SkillExtract] Model ${modelName} failed:`, err?.message || err);
      }
    }

    if (!extractedJson) {
      throw lastError || new Error('Не удалось извлечь стиль из переданных референсов. Проверьте, что YouTube-видео публичны, или добавьте скриншоты.');
    }

    const insertPayload = {
      user_id: user.id,
      name: customName || String(extractedJson.name || 'Мой фирменный стиль').slice(0, 80),
      description: String(extractedJson.description || 'Персональный скилл монтажа из референсов'),
      thumbnail_url: screenshotUrls[0] || null,
      source_refs: sourceRefs,
      skill_markdown: String(extractedJson.skill_markdown || ''),
      pacing_metrics: sanitizePacingMetrics(extractedJson.pacing_metrics),
      design_tokens: sanitizeDesignTokens(extractedJson.design_tokens),
      scene_recipes: Array.isArray(extractedJson.scene_recipes) ? extractedJson.scene_recipes : [],
      layout_grammar: extractedJson.layout_grammar || {
        talkingHeadModes: ['full_screen', 'pip_circle_left', 'split_top_bottom', 'floating_hud'],
        facelessStrategy: 'hybrid',
        allowReactionGifs: false,
      },
      learned_rules: [],
    };

    const { data: created, error: insertErr } = await supabase
      .from('user_montage_skills')
      .insert(insertPayload)
      .select('*')
      .single();

    if (insertErr || !created) {
      throw insertErr || new Error('Failed to save extracted skill');
    }

    return NextResponse.json({
      success: true,
      skill: created,
      demoTimeline: buildDemoTimelineForSkill(created as UserMontageSkill),
      creditsCharged: chargedAmount,
    });
  } catch (error: any) {
    if (chargedUserId && chargedAmount > 0) {
      await refundCredits(
        supabaseAdmin,
        chargedUserId,
        chargedAmount,
        'Авто-возврат: ошибка извлечения скилла из референсов'
      ).catch(() => {});
    }

    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json({ success: false, error: 'Недостаточно кредитов для анализа референсов' }, { status: 402 });
    }
    const status = error?.message === 'Unauthorized' ? 401 : error?.status || 500;
    return NextResponse.json({ success: false, error: error.message || 'Extraction failed' }, { status });
  }
}
