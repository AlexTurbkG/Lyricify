import { NextResponse } from 'next/server';
import { fetchLyrics } from '@/lib/lyrics';
import { wordCount } from '@/lib/lyricScoring';
import { DAILY_POOL, type PoolTrack } from '@/lib/dailyPool';
import {
  DAILY_ROUNDS,
  dayNumber,
  seededRng,
  seededShuffle,
  todayKey,
  type DailyPayload,
  type DailyRound,
} from '@/lib/daily';
import { fetchPreviewUrl } from '@/lib/preview';

// Fetching lyrics for a cold day can take a few seconds.
export const maxDuration = 30;

const BATCH = 8; // songs whose lyrics we look up in parallel
const MIN_LYRIC_LINES = 6;

// Everything random about a round comes from a generator seeded with
// "<date>:<track id>", so a song produces the same question for everybody
// no matter what other songs were skipped for missing lyrics.
function makeRound(
  track: PoolTrack,
  lyrics: string[],
  mode: DailyRound['mode'],
  date: string
): DailyRound {
  const rnd = seededRng(`${date}:${track.id}`);
  const base = { id: track.id, title: track.title, artist: track.artist };

  if (mode === 'choice') {
    const start = Math.floor(rnd() * (lyrics.length - 1));
    const snippet = lyrics.slice(start, start + 2).join(' / ');
    const distractors = seededShuffle(
      DAILY_POOL.filter((t) => t.id !== track.id),
      rnd
    ).slice(0, 3);
    const options = seededShuffle([track, ...distractors], rnd).map((t) => ({
      title: t.title,
      artist: t.artist,
    }));
    return { mode, track: base, choice: { snippet, options } };
  }

  // Same line-picking rules as /api/game: prefer a short, singable next line.
  const good: number[] = [];
  for (let i = 0; i < lyrics.length - 1; i++) {
    const answerWords = wordCount(lyrics[i + 1]);
    if (answerWords >= 3 && answerWords <= 14 && wordCount(lyrics[i]) >= 2) good.push(i);
  }
  const candidates = good.length > 0 ? good : Array.from({ length: lyrics.length - 1 }, (_, i) => i);
  const lineIndex = candidates[Math.floor(rnd() * candidates.length)];

  return {
    mode,
    track: base,
    finish: {
      promptLine: lyrics[lineIndex],
      nextPhrase: lyrics[lineIndex + 1],
      contextLines: lyrics.slice(Math.max(0, lineIndex - 2), lineIndex),
    },
  };
}

async function buildDaily(date: string): Promise<DailyRound[]> {
  const order = seededShuffle(DAILY_POOL, seededRng(`lyricify:${date}`));
  const rounds: DailyRound[] = [];

  for (let i = 0; i < order.length && rounds.length < DAILY_ROUNDS; i += BATCH) {
    const batch = order.slice(i, i + BATCH);
    const lyricsList = await Promise.all(
      batch.map((t) => fetchLyrics(t.title, t.artist).catch(() => [] as string[]))
    );

    batch.forEach((track, idx) => {
      if (rounds.length >= DAILY_ROUNDS) return;
      const lyrics = lyricsList[idx];
      if (lyrics.length < MIN_LYRIC_LINES) return; // no usable lyrics: skip, deterministically
      // Alternate the modes: 1 choice, 2 finish, 3 choice, 4 finish, 5 choice.
      const mode = rounds.length % 2 === 0 ? 'choice' : 'finish';
      rounds.push(makeRound(track, lyrics, mode, date));
    });
  }

    if (rounds.length < DAILY_ROUNDS) {
    throw new Error(`Only found lyrics for ${rounds.length} of ${DAILY_ROUNDS} daily rounds`);
  }

  // Previews are optional: a miss just means no player for that round. It
  // never changes which songs are picked, so every player still gets the
  // same daily.
  await Promise.all(
    rounds.map(async (r) => {
      r.track.previewUrl = await fetchPreviewUrl(r.track.title, r.track.artist).catch(() => null);
    })
  );

  return rounds;
}

// One build per day per server instance; concurrent requests share it.
// Failures are not cached, so the next request retries.
const cache = new Map<string, Promise<DailyRound[]>>();

function getDaily(date: string): Promise<DailyRound[]> {
  let pending = cache.get(date);
  if (!pending) {
    pending = buildDaily(date);
    cache.set(date, pending);
    pending.catch(() => cache.delete(date));
    for (const key of cache.keys()) if (key !== date) cache.delete(key); // drop old days
  }
  return pending;
}

export async function GET() {
  const date = todayKey();
  try {
    const rounds = await getDaily(date);
    const payload: DailyPayload = { date, number: dayNumber(date), rounds };
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Failed to build the daily challenge:', err);
    return NextResponse.json(
      { error: "Couldn't build today's challenge. Please try again in a moment." },
      { status: 503 }
    );
  }
}