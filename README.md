# ViralE — AI Reels Studio & Auto-Montage Engine

Full-cycle AI content production platform (`virale.uno`) built with Next.js 16, Supabase, Google Gemini, HeyGen, and HyperFrames.

## Core Capabilities

- **Expert Portrait v2 (`src/lib/experts/expertService.ts`, `ExpertPortraitModal`)**
  - Structured profiles (`expert_profiles` table) with tariff limits (`Free/Creator = 1`, `Pro Studio = 3`, `Agency = 10`).
  - Multi-format import: structured form, guided questionnaire, raw text, and `.pdf` / `.docx` / `.txt` / `.md` file parsing (`/api/experts/parse`).
  - **Proof Bank** (real case metrics, failures, facts — prevents fabricated stats), real client quotes, few-shot voice transcripts, and customizable **Anti-Slop stop-list**.
  - **Pain Mining** (`/api/experts/pain-mining`): extracts trigger topics directly from client DMs, comments, and reviews.
- **Reels Studio (`/app/reels-studio`, `src/lib/ai/reelsEngine.ts`)**
  - 3-click brief: **Hunt's Ladder (1–5)** × **3×3 Angle Matrix (TRIZ)** × **Script Templates** (10 built-in including 5 FOMO templates + custom user templates).
  - 4-stage AI generation using `PRO_MODEL`: Context Picker → 5 Diverse Hooks → Monologue Writer → **Critic Pass** auto-polish.
  - **Content Sprint** (7 balanced reels across Hunt stages) & **A/B Hook Variations**.
- **Production & HyperFrames Auto-Montage**
  - **Primary path:** Adaptive fullscreen **Teleprompter** (`/app/projects/[id]/studio?tab=teleprompter`).
  - **Additional modes:** `AutoMontageHub` (3-mode audio/video pipeline + Jump-Cut + HyperFrames 1080p/4K cloud render), `HeyGenAvatarFlow`, `FacelessStudio`, and `AvatarHub`.
  - **AI Montage Skills (`SkillStudioModal`)**: clone cut pacing, typography, and motion recipes from 1–3 YouTube links or reference screenshots.
- **Telegram Integration:** Official bot `@Viralengin_bot` (`https://t.me/Viralengin_bot`).

## Tech Stack & Setup

- **Framework:** Next.js 16.2.4 (App Router, `next-intl` `en`/`ru`)
- **Database & Storage:** Supabase (PostgreSQL + RLS + Storage) / Cloudflare R2 fallback
- **AI:** `@google/genai`, `@anthropic-ai/sdk`, Groq, ElevenLabs, HeyGen, Fal.ai
- **Video Render:** HyperFrames + FFmpeg

### Development & Testing

```bash
npm install
npm run dev
npx vitest run
```

### Database Migrations

Apply SQL files in `supabase/migrations/` in chronological order in the Supabase SQL Editor, including:
- `20261216_montage_skills_and_hyperframes.sql`
- `20261219_expert_profiles_and_templates.sql`

### Deployment

Production deploys automatically via Vercel on push to `main`.
