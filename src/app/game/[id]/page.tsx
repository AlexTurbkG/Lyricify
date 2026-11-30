'use client';

import { recordAnswer } from '@/lib/recordAnswer';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import MultipleChoice from '@/components/MultipleChoice';
import FinishLyric from '@/components/FinishLyric';
import ThemeBackdrop from '@/components/ThemeBackdrop';
import { useAlbumTheme, themeStyle } from '@/lib/albumTheme';
import { ArrowLeft, Volume2, RotateCw, Flame } from 'lucide-react';
import GuessArtist from '@/components/GuessArtist';

interface GameData {
  targetTrack: { id: string; title: string; artist: string; albumArt?: string; previewUrl?: string | null };
  mode1: { snippet: string; options: { title: string; artist: string }[] };
  mode2: { promptLine: string; nextPhrase: string; contextLines?: string[] };
  mode3?: { snippet: string; correctArtist: string; options: string[] } | null;
}

const MODES = [
  { id: 1, label: 'Multiple choice' },
  { id: 2, label: 'Finish the lyric' },
  { id: 3, label: 'Guess the artist' },
] as const;

// Any 200 response that isn't shaped like a game round (e.g. a JSON array from
// the wrong route) must not crash the page.
function isGameData(d: any): d is GameData {
  return (
    !!d &&
    !Array.isArray(d) &&
    !!d.targetTrack &&
    typeof d.mode1?.snippet === 'string' &&
    Array.isArray(d.mode1?.options) &&
    typeof d.mode2?.promptLine === 'string' &&
    typeof d.mode2?.nextPhrase === 'string'
  );
}

function RoundSkeleton() {
  return (
    <div className="w-full max-w-xl space-y-4" aria-busy="true">
      <div className="animate-pulse space-y-3 rounded-3xl border border-white/10 bg-black/30 p-8">
        <div className="h-3 w-1/3 rounded bg-white/10" />
        <div className="h-6 w-full rounded bg-white/10" />
        <div className="h-6 w-4/5 rounded bg-white/10" />
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-[4.5rem] animate-pulse rounded-2xl border border-white/5 bg-white/[0.05]" />
      ))}
      <p className="sr-only">Loading the next lyric challenge</p>
    </div>
  );
}

export default function GameRoom() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [gameData, setGameData] = useState<GameData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<1 | 2 | 3>(1);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [round, setRound] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const lastTrackId = useRef<string | null>(null);

  // The page takes its colours from the current song's cover.
  const theme = useAlbumTheme(gameData?.targetTrack.albumArt);

  useEffect(() => {
    if (!id) return;
    let cancelled = false; // ignore responses from a round we've already moved past

    setGameData(null);
    setError(null);

    (async () => {
      try {
        const exclude = lastTrackId.current ? `&exclude=${encodeURIComponent(lastTrackId.current)}` : '';
        const res = await fetch(`/api/game?playlistId=${encodeURIComponent(id)}${exclude}`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (cancelled) return;

        if (!res.ok) {
          setError(data?.error || `Could not load a round (HTTP ${res.status}).`);
          return;
        }
        if (!isGameData(data)) {
          console.error('Unexpected /api/game response:', data);
          setError('The game API returned an unexpected response (details in the browser console).');
          return;
        }
        lastTrackId.current = data.targetTrack.id;
        setGameData(data);
      } catch {
        if (!cancelled) setError('Network error while loading the next round.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, round, attempt]);

    const handleAnswer = (isCorrect: boolean, points?: number) => {
    const earned = points ?? (isCorrect ? 100 : 0);
    if (gameData) {
      void recordAnswer({
        source: 'playlist',
        playlistId: id,
        mode: mode === 1 ? 'choice' : mode === 2 ? 'finish' : 'artist',
        track: gameData.targetTrack,
        isCorrect,
        points,
      });
    }
    setScore((prev) => prev + earned);
    // The streak keeps going as long as the round earned points (a "so close" counts).
    setStreak((prev) => (earned > 0 ? prev + 1 : 0));
    setRound((prev) => prev + 1);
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
            <button
              onClick={() => router.push('/')}
              className="flex items-center gap-2 rounded-full py-1 pr-3 text-sm font-semibold text-gray-300 transition hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Exit
            </button>
            <div className="text-right leading-none">
              <p className="mb-1 text-xs font-semibold text-gray-300">Score</p>
              <motion.p
                key={score}
                initial={{ scale: 1.3 }}
                animate={{ scale: 1 }}
                className="origin-right text-3xl font-extrabold tabular-nums"
                style={{ color: 'var(--accent)' }}
              >
                {score}
              </motion.p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-full border border-white/10 bg-black/40 p-1 text-sm backdrop-blur">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  aria-pressed={mode === m.id}
                  className="relative rounded-full px-3.5 py-2 font-bold transition-colors sm:px-4"
                >
                  {mode === m.id && (
                    <motion.span
                      layoutId="mode-pill"
                      className="absolute inset-0 rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                      transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                    />
                  )}
                  <span className={`relative ${mode === m.id ? 'text-black' : 'text-gray-300 hover:text-white'}`}>
                    {m.label}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-sm font-semibold text-gray-300">
              <span className="whitespace-nowrap">Round {round}</span>
              {streak >= 2 && (
                <motion.span
                  key={streak}
                  initial={{ scale: 0.7 }}
                  animate={{ scale: 1 }}
                  className="flex items-center gap-1 rounded-full px-2.5 py-1 font-extrabold text-black"
                  style={{ backgroundColor: 'var(--accent)' }}
                  title={`${streak} rounds in a row`}
                >
                  <Flame className="h-3.5 w-3.5" aria-hidden /> {streak}
                </motion.span>
              )}
            </div>
          </div>
        </div>

        {error ? (
          <div className="mt-8 w-full max-w-xl space-y-4 text-center">
            <p className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>
            <div className="flex justify-center gap-3">
              <button
                onClick={() => setAttempt((a) => a + 1)}
                className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:brightness-110"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <RotateCw className="h-4 w-4" aria-hidden /> Try again
              </button>
              <button
                onClick={() => router.push('/')}
                className="rounded-full bg-white/[0.08] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/[0.14]"
              >
                Back to playlists
              </button>
            </div>
          </div>
        ) : gameData ? (
          <div className="w-full max-w-xl space-y-4">
            {gameData.targetTrack.previewUrl && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 backdrop-blur-md">
                <div className="flex items-center gap-2 text-sm text-gray-300">
                  <Volume2 className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden /> Audio preview
                </div>
                <audio controls src={gameData.targetTrack.previewUrl} className="h-8 max-w-[200px]" />
              </div>
            )}

              {mode === 3 ? (
              gameData.mode3 ? (
                <GuessArtist
                  key={round}
                  snippet={gameData.mode3.snippet}
                  correctArtist={gameData.mode3.correctArtist}
                  options={gameData.mode3.options}
                  songTitle={gameData.targetTrack.title}
                  albumArt={gameData.targetTrack.albumArt}
                  onAnswer={handleAnswer}
                />
              ) : (
                <div className="space-y-4 rounded-3xl border border-white/10 bg-black/35 p-6 text-center backdrop-blur-md">
                  <p className="text-sm text-gray-300">
                    Guess the artist needs at least 4 different artists in the playlist, and this one doesn&apos;t have
                    enough.
                  </p>
                  <button
                    onClick={() => setMode(1)}
                    className="rounded-full bg-white/[0.08] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/[0.14]"
                  >
                    Switch to multiple choice
                  </button>
                </div>
              )
            ) : mode === 1 ? (
              // The song's name and cover stay hidden until the player answers.
              <MultipleChoice
                key={round}
                snippet={gameData.mode1.snippet}
                correctTitle={gameData.targetTrack.title}
                correctArtist={gameData.targetTrack.artist}
                albumArt={gameData.targetTrack.albumArt}
                options={gameData.mode1.options}
                onAnswer={handleAnswer}
              />
            ) : (
              <FinishLyric
                key={round}
                promptLine={gameData.mode2.promptLine}
                nextPhrase={gameData.mode2.nextPhrase}
                contextLines={gameData.mode2.contextLines}
                songTitle={gameData.targetTrack.title}
                artist={gameData.targetTrack.artist}
                albumArt={gameData.targetTrack.albumArt}
                onAnswer={handleAnswer}
              />
            )}
          </div>
        ) : (
          <RoundSkeleton />
        )}
      </div>
    </main>
  );
}