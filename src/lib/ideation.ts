import { SupabaseClient } from '@supabase/supabase-js';
import { getModel } from './ai/gemini';
import { safeJsonParse } from './utils';
import { buildExpertContextString, getExpertProfile } from './experts/expertService';
import fs from 'fs';
import path from 'path';

export interface IdeaSuggestion {
  id?: string;
  topic_title: string;
  rationale: string;
  viral_potential_score: number;
  category?: string;
  hunt_stage?: number;
  angle_cell?: string;
  created_at?: string;
}

function formatDNA(answers: any): string {
  if (!answers) return "Missing DNA.";
  
  // Map developer keys (from DNABlock.tsx) to methodology terms (from Bible_SOT)
  return `
    🧬 BRAND IDENTITY:
    - NICHE (Super-niша): ${answers.sphere || answers.niche || 'N/A'}
    - TARGET AUDIENCE (Avatar/Who): ${answers.audience || answers.target_audience || 'N/A'}
    - DEEP FEARS/PAINS (Pain Point): ${answers.painPoint || answers.pain_points || 'N/A'}
    - UNIQUE METHOD (Secret Sauce): ${answers.approach || answers.expertise || 'N/A'}
    - CONTENT GOAL: ${answers.goal || 'N/A'}
    - TONE OF VOICE: ${answers.tone || 'N/A'}
    - FINAL OFFER: ${answers.advantage || answers.final_offer || 'N/A'}
  `;
}

