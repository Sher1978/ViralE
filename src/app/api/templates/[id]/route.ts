import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const { error } = await supabase
      .from('script_templates')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)
      .eq('is_system', false);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
