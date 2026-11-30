import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { fetchAnswers } from '@/lib/statsDb';
import { fetchLyrics } from '@/lib/lyrics';
import { fetchPreviewUrl } from '@/lib/preview';
import { wordCount } from '@/lib/lyricScoring';
import { seededShuffle } from '@/lib/daily';
import {
  pickWeighted,
  trackStats,
  weakSpots,
  type PracticeRound,
  type TrackStat,
} from '@/lib/stats';

export const maxDuration = 30;

const MAX_TRIES = 3; // weak songs to try if lyrics can't be found for the first pick

function shuffle<T>(items: T[]): T[] {
  return seededShuffle(items, Math.random);
}

function buildRound(
  target: TrackStat,
  lyrics: string[],
  others: TrackStat[],
  previewUrl: string | null
): PracticeRound {
  const track = { id: target.trackId, title: target.title, artist: target.artist, previewUrl };

  // Wrong options come from songs you've answered before, with distinct titles
  // (the multiple-choice component compares titles).
  const seen = new Set([target.title.toLowerCase()]);
  const distractors: TrackStat[] = [];
  for (const t of shuffle(others)) {
    const key = t.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    distractors.push(t);
    if (distractors.length === 3) break;
  }

  // Multiple choice needs 3 distractors; with fewer songs in your history it
  // is finish-the-lyric only.
  if (distractors.length === 3 && Math.random() < 0.5) {
    const start = Math.floor(Math.random() * (lyrics.length - 1));
    return {
      mode: 'choice',
      track,
      choice: {
        snippet: lyrics.slice(start, start + 2).join(' / '),
        options: shuffle([target, ...distractors]).map((t) => ({ title: t.title, artist: t.artist })),
      },
    };
  }

  // Same line-picking rules as /api/game and the daily challenge.
  const good: number[] = [];
  for (let i = 0; i < lyrics.length - 1; i++) {
    const answerWords = wordCount(lyrics[i + 1]);
    if (answerWords >= 3 && answerWords <= 14 && wordCount(lyrics[i]) >= 2) good.push(i);
  }
  const candidates = good.length > 0 ? good : Array.from({ length: lyrics.length - 1 }, (_, i) => i);
  const lineIndex = candidates[Math.floor(Math.random() * candidates.length)];

  return {
    mode: 'finish',
    track,
    finish: {
      promptLine: lyrics[lineIndex],
      nextPhrase: lyrics[lineIndex + 1],
      contextLines: lyrics.slice(Math.max(0, lineIndex - 2), lineIndex),
    },
  };
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in to practice.' }, { status: 401 });
    }

    const exclude = new URL(req.url).searchParams.get('exclude');

    const all = trackStats(await fetchAnswers());
    const weak = weakSpots(all);

    if (weak.length === 0) {
      return NextResponse.json({ empty: true, weakCount: 0 });
    }

    // Don't serve the song you just practised, unless it's the only one left.
    let pool = weak.filter((t) => t.trackId !== exclude);
    if (pool.length === 0) pool = weak;

    const tried = new Set<string>();
    for (let i = 0; i < MAX_TRIES; i++) {
      const target = pickWeighted(pool.filter((t) => !tried.has(t.trackId)));
      if (!target) break;
      tried.add(target.trackId);

      const lyrics = await fetchLyrics(target.title, target.artist).catch(() => [] as string[]);
      if (lyrics.length < 4) continue;

      const previewUrl = await fetchPreviewUrl(target.title, target.artist).catch(() => null);
      const others = all.filter((t) => t.trackId !== target.trackId);

      return NextResponse.json(
        { round: buildRound(target, lyrics, others, previewUrl), weakCount: weak.length },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { error: "Couldn't load lyrics for your weak spots right now. Please try again." },
      { status: 503 }
    );
  } catch (err) {
    console.error('Error in /api/practice GET route:', err);
    return NextResponse.json({ error: 'Failed to build a practice round.' }, { status: 500 });
  }
}