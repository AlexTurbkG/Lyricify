// Pure helpers for the daily challenge (no React, no I/O) so they are easy to
// unit-test: date -> puzzle number, seeded randomness, scoring squares,
// streaks and the share text.

export const DAILY_ROUNDS = 5;

// Puzzle #1. Change this before launch if you want a different start date.
// (Month is 0-based: 10 = November.)
const EPOCH_UTC = Date.UTC(2026, 10, 30);
const DAY_MS = 86_400_000;

// ---- Types shared by the API route and the page ----------------------------

export type Square = 'g' | 'y' | 'r';

export interface DailyRound {
  mode: 'choice' | 'finish';
  track: { id: string; title: string; artist: string; previewUrl?: string | null };
  choice?: { snippet: string; options: { title: string; artist: string }[] };
  finish?: { promptLine: string; nextPhrase: string; contextLines: string[] };
}

export interface DailyPayload {
  date: string; // YYYY-MM-DD (UTC)
  number: number;
  rounds: DailyRound[];
}

export interface DailyResult {
  squares: Square[];
  points: number;
}

// ---- Dates (everything is UTC so every player gets the same puzzle) --------

export function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH_UTC) / DAY_MS) + 1;
}

export function msUntilNextDaily(now = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return next - now.getTime();
}

// ---- Seeded randomness ------------------------------------------------------

// xmur3 string hash -> 32-bit seed, then mulberry32 PRNG.
function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRng(seed: string): () => number {
  return mulberry32(xmur3(seed)());
}

// Fisher-Yates driven by the seeded generator.
export function seededShuffle<T>(items: T[], rnd: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- Results, streaks, sharing ---------------------------------------------

// FinishLyric reports 100 / 70 (with hint) for correct, 50 / 20 for "so close",
// 0 for wrong or skipped. MultipleChoice reports only isCorrect.
export function squareFor(isCorrect: boolean, points?: number): Square {
  const earned = points ?? (isCorrect ? 100 : 0);
  if (earned >= 70) return 'g';
  if (earned > 0) return 'y';
  return 'r';
}

// Consecutive days with a finished daily, counting back from today (or from
// yesterday if today's isn't finished yet, so the streak doesn't show as 0
// every morning before you play).
export function computeStreak(results: Record<string, DailyResult>, today: string): number {
  const played = new Set(
    Object.entries(results)
      .filter(([, r]) => r.squares.length >= DAILY_ROUNDS)
      .map(([key]) => dayNumber(key))
  );
  let d = dayNumber(today);
  if (!played.has(d)) d -= 1;
  let streak = 0;
  while (played.has(d)) {
    streak++;
    d--;
  }
  return streak;
}

const EMOJI: Record<Square, string> = { g: '🟩', y: '🟨', r: '🟥' };

export function shareText(number: number, squares: Square[], streak: number, url: string): string {
  const greens = squares.filter((s) => s === 'g').length;
  const tail = `${greens}/${squares.length}` + (streak >= 2 ? ` · 🔥${streak}` : '');
  return [`Lyricify #${number} 🎵`, squares.map((s) => EMOJI[s]).join(''), tail, url].join('\n');
}