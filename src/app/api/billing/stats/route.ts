import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { getPlanConfig, normalizePlanId } from '@/lib/pricing';

export async function GET() {
  try {
    const { user, supabase } = await getAuthContext();
    const userId = user.id;

    const [{ data: profile }, { data: usage, error }] = await Promise.all([
      supabase
        .from('profiles')
        .select('credits_balance, tier, subscription_status')
        .eq('id', userId)
        .single(),
      supabase
        .from('credits_transactions')
        .select('amount, transaction_type, created_at')
        .eq('user_id', userId),
    ]);

    if (error) throw error;

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const totalUsed = (usage || [])
      .filter((t: any) => t.amount < 0)
      .reduce((sum: number, t: any) => sum + Math.abs(t.amount), 0);

    const usedThisMonth = (usage || [])
      .filter((t: any) => t.amount < 0 && new Date(t.created_at).getTime() >= monthStart)
      .reduce((sum: number, t: any) => sum + Math.abs(t.amount), 0);

    const totalAdded = (usage || [])
      .filter((t: any) => t.amount > 0)
      .reduce((sum: number, t: any) => sum + t.amount, 0);

    const renderCount = (usage || [])
      .filter((t: any) => t.transaction_type === 'RENDER' || t.transaction_type === 'HYPERFRAMES_RENDER')
      .length;

    const plan = getPlanConfig(profile?.tier);

    return NextResponse.json({
      creditsBalance: profile?.credits_balance ?? 0,
      tier: normalizePlanId(profile?.tier),
      rawTier: profile?.tier ?? 'free',
      subscriptionStatus: profile?.subscription_status ?? 'active',
      monthlyLimit: plan.monthlyCredits,
      maxSkills: plan.maxSkills,
      usedThisMonth,
      totalUsed,
      totalAdded,
      renderCount,
    });
  } catch (error: any) {
    console.error('Stats fetch failed:', error);
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}
