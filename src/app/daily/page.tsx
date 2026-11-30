'use client';

import { recordAnswer } from '@/lib/recordAnswer';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowLeft, CalendarDays, Check, Flame, RotateCw, Share2, Volume2 } from 'lucide-react';
import MultipleChoice from '@/components/MultipleChoice';
import FinishLyric from '@/components/FinishLyric';
import ThemeBackdrop from '@/components/ThemeBackdrop';
import { useAlbumTheme, themeStyle } from '@/lib/albumTheme';
import {
  DAILY_ROUNDS,
  computeStreak,
  msUntilNextDaily,
  shareText,
  squareFor,
  type DailyPayload,
  type DailyResult,
  type Square,
} from '@/lib/daily';


const STORAGE_KEY = 'lyricify:daily:v1';
const EMPTY: DailyResult = { squares: [], points: 0 };

const SQUARE_CLASS: Record<Square, string> = {
  g: 'bg-emerald-500',
  y: 'bg-amber-400',
  r: 'bg-red-500',
};

function loadResults(): Record<string, DailyResult> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveResults(results: Record<string, DailyResult>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
  } catch {
    /* storage full or blocked: the game still works, it just won't be remembered */
  }
}

// Finished days this account has on the server. Empty when logged out or
// offline, in which case the game just uses this device's localStorage.
async function fetchServerResults(): Promise<Record<string, DailyResult>> {
  try {
    const res = await fetch('/api/daily/results', { cache: 'no-store' });
    if (!res.ok) return {};
    const json = await res.json().catch(() => null);
    const results = json?.results;
    return results && typeof results === 'object' && !Array.isArray(results) ? results : {};
  } catch {
    return {};
  }
}

// Saves finished days to the server. The server keeps the first result per
// day and ignores repeats, so calling this more than once is harmless.
function submitResults(entries: { date: string; result: DailyResult }[]): Promise<void> {
  if (entries.length === 0) return Promise.resolve();
  return fetch('/api/daily/results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      results: entries.map(({ date, result }) => ({
        date,
        squares: result.squares.join(''),
        points: result.points,
      })),
    }),
    keepalive: true,
  })
    .then(() => undefined)
    .catch(() => undefined);
}

function isPayload(d: any): d is DailyPayload {
  return (
    !!d &&
    typeof d.date === 'string' &&
    typeof d.number === 'number' &&
    Array.isArray(d.rounds) &&
    d.rounds.length === DAILY_ROUNDS
  );
}

function Countdown() {
  const [ms, setMs] = useState(() => msUntilNextDaily());
  useEffect(() => {
    const t = setInterval(() => setMs(msUntilNextDaily()), 30_000);
    return () => clearInterval(t);
  }, []);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return <span className="tabular-nums">{h}h {m}m</span>;
}

function Squares({ squares, size = 'h-9 w-9' }: { squares: Square[]; size?: string }) {
  return (
    <div className="flex justify-center gap-2" aria-label="Round results">
      {Array.from({ length: DAILY_ROUNDS }).map((_, i) => (
        <span
          key={i}
          className={`${size} rounded-lg ${squares[i] ? SQUARE_CLASS[squares[i]] : 'bg-white/10'}`}
        />
      ))}
    </div>
  );
}

