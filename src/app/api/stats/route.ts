import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { fetchAnswers } from '@/lib/statsDb';
import { getPlaylistSummaries } from '@/lib/supabaseDb';
import { computeStats } from '@/lib/stats';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in to view your stats.' }, { status: 401 });
    }

    const [rows, summaries] = await Promise.all([
      fetchAnswers(),
      getPlaylistSummaries().catch(() => []),
    ]);

    // String() so it works whether playlist ids are uuids or numbers.
    const names = new Map(
      summaries.map((p) => [String(p.id), { name: p.name, coverImage: p.coverImage }] as const)
    );

    return NextResponse.json(computeStats(rows, names), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('Failed to load stats:', err);
    return NextResponse.json({ error: 'Failed to load stats.' }, { status: 500 });
  }
}