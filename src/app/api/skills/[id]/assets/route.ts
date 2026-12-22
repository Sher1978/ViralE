import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { GoogleGenAI } from '@google/genai';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';

async function describeImageAsset(imageUrl: string): Promise<{ description: string; tags: string[] }> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return { description: 'Брендовый визуальный материал', tags: ['brand'] };

  try {
    const { storageService } = await import('@/lib/services/storageService');
    const readableUrl = await storageService.getSignedUrlIfNeeded(imageUrl);
    const res = await fetch(readableUrl);
    if (!res.ok) return { description: 'Брендовый визуальный материал', tags: ['brand'] };
    let mimeType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!mimeType || mimeType === 'application/octet-stream' || mimeType === 'binary/octet-stream') {
      const lower = imageUrl.toLowerCase();
      mimeType = lower.includes('.jpg') || lower.includes('.jpeg')
        ? 'image/jpeg'
        : lower.includes('.webp')
          ? 'image/webp'
          : 'image/png';
    }
    const base64 = Buffer.from(await res.arrayBuffer()).toString('base64');

    const ai = new GoogleGenAI({ apiKey });
    const modelName = normalizeModelName(getCandidateModels('fast')[0]);
    const result = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          text: 'Кратко (1 предложение на русском) опиши что на изображении для видеорежиссёра B-Roll и дай 3 тега. Верни строго JSON: {"description": "...", "tags": ["tag1", "tag2", "tag3"]}',
        },
        { inlineData: { mimeType, data: base64 } },
      ],
      config: { responseMimeType: 'application/json' },
    });

    const parsed = JSON.parse(result.text || '{}');
    return {
      description: String(parsed.description || 'Брендовый материал'),
      tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5).map(String) : ['brand'],
    };
  } catch {
    return { description: 'Брендовый материал', tags: ['brand'] };
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();

    const { data, error } = await supabase
      .from('media_assets')
      .select('*')
      .eq('skill_id', id)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return NextResponse.json({ success: true, assets: data || [] });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const { data: skill } = await supabase
      .from('user_montage_skills')
      .select('id, brand_asset_ids')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (!skill) {
      return NextResponse.json({ success: false, error: 'Skill not found' }, { status: 404 });
    }

    const publicUrl = String(body?.publicUrl || '').trim();
    const assetType = ['video', 'audio', 'image'].includes(body?.assetType) ? body.assetType : 'image';
    if (!publicUrl) {
      return NextResponse.json({ success: false, error: 'publicUrl is required' }, { status: 400 });
    }

    let description = String(body?.description || '').trim();
    let tags: string[] = Array.isArray(body?.tags) ? body.tags.map(String) : [];

    if (!description && assetType === 'image') {
      const vision = await describeImageAsset(publicUrl);
      description = vision.description;
      if (tags.length === 0) tags = vision.tags;
    }

    const { data: asset, error: insertErr } = await supabase
      .from('media_assets')
      .insert({
        user_id: user.id,
        skill_id: id,
        file_path: body?.filePath || `skills/${id}/${Date.now()}`,
        public_url: publicUrl,
        asset_type: assetType,
        description: description || 'Материал клиента',
        tags,
        metadata: { source: 'skill_studio' },
      })
      .select('*')
      .single();

    if (insertErr) throw insertErr;

    const nextIds = Array.from(new Set([...(skill.brand_asset_ids || []), asset.id]));
    await supabase
      .from('user_montage_skills')
      .update({ brand_asset_ids: nextIds, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id);

    return NextResponse.json({ success: true, asset });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get('assetId');

    if (!assetId) {
      return NextResponse.json({ success: false, error: 'assetId is required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('media_assets')
      .delete()
      .eq('id', assetId)
      .eq('skill_id', id)
      .eq('user_id', user.id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
