import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { checkPlanEntitlement, getPlanConfig } from '@/lib/pricing';
import {
  createExpertProfile,
  listExpertProfiles,
} from '@/lib/experts/expertService';

export async function GET() {
  try {
    const { user, supabase } = await getAuthContext();
    const [{ data: profile }, experts] = await Promise.all([
      supabase.from('profiles').select('tier').eq('id', user.id).single(),
      listExpertProfiles(supabase, user.id),
    ]);

    const plan = getPlanConfig(profile?.tier);
    return NextResponse.json({
      success: true,
      experts,
      maxExpertProfiles: plan.maxExpertProfiles,
      planId: plan.id,
    });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const [{ data: profile }, existing] = await Promise.all([
      supabase.from('profiles').select('tier').eq('id', user.id).single(),
      listExpertProfiles(supabase, user.id),
    ]);

    const entitlement = checkPlanEntitlement(profile, 'create_expert', {
      currentExpertsCount: existing.length,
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

    const created = await createExpertProfile(supabase, user.id, body);
    return NextResponse.json({ success: true, expert: created });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
