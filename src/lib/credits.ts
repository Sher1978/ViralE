import { SupabaseClient } from '@supabase/supabase-js';
import { OPERATION_COSTS } from './pricing';

export { OPERATION_COSTS };

export const CREDIT_COSTS = {
  GENERATE_SCRIPT: 15,
  GENERATE_STORYBOARD: 5,
  ANIMATION_LITE: 0,
  ANIMATION_STANDARD: 15,
  ANIMATION_PREMIUM: 15,
  AI_LOOK_POLISH: 2,
  RENDER_PREVIEW: 15,
  PRO_RENDER: OPERATION_COSTS.RENDER_TALKING_HEAD_60S,
  SKILL_EXTRACT: OPERATION_COSTS.SKILL_EXTRACT,
  AVATAR_HEYGEN: 0,
  AVATAR_HIGGSFIELD: 0,
  REGENERATE_BLOCK: 2,
  STRATEGIST_CHAT: 10,
  HEYGEN_AVATAR_4_PER_MIN: 0,
  HEYGEN_AVATAR_VIDEO_PER_MIN: 0,
};

export const REGENERATE_THRESHOLD = 2;

export async function checkBalance(supabase: SupabaseClient, userId: string) {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('credits_balance')
      .eq('id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') { // No rows found
        // Create profile if missing
        const { data: newProfile, error: createError } = await supabase
          .from('profiles')
          .insert({ id: userId, credits_balance: 50 })
          .select('credits_balance')
          .single();

        if (createError) throw createError;
        return newProfile.credits_balance;
      }
      throw error;
    }
    return data?.credits_balance || 0;
  } catch (err) {
    console.warn(`checkBalance failed for ${userId}, falling back to 0:`, err);
    return 0;
  }
}

export async function deductCredits(
  supabase: SupabaseClient,
  userId: string,
  amount: number,
  type: string,
  projectId?: string,
  forceDeduct: boolean = false,
  metadata?: any
) {
  if (amount <= 0) {
    return true;
  }

  // 1. Fetch current balance & tier
  const { data: profile, error: fetchError } = await supabase
    .from('profiles')
    .select('credits_balance, tier')
    .eq('id', userId)
    .single();

  if (fetchError) throw fetchError;

  const currentBalance = profile?.credits_balance || 0;

  if (currentBalance < amount) {
    const allowDevBypass =
      !forceDeduct &&
      process.env.NODE_ENV === 'development' &&
      process.env.ALLOW_DEV_CREDIT_BYPASS === 'true';

    if (allowDevBypass) {
      console.warn(`[Credits] Insufficient credits (${currentBalance} < ${amount}) — bypassed in local dev mode.`);
      return true;
    }
    throw new Error('INSUFFICIENT_CREDITS');
  }

  // 2. Deduct credits with optimistic locking
  // We only update if the balance is still what we just read
  const { data, error: updateError } = await supabase
    .from('profiles')
    .update({
      credits_balance: currentBalance - amount
    })
    .eq('id', userId)
    .eq('credits_balance', currentBalance)
    .select(); // select() returns the updated row(s)

  if (updateError) throw updateError;

  // If no row was updated (data is empty), it means the balance changed concurrently
  if (!data || data.length === 0) {
    console.warn(`[Credits] Optimistic lock failed for ${userId}. Retrying...`);
    return deductCredits(supabase, userId, amount, type, projectId, forceDeduct, metadata);
  }

  // 3. Log transaction
  const { error: logError } = await supabase
    .from('credits_transactions')
    .insert({
      user_id: userId,
      amount: -amount,
      transaction_type: type,
      project_id: projectId,
      metadata: metadata || {},
    });

  if (logError) {
    console.error('Failed to log credit transaction:', logError);
  }

  return true;
}

export async function addCredits(
  supabase: SupabaseClient,
  userId: string,
  amount: number,
  type: string = 'top_up',
  metadata?: any
) {
  const balance = await checkBalance(supabase, userId);

  const { error: updateError } = await supabase
    .from('profiles')
    .update({
      credits_balance: balance + amount
    })
    .eq('id', userId);

  if (updateError) throw updateError;

  const { error: logError } = await supabase
    .from('credits_transactions')
    .insert({
      user_id: userId,
      amount: amount,
      transaction_type: type,
      metadata: metadata || {},
    });

  if (logError) throw logError;

  return true;
}

/**
 * Idempotently refunds credits to a user when a render or extraction job fails.
 * When `metadata.jobId` is provided, atomically marks `render_jobs.credits_refunded`
 * so double refunds cannot occur.
 */
export async function refundCredits(
  supabaseAdmin: SupabaseClient,
  userId: string,
  amount: number,
  reason: string,
  projectId?: string,
  metadata?: Record<string, any> & { jobId?: string }
): Promise<boolean> {
  if (!userId || amount <= 0) return false;

  if (metadata?.jobId) {
    const { data: claimed, error: claimErr } = await supabaseAdmin
      .from('render_jobs')
      .update({ credits_refunded: true })
      .eq('id', metadata.jobId)
      .eq('credits_refunded', false)
      .select('id');

    if (claimErr) {
      console.warn('[Credits] Could not check/mark credits_refunded on render_jobs:', claimErr.message);
      return false;
    }
    if (!claimed || claimed.length === 0) {
      console.log(`[Credits] Refund skipped for job ${metadata.jobId} (already refunded).`);
      return false;
    }
  }

  const { data: profile, error: fetchErr } = await supabaseAdmin
    .from('profiles')
    .select('credits_balance')
    .eq('id', userId)
    .single();

  if (fetchErr || !profile) {
    console.error('[Credits] Failed to fetch profile for refund:', fetchErr);
    return false;
  }

  const currentBalance = profile.credits_balance || 0;
  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('profiles')
    .update({ credits_balance: currentBalance + amount })
    .eq('id', userId)
    .eq('credits_balance', currentBalance)
    .select('id');

  if (updateErr) {
    console.error('[Credits] Refund update failed:', updateErr);
    return false;
  }

  if (!updated || updated.length === 0) {
    const { jobId: _ignored, ...restMeta } = metadata || {};
    return refundCredits(supabaseAdmin, userId, amount, reason, projectId, restMeta);
  }

  await supabaseAdmin
    .from('credits_transactions')
    .insert({
      user_id: userId,
      amount,
      transaction_type: 'REFUND',
      description: reason,
      project_id: projectId,
      metadata: metadata || {},
    });

  return true;
}
