'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Lightbulb, SkipForward, ArrowRight } from 'lucide-react';
import { scoreAnswer, hintFor, wordCount, type Verdict, type WordResult } from '@/lib/lyricScoring';

const HINT_PENALTY = 30;

interface Props {
  promptLine: string;
  nextPhrase: string;
  contextLines?: string[];
  songTitle?: string;
  artist?: string;
  albumArt?: string;
  onAnswer: (isCorrect: boolean, points?: number) => void;
}

interface Outcome {
  correct: boolean;
  skipped: boolean;
  verdict: Verdict;
  points: number;
  words: WordResult[];
  answer: string;
}

const TONE: Record<Verdict | 'skipped', { box: string; text: string; label: string }> = {
  correct: { box: 'bg-emerald-500/15 border-emerald-400/60', text: 'text-emerald-300', label: 'Nailed it' },
  close: { box: 'bg-amber-400/10 border-amber-400/50', text: 'text-amber-300', label: 'So close' },
  wrong: { box: 'bg-red-500/10 border-red-500/50', text: 'text-red-300', label: 'Not quite' },
  skipped: { box: 'bg-white/5 border-white/15', text: 'text-gray-300', label: 'Skipped' },
};

export default function FinishLyric({
  promptLine,
  nextPhrase,
  contextLines = [],
  songTitle,
  artist,
  albumArt,
  onAnswer,
}: Props) {
  const [input, setInput] = useState('');
  const [hintUsed, setHintUsed] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // The parent remounts this component for every round (key={round}), so
  // state resets itself; we just need to focus the right thing.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    if (outcome) nextRef.current?.focus(); // Enter = next line
  }, [outcome]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();

    if (outcome) {
      onAnswer(outcome.correct, outcome.points);
      return;
    }
    if (!input.trim()) return;

    const result = scoreAnswer(input, nextPhrase);
    const points = Math.max(0, result.basePoints - (hintUsed ? HINT_PENALTY : 0));
    setOutcome({
      correct: result.verdict === 'correct',
      skipped: false,
      verdict: result.verdict,
      points,
      words: result.words,
      answer: input.trim(),
    });
  };

  const skip = () => {
    setOutcome({
      correct: false,
      skipped: true,
      verdict: 'wrong',
      points: 0,
      words: scoreAnswer('', nextPhrase).words,
      answer: '',
    });
  };

  const tone = outcome ? TONE[outcome.skipped ? 'skipped' : outcome.verdict] : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto w-full max-w-xl space-y-4 font-game"
    >
      {songTitle && (
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 backdrop-blur-md">
          {albumArt ? (
            <img src={albumArt} alt="" className="h-12 w-12 rounded-xl object-cover shadow-lg" />
          ) : (
            <div className="h-12 w-12 rounded-xl bg-[#282828]" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
              Now playing
            </p>
            <p className="truncate font-bold text-white">{songTitle}</p>
            {artist && <p className="truncate text-sm text-gray-400">{artist}</p>}
          </div>
        </div>
      )}

      <div className="relative space-y-4 rounded-3xl border border-white/10 bg-black/35 px-6 py-7 shadow-2xl backdrop-blur-md sm:px-8">
        <span
          aria-hidden
          className="absolute bottom-6 left-0 top-6 w-1.5 rounded-r-full transition-colors duration-700"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold" style={{ color: 'var(--accent)' }}>
            Finish the next line
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-gray-300">
            {wordCount(nextPhrase)} words
          </span>
        </div>

        {contextLines.length > 0 && (
          <div className="space-y-1">
            {contextLines.map((line, i) => (
              <p key={i} className="text-base leading-snug text-gray-500">
                {line}
              </p>
            ))}
          </div>
        )}

        <p className="text-balance text-2xl font-bold leading-snug text-white sm:text-[1.75rem]">{promptLine}</p>

        {!outcome && (
          <div className="border-b-2 border-dashed border-white/20 pb-2">
            {hintUsed ? (
              <span className="font-mono text-base tracking-wide" style={{ color: 'var(--accent)' }}>
                {hintFor(nextPhrase)}
              </span>
            ) : (
              <span className="text-lg text-gray-500">…</span>
            )}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="space-y-3">
        {!outcome && (
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type the next line…"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="w-full rounded-2xl border border-white/10 bg-white/[0.08] px-5 py-4 text-lg text-white placeholder-gray-500 transition focus:border-[var(--accent)] focus:outline-none"
            style={{ caretColor: 'var(--accent)' }}
          />
        )}

        {outcome && tone && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`space-y-3 rounded-2xl border p-5 ${tone.box}`}
          >
            <div className="flex items-center justify-between">
              <p className={`text-sm font-extrabold ${tone.text}`}>{tone.label}</p>
              <p className="text-sm font-bold text-white">
                +{outcome.points}
                {hintUsed && !outcome.skipped && (
                  <span className="text-xs font-normal text-gray-400"> (hint −{HINT_PENALTY})</span>
                )}
              </p>
            </div>
            <p className="text-xl font-bold leading-relaxed">
              {outcome.words.map((w, i) => (
                <span
                  key={i}
                  className={
                    !w.scored
                      ? 'text-gray-300'
                      : w.matched
                        ? 'text-emerald-300'
                        : 'text-red-300 underline decoration-red-300/40 underline-offset-4'
                  }
                >
                  {w.text}{' '}
                </span>
              ))}
            </p>
            {outcome.answer && (
              <p className="text-sm text-gray-400">
                You wrote: <span className="text-gray-200">{outcome.answer}</span>
              </p>
            )}
          </motion.div>
        )}

        <div className="flex gap-2">
          {!outcome ? (
            <>
              <button
                type="button"
                onClick={() => setHintUsed(true)}
                disabled={hintUsed}
                className="flex items-center gap-1.5 rounded-2xl bg-white/[0.08] px-4 py-3.5 text-sm font-bold text-gray-100 transition hover:bg-white/[0.14] disabled:opacity-40"
              >
                <Lightbulb className="h-4 w-4" aria-hidden /> Hint <span className="text-xs text-gray-400">−{HINT_PENALTY}</span>
              </button>
              <button
                type="button"
                onClick={skip}
                className="flex items-center gap-1.5 rounded-2xl bg-white/[0.08] px-4 py-3.5 text-sm font-bold text-gray-100 transition hover:bg-white/[0.14]"
              >
                <SkipForward className="h-4 w-4" aria-hidden /> Skip
              </button>
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex-1 rounded-2xl py-3.5 font-extrabold text-black transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                Check answer
              </button>
            </>
          ) : (
            <button
              ref={nextRef}
              type="submit"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 font-extrabold text-black transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Next line <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </form>
    </motion.div>
  );
}