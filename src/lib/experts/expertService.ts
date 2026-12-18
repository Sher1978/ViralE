import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_ANTI_SLOP_WORDS,
  type AudienceSegment,
  type ExpertOffer,
  type ExpertProfile,
  type ObjectionItem,
  type ProofItem,
  type RawSourceMeta,
  type VoiceProfile,
} from '@/lib/types/expertProfile';

function isMissingTableError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('expert_profiles') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}

export function normalizeExpertProfile(raw: any, userId: string): ExpertProfile {
  const voice: VoiceProfile = {
    tone: String(raw?.voice_profile?.tone || '').trim(),
    speakingStyle: String(raw?.voice_profile?.speakingStyle || '').trim(),
    signaturePhrases: Array.isArray(raw?.voice_profile?.signaturePhrases)
      ? raw.voice_profile.signaturePhrases.map(String).filter(Boolean)
      : [],
    sampleTranscripts: Array.isArray(raw?.voice_profile?.sampleTranscripts)
      ? raw.voice_profile.sampleTranscripts.map(String).filter(Boolean)
      : [],
  };

  const offer: ExpertOffer = {
    leadMagnet: String(raw?.offer?.leadMagnet || '').trim(),
    keywordCta: String(raw?.offer?.keywordCta || '').trim(),
    mainProduct: String(raw?.offer?.mainProduct || '').trim(),
    fomoTrigger: String(raw?.offer?.fomoTrigger || '').trim(),
    mainEnemy: String(raw?.offer?.mainEnemy || '').trim(),
  };

  const audience_segments: AudienceSegment[] = Array.isArray(raw?.audience_segments)
    ? raw.audience_segments.map((seg: any, idx: number) => ({
        id: String(seg?.id || `aud_${idx + 1}`),
        label: String(seg?.label || '').trim(),
        pains: String(seg?.pains || '').trim(),
        desires: String(seg?.desires || '').trim(),
        clientQuotes: Array.isArray(seg?.clientQuotes)
          ? seg.clientQuotes.map(String).filter(Boolean)
          : [],
      }))
    : [];

  const proof_bank: ProofItem[] = Array.isArray(raw?.proof_bank)
    ? raw.proof_bank.map((p: any, idx: number) => ({
        id: String(p?.id || `proof_${idx + 1}`),
        type: ['case', 'personal_story', 'failure', 'fact'].includes(p?.type) ? p.type : 'case',
        title: String(p?.title || '').trim(),
        metricOrDetail: String(p?.metricOrDetail || '').trim(),
        context: String(p?.context || '').trim(),
      }))
    : [];

  const objections: ObjectionItem[] = Array.isArray(raw?.objections)
    ? raw.objections.map((o: any, idx: number) => ({
        id: String(o?.id || `obj_${idx + 1}`),
        objection: String(o?.objection || '').trim(),
        reframe: String(o?.reframe || '').trim(),
      }))
    : [];

  const anti_slop_list: string[] = Array.isArray(raw?.anti_slop_list)
    ? Array.from(new Set(raw.anti_slop_list.map((s: any) => String(s).trim()).filter(Boolean)))
    : [];

  const raw_sources: RawSourceMeta[] = Array.isArray(raw?.raw_sources) ? raw.raw_sources : [];

  const normalized: ExpertProfile = {
    id: String(raw?.id || crypto.randomUUID()),
    user_id: userId,
    name: String(raw?.name || 'Мой экспертный профиль').trim(),
    is_default: Boolean(raw?.is_default),
    niche: String(raw?.niche || '').trim(),
    audience_segments,
    proof_bank,
    voice_profile: voice,
    anti_slop_list,
    objections,
    offer,
    raw_sources,
    completeness_score: 0,
    created_at: raw?.created_at,
    updated_at: raw?.updated_at,
  };

  normalized.completeness_score = calculateCompletenessScore(normalized);
  return normalized;
}

export function calculateCompletenessScore(profile: Partial<ExpertProfile>): number {
  let score = 0;
  if (profile.niche && profile.niche.trim().length >= 3) score += 15;

  const segments = profile.audience_segments || [];
  if (segments.some((s) => s.label || s.pains)) score += 15;
  if (segments.some((s) => (s.clientQuotes || []).length > 0)) score += 10;

  const proofs = profile.proof_bank || [];
  if (proofs.length >= 1) score += 15;
  if (proofs.length >= 3) score += 10;

  const voice = profile.voice_profile;
  if (voice?.tone || voice?.speakingStyle) score += 10;
  if ((voice?.sampleTranscripts || []).length >= 1) score += 15;

  const offer = profile.offer;
  if (offer?.mainProduct || offer?.leadMagnet) score += 10;

  return Math.min(100, score);
}

function buildSeedExpertFromLegacyProfile(profile: any, userId: string): ExpertProfile {
  const dna = profile?.dna_answers || {};
  const niche = String(dna.sphere || dna.niche || profile?.industry_context || '').trim();
  const audienceLabel = String(dna.audience || dna.target_audience || '').trim();
  const pains = String(dna.painPoint || dna.pain_points || '').trim();
  const tone = String(dna.tone || '').trim();
  const approach = String(dna.approach || dna.expertise || '').trim();
  const advantage = String(dna.advantage || dna.final_offer || '').trim();

  const rawSources: RawSourceMeta[] = [];
  if (profile?.storybrand_raw_content) {
    rawSources.push({
      id: 'legacy_sb',
      kind: 'legacy_storybrand',
      filename: profile?.storybrand_filename || 'StoryBrand',
      addedAt: new Date().toISOString(),
      excerpt: String(profile.storybrand_raw_content).slice(0, 600),
    });
  }
  if (profile?.digital_shadow_prompt) {
    rawSources.push({
      id: 'legacy_dna',
      kind: 'legacy_dna',
      addedAt: new Date().toISOString(),
      excerpt: String(profile.digital_shadow_prompt).slice(0, 600),
    });
  }

  return normalizeExpertProfile(
    {
      name: profile?.full_name && !String(profile.full_name).startsWith('Media Creator')
        ? String(profile.full_name)
        : 'Основной экспертный профиль',
      is_default: true,
      niche,
      audience_segments: audienceLabel || pains
        ? [
            {
              id: 'aud_legacy_1',
              label: audienceLabel || 'Основная аудитория',
              pains,
              desires: String(dna.goal || '').trim(),
              clientQuotes: [],
            },
          ]
        : [],
      proof_bank: approach
        ? [
            {
              id: 'proof_legacy_1',
              type: 'fact',
              title: 'Ключевая методика / отличие',
              metricOrDetail: approach,
              context: String(profile?.digital_shadow_prompt || '').slice(0, 300),
            },
          ]
        : [],
      voice_profile: {
        tone,
        speakingStyle: String(profile?.digital_shadow_prompt || '').slice(0, 400),
        signaturePhrases: [],
        sampleTranscripts: [],
      },
      anti_slop_list: [],
      objections: [],
      offer: {
        leadMagnet: '',
        keywordCta: '',
        mainProduct: advantage,
        fomoTrigger: '',
        mainEnemy: '',
      },
      raw_sources: rawSources,
    },
    userId
  );
}

export async function listExpertProfiles(
  supabase: SupabaseClient<any, any, any>,
  userId: string
): Promise<ExpertProfile[]> {
  const { data, error } = await supabase
    .from('expert_profiles')
    .select('*')
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });

  if (!error) {
    if (data && data.length > 0) {
      return data.map((row: any) => normalizeExpertProfile(row, userId));
    }
    // Auto-backfill from legacy profiles table
    const { data: legacy } = await supabase
      .from('profiles')
      .select('full_name, digital_shadow_prompt, storybrand_raw_content, storybrand_filename, dna_answers, industry_context')
      .eq('id', userId)
      .single();

    const seed = buildSeedExpertFromLegacyProfile(legacy, userId);
    const { data: inserted, error: insErr } = await supabase
      .from('expert_profiles')
      .insert({
        user_id: userId,
        name: seed.name,
        is_default: true,
        niche: seed.niche,
        audience_segments: seed.audience_segments,
        proof_bank: seed.proof_bank,
        voice_profile: seed.voice_profile,
        anti_slop_list: seed.anti_slop_list,
        objections: seed.objections,
        offer: seed.offer,
        raw_sources: seed.raw_sources,
        completeness_score: seed.completeness_score,
      })
      .select('*')
      .single();

    if (!insErr && inserted) {
      return [normalizeExpertProfile(inserted, userId)];
    }
    return [seed];
  }

  if (!isMissingTableError(error)) {
    throw error;
  }

  // Fallback storage in profiles.knowledge_base_json._expert_profiles
  const { data: legacy } = await supabase
    .from('profiles')
    .select('full_name, digital_shadow_prompt, storybrand_raw_content, storybrand_filename, dna_answers, industry_context, knowledge_base_json')
    .eq('id', userId)
    .single();

  const kb = (legacy?.knowledge_base_json && typeof legacy.knowledge_base_json === 'object')
    ? legacy.knowledge_base_json
    : {};
  const stored = Array.isArray(kb._expert_profiles) ? kb._expert_profiles : [];
  if (stored.length > 0) {
    return stored.map((row: any) => normalizeExpertProfile(row, userId));
  }

  const seed = buildSeedExpertFromLegacyProfile(legacy, userId);
  await supabase
    .from('profiles')
    .update({ knowledge_base_json: { ...kb, _expert_profiles: [seed] } })
    .eq('id', userId);
  return [seed];
}

export async function getExpertProfile(
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  expertId?: string | null
): Promise<ExpertProfile> {
  const list = await listExpertProfiles(supabase, userId);
  if (expertId) {
    const match = list.find((e) => e.id === expertId);
    if (match) return match;
  }
  return list.find((e) => e.is_default) || list[0];
}

export async function createExpertProfile(
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  payload: Partial<ExpertProfile>
): Promise<ExpertProfile> {
  const normalized = normalizeExpertProfile(
    { ...payload, is_default: Boolean(payload.is_default) },
    userId
  );

  const { data, error } = await supabase
    .from('expert_profiles')
    .insert({
      user_id: userId,
      name: normalized.name,
      is_default: normalized.is_default,
      niche: normalized.niche,
      audience_segments: normalized.audience_segments,
      proof_bank: normalized.proof_bank,
      voice_profile: normalized.voice_profile,
      anti_slop_list: normalized.anti_slop_list,
      objections: normalized.objections,
      offer: normalized.offer,
      raw_sources: normalized.raw_sources,
      completeness_score: normalized.completeness_score,
    })
    .select('*')
    .single();

  if (!error && data) {
    return normalizeExpertProfile(data, userId);
  }
  if (!isMissingTableError(error)) {
    throw error;
  }

  const list = await listExpertProfiles(supabase, userId);
  const nextList = normalized.is_default
    ? [...list.map((e) => ({ ...e, is_default: false })), normalized]
    : [...list, normalized];

  const { data: prof } = await supabase
    .from('profiles')
    .select('knowledge_base_json')
    .eq('id', userId)
    .single();
  const kb = (prof?.knowledge_base_json && typeof prof.knowledge_base_json === 'object') ? prof.knowledge_base_json : {};
  await supabase
    .from('profiles')
    .update({ knowledge_base_json: { ...kb, _expert_profiles: nextList } })
    .eq('id', userId);
  return normalized;
}

