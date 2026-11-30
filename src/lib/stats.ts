// Pure stats helpers (no React, no I/O) so they are easy to unit-test.

import type { DailyRound } from './daily';

export type Source = 'playlist' | 'daily' | 'practice';
export type Mode = 'choice' | 'finish' | 'artist';
export type Result = 'correct' | 'close' | 'wrong';

// A row of the `answers` table, as returned by Supabase.
export interface AnswerRow {
  source: Source;
  mode: Mode;
  playlist_id: string | null;
  track_id: string;
  title: string;
  artist: string;
  result: Result;
  points: number;
  created_at: string;
}

// A practice round has exactly the same shape as a daily round.
export type PracticeRound = DailyRound;

// ---- Weak spots -------------------------------------------------------------
//
// weakness = recency-weighted share of misses for one song, from 0 to 1.
// Newest attempt has weight 1, the one before 0.7, then 0.49, ... A wrong
// answer counts 1, "so close" counts 0.5, correct counts 0.
//
// A song is "weak" at >= 0.4. In practice:
//   - one miss, then one correct answer  -> 0.41  still weak
//   - one miss, then two correct answers -> 0.22  cleared
//   - one "so close", then one correct   -> 0.21  cleared
// That is the spaced-repetition feel: misses come back until you get them right.

export const WEAK_THRESHOLD = 0.4;
const DECAY = 0.7;
const MISS_WEIGHT: Record<Result, number> = { correct: 0, close: 0.5, wrong: 1 };

export interface TrackStat {
  trackId: string;
  title: string;
  artist: string;
  attempts: number;
  correct: number;
  close: number;
  wrong: number;
  weakness: number;
}

// rowsNewestFirst must be sorted newest first.
export function trackStats(rowsNewestFirst: AnswerRow[]): TrackStat[] {
  const acc = new Map<string, { stat: TrackStat; weight: number; miss: number }>();

    for (const r of rowsNewestFirst) {
      // Artist guesses don't say whether you know the lyric, and practice can't
      // drill them, so they stay out of the weak-spot list.
      if (r.mode === 'artist') continue;
      let e = acc.get(r.track_id);
      if (!e) {
        e = {
          stat: {
            trackId: r.track_id,
            title: r.title,
            artist: r.artist,
            attempts: 0,
            correct: 0,
            close: 0,
            wrong: 0,
            weakness: 0,
          },
          weight: 0,
          miss: 0,
        };
        acc.set(r.track_id, e);
      }
      const w = Math.pow(DECAY, e.stat.attempts);
      e.weight += w;
      e.miss += w * MISS_WEIGHT[r.result];
      e.stat.attempts++;
      e.stat[r.result]++;
  }

  return [...acc.values()].map(({ stat, weight, miss }) => ({
    ...stat,
    weakness: weight > 0 ? miss / weight : 0,
  }));
}

export function weakSpots(stats: TrackStat[]): TrackStat[] {
  return stats
    .filter((t) => t.weakness >= WEAK_THRESHOLD)
    .sort(
      (a, b) =>
        b.weakness - a.weakness || b.attempts - a.attempts || a.title.localeCompare(b.title)
    );
}

// Random pick where weaker songs are more likely.
export function pickWeighted<T extends { weakness: number }>(
  items: T[],
  rnd: () => number = Math.random
): T | null {
  if (items.length === 0) return null;
  const total = items.reduce((sum, t) => sum + t.weakness, 0);
  if (total <= 0) return items[Math.floor(rnd() * items.length)];

  let roll = rnd() * total;
  for (const t of items) {
    roll -= t.weakness;
    if (roll <= 0) return t;
  }
  return items[items.length - 1];
}

// ---- Dashboard numbers ------------------------------------------------------

export interface Bucket {
  total: number;
  correct: number;
  accuracy: number | null; // percent, null when there is nothing yet
}

export interface PlaylistStat extends Bucket {
  playlistId: string;
  name: string;
  coverImage: string;
}

export interface StatsPayload {
  totals: { answers: number; correct: number; accuracy: number | null; bestStreak: number };
  byMode: Record<Mode, Bucket>;
  bySource: Record<Source, Bucket>;
  playlists: PlaylistStat[];
  weakSpots: TrackStat[]; // top 10
  weakCount: number; // how many songs are weak in total
}

function bucket(rows: AnswerRow[]): Bucket {
  const correct = rows.filter((r) => r.result === 'correct').length;
  return {
    total: rows.length,
    correct,
    accuracy: rows.length > 0 ? Math.round((100 * correct) / rows.length) : null,
  };
}

export function computeStats(
  rowsNewestFirst: AnswerRow[],
  names: Map<string, { name: string; coverImage: string }>
): StatsPayload {
  // Practice rounds are deliberately about songs you miss, so they would drag
  // accuracy and streaks down. They only feed the weak-spot list.
  const scored = rowsNewestFirst.filter((r) => r.source !== 'practice');

  // Best streak: longest run of answers without a "wrong" (so close keeps it alive).
  let run = 0;
  let best = 0;
  for (let i = scored.length - 1; i >= 0; i--) {
    if (scored[i].result === 'wrong') run = 0;
    else best = Math.max(best, ++run);
  }

  const overall = bucket(scored);

  const groups = new Map<string, AnswerRow[]>();
  for (const r of scored) {
    if (r.source !== 'playlist' || !r.playlist_id) continue;
    let g = groups.get(r.playlist_id);
    if (!g) {
      g = [];
      groups.set(r.playlist_id, g);
    }
    g.push(r);
  }
  const playlists: PlaylistStat[] = [...groups.entries()]
    .map(([playlistId, rows]) => ({
      playlistId,
      name: names.get(playlistId)?.name ?? 'Deleted playlist',
      coverImage: names.get(playlistId)?.coverImage ?? '',
      ...bucket(rows),
    }))
    .sort((a, b) => b.total - a.total);

  const weak = weakSpots(trackStats(rowsNewestFirst));

  return {
    totals: { answers: overall.total, correct: overall.correct, accuracy: overall.accuracy, bestStreak: best },
    byMode: {
      choice: bucket(scored.filter((r) => r.mode === 'choice')),
      finish: bucket(scored.filter((r) => r.mode === 'finish')),
      artist: bucket(scored.filter((r) => r.mode === 'artist')),
    },
    bySource: {
      playlist: bucket(rowsNewestFirst.filter((r) => r.source === 'playlist')),
      daily: bucket(rowsNewestFirst.filter((r) => r.source === 'daily')),
      practice: bucket(rowsNewestFirst.filter((r) => r.source === 'practice')),
    },
    playlists,
    weakSpots: weak.slice(0, 10),
    weakCount: weak.length,
  };
}