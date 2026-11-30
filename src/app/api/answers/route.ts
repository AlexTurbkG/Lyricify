import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const SOURCES = new Set(['playlist', 'daily', 'practice']);
const MODES = new Set(['choice', 'finish', 'artist']);
const RESULTS = new Set(['correct', 'close', 'wrong']);

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : null;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);

    const source = body?.source;
    const mode = body?.mode;
    const result = body?.result;
    const trackId = text(body?.trackId, 100);
    const title = text(body?.title, 300);
    const artist = text(body?.artist, 300);
    const points = body?.points;
    const playlistId = text(body?.playlistId, 64);

    if (
      !SOURCES.has(source) ||
      !MODES.has(mode) ||
      !RESULTS.has(result) ||
      !trackId ||
      !title ||
      !artist ||
      !Number.isInteger(points) ||
      points < 0 ||
      points > 100 ||
      (source === 'playlist' && !playlistId)
    ) {
      return NextResponse.json({ error: 'Invalid answer.' }, { status: 400 });
    }

    const { error } = await supabase.from('answers').insert({
      user_id: user.id,
      source,
      mode,
      playlist_id: source === 'playlist' ? playlistId : null,
      track_id: trackId,
      title,
      artist,
      result,
      points,
    });

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Failed to save answer:', err);
    return NextResponse.json({ error: 'Failed to save answer.' }, { status: 500 });
  }
}

// Wipes the logged-in user's stats ("Reset stats" button).
export async function DELETE() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in.' }, { status: 401 });
    }

    const { error } = await supabase.from('answers').delete().eq('user_id', user.id);
    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Failed to reset stats:', err);
    return NextResponse.json({ error: 'Failed to reset stats.' }, { status: 500 });
  }
}