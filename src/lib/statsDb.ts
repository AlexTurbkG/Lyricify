import { createClient } from '@/lib/supabase/server';
import type { AnswerRow } from '@/lib/stats';

// Supabase returns at most 1000 rows per request, so read in pages.
const PAGE = 1000;
const MAX_PAGES = 5; // cap: the 5000 most recent answers

// Row-level security limits this to the logged-in user's own answers.
export async function fetchAnswers(): Promise<AnswerRow[]> {
  const supabase = await createClient();
  const rows: AnswerRow[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabase
      .from('answers')
      .select('source, mode, playlist_id, track_id, title, artist, result, points, created_at')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1);

    if (error) throw error;
    rows.push(...((data ?? []) as AnswerRow[]));
    if (!data || data.length < PAGE) break;
  }

  return rows;
}