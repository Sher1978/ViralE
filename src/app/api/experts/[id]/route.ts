import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import {
  deleteExpertProfile,
  getExpertProfile,
  updateExpertProfile,
} from '@/lib/experts/expertService';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const expert = await getExpertProfile(supabase, user.id, id);
    return NextResponse.json({ success: true, expert });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const body = await req.json();
    const expert = await updateExpertProfile(supabase, user.id, id, body);
    return NextResponse.json({ success: true, expert });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    await deleteExpertProfile(supabase, user.id, id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 400;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