export default function DailyPage() {
  const [payload, setPayload] = useState<DailyPayload | null>(null);
  const [results, setResults] = useState<Record<string, DailyResult>>({});
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);

  // Daily puzzles have no cover art, so the page keeps the default green theme.
  const theme = useAlbumTheme(undefined);

  useEffect(() => {
    let cancelled = false;
    setError(null);

    (async () => {
      try {
        const res = await fetch('/api/daily', { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setError(data?.error || `Could not load today's challenge (HTTP ${res.status}).`);
          return;
        }
        if (!isPayload(data)) {
          setError('The daily API returned an unexpected response.');
          return;
        }
                // Merge this device's history with the account's. A finished day on
        // the server wins, so a day finished on your phone shows as done on
        // your laptop too. Waiting for it before showing round 1 stops a
        // finished day from flashing a playable round.
        const local = loadResults();
        const server = await fetchServerResults();
        if (cancelled) return;

        const merged = { ...local, ...server };
        saveResults(merged);
        setResults(merged);
        setPayload(data);

        // One-time upload of finished days that only exist on this device.
        void submitResults(
          Object.entries(local)
            .filter(([date, r]) => r.squares.length >= DAILY_ROUNDS && !server[date])
            .map(([date, result]) => ({ date, result }))
        );
      } catch {
        if (!cancelled) setError('Network error while loading the daily challenge.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const today = payload?.date ?? '';
  const current = results[today] ?? EMPTY;
  const index = current.squares.length; // refreshing mid-run resumes where you left off
  const done = !!payload && index >= DAILY_ROUNDS;
  const streak = useMemo(() => (payload ? computeStreak(results, payload.date) : 0), [results, payload]);

  const handleAnswer = (isCorrect: boolean, points?: number) => {
    if (!payload || index >= DAILY_ROUNDS) return;
    const earned = points ?? (isCorrect ? 100 : 0);
    const answered = payload.rounds[index];
    void recordAnswer({
      source: 'daily',
      mode: answered.mode,
      track: answered.track,
      isCorrect,
      points,
    });
    const next = {
      ...results,
      [payload.date]: {
        squares: [...current.squares, squareFor(isCorrect, points)],
        points: current.points + earned,
      },
    };
    setResults(next);
    saveResults(next);

    // On the last round, save the finished day to the account.
    if (next[payload.date].squares.length >= DAILY_ROUNDS) {
      void submitResults([{ date: payload.date, result: next[payload.date] }]);
    }
  };

  const handleShare = async () => {
    if (!payload) return;
    const text = shareText(payload.number, current.squares, streak, `${window.location.origin}/daily`);
    try {
      if (typeof navigator.share === 'function' && /Mobi|Android/i.test(navigator.userAgent)) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* share sheet dismissed or clipboard blocked */
    }
  };

  const round = payload && !done ? payload.rounds[index] : null;

  return (
    <main
      className="relative flex min-h-screen flex-col items-center overflow-hidden bg-[#121212] px-4 py-6 font-game text-white sm:p-6"
      style={themeStyle(theme)}
    >
      <ThemeBackdrop />

      <div className="relative z-10 flex w-full flex-col items-center">
        <div className="mb-6 w-full max-w-xl space-y-4">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-full py-1 pr-3 text-sm font-semibold text-gray-300 transition hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Home
            </Link>
            <div className="text-right leading-none">
              <p className="mb-1 text-xs font-semibold text-gray-300">Score</p>
              <p className="text-3xl font-extrabold tabular-nums" style={{ color: 'var(--accent)' }}>
                {current.points}
              </p>
            </div>
          </div>

          {payload && (
            <div className="flex items-center justify-between gap-3 text-sm font-semibold text-gray-300">
              <span className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden />
                Daily #{payload.number}
              </span>
              <span className="flex items-center gap-2">
                {!done && <span>Round {index + 1}/{DAILY_ROUNDS}</span>}
                {streak >= 2 && (
                  <span
                    className="flex items-center gap-1 rounded-full px-2.5 py-1 font-extrabold text-black"
                    style={{ backgroundColor: 'var(--accent)' }}
                    title={`${streak} days in a row`}
                  >
                    <Flame className="h-3.5 w-3.5" aria-hidden /> {streak}
                  </span>
                )}
              </span>
            </div>
          )}

          {payload && <Squares squares={current.squares} size="h-2 flex-1" />}
        </div>

        {error ? (
          <div className="mt-8 w-full max-w-xl space-y-4 text-center">
            <p className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>
            <button
              onClick={() => setAttempt((a) => a + 1)}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <RotateCw className="h-4 w-4" aria-hidden /> Try again
            </button>
          </div>
        ) : !payload ? (
          <p className="mt-16 animate-pulse text-sm text-gray-400" aria-busy="true">
            Loading today&apos;s challenge…
          </p>
        ) : done ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-xl space-y-6 rounded-3xl border border-white/10 bg-black/35 p-6 text-center backdrop-blur-md sm:p-8"
          >
            <div className="space-y-1">
              <p className="text-sm font-bold" style={{ color: 'var(--accent)' }}>
                Daily #{payload.number} complete
              </p>
              <p className="text-5xl font-black tabular-nums">
                {current.squares.filter((s) => s === 'g').length}/{DAILY_ROUNDS}
              </p>
              <p className="text-sm text-gray-300">{current.points} points</p>
            </div>

            <Squares squares={current.squares} />

            <ul className="space-y-2 text-left text-sm">
              {payload.rounds.map((r, i) => (
                <li key={r.track.id} className="flex items-center gap-3">
                  <span className={`h-4 w-4 shrink-0 rounded ${SQUARE_CLASS[current.squares[i] ?? 'r']}`} />
                  <span className="min-w-0 truncate">
                    <span className="font-bold text-white">{r.track.title}</span>
                    <span className="text-gray-400"> — {r.track.artist}</span>
                  </span>
                </li>
              ))}
            </ul>

            <button
              onClick={handleShare}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-extrabold text-black transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />}
              {copied ? 'Copied to clipboard' : 'Share result'}
            </button>

            <p className="text-xs text-gray-400">
              {streak >= 2 ? `🔥 ${streak}-day streak · ` : ''}Next challenge in <Countdown />
            </p>
          </motion.div>
                ) : round ? (
          <div className="w-full max-w-xl space-y-4">
            {round.track.previewUrl && (
              <div
                key={`audio-${index}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 backdrop-blur-md"
              >
                <div className="flex items-center gap-2 text-sm text-gray-300">
                  <Volume2 className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden /> Audio preview
                </div>
                <audio controls preload="metadata" src={round.track.previewUrl} className="h-8 max-w-[200px]" />
              </div>
            )}
            {round.mode === 'choice' && round.choice ? (
              <MultipleChoice
                key={index}
                snippet={round.choice.snippet}
                correctTitle={round.track.title}
                correctArtist={round.track.artist}
                options={round.choice.options}
                onAnswer={handleAnswer}
              />
            ) : round.finish ? (
              <FinishLyric
                key={index}
                promptLine={round.finish.promptLine}
                nextPhrase={round.finish.nextPhrase}
                contextLines={round.finish.contextLines}
                songTitle={round.track.title}
                artist={round.track.artist}
                onAnswer={handleAnswer}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}