import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAuthContext } from '@/lib/auth';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const body = await req.json().catch(() => ({}));
    const isPublic = typeof body?.isPublic === 'boolean' ? body.isPublic : true;

    const { data: existing, error: findErr } = await supabase
      .from('user_montage_skills')
      .select('id, share_slug, name')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (findErr || !existing) {
      return NextResponse.json({ success: false, error: 'Skill not found' }, { status: 404 });
    }

    const slug = existing.share_slug || `sk_${crypto.randomBytes(5).toString('hex')}`;

    const { data: updated, error } = await supabase
      .from('user_montage_skills')
      .update({
        is_public: isPublic,
        share_slug: slug,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, skill: updated, shareSlug: slug });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