export async function generateDailyIdeas(
  supabase: SupabaseClient,
  userId: string,
  locale: string = 'en',
  category?: string
): Promise<IdeaSuggestion[]> {
  const targetCategory = category || "General";
  const languageName = locale === 'ru' ? 'Russian' : 'English';

  let profile: any = null;
  try {
    // 0. Check total idea count for user
    const { count: totalIdeas } = await supabase
      .from('ideation_feed')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (totalIdeas && totalIdeas >= 200) {
      console.log(`User ${userId} reached 200 idea limit. Generation paused.`);
      return [];
    }
    
    // 1. Fetch user persona via Expert Profile v2 + legacy profile fallback
    const [{ data: fetchedProfile }, expertProfile] = await Promise.all([
      supabase
        .from('profiles')
        .select('digital_shadow_prompt, storybrand_raw_content, industry_context, dna_answers, synthetic_training_data, tier')
        .eq('id', userId)
        .single(),
      getExpertProfile(supabase, userId).catch(() => null),
    ]);

    profile = fetchedProfile;

    let dnaContext = expertProfile ? buildExpertContextString(expertProfile) : '';

    if (!dnaContext || dnaContext.length < 40) {
      if (profile?.storybrand_raw_content && profile.storybrand_raw_content.trim().length > 20) {
        dnaContext = `🧬 STORYBRAND STRATEGY DOCUMENT:\n${profile.storybrand_raw_content}`;
      } else if (profile?.digital_shadow_prompt && profile.digital_shadow_prompt.trim().length > 10) {
        dnaContext = `🧬 DIGITAL SHADOW DNA:\n${profile.digital_shadow_prompt}`;
      } else if (profile?.dna_answers && Object.values(profile.dna_answers).some((v: any) => v && String(v).length > 2)) {
        dnaContext = formatDNA(profile.dna_answers);
      } else {
        dnaContext = locale === 'ru'
          ? `НИША: Экспертный бизнес, маркетинг, контент и продажи.`
          : `NICHE: Expert business, digital marketing, content and conversion.`;
      }
    }

    // Load Content Lego constraints if present
    let contentLego = '';
    try {
      const legoPath = path.join(process.cwd(), 'Bible_SOT', 'AI_prompts', 'Content_lego.md');
      if (fs.existsSync(legoPath)) {
        contentLego = fs.readFileSync(legoPath, 'utf-8').slice(0, 1500);
      }
    } catch {
      // ignore
    }

    const randomSeed = Math.floor(Math.random() * 1000000);
    const prompt = `
      You are an Elite Reels & Shorts Content Strategist.
      Generate 5 NON-CLICHÉ, hyper-specific video topic ideas for category: "${targetCategory}".

      EXPERT PORTRAIT & FACTS:
      ${dnaContext}

      ${contentLego ? `STRUCTURE NOTES:\n${contentLego}` : ''}

      RANDOM SEED: ${randomSeed} | TIMESTAMP: ${new Date().toISOString()}

      STRICT ANTI-BANAL RULES:
      - NEVER use generic clichés like "Почему 90% экспертов...", "Перестаньте делать это в 2026 году", "Главная ошибка", "Секретный секрет", "Учёные доказали".
      - Ground every topic in REAL pains, client quotes, objections, or specific mechanisms from the Expert Portrait above.
      - Map each idea to Ben Hunt's Awareness Stage (1..5) and a 3x3 Angle Cell ("detail_past" | "detail_present" | "detail_future" | "system_past" | "system_present" | "system_future" | "market_past" | "market_present" | "market_future").
      - CRITICAL: All generated text MUST BE STRICTLY IN ${languageName}!

      CATEGORY FOCUS ("${targetCategory}"):
      - "Hooks": Sharp first-2-second opening angles (no generic clickbait).
      - "Roles": Distinct stances/perspectives for the expert (e.g. "Практик-скептик", "Разбор изнутри").
      - "Awareness": Broad-reach problem/market shift hooks (Hunt stage 1).
      - "Problem": Specific daily pain or frustration in the client's own words (Hunt stage 2).
      - "Solution": Specific mechanism/proof from the expert's method (Hunt stage 3-4).
      - "Loyalty" / "Case Study": Real case breakdowns & values (Hunt stage 4).
      - "Fast Sales": FOMO / window of opportunity / objection crushing with clear CTA (Hunt stage 5).
      - "Trends": Current industry shift or format adapted strictly to the expert's niche.

      OUTPUT FORMAT (strict JSON):
      {
        "ideas": [
          {
            "topic_title": "Concrete, non-banal Reels topic",
            "rationale": "Why this triggers this segment & what proof/angle it uses",
            "viral_potential_score": 92,
            "hunt_stage": 2,
            "angle_cell": "detail_present",
            "category": "${targetCategory}"
          }
        ]
      }
    `;

    const syntheticData = (profile?.synthetic_training_data as Record<string, any>) || {};
    const geminiApiKey = syntheticData.gemini_api_key || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || undefined;

    const proModel = getModel('pro', locale, 'json', geminiApiKey);
    let text = '';
    let ideasArray: any[] = [];

    // Try up to 2 attempts (22s timeout per attempt)
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const generationPromise = proModel.generateContent(
          attempt === 1 
            ? prompt 
            : `${prompt}\n\nCRITICAL RETRY: Output ONLY raw valid JSON object with key "ideas". Do not wrap in markdown or explanatory text.`
        );
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('AI generation timed out after 22 seconds')), 22000)
        );

        const result: any = await Promise.race([generationPromise, timeoutPromise]);
        const response = await result.response;
        text = response.text().trim();

        const parsed = safeJsonParse<any>(text);
        if (Array.isArray(parsed)) {
          ideasArray = parsed;
        } else if (parsed && typeof parsed === 'object' && parsed !== null) {
          const candidateArray = 
            parsed.ideas || 
            parsed.topics || 
            parsed.data || 
            parsed.results || 
            parsed.items || 
            parsed.suggestions ||
            parsed[targetCategory] ||
            parsed[targetCategory.toLowerCase()] ||
            Object.values(parsed).find((val: any) => Array.isArray(val));

          if (Array.isArray(candidateArray)) {
            ideasArray = candidateArray;
          } else {
            const values = Object.values(parsed).filter((v: any) => v && typeof v === 'object' && (v.topic_title || v.title));
            if (values.length > 0) {
              ideasArray = values;
            }
          }
        }

        if (ideasArray.length > 0) {
          console.log(`[generateDailyIdeas:${targetCategory}] Successfully generated ${ideasArray.length} ideas on attempt ${attempt}.`);
          break;
        } else {
          console.warn(`[generateDailyIdeas:${targetCategory}] Attempt ${attempt} returned no ideas. Raw text snippet:`, text.slice(0, 250));
        }
      } catch (parseError: any) {
        console.warn(`[generateDailyIdeas:${targetCategory}] Attempt ${attempt} exception: ${parseError?.message || parseError}. Raw text snippet: "${text.slice(0, 250)}"`);
      }
    }

    if (ideasArray.length === 0) {
      // Fallback to Groq if configured
      const groqApiKey = profile?.groq_api_key || process.env.GROQ_API_KEY || undefined;
      if (groqApiKey) {
        try {
          const { generateDailyIdeas: generateGroqIdeas } = await import('./ai/groq');
          const groqIdeas = await generateGroqIdeas(prompt, locale, groqApiKey);
          if (Array.isArray(groqIdeas) && groqIdeas.length > 0) {
            ideasArray = groqIdeas;
            console.log(`[generateDailyIdeas:${targetCategory}] Groq fallback successfully generated ${ideasArray.length} ideas.`);
          }
        } catch (groqErr) {
          console.warn(`[generateDailyIdeas:${targetCategory}] Groq fallback failed:`, groqErr);
        }
      }
    }

    if (ideasArray.length > 0) {
      return ideasArray.map((i: any) => ({ 
        topic_title: i.topic_title || i.title || (locale === 'ru' ? 'Виральная идея' : 'Viral Topic Idea'),
        rationale: i.rationale || '',
        viral_potential_score: typeof i.viral_potential_score === 'number' ? i.viral_potential_score : 88,
        category: targetCategory,
        hunt_stage: Number(i.hunt_stage) || undefined,
        angle_cell: typeof i.angle_cell === 'string' ? i.angle_cell : undefined,
      }));
    }
  } catch (outerErr: any) {
    console.warn(`[generateDailyIdeas:${targetCategory}] Caught outer exception during generation for user ${userId}:`, {
      message: outerErr?.message || String(outerErr),
      category: targetCategory,
      locale
    });
  }

  // Do not pollute the feed with hardcoded cliché fallback templates
  return [];
}

export async function saveIdeasToFeed(supabase: SupabaseClient, userId: string, ideas: IdeaSuggestion[]) {
  try {
    const { error } = await supabase
      .from('ideation_feed')
      .insert(
        ideas.map(idea => ({
          user_id: userId,
          topic_title: idea.topic_title,
          rationale: idea.rationale,
          viral_potential_score: idea.viral_potential_score,
          category: idea.category,
          metadata: { 
            created_at: new Date().toISOString(),
            ...(idea.hunt_stage ? { hunt_stage: idea.hunt_stage } : {}),
            ...(idea.angle_cell ? { angle_cell: idea.angle_cell } : {}),
          },
          status: 'new'
        }))
      );
    if (error) {
      console.error('[saveIdeasToFeed] Database insertion error for user', userId, ':', error);
    } else {
      console.log(`[saveIdeasToFeed] Saved ${ideas.length} ideas for user ${userId}.`);
    }
  } catch (e: any) {
    console.error('[saveIdeasToFeed] Exception saving ideas to database:', { userId, message: e?.message, stack: e?.stack });
  }
}
