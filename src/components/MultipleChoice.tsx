'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, X } from 'lucide-react';

interface Option {
  title: string;
  artist: string;
}

interface Props {
  snippet: string;
  correctTitle: string;
  options: Option[];
  onAnswer: (isCorrect: boolean) => void;
  // Shown only AFTER the player has answered.
  correctArtist?: string;
  albumArt?: string;
}

const ADVANCE_MS = 2600;
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function MultipleChoice({
  snippet,
  correctTitle,
  options,
  onAnswer,
  correctArtist,
  albumArt,
}: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finished = useRef(false);

  const answered = selected !== null;
  const wasCorrect = selected !== null && options[selected]?.title === correctTitle;
  const lines = snippet
    .split(' / ')
    .map((l) => l.trim())
    .filter(Boolean);

  // Hand the result to the parent exactly once, whether the timer ran out or
  // the player pressed Next.
  const finish = (correct: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (timer.current) clearTimeout(timer.current);
    onAnswer(correct);
  };

  const choose = (index: number) => {
    if (selected !== null) return;
    setSelected(index);
    const correct = options[index].title === correctTitle;
    timer.current = setTimeout(() => finish(correct), ADVANCE_MS);
  };

  // Keyboard: 1-4 or A-D to answer, Enter or right arrow for the next song.
  // (No dependency array on purpose: it re-subscribes with fresh state each render.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (selected === null) {
        const letters = LETTERS.slice(0, options.length);
        const idx = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : letters.indexOf(e.key.toUpperCase());
        if (idx >= 0 && idx < options.length) choose(idx);
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        finish(wasCorrect);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="w-full max-w-xl mx-auto space-y-4 font-game"
    >
      <blockquote className="relative rounded-3xl border border-white/10 bg-black/35 px-6 py-7 shadow-2xl backdrop-blur-md sm:px-8 sm:py-9">
        <span
          aria-hidden
          className="absolute bottom-6 left-0 top-6 w-1.5 rounded-r-full transition-colors duration-700"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <p className="mb-4 text-sm font-bold" style={{ color: 'var(--accent)' }}>
          Which song has this lyric?
        </p>
        <div className="space-y-2">
          {lines.map((line, i) => (
            <p key={i} className="text-balance text-2xl font-bold leading-snug text-white sm:text-[1.75rem]">
              {line}
            </p>
          ))}
        </div>
      </blockquote>

      <div className="grid grid-cols-1 gap-3" role="group" aria-label="Answer options">
        {options.map((opt, idx) => {
          const isCorrect = opt.title === correctTitle;
          const isPicked = selected === idx;
          const state = !answered ? 'idle' : isCorrect ? 'correct' : isPicked ? 'wrong' : 'dim';

          const card = {
            idle: 'border-white/10 bg-white/[0.07] hover:border-[var(--accent)] hover:bg-white/[0.12] active:scale-[0.99]',
            correct: 'anim-pop border-emerald-400 bg-emerald-500/15',
            wrong: 'anim-shake border-red-400 bg-red-500/15',
            dim: 'border-white/5 bg-white/[0.04] opacity-50',
          }[state];

          const badge = {
            idle: 'bg-white/10 text-gray-200',
            correct: 'bg-emerald-400 text-black',
            wrong: 'bg-red-400 text-black',
            dim: 'bg-white/10 text-gray-300',
          }[state];

          return (
            <button
              key={`${opt.title}-${opt.artist}-${idx}`}
              disabled={answered}
              onClick={() => choose(idx)}
              aria-pressed={isPicked}
              className={`flex w-full items-center gap-4 rounded-2xl border p-3.5 text-left transition duration-200 disabled:cursor-default ${card}`}
            >
              <span
                aria-hidden
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${badge}`}
              >
                {LETTERS[idx]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold leading-tight text-white sm:text-lg">{opt.title}</span>
                <span className="mt-0.5 block text-sm text-gray-400">{opt.artist}</span>
              </span>
              {state === 'correct' && (
                <>
                  <Check className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden />
                  <span className="sr-only">Correct answer</span>
                </>
              )}
              {state === 'wrong' && (
                <>
                  <X className="h-5 w-5 shrink-0 text-red-300" aria-hidden />
                  <span className="sr-only">Your answer, incorrect</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {answered && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-md"
        >
          {albumArt ? (
            <img src={albumArt} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-lg" />
          ) : null}
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className={`font-extrabold ${wasCorrect ? 'text-emerald-300' : 'text-red-300'}`}>
              {wasCorrect ? 'Correct!' : 'Not this time'}
            </p>
            <p className="truncate text-sm text-gray-300">
              {wasCorrect ? '' : 'It was '}
              <span className="font-bold text-white">{correctTitle}</span>
              {correctArtist ? ` by ${correctArtist}` : ''}
            </p>
          </div>
          <button
            onClick={() => finish(wasCorrect)}
            className="flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            Next song <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
            <div
              className="anim-drain h-full"
              style={{ backgroundColor: 'var(--accent)', '--drain-ms': `${ADVANCE_MS}ms` } as CSSProperties}
            />
          </div>
        </motion.div>
      )}
      {/* Options are matched by title text (that's the interface this component
          was given). If a playlist can ever contain two tracks with the exact
          same title, every option with that title is treated as correct. */}
    </motion.div>
  );
}