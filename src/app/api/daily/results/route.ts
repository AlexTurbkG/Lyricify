import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { DAILY_ROUNDS, dayNumber, todayKey, type DailyResult, type Square } from '@/lib/daily';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SQUARES_RE = new RegExp(`^[gyr]{${DAILY_ROUNDS}}$`);
const MAX_BATCH = 60;

// "2026-02-31" matches the regex but isn't a real date.
function isRealDate(s: string): boolean {
  return DATE_RE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
}

// GET: every finished daily this user has, as { "2026-11-30": { squares, points } }
export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in.' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('daily_results')
      .select('date, squares, points')
      .order('date', { ascending: false })
      .limit(800);

    if (error) throw error;

    const results: Record<string, DailyResult> = {};
    for (const row of data ?? []) {
      results[row.date] = { squares: String(row.squares).split('') as Square[], points: row.points };
    }

    return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Failed to load daily results:', err);
    return NextResponse.json({ error: 'Failed to load daily results.' }, { status: 500 });
  }
}

// POST: save finished days. Body: { results: [{ date, squares: "ggyrg", points }] }
// The first result for a day is kept; later ones for the same day are ignored.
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
    const list: unknown = body?.results;

    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_BATCH) {
      return NextResponse.json({ error: 'Invalid results.' }, { status: 400 });
    }

    const lastDay = dayNumber(todayKey());
    const rows: { user_id: string; date: string; squares: string; points: number }[] = [];

    for (const item of list) {
      const { date, squares, points } = (item ?? {}) as Record<string, unknown>;
      if (
        typeof date !== 'string' ||
        !isRealDate(date) ||
        dayNumber(date) < 1 || // before puzzle #1
        dayNumber(date) > lastDay || // in the future
        typeof squares !== 'string' ||
        !SQUARES_RE.test(squares) ||
        !Number.isInteger(points) ||
        (points as number) < 0 ||
        (points as number) > 500
      ) {
        return NextResponse.json({ error: 'Invalid results.' }, { status: 400 });
      }
      rows.push({ user_id: user.id, date, squares, points: points as number });
    }

    const { error } = await supabase
      .from('daily_results')
      .upsert(rows, { onConflict: 'user_id,date', ignoreDuplicates: true });

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Failed to save daily results:', err);
    return NextResponse.json({ error: 'Failed to save daily results.' }, { status: 500 });
  }
}