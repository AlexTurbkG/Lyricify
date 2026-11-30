'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RotateCw, Target, Volume2 } from 'lucide-react';
import MultipleChoice from '@/components/MultipleChoice';
import FinishLyric from '@/components/FinishLyric';
import ThemeBackdrop from '@/components/ThemeBackdrop';
import { useAlbumTheme, themeStyle } from '@/lib/albumTheme';
import { recordAnswer } from '@/lib/recordAnswer';
import { squareFor } from '@/lib/daily';
import type { PracticeRound } from '@/lib/stats';

export default function PracticePage() {
  const [data, setData] = useState<PracticeRound | null>(null);
  const [weakCount, setWeakCount] = useState<number | null>(null);
  const [empty, setEmpty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [good, setGood] = useState(0);

  const lastTrackId = useRef<string | null>(null);
  // The next round is requested only after the previous answer has been saved,
  // otherwise the server could still see the old state and serve the same song.
  const pending = useRef<Promise<void>>(Promise.resolve());

  const theme = useAlbumTheme(undefined);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);

    (async () => {
      try {
        await pending.current;
        const exclude = lastTrackId.current ? `?exclude=${encodeURIComponent(lastTrackId.current)}` : '';
        const res = await fetch(`/api/practice${exclude}`, { cache: 'no-store' });
        const json = await res.json().catch(() => null);
        if (cancelled) return;

        if (!res.ok) {
          setError(json?.error || `Could not load a practice round (HTTP ${res.status}).`);
          return;
        }
        if (json?.empty) {
          setEmpty(true);
          setWeakCount(0);
          return;
        }
        const r = json?.round;
        if (!r?.track?.id || !(r.choice || r.finish)) {
          setError('The practice API returned an unexpected response.');
          return;
        }
        setEmpty(false);
        setWeakCount(typeof json.weakCount === 'number' ? json.weakCount : null);
        lastTrackId.current = r.track.id;
        setData(r as PracticeRound);
      } catch {
        if (!cancelled) setError('Network error while loading the next round.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [round, attempt]);

  const handleAnswer = (isCorrect: boolean, points?: number) => {
    if (!data) return;
    pending.current = recordAnswer({
      source: 'practice',
      mode: data.mode,
      track: data.track,
      isCorrect,
      points,
    });
    setAnswered((n) => n + 1);
    if (squareFor(isCorrect, points) === 'g') setGood((n) => n + 1);
    setRound((r) => r + 1);
  };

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
              href="/stats"
              className="flex items-center gap-2 rounded-full py-1 pr-3 text-sm font-semibold text-gray-300 transition hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Stats
            </Link>
            <div className="text-right leading-none">
              <p className="mb-1 text-xs font-semibold text-gray-300">This session</p>
              <p className="text-3xl font-extrabold tabular-nums" style={{ color: 'var(--accent)' }}>
                {good}/{answered}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-sm font-semibold text-gray-300">
            <Target className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden />
            Practice my misses
            {weakCount !== null && weakCount > 0 && (
              <span className="text-gray-400">· {weakCount} to work on</span>
            )}
          </div>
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
        ) : empty ? (
          <div className="mt-8 w-full max-w-xl space-y-4 rounded-3xl border border-white/10 bg-black/35 p-8 text-center backdrop-blur-md">
            <p className="text-lg font-extrabold">
              {answered > 0 ? 'All caught up! 🎉' : 'Nothing to practice yet'}
            </p>
            <p className="text-sm text-gray-300">
              {answered > 0
                ? 'You cleared your weak spots. Play more rounds and any new misses will show up here.'
                : 'Songs you miss in your playlists or the daily show up here to replay.'}
            </p>
            <Link
              href="/"
              className="inline-block rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Back to home
            </Link>
          </div>
        ) : !data ? (
          <p className="mt-16 animate-pulse text-sm text-gray-400" aria-busy="true">
            Finding a song you missed…
          </p>
        ) : (
          <div className="w-full max-w-xl space-y-4">
            {data.track.previewUrl && (
              <div
                key={`audio-${round}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 backdrop-blur-md"
              >
                <div className="flex items-center gap-2 text-sm text-gray-300">
                  <Volume2 className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden /> Audio preview
                </div>
                <audio controls preload="metadata" src={data.track.previewUrl} className="h-8 max-w-[200px]" />
              </div>
            )}

            {data.mode === 'choice' && data.choice ? (
              <MultipleChoice
                key={round}
                snippet={data.choice.snippet}
                correctTitle={data.track.title}
                correctArtist={data.track.artist}
                options={data.choice.options}
                onAnswer={handleAnswer}
              />
            ) : data.finish ? (
              <FinishLyric
                key={round}
                promptLine={data.finish.promptLine}
                nextPhrase={data.finish.nextPhrase}
                contextLines={data.finish.contextLines}
                songTitle={data.track.title}
                artist={data.track.artist}
                onAnswer={handleAnswer}
              />
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}