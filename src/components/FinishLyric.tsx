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
  correct: { box: 'bg-[#1DB954]/15 border-[#1DB954]/60', text: 'text-[#1DB954]', label: 'Nailed it' },
  close: { box: 'bg-amber-400/10 border-amber-400/50', text: 'text-amber-300', label: 'So close' },
  wrong: { box: 'bg-red-500/10 border-red-500/50', text: 'text-red-400', label: 'Not quite' },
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
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 w-full max-w-xl mx-auto"
    >
      {songTitle && (
        <div className="flex items-center gap-3 bg-[#181818]/80 border border-white/10 rounded-2xl p-3 backdrop-blur">
          {albumArt ? (
            <img src={albumArt} alt="" className="w-12 h-12 rounded-lg object-cover shadow-lg" />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-[#282828]" />
          )}
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider font-bold" style={{ color: 'var(--accent)' }}>
              Now playing
            </p>
            <p className="font-bold text-white truncate">{songTitle}</p>
            {artist && <p className="text-xs text-gray-400 truncate">{artist}</p>}
          </div>
        </div>
      )}

      <div className="bg-[#181818] p-7 rounded-2xl border border-white/10 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
            Finish the next line
          </span>
          <span className="text-[11px] text-gray-400 bg-white/5 rounded-full px-2.5 py-0.5">
            {wordCount(nextPhrase)} words
          </span>
        </div>

        {contextLines.length > 0 && (
          <div className="space-y-1">
            {contextLines.map((line, i) => (
              <p key={i} className="text-sm text-gray-500 leading-snug">
                {line}
              </p>
            ))}
          </div>
        )}

        <p className="text-xl md:text-2xl font-serif text-white leading-snug">“{promptLine}”</p>

        {!outcome && (
          <p className="text-xl font-serif italic" style={{ color: 'var(--accent)' }}>
            {hintUsed ? (
              <span className="font-mono not-italic text-base tracking-wide">{hintFor(nextPhrase)}</span>
            ) : (
              '…'
            )}
          </p>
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
            className="w-full px-5 py-4 bg-[#282828] text-white rounded-xl border border-white/10 focus:outline-none transition"
            style={{ caretColor: 'var(--accent)' }}
          />
        )}

        {outcome && tone && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`rounded-2xl border p-5 space-y-3 ${tone.box}`}
          >
            <div className="flex items-center justify-between">
              <p className={`text-xs font-bold uppercase tracking-wider ${tone.text}`}>{tone.label}</p>
              <p className="text-sm font-bold text-white">
                +{outcome.points}
                {hintUsed && !outcome.skipped && <span className="text-xs text-gray-400 font-normal"> (hint −{HINT_PENALTY})</span>}
              </p>
            </div>
            <p className="text-lg font-serif leading-relaxed">
              {outcome.words.map((w, i) => (
                <span
                  key={i}
                  className={
                    !w.scored
                      ? 'text-gray-300'
                      : w.matched
                        ? 'text-[#1DB954]'
                        : 'text-red-400 underline decoration-red-400/40 underline-offset-4'
                  }
                >
                  {w.text}{' '}
                </span>
              ))}
            </p>
            {outcome.answer && (
              <p className="text-xs text-gray-400">
                You wrote: <span className="text-gray-300">{outcome.answer}</span>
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
                className="flex items-center gap-1.5 px-4 py-3.5 bg-[#282828] text-gray-200 text-sm font-semibold rounded-xl hover:bg-[#333333] transition disabled:opacity-40"
              >
                <Lightbulb className="w-4 h-4" /> Hint <span className="text-xs text-gray-400">−{HINT_PENALTY}</span>
              </button>
              <button
                type="button"
                onClick={skip}
                className="flex items-center gap-1.5 px-4 py-3.5 bg-[#282828] text-gray-200 text-sm font-semibold rounded-xl hover:bg-[#333333] transition"
              >
                <SkipForward className="w-4 h-4" /> Skip
              </button>
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex-1 py-3.5 text-black font-bold rounded-xl transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                Submit
              </button>
            </>
          ) : (
            <button
              ref={nextRef}
              type="submit"
              className="flex-1 flex items-center justify-center gap-2 py-3.5 text-black font-bold rounded-xl transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Next line <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </motion.div>
  );
}
