# Master Implementation Plan: Virali AI — Автомонтаж на базе персональных скиллов и HyperFrames

> **Назначение документа:** самодостаточное ТЗ и пошаговый план реализации для исполняющего агента. Все пути, таблицы, эндпоинты и контракты сверены с реальной кодовой базой `ViralEngine`.

---

## 0. Зафиксированные решения и обязательные правила репозитория

### Утверждённые продуктовые и инфраструктурные решения
1. **Рендер-движок:** **HyperFrames** (`heygen-com/hyperframes`, лицензия Apache 2.0, HTML + CSS + GSAP + FFmpeg) за engine-agnostic абстракцией `ViraliTimeline` JSON.
2. **Хостинг `render-worker/`:** **Hetzner VPS** (бюджетный старт: `CX22` 4 GB RAM / 2 vCPU ~€3.79/мес или `CX32` 8 GB RAM / 4 vCPU ~€6.80/мес; можно подселить Docker-контейнер на существующий VPS пользователя из соседнего проекта в `C:\Sher_AI_Studio\projects\`, предварительно проверив `free -h`, `nproc`, `df -h` и выделив жёсткие лимиты памяти/CPU + swap). **Никогда не коммитить SSH-ключи, IP-адреса и пароли VPS в Git!**
3. **Два тира озвучки (TTS):**
   - **Standard TTS (тариф Creator / базовый авто-голос):** **OpenAI `gpt-4o-mini-tts`** (переиспользует существующий `OPENAI_API_KEY`).
   - **Premium TTS (тарифы Pro / Agency / клонирование голоса):** **ElevenLabs `/v1/text-to-speech/{voice_id}/with-timestamps`** (или BYOK ключ пользователя из `profiles.elevenlabs_api_key`).
4. **Монетизация:** гибридная модель «Слоты персональных скиллов + Кредиты» (единый источник правды `src/lib/pricing.ts`).

### Строгие правила репозитория (`AGENTS.md`)
1. **Next.js 16.2.4:** перед правкой роутов, middleware/proxy, server actions или конфигов сверяться с `node_modules/next/dist/docs/`.
2. **Деплой только через Git (`main`):** деплой на Vercel происходит исключительно через `git commit` и `git push origin main`. **НИКОГДА не запускать `npx vercel --prod`.**
3. **Telegram-бот:** официальный username — `@Viralengin_bot` (`https://t.me/Viralengin_bot`). Никогда не использовать `@Virale_bot` или `@ViralE_bot`.
4. **Авторизация и БД:**
   - В пользовательских API-роутах использовать `getAuthContext()` из `src/lib/auth.ts` (уважает RLS и поддерживает `NEXT_PUBLIC_SUPABASE_SCHEMA`).
   - Для системных операций (вебхуки, списание/возврат кредитов, `render-worker`) использовать `supabaseAdmin` из `src/lib/supabase.ts`.
   - Хранилище медиа: `storageService` из `src/lib/services/storageService.ts` (Cloudflare R2 primary + Supabase fallback).
5. **Сборка и тесты:** проверять через `npm run build` и `npm test` (Vitest).

---

## 1. Целевая архитектура системы

Мы отделяем **бизнес-логику монтажа («Мозг»)** от **движка рендера** через собственный стандарт `ViraliTimeline` JSON и используем **HyperFrames (Apache 2.0)** как основной движок превью и облачного рендера на Hetzner VPS.

```mermaid
flowchart TD
    A["Вход референсов: до 3 YouTube URL / до 5 скриншотов / Grill Me (8 вопросов)"] --> B["API /api/skills/extract и /api/skills/grill-me (Gemini Multimodal)"]
    B --> C[("Supabase: user_montage_skills\nSKILL.md + pacing_metrics + design_tokens\n+ scene_recipes + learned_rules + brand_assets")]

    D1["Режим 1: Видео человека (A-Roll)"] --> E["POST /api/timeline/prepare-source\n(Whisper word-level + Auto Jump-Cut)"]
    D2["Режим 2: Только голос клиента"] --> E
    D3["Режим 3: Сценарий -> Авто-голос TTS"] --> E2["POST /api/ai/tts\n(OpenAI gpt-4o-mini-tts или ElevenLabs with-timestamps)"] --> E

    C --> F["Шаг Don't Guess: /api/director/clarify (2-4 клик-вопроса)"]
    E --> F
    F --> G["Skill-Driven AI Director: /api/director/generate\n(Tool Calling + B-Roll подбор + QA Validator)"]
    G --> H["ViraliTimeline JSON\n(Engine-Agnostic стандарт таймлайна)"]

    H --> I["HyperFrames Compiler\nsrc/lib/hyperframes/compiler.ts"]
    I --> J["Мгновенное превью: HyperFramesPreview\n(sandboxed iframe + GSAP clock sync)"]
    J -->|"Клик на секунду + правка"| K["POST /api/director/patch\n+ опция сохранить в learned_rules"]
    K --> H
    K --> C

    I -->|"Кнопка Экспорт 1080p"| L["POST /api/render/hyperframes\n(Атомарное списание CR -> render_jobs)"]
    L --> M["Docker Render Worker на Hetzner VPS (render-worker/)\nNode 22 + Chromium + FFmpeg + hyperframes"]
    M -->|"Успех"| N["Upload MP4 в Cloudflare R2\n+ статус completed + @Viralengin_bot"]
    M -->|"Ошибка"| O["Авто-рефанд CR + лог ошибки"]
```

---

## 2. Фаза 0 — Единая монетизация, тарифы и защита маржи

> **Важно:** Сейчас тарифы расходятся между `src/app/[locale]/app/(main)/billing/page.tsx`, `src/app/api/billing/telegram-invoice/route.ts` и `src/app/api/billing/tribute-webhook/route.ts`, а в `src/lib/credits.ts` (строки 73–79) есть stage-обход списания. Это нужно исправить **до** запуска новых функций.

### Задачи Фазы 0
1. **Создать единый источник правды `src/lib/pricing.ts`:**
   - Тарифы (`PlanId = 'free' | 'creator' | 'pro' | 'agency'`, с обратной совместимостью маппинга старых значений БД: `'starter' -> 'creator'`, `'scale' -> 'agency'`):

| Тариф | Цена (USD) | Цена Telegram Stars (×1.38) | Кредиты / мес | Лимит скиллов (`maxSkills`) | Доступные режимы и фичи |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `free` | $0 | 0 | 60 (разово) | 0 (только системные пресеты) | Режим 1 (720p + watermark), превью режимов 2–3 |
| `creator` | $19 | 1 450 XTR | 600 | 2 | 1080p без watermark, Режимы 1–2A, OpenAI TTS, авто-паузы |
| `pro` | $49 | 3 750 XTR | 1 800 | 10 | 1080p/60fps, AI-картинки Flux, ElevenLabs + 1 клон голоса, чат-доработка скилла, приоритет |
| `agency` | $149 | 11 400 XTR | 6 000 | 50 | 4K/60fps, AI-видео B-roll, BYOK, кастомные HTML/GSAP-сцены (Уровень 2), Batch |

   - Top-Up пакеты (не сгорают):
     - `+250 CR` — $9 (`700 XTR`)
     - `+750 CR` — $24 (`1 850 XTR`)
     - `+2 500 CR` — $69 (`5 300 XTR`)
   - Дифференцированная стоимость операций (`OPERATION_COSTS`):
     - `SKILL_EXTRACT`: `15` CR
     - `SKILL_CHAT_REFINE`: `2` CR (`0` для `pro`/`agency`)
     - `DIRECTOR_PATCH`: `2` CR (`0` для `pro`/`agency`)
     - `RENDER_TALKING_HEAD_60S`: `30` CR (+`15` CR за каждые дополнительные 30 сек)
     - `RENDER_VOICE_STOCK_60S`: `35` CR
     - `RENDER_VOICE_AI_IMAGES_60S`: `55` CR
     - `ADDON_TTS_STANDARD`: `10` CR (OpenAI `gpt-4o-mini-tts`)
     - `ADDON_TTS_ELEVENLABS`: `25` CR (`0` при BYOK)
     - `ADDON_AI_VIDEO_BROLL_CLIP`: `25` CR за каждый 5-сек клип
     - `CUSTOM_HTML_SCENE_L2`: `100` CR (только `agency`)
   - Реализовать чистую функцию расчёта стоимости `calculateRenderCost(timeline: ViraliTimeline, userPlan: PlanId, hasByok: ByokFlags): { totalCredits: number; breakdown: Record<string, number> }`.
   - Реализовать проверку квот `assertPlanEntitlement(profile, action)` (проверка `maxSkills`, доступа к `ai_video_broll`, `custom_html_scene`, `removeWatermark`, `elevenlabs_tts`).

2. **Обновить `src/lib/credits.ts`:**
   - Убрать обход `if (isStage)` в `deductCredits` для `NODE_ENV === 'production'`.
   - Добавить `refundCredits(supabaseAdmin, userId, amount, reason, projectId, metadata)` с идемпотентностью (проверять `credits_refunded` на `render_jobs`, чтобы не начислить возврат дважды).
   - Подключить `OPERATION_COSTS` из `src/lib/pricing.ts` с сохранением старых ключей `CREDIT_COSTS` для обратной совместимости.

3. **Синхронизировать все платёжные точки с `src/lib/pricing.ts`:**
   - `src/app/api/billing/telegram-invoice/route.ts`
   - `src/app/api/billing/tribute-webhook/route.ts`
   - `src/app/[locale]/app/(main)/billing/page.tsx` (убрать захардкоженные `840` и `160`, подключить реальные данные профиля через `/api/billing/stats`)
   - `src/app/[locale]/app/(main)/profile/subscription/page.tsx`

---

## 3. Фаза 1 — Схема БД (Supabase) и базовые TypeScript-контракты

### 3.1. SQL-миграция: `supabase/migrations/20261216_montage_skills_and_hyperframes.sql`

```sql
-- 1. Персональные скиллы монтажа пользователей
CREATE TABLE IF NOT EXISTS public.user_montage_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    thumbnail_url TEXT,
    source_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- Формат source_refs: [{ type: 'youtube_url' | 'screenshot' | 'video_clip', url: string, title?: string }]

    skill_markdown TEXT NOT NULL DEFAULT '',
    -- Структурированный SKILL.md: правила хуков, темп, композиция, табу-приёмы

    pacing_metrics JSONB NOT NULL DEFAULT '{
      "avgCutIntervalSec": 3.5,
      "speakerOnCameraRatio": 0.6,
      "zoomFrequencyPerMin": 6,
      "sfxDensity": "medium",
      "minPauseToCutSec": 0.45,
      "anticipationMs": 150
    }'::jsonb,

    design_tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Палитра, Google Fonts, стиль/позиция субтитров, геометрия карточек, кривые анимации GSAP

    scene_recipes JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- Персональный Few-Shot RAG (замена статичного videoScoreLibrary.ts)

    layout_grammar JSONB NOT NULL DEFAULT '{
      "talkingHeadModes": ["full_screen", "pip_circle_left", "split_top_bottom", "floating_hud"],
      "facelessStrategy": "hybrid",
      "allowReactionGifs": false
    }'::jsonb,

    learned_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- Самообучение из правок: [{ id: string, date: string, rule: string, category: string, sourceProjectId?: string }]

    brand_asset_ids UUID[] NOT NULL DEFAULT '{}',
    -- Ссылки на media_assets (логотипы, скриншоты продукта, любимые перебивки/гифки)

    is_default BOOLEAN NOT NULL DEFAULT false,
    is_public BOOLEAN NOT NULL DEFAULT false,
    share_slug TEXT UNIQUE,
    cloned_from_skill_id UUID REFERENCES public.user_montage_skills(id) ON DELETE SET NULL,
    usage_count INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_montage_skills_user_id ON public.user_montage_skills(user_id);
CREATE INDEX IF NOT EXISTS idx_user_montage_skills_share_slug ON public.user_montage_skills(share_slug) WHERE share_slug IS NOT NULL;

ALTER TABLE public.user_montage_skills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own montage skills" ON public.user_montage_skills;
CREATE POLICY "Users manage own montage skills"
  ON public.user_montage_skills FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Public skills are viewable" ON public.user_montage_skills;
CREATE POLICY "Public skills are viewable"
  ON public.user_montage_skills FOR SELECT
  USING (is_public = true);

-- 2. Расширение media_assets для привязки к пользователю и скиллу (Brand Assets Library)
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS skill_id UUID REFERENCES public.user_montage_skills(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS description TEXT;

CREATE INDEX IF NOT EXISTS idx_media_assets_skill_id ON public.media_assets(skill_id) WHERE skill_id IS NOT NULL;

-- 3. Расширение render_jobs под HyperFrames Worker и возврат кредитов
ALTER TABLE public.render_jobs
  ADD COLUMN IF NOT EXISTS engine TEXT DEFAULT 'hyperframes',
  ADD COLUMN IF NOT EXISTS skill_id UUID REFERENCES public.user_montage_skills(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS timeline_json JSONB,
  ADD COLUMN IF NOT EXISTS compiled_html_url TEXT,
  ADD COLUMN IF NOT EXISTS credits_charged INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credits_refunded BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS worker_id TEXT,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status_message TEXT;

CREATE INDEX IF NOT EXISTS idx_render_jobs_queue
  ON public.render_jobs(engine, status, created_at)
  WHERE status IN ('pending', 'queued');

-- 4. Атомарный захват задачи воркером (исключает двойной рендер при >1 воркере)
CREATE OR REPLACE FUNCTION public.claim_next_render_job(p_worker_id TEXT)
RETURNS SETOF public.render_jobs
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_job_id UUID;
BEGIN
  SELECT id INTO v_job_id
  FROM public.render_jobs
  WHERE engine = 'hyperframes'
    AND status IN ('pending', 'queued')
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_job_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.render_jobs
  SET status = 'processing',
      worker_id = p_worker_id,
      started_at = now(),
      progress = 5,
      status_message = 'Воркер принял задачу в обработку...',
      updated_at = now()
  WHERE id = v_job_id
  RETURNING *;
END;
$$;
```

### 3.2. Контракты TypeScript

Создать два ключевых файла типов:
1. **`src/lib/types/montageSkill.ts`**:
   - `SourceReference` (`youtube_url` | `screenshot` | `video_clip`, максимум 3 видео или 5 скринов).
   - `PacingMetrics` (`avgCutIntervalSec`, `speakerOnCameraRatio`, `zoomFrequencyPerMin`, `sfxDensity`, `minPauseToCutSec`, `anticipationMs`).
   - `SkillDesignTokens` (расширение `DynamicThemeConfig` из `src/lib/types/remotionArchitect.ts`: `palette`, `googleFonts: { heading, body, captions }`, `captionStyle: { positionY, fontSize, activeWordColor, boxBg, animation: 'pop' | 'karaoke' | 'typewriter' | 'glow', uppercase }`, `cardGeometry`, `backgroundPattern`, `gsapEase: 'back.out(1.7)' | 'power3.out' | 'elastic.out(1, 0.5)'`, `sfxProfile: 'minimal' | 'punchy' | 'cinematic' | 'none'`).
   - `LearnedRule` (`id`, `date`, `rule`, `category: 'layout' | 'typography' | 'pacing' | 'audio' | 'broll' | 'colors'`, `sourceProjectId?`).
   - `UserMontageSkill`.

2. **`src/lib/types/viraliTimeline.ts`** (единый engine-agnostic формат монтажного листа):
   - `InputMode = 'talking_head' | 'user_voice' | 'ai_voice'`.
   - `WordTiming = { word: string; startSec: number; endSec: number; accent?: boolean }`.
   - `KeepSegment = { sourceStartSec: number; sourceEndSec: number; timelineStartSec: number; timelineEndSec: number }` (для авто-вырезки пауз без перекодирования исходника).
   - `CameraTrackEvent` (`startSec`, `durationSec`, `action: 'micro_zoom' | 'punch_zoom' | 'scale_to_circle' | 'move_left' | 'split_top_bottom' | 'pip_right' | 'full_screen'`, `targetScale`, `ease`).
   - `BRollClip` (`id`, `startSec`, `endSec`, `mediaType: 'video' | 'image' | 'gif'`, `url`, `source: 'brand_asset' | 'pexels' | 'flux_ai' | 'ai_video'`, `kenBurns?: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right'`, `layout: 'full_screen' | 'split_top' | 'pip_card'`, `transitionIn?: 'fade' | 'slide_up' | 'wipe_left' | 'zoom_blur' | 'cut'`).
   - `MotionOverlayScene` (`id`, `startSec`, `endSec`, `type: 'kinetic_quote' | 'chart' | 'list' | 'stat_callout' | 'comparison_card' | 'tweet_card' | 'icon_badge' | 'custom_html'`, `layoutMode`, `visualSeed`, `props`, `customHtmlBlock?: { html: string; css: string; gsapScript: string }`).
   - `AudioConfig` (`masterAudioUrl`, `masterVideoUrl?`, `keepSegments?`, `musicUrl?`, `musicVolume: number`, `duckingLevel: number`, `sfxEvents: Array<{ timeSec: number; type: 'whoosh' | 'pop' | 'click' | 'riser' | 'glitch'; volume: number }>`).
   - `ViraliTimeline` (`version: '1.0'`, `width: 1080`, `height: 1920`, `fps: 30 | 60`, `durationSec`, `inputMode`, `skillId?`, `watermark: boolean`, `designTokens`, `words: WordTiming[]`, `audio: AudioConfig`, `cameraTrack`, `bRollTrack`, `overlayScenes`, `qaReport?`).

---

## 4. Фаза 2 — Reference-to-Skill Engine, «Grill Me» и библиотека ассетов

### 4.1. Серверные API-маршруты

1. **`POST /api/skills/extract`** (`src/app/api/skills/extract/route.ts`, `maxDuration = 60`):
   - Авторизация через `getAuthContext()`.
   - Проверка квоты `assertPlanEntitlement(profile, 'create_skill')` и списание `SKILL_EXTRACT` (15 CR) с авто-рефандом при ошибке.
   - Валидация входа:
     - `youtubeUrls?: string[]` — **строго до 3 ссылок** (правило чистоты стиля).
     - `screenshotUrls?: string[]` — **до 5 изображений** (уже загруженных в R2 через `/api/storage/upload`).
     - `videoClipUrls?: string[]` — до 3 коротких роликов (MP4/MOV, до 25MB — например, для референсов из Instagram Reels / TikTok).
     - `userNotes?: string` — пожелания клиента.
   - **Мультимодальный анализ через `@google/genai` (`DEFAULT_PRO_MODEL` с fallback на `DEFAULT_FAST_MODEL`):**
     - Для `youtubeUrls`: передавать нативно как `{ fileData: { mimeType: 'video/mp4', fileUri: url } }` (Gemini анализирует видеоряд + аудио + ритм без `yt-dlp`). Если ролик приватный/недоступен — graceful error с предложением загрузить скриншоты или MP4.
     - Для `screenshotUrls`: скачать буфер и передать как `inlineData` (base64).
     - Для `videoClipUrls`: загрузить через Gemini File API (переиспользовать паттерн из `src/app/api/ai/transcribe/route.ts` строки 166–208).
   - Запросить **Structured JSON Output** (`responseMimeType: 'application/json'`), заставляя модель **измерить** и вернуть:
     - `name`, `description`
     - `pacing_metrics` (реальный интервал склеек в секундах, % нахождения спикера в кадре, частота зумов/SFX)
     - `design_tokens` (точные HEX-цвета, Google Fonts с поддержкой кириллицы, стиль и позиция субтитров, геометрия карточек, характер GSAP easing)
     - `scene_recipes` (3–5 конкретных шаблонов сцен из референсов)
     - `skill_markdown` (подробная инструкция `SKILL.md`)
   - Сохранить скилл в `user_montage_skills` и вернуть клиенту вместе с **тестовым 5-секундным `demoTimeline`** для мгновенного превью в `<HyperFramesPreview />`.

2. **`POST /api/skills/grill-me`** (`src/app/api/skills/grill-me/route.ts`):
   - Интерактивный мастер создания Brand Design System **без референсов** (или доуточнение после референсов):
     - `step: 'round_1'` → 4 кликабельных вопроса (Ниша/формат, Визуальный вайб, Типографика/субтитры, Палитра) с `recommended: true` и полем «Свой вариант».
     - `step: 'round_2'` → 4 уточняющих вопроса (Характер анимации, Частота B-roll, Звук/SFX, Табу-элементы).
     - `step: 'finalize'` → компиляция в `UserMontageSkill` + `demoTimeline` и сохранение в БД.

3. **`GET / POST /api/skills`** и **`GET / PATCH / DELETE /api/skills/[id]`**:
   - Получение списка скиллов пользователя (+ 3 встроенных системных пресета для `free`).
   - `POST /api/skills/[id]/learn` — добавление нового датированного правила в `learned_rules` (автоматическая дедупликация/сжатие, если правил >30).
   - `POST /api/skills/[id]/assets` — привязка загруженных брендовых файлов (логотипы, фото продукта, гифки, перебивки) с тегами и авто-описанием через Gemini Flash Vision.
   - `POST /api/skills/[id]/share` и `POST /api/skills/clone` — генерация `share_slug` и клонирование скилла по реферальной ссылке (интеграция с `/api/partner`).

### 4.2. UI-компоненты Фазы 2
- `src/components/skills/SkillStudioModal.tsx` (и страница `src/app/[locale]/app/(main)/skills/page.tsx`):
  - **Вкладка 1 — «Из референсов»:** drag-and-drop до 5 скриншотов + до 3 полей YouTube URL / MP4 → прогресс анализа → **живое 5-сек превью**.
  - **Вкладка 2 — «Интервью за 60 сек (Grill Me)»:** мобильные кликабельные чипсы (2 раунда по 4 вопроса).
  - **Вкладка 3 — «Ассеты стиля»:** загрузка логотипа, скринов продукта, B-roll, фирменных гифок.
  - **Вкладка 4 — «Память скилла»:** список `learned_rules` с датами и управлением правилами.
- **Safeguard в студии:** если клиент запускает монтаж, а у него `skills.length === 0`, показывать быстрый экран: *«Создайте свой стиль монтажа за 60 сек или выберите базовый пресет»*.

---

## 5. Фаза 3 — Унификация 3 режимов входа и точные таймкоды

### 5.1. Пословные таймкоды (Word-Level Alignment)
1. **Обновить `src/app/api/ai/transcribe/route.ts`:**
   - В ветке OpenAI Whisper добавить `whisperForm.append('timestamp_granularities[]', 'word')` и `whisperForm.append('timestamp_granularities[]', 'segment')`.
   - Возвращать оба массива: `{ transcript: segments, words: WordTiming[] }`.
   - В Gemini fallback нормализовать ответ к точно такому же типу `WordTiming[]`.

2. **Обновить `src/app/api/ai/tts/route.ts`:**
   - Добавить параметр `tier: 'standard' | 'premium'` и `withTimestamps?: boolean`:
     - **`standard` (OpenAI `gpt-4o-mini-tts`):** вызывает `POST https://api.openai.com/v1/audio/speech` с `model: 'gpt-4o-mini-tts'`, загружает MP3 в R2 через `storageService.uploadFileDirect`, прогоняет быстрый Whisper word-level alignment → возвращает `{ audioUrl, durationSec, words }`.
     - **`premium` (ElevenLabs):** вызывает `POST https://api.elevenlabs.io/v1/text-to-speech/${voice_id}/with-timestamps`, преобразует посимвольный `alignment` в `words: WordTiming[]`, загружает декодированный MP3 в R2 → возвращает `{ audioUrl, durationSec, words }` без вызова Whisper.

### 5.2. Модуль Auto Jump-Cut (вырезка пауз)
- Создать **`src/lib/timeline/jumpCut.ts`**:
  - На вход: `words: WordTiming[]`, `totalDurationSec: number`, `minPauseSec = 0.45`, `paddingSec = 0.08`.
  - Строит `keepSegments: KeepSegment[]` — все активные фрагменты речи с вырезанными длинными паузами.
  - Пересчитывает `words` в виртуальные таймкоды `timelineStartSec / timelineEndSec` (именно их получают AI Director и субтитры).

### 5.3. Единый эндпоинт подготовки источника
- Создать **`POST /api/timeline/prepare-source`** (`src/app/api/timeline/prepare-source/route.ts`):
  1. `mode: 'talking_head'` + `videoUrl` → Whisper word-level + опциональный `jumpCut` → `{ inputMode, masterVideoUrl, masterAudioUrl: videoUrl, words, keepSegments, durationSec }`.
  2. `mode: 'user_voice'` + `audioUrl` → Whisper word-level + `jumpCut` → `{ inputMode, masterAudioUrl: audioUrl, words, keepSegments, durationSec }`.
  3. `mode: 'ai_voice'` + `scriptText` + `voiceId` + `ttsTier` (`standard` | `premium`) → TTS + word-level alignment → `{ inputMode, masterAudioUrl, words, durationSec }`.

---

## 6. Фаза 4 — Skill-Driven AI Director, «Don't Guess» и самообучение

### 6.1. Шаг «Don't Guess» (`POST /api/director/clarify`)
- Быстрый вызов Gemini Flash / Claude Haiku (~1–2 сек, 0 CR):
  - Принимает `words`, `inputMode`, `skill` (`UserMontageSkill`).
  - Возвращает **2–3 коротких вопроса с кнопками-вариантами** + кнопку «Сразу смонтировать на усмотрение ИИ».

### 6.2. Генератор таймлайна (`POST /api/director/generate`)
Создать **`src/lib/ai/director/skillDirector.ts`** (заменяющий `cinematicPipeline.ts` и `claudeToolDirector.ts`):
1. **Сборка системного контекста (с Prompt Caching):**
   - Законы удержания 9:16 и Safe Zones (верх `y >= 96px`, низ `y <= 1580px`, справа зона кнопок Reels `x <= 940px`).
   - `skill.skill_markdown` + `skill.pacing_metrics` + `skill.design_tokens` + `skill.scene_recipes`.
   - **Обязательный блок `LEARNED USER PREFERENCES (NEVER VIOLATE)`** из `skill.learned_rules`.
   - Каталог доступных `brand_assets` пользователя (id + описание + URL).
   - Ответы пользователя из шага `clarify`.
2. **Набор инструментов (Tool Calling — Claude Sonnet / Gemini Pro fallback):**
   - `add_camera_cut` (`micro_zoom`, `punch_zoom`, `scale_to_circle`, `split_top_bottom`, `pip_right`, `full_screen`) — в режиме `talking_head`.
   - `add_broll_clip` (`source: 'brand_asset' | 'pexels_search' | 'flux_generate' | 'ai_video'`, `queryOrPrompt`, `assetId?`, `layout`, `kenBurns`, `transitionIn`) — основной визуальный поток в режимах `user_voice` и `ai_voice`.
   - `add_overlay_scene` (`kinetic_quote`, `chart`, `list`, `stat_callout`, `comparison_card`, `tweet_card`, `icon_badge`).
   - `add_sfx_cue` (`whoosh`, `pop`, `click`, `riser`, `glitch`).
   - *(Только тариф `agency`, Уровень 2)*: `add_custom_html_scene` — кастомная HTML+CSS+GSAP сцена.
3. **Автоматическое разрешение медиа (Media Resolver):**
   - Параллельно (`Promise.allSettled`) резолвит все `add_broll_clip`:
     - `brand_asset` → `media_assets` URL.
     - `pexels_search` → `src/lib/services/pexelsService.ts` (`orientation: 'portrait'`).
     - `flux_generate` → `src/lib/services/falService.ts` (9:16 с палитрой из `skill.design_tokens`) → сохранение в R2.
     - `ai_video` → Fal/Veo (только если разрешено планом и подтверждено по кредитам).
4. **Детерминированный QA-валидатор (`src/lib/timeline/qaValidator.ts`):**
   - Исключает «чёрные дыры» без визуала в режимах `user_voice` / `ai_voice`.
   - Проверяет перекрытия оверлеев, `endSec > durationSec`, пустые `props`.
   - Проверяет соответствие `pacing_metrics.avgCutIntervalSec` (авто-добавляет `micro_zoom` или B-roll на статичных участках).
   - Применяет anticipation offset (`-skill.pacing_metrics.anticipationMs`, по умолчанию `-150ms`).
   - Санитизирует `customHtmlBlock` (запрет `<script src=...>`, `fetch`, `XMLHttpRequest`, `localStorage`, `document.cookie`, `window.top`, неразрешённых URL).

### 6.3. Хирургический патч и обучение (`POST /api/director/patch`)
- На вход: `timeline: ViraliTimeline`, `timestampSec: number`, `userNote: string`, `sceneId?: string`, `saveAsLearnedRule?: boolean`, `skillId?: string`.
- Патчит только затронутые сцены в окне `timestampSec ± 2s` (остальной таймлайн не трогается).
- При `saveAsLearnedRule === true`: извлекает краткое обобщённое правило и сохраняет его с датой в `user_montage_skills.learned_rules`.

---

## 7. Фаза 5 — HyperFrames Compiler и интерактивный `<HyperFramesPreview />`

### 7.1. Компилятор `src/lib/hyperframes/compiler.ts`

Чистая изоморфная функция `compileTimelineToHyperframesHtml(timeline: ViraliTimeline, options?: { mode: 'preview' | 'render' }): string`.

Генерирует самодостаточный HTML-документ `1080×1920`, совместимый с **HyperFrames CLI** (`data-start`, `data-duration`, GSAP 3 timeline):
1. **Head & Fonts:** Google Fonts из `timeline.designTokens.googleFonts` + CSS-переменные темы (`--accent`, `--bg`, `--surface`, `--text`, `--radius`).
2. **Слой 0 — Базовый видеоряд:**
   - В режиме `talking_head`: `<video id="master-video" playsinline>` с поддержкой `keepSegments` (маппинг `timelineSec -> sourceSec`) и GSAP-анимациями `cameraTrack`.
   - В режимах `user_voice` / `ai_voice`: анимированный фон (`backgroundPattern`) + полноэкранные клипы `bRollTrack` (`<img>` с GSAP Ken Burns + `<video>` с переходами `fade` / `slide_up` / `wipe_left` / `zoom_blur`).
3. **Слой 1 — Моушн-оверлеи (`src/lib/hyperframes/templates/`):**
   - `kineticQuote.ts`, `chart.ts` (`vertical_bars` / `horizontal_progress` / `radial_gauge`), `listOverlay.ts`, `statCallout.ts`, `comparisonCard.ts`, `tweetCard.ts`, `iconBadge.ts`, `customHtml.ts`.
4. **Слой 2 — Кинетические субтитры (Word-Level):**
   - Группировка `timeline.words` по 2–4 слова, подсветка текущего активного слова с GSAP-пружиной (`pop` / `karaoke` / `glow`) в зоне `y = 78–83%`.
5. **Слой 3 — Аудио-слой и SFX:**
   - Мастер-аудио, SFX (`whoosh`, `pop`, `click`, `riser`, `glitch` из R2 `/sfx/`) и фоновая музыка с авто-дакингом.
6. **Слой 4 — Watermark:** только при `timeline.watermark === true` (`free`).
7. **Master Timeline Controller Script:**
   - Единый `gsap.timeline({ paused: true })` длиной `timeline.durationSec`.
   - Детерминированный `window.__viraliSeek(timeSec)` (для HyperFrames CLI и скраббера).
   - `postMessage`-мост в `preview`-режиме (`PLAY`, `PAUSE`, `SEEK`, `SELECT_SCENE` ↔ `TIME_UPDATE`, `SCENE_CLICK`).
   - Для **iOS Safari / Telegram WebApp**: `masterAudio.currentTime` является master clock для `masterTl.time(...)`.

### 7.2. Компонент превью `src/components/studio/HyperFramesPreview.tsx`
- Заменяет `@remotion/player` в `MotionDirectorModal.tsx` и интегрируется в единую студию.
- Рендерит `<iframe srcDoc={compiledHtml} sandbox="allow-scripts" allow="autoplay" />` (строго **без** `allow-same-origin`).
- Управление: Play/Pause, скраббер с маркерами сцен, кнопка **«Исправить эту секунду»** → `/api/director/patch` с чекбоксом *«Запомнить правило в скилле»*.

---

## 8. Фаза 6 — Облачный Render Worker на Hetzner VPS (`render-worker/`)

### 8.1. API экспорта в Next.js (`src/app/api/render/hyperframes/route.ts`)
- **`POST`**:
  1. `getAuthContext()` + проверка владения `projectId`.
  2. Проверка прав плана (`assertPlanEntitlement`) и расчёт стоимости `calculateRenderCost`.
  3. Проставление `timeline.watermark = (plan === 'free')`.
  4. **Атомарное списание кредитов** (`deductCredits`).
  5. Компиляция HTML (`compileTimelineToHyperframesHtml(timeline, { mode: 'render' })`) и загрузка HTML в R2 (`compiled_html_url`).
  6. Создание записи в `render_jobs` (`engine: 'hyperframes'`, `status: 'queued'`, `skill_id`, `timeline_json`, `compiled_html_url`, `credits_charged`, `config_json: { telegram_chat_id }`).
  7. Мгновенный ответ `<300ms`: `{ success: true, jobId, creditsCharged }`.
- **`GET ?jobId=...`**: возвращает `status`, `progress`, `status_message`, `output_url`, `error_log`.

### 8.2. Изолированный сервис `render-worker/` для Hetzner VPS
Создать в корне репозитория подпапку `render-worker/`:

- **`render-worker/Dockerfile`**:
  - Образ `node:22-bookworm-slim` (мультиархитектурная совместимость x86_64 и ARM64 для Hetzner `CX`/`CAX`!)
  - Установка `ffmpeg`, `chromium`, шрифтов `fonts-noto`, `fonts-dejavu`, `fonts-liberation` (кириллица + латиница)
  - Установка `hyperframes`, `@supabase/supabase-js`, `@aws-sdk/client-s3`
  - Запуск от непривилегированного пользователя `worker`
- **`render-worker/docker-compose.yml` (настройки под бюджетный Hetzner VPS):**
  - Ограничения ресурсов, чтобы безопасно жить рядом с другими проектами на одном VPS:
    - `mem_limit: 2500m` (для 4 GB RAM VPS, например `CX22`), `shm_size: 1gb` (критично для стабильной работы Chromium!)
    - `cpus: "1.5"`
    - `restart: unless-stopped`
    - `RENDER_WORKER_CONCURRENCY=1` (на `CX22` 4 GB RAM) / `=2` (на `CX32` 8 GB RAM)
  - В `render-worker/README.md` описать одноразовую настройку хоста: проверка `free -h` / `nproc`, включение swap 4 GB (`fallocate -l 4G /swapfile`), запуск `docker compose up -d --build`.
  - *(SSH-реквизиты существующего Hetzner VPS пользователя хранятся локально в одном из соседних проектов в `C:\Sher_AI_Studio\projects\` — использовать только при деплое, не добавлять в этот репозиторий!)*
- **`render-worker/src/index.ts`**:
  1. Поллинг `supabaseAdmin.rpc('claim_next_render_job', { p_worker_id })` каждые 2 секунды + graceful shutdown на `SIGTERM`.
  2. **SSRF & Security Validator:** проверка всех URL в `timeline_json` и HTML — разрешены только `https://` с `ALLOWED_MEDIA_HOSTS`. Блокировка `localhost`, `127.0.0.1`, `169.254.169.254`, `10.*`, `192.168.*`.
  3. Скачивание HTML в `/tmp/job_${jobId}/index.html`.
  4. Запуск `npx hyperframes render index.html --output video_only.mp4 --width 1080 --height 1920 --fps ${fps}` с обновлением `render_jobs.progress` (15% → 85%).
  5. **Студийный аудио-микс через FFmpeg (85% → 95%):**
     - Нарезка аудио по `keepSegments` с кроссфейдом 15ms;
     - Наложение `sfxEvents` через `adelay`;
     - Фоновая музыка с `sidechaincompress` (авто-дакинг) + `loudnorm` (-14 LUFS);
     - Муксинг в `output.mp4` (`-c:v copy -c:a aac -b:a 192k -movflags +faststart`).
  6. Загрузка `output.mp4` в Cloudflare R2 (`renders/${userId}/${jobId}.mp4`).
  7. Обновление `render_jobs` (`status = 'completed'`, `progress = 100`, `output_url`, `completed_at = now()`) и `projects.final_video_url`.
  8. **Доставка в Telegram (`@Viralengin_bot`):** отправка готового видео (или ссылки, если >50MB) пользователю по `telegram_chat_id`.
  9. **Обработка ошибок и Auto-Refund:** в `catch` пометить `failed`, вызвать `refundCredits` (идемпотентно), уведомить админа, удалить `/tmp/job_${jobId}`.

### 8.3. Вывод Remotion из проекта (Cleanup)
После прохождения E2E-приёмки Фазы 7:
- Отключить `src/lib/remotion/remotionClientExporter.ts` в `useStudioExport.ts`.
- Удалить `remotion`, `@remotion/player`, `@remotion/media-utils` из `package.json` и директорию `src/remotion/`.

---

## 9. Фаза 7 — Верификация, тесты и чек-лист приёмки (DoD)

### 9.1. Автоматические тесты (Vitest — `npm test`)
1. `src/lib/pricing.test.ts` — расчёт кредитов для всех 3 режимов, BYOK, Telegram Stars (×1.38), лимиты `maxSkills`.
2. `src/lib/timeline/jumpCut.test.ts` — вырезка пауз и точность пересчёта `WordTiming[]`.
3. `src/lib/timeline/qaValidator.test.ts` — проверка пустых сцен, перекрытий, невалидных URL и санитизации `customHtmlBlock`.
4. `src/lib/hyperframes/compiler.test.ts` — проверка генерации валидного HTML для всех 3 режимов и всех 7 шаблонов.

### 9.2. Сквозной E2E чек-лист
- [ ] **Скилл из YouTube + скринов:** 1 YouTube Shorts + 2 скриншота → `user_montage_skills` с заполненными `pacing_metrics`, `design_tokens`, `skill_markdown` + 5-сек демо в `<HyperFramesPreview />`.
- [ ] **Скилл через «Grill Me»:** 2 раунда (8 кликов) → валидный скилл без референсов.
- [ ] **Режим 1 (Говорящая голова):** видео 30–60с → Whisper word-level + jump-cut → AI Director → превью совпадает с MP4 из Hetzner `render-worker` → доставка в `@Viralengin_bot`.
- [ ] **Режим 2 (Только голос):** аудио 30с → авто-подбор B-roll (brand assets / Pexels / Flux) + карточки → MP4 без пустых кадров.
- [ ] **Режим 3 (Авто-голос TTS):** проверка обоих тиров — **OpenAI `gpt-4o-mini-tts`** (`standard`) и **ElevenLabs `/with-timestamps`** (`premium`) → синхронные субтитры и музыка с дакингом.
- [ ] **Патч + самообучение:** правка на секунде `0:15` → правило сохранилось в `learned_rules` → применяется в следующем ролике.
- [ ] **Защита денег:** при ошибке воркера кредиты возвращаются ровно 1 раз (`credits_refunded = true`).
- [ ] **Мобильный тест:** превью в `<HyperFramesPreview />` без рассинхрона звука в iOS Safari и Telegram Mini App.
- [ ] **Сборка и деплой:** `npm run build` без ошибок; деплой через `git push origin main`.

---

## 10. Переменные окружения (`.env`)

Добавить в Vercel (Project Settings → Environment Variables) и `render-worker/.env`:
- `RENDER_WORKER_CONCURRENCY=1` *(для 4 GB RAM Hetzner VPS; `2` для 8 GB+)*
- `ALLOWED_MEDIA_HOSTS=pub-xxxx.r2.dev,xxxx.supabase.co,images.pexels.com,videos.pexels.com,fonts.googleapis.com,fonts.gstatic.com,cdn.jsdelivr.net`
- `R2_SFX_BASE_URL=https://<your-r2-domain>/sfx` *(залить 5 SFX-файлов: `whoosh.mp3`, `pop.mp3`, `click.mp3`, `riser.mp3`, `glitch.mp3`)*
- `TRIBUTE_CREATOR_SUB_ID`, `TRIBUTE_PRO_SUB_ID`, `TRIBUTE_AGENCY_SUB_ID`
- `OPENAI_API_KEY` *(Whisper word-level + Standard TTS `gpt-4o-mini-tts`)*
- `ELEVENLABS_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `FAL_KEY`, `PEXELS_API_KEY`, `R2_*`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`

---

## 11. Рекомендуемый порядок коммитов для исполняющего агента

1. **Commit 1 (Фаза 0 + Фаза 1):** `src/lib/pricing.ts`, обновление `credits.ts` и биллинга, SQL-миграция, типы `montageSkill.ts` и `viraliTimeline.ts`.
2. **Commit 2 (Фаза 2):** API `/api/skills/*` (`extract`, `grill-me`, CRUD, `learn`, `assets`) + UI «Мои стили (Скиллы)».
3. **Commit 3 (Фаза 3):** Word-level Whisper, OpenAI `gpt-4o-mini-tts` + ElevenLabs `/with-timestamps`, `jumpCut.ts`, `/api/timeline/prepare-source`.
4. **Commit 4 (Фаза 4):** `skillDirector.ts`, `qaValidator.ts`, `/api/director/clarify`, `/api/director/generate`, `/api/director/patch`.
5. **Commit 5 (Фаза 5):** `src/lib/hyperframes/compiler.ts` + 7 HTML/GSAP-шаблонов + `<HyperFramesPreview />`.
6. **Commit 6 (Фаза 6 + Фаза 7):** `render-worker/` (Dockerfile + `docker-compose.yml` под Hetzner + FFmpeg audio mix + R2 + `@Viralengin_bot` + auto-refund), `/api/render/hyperframes`, Vitest-тесты и удаление `@remotion/*`.