export async function updateExpertProfile(
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  expertId: string,
  updates: Partial<ExpertProfile>
): Promise<ExpertProfile> {
  const current = await getExpertProfile(supabase, userId, expertId);
  const merged = normalizeExpertProfile({ ...current, ...updates, id: expertId }, userId);

  if (updates.is_default === true) {
    await supabase
      .from('expert_profiles')
      .update({ is_default: false })
      .eq('user_id', userId);
  }

  const { data, error } = await supabase
    .from('expert_profiles')
    .update({
      name: merged.name,
      is_default: merged.is_default,
      niche: merged.niche,
      audience_segments: merged.audience_segments,
      proof_bank: merged.proof_bank,
      voice_profile: merged.voice_profile,
      anti_slop_list: merged.anti_slop_list,
      objections: merged.objections,
      offer: merged.offer,
      raw_sources: merged.raw_sources,
      completeness_score: merged.completeness_score,
      updated_at: new Date().toISOString(),
    })
    .eq('id', expertId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (!error && data) {
    return normalizeExpertProfile(data, userId);
  }
  if (!isMissingTableError(error)) {
    throw error;
  }

  const list = await listExpertProfiles(supabase, userId);
  const nextList = list.map((item) => {
    if (item.id === expertId) return merged;
    return updates.is_default === true ? { ...item, is_default: false } : item;
  });
  const { data: prof } = await supabase
    .from('profiles')
    .select('knowledge_base_json')
    .eq('id', userId)
    .single();
  const kb = (prof?.knowledge_base_json && typeof prof.knowledge_base_json === 'object') ? prof.knowledge_base_json : {};
  await supabase
    .from('profiles')
    .update({ knowledge_base_json: { ...kb, _expert_profiles: nextList } })
    .eq('id', userId);
  return merged;
}

export async function deleteExpertProfile(
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  expertId: string
): Promise<void> {
  const list = await listExpertProfiles(supabase, userId);
  if (list.length <= 1) {
    throw new Error('Нельзя удалить единственный профиль эксперта.');
  }

  const { error } = await supabase
    .from('expert_profiles')
    .delete()
    .eq('id', expertId)
    .eq('user_id', userId);

  if (!error) return;
  if (!isMissingTableError(error)) throw error;

  const filtered = list.filter((e) => e.id !== expertId);
  if (!filtered.some((e) => e.is_default) && filtered[0]) {
    filtered[0].is_default = true;
  }
  const { data: prof } = await supabase
    .from('profiles')
    .select('knowledge_base_json')
    .eq('id', userId)
    .single();
  const kb = (prof?.knowledge_base_json && typeof prof.knowledge_base_json === 'object') ? prof.knowledge_base_json : {};
  await supabase
    .from('profiles')
    .update({ knowledge_base_json: { ...kb, _expert_profiles: filtered } })
    .eq('id', userId);
}

export function mergeParsedExpertData(
  existing: ExpertProfile,
  parsed: Partial<ExpertProfile>,
  mode: 'merge' | 'replace',
  sourceMeta?: RawSourceMeta
): Partial<ExpertProfile> {
  const nextSources = sourceMeta
    ? [sourceMeta, ...(existing.raw_sources || [])].slice(0, 10)
    : existing.raw_sources;

  if (mode === 'replace') {
    return {
      ...parsed,
      name: parsed.name || existing.name,
      raw_sources: nextSources,
    };
  }

  const dedupByKey = <T extends Record<string, any>>(arr: T[], keyFn: (x: T) => string): T[] => {
    const map = new Map<string, T>();
    for (const item of arr) {
      const k = keyFn(item).toLowerCase().trim();
      if (k && !map.has(k)) map.set(k, item);
    }
    return Array.from(map.values());
  };

  return {
    name: existing.name === 'Основной экспертный профиль' && parsed.name ? parsed.name : existing.name,
    niche: parsed.niche && !existing.niche ? parsed.niche : (parsed.niche || existing.niche),
    audience_segments: dedupByKey(
      [...(existing.audience_segments || []), ...(parsed.audience_segments || [])],
      (s) => `${s.label}|${s.pains}`
    ),
    proof_bank: dedupByKey(
      [...(existing.proof_bank || []), ...(parsed.proof_bank || [])],
      (p) => `${p.title}|${p.metricOrDetail}`
    ),
    objections: dedupByKey(
      [...(existing.objections || []), ...(parsed.objections || [])],
      (o) => o.objection
    ),
    voice_profile: {
      tone: parsed.voice_profile?.tone || existing.voice_profile.tone,
      speakingStyle: parsed.voice_profile?.speakingStyle || existing.voice_profile.speakingStyle,
      signaturePhrases: Array.from(
        new Set([
          ...(existing.voice_profile.signaturePhrases || []),
          ...(parsed.voice_profile?.signaturePhrases || []),
        ])
      ),
      sampleTranscripts: Array.from(
        new Set([
          ...(existing.voice_profile.sampleTranscripts || []),
          ...(parsed.voice_profile?.sampleTranscripts || []),
        ])
      ).slice(0, 6),
    },
    offer: {
      leadMagnet: parsed.offer?.leadMagnet || existing.offer.leadMagnet,
      keywordCta: parsed.offer?.keywordCta || existing.offer.keywordCta,
      mainProduct: parsed.offer?.mainProduct || existing.offer.mainProduct,
      fomoTrigger: parsed.offer?.fomoTrigger || existing.offer.fomoTrigger,
      mainEnemy: parsed.offer?.mainEnemy || existing.offer.mainEnemy,
    },
    anti_slop_list: Array.from(
      new Set([...(existing.anti_slop_list || []), ...(parsed.anti_slop_list || [])])
    ),
    raw_sources: nextSources,
  };
}

export function buildExpertContextString(expert: ExpertProfile): string {
  const stopList = Array.from(new Set([...DEFAULT_ANTI_SLOP_WORDS, ...(expert.anti_slop_list || [])]));

  const audienceBlock = (expert.audience_segments || [])
    .map(
      (s, i) =>
        `${i + 1}. Сегмент: ${s.label || 'ЦА'}\n   Боли: ${s.pains || '—'}\n   Желания: ${s.desires || '—'}` +
        (s.clientQuotes?.length ? `\n   Живые цитаты клиентов: "${s.clientQuotes.join('" | "')}"` : '')
    )
    .join('\n');

  const proofBlock = (expert.proof_bank || [])
    .slice(0, 8)
    .map(
      (p, i) =>
        `${i + 1}. [${p.type}] ${p.title}: ${p.metricOrDetail}` + (p.context ? ` (${p.context})` : '')
    )
    .join('\n');

  const objectionsBlock = (expert.objections || [])
    .slice(0, 6)
    .map((o, i) => `${i + 1}. Возражение: "${o.objection}" → Ответ: ${o.reframe}`)
    .join('\n');

  const transcripts = (expert.voice_profile?.sampleTranscripts || [])
    .slice(0, 3)
    .map((t, i) => `Пример речи #${i + 1}:\n"""${t.slice(0, 700)}"""`)
    .join('\n\n');

  return [
    `ЭКСПЕРТ: ${expert.name}`,
    `НИША: ${expert.niche || 'Не указана'}`,
    `ОФФЕР И ВОРОНКА: Продукт="${expert.offer?.mainProduct || '—'}", Лид-магнит="${expert.offer?.leadMagnet || '—'}", Кодовое слово="${expert.offer?.keywordCta || '—'}", Главный враг ниши="${expert.offer?.mainEnemy || '—'}", FOMO-фактор="${expert.offer?.fomoTrigger || '—'}"`,
    audienceBlock ? `ЦЕЛЕВАЯ АУДИТОРИЯ:\n${audienceBlock}` : '',
    proofBlock
      ? `PROOF BANK (ЕДИНСТВЕННЫЕ РАЗРЕШЁННЫЕ ФАКТЫ/КЕЙСЫ/ЦИФРЫ — НЕ ВЫДУМЫВАЙ ДРУГУЮ СТАТИСТИКУ):\n${proofBlock}`
      : 'PROOF BANK: ПУСТО. Строго запрещено выдумывать исследования, проценты и кейсы; используй только бытовую логику или пометку [вставьте ваш пример].',
    objectionsBlock ? `ЧАСТЫЕ ВОЗРАЖЕНИЯ ЦА:\n${objectionsBlock}` : '',
    `ТОН И МАНИФЕСТ ГОЛОСА: Тон="${expert.voice_profile?.tone || 'Живой, разговорный, без канцелярита'}", Манера="${expert.voice_profile?.speakingStyle || '—'}"`,
    expert.voice_profile?.signaturePhrases?.length
      ? `ФИРМЕННЫЕ ОБОРОТЫ: ${expert.voice_profile.signaturePhrases.join('; ')}`
      : '',
    transcripts ? `ПРИМЕРЫ ЖИВОЙ РЕЧИ ЭКСПЕРТА (повторяй ритм и лексику):\n${transcripts}` : '',
    `СТОП-ЛИСТ КЛИШЕ (СТРОГО ЗАПРЕЩЕНО): ${stopList.join(', ')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
