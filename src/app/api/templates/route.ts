import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { SYSTEM_SCRIPT_TEMPLATES } from '@/lib/reels/systemTemplates';

function isMissingTemplatesTable(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('script_templates') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export async function GET() {
  try {
    const { user, supabase } = await getAuthContext();
    const { data, error } = await supabase
      .from('script_templates')
      .select('*')
      .or(`is_system.eq.true,user_id.eq.${user.id}`)
      .order('is_system', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingTemplatesTable(error)) {
        return NextResponse.json({ success: true, templates: SYSTEM_SCRIPT_TEMPLATES });
      }
      throw error;
    }

    const dbRows = data || [];
    const hasSystem = dbRows.some((t: any) => t.is_system);
    const templates = hasSystem ? dbRows : [...SYSTEM_SCRIPT_TEMPLATES, ...dbRows];

    return NextResponse.json({ success: true, templates });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const name = String(body?.name || '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: 'Название шаблона обязательно' }, { status: 400 });
    }

    const payload = {
      user_id: user.id,
      is_system: false,
      category: String(body?.category || 'fomo'),
      name,
      description: String(body?.description || '').trim(),
      recommended_hunt_stages: Array.isArray(body?.recommended_hunt_stages)
        ? body.recommended_hunt_stages.map(Number)
        : [2, 3, 4],
      structure_json: body?.structure_json || {},
      example_hook: String(body?.example_hook || '').trim(),
    };

    const { data, error } = await supabase
      .from('script_templates')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (isMissingTemplatesTable(error)) {
        return NextResponse.json(
          { success: false, error: 'Таблица script_templates ещё не создана в Supabase (примените миграцию 20261219).' },
          { status: 503 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true, template: data });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
