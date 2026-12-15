-- Phase 1 Migration: User Montage Skills, Brand Assets Library, and HyperFrames Render Worker Queue

-- 1. User Montage Skills table
CREATE TABLE IF NOT EXISTS public.user_montage_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    thumbnail_url TEXT,
    source_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    skill_markdown TEXT NOT NULL DEFAULT '',
    pacing_metrics JSONB NOT NULL DEFAULT '{
      "avgCutIntervalSec": 3.5,
      "speakerOnCameraRatio": 0.6,
      "zoomFrequencyPerMin": 6,
      "sfxDensity": "medium",
      "minPauseToCutSec": 0.45,
      "anticipationMs": 150
    }'::jsonb,
    design_tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
    scene_recipes JSONB NOT NULL DEFAULT '[]'::jsonb,
    layout_grammar JSONB NOT NULL DEFAULT '{
      "talkingHeadModes": ["full_screen", "pip_circle_left", "split_top_bottom", "floating_hud"],
      "facelessStrategy": "hybrid",
      "allowReactionGifs": false
    }'::jsonb,
    learned_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    brand_asset_ids UUID[] NOT NULL DEFAULT '{}',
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

-- 2. Extend media_assets for Brand Assets Library
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS skill_id UUID REFERENCES public.user_montage_skills(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS description TEXT;

CREATE INDEX IF NOT EXISTS idx_media_assets_skill_id ON public.media_assets(skill_id) WHERE skill_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_media_assets_user_id ON public.media_assets(user_id) WHERE user_id IS NOT NULL;

-- 3. Extend render_jobs for HyperFrames Worker and credit refund safety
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

-- 4. Atomic job claiming RPC for render-worker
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
