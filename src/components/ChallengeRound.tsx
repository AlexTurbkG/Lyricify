'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Lightbulb, Loader2, SkipForward, X } from 'lucide-react';
import { scoreAnswer } from '@/lib/lyricScoring';
import { HINT_PENALTY } from '@/lib/challengeScoring';
import type { AnswerOutcome, PublicRound } from '@/lib/challenge';

// One challenge round. Unlike MultipleChoice and FinishLyric it never knows
// the answer: it sends the guess to the server (through the on* callbacks) and
// shows whatever the server says. Each callback resolves to true when the
// server accepted the guess, false when it failed and the player can retry.

interface Props {
  round: PublicRound;
  hint: string | null;
  outcome: AnswerOutcome | null;
  submitting: boolean;
  error: string | null;
  onChoose: (index: number) => Promise<boolean>;
  onSubmitText: (text: string) => Promise<boolean>;
  onSkip: () => Promise<boolean>;
  onHint: () => Promise<boolean>;
  onNext: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];

const TONE = {
  correct: { box: 'bg-emerald-500/15 border-emerald-400/60', text: 'text-emerald-300', label: 'Nailed it' },
  close: { box: 'bg-amber-400/10 border-amber-400/50', text: 'text-amber-300', label: 'So close' },
  wrong: { box: 'bg-red-500/10 border-red-500/50', text: 'text-red-300', label: 'Not quite' },
  skipped: { box: 'bg-white/5 border-white/15', text: 'text-gray-300', label: 'Skipped' },
} as const;

function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
      {message}
    </p>
  );
}

function Cover({ src }: { src: string | null }) {
  return src ? (
    <img src={src} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-lg" />
  ) : (
    <div className="h-14 w-14 shrink-0 rounded-xl bg-[#282828]" />
  );
}

// ---- Which song has this lyric? ---------------------------------------------

function Choice({ round, outcome, submitting, error, onChoose, onNext }: Props) {
  const options = round.choice?.options ?? [];
  const lines = (round.choice?.snippet ?? '')
    .split(' / ')
    .map((l) => l.trim())
    .filter(Boolean);

  const [picked, setPicked] = useState<number | null>(null);
  const answered = outcome !== null;
  const correctIndex = outcome?.reveal.correctIndex;
  const wasCorrect = outcome?.result === 'correct';

  const choose = async (index: number) => {
    if (picked !== null || answered || submitting) return;
    setPicked(index);
    const accepted = await onChoose(index);
    if (!accepted) setPicked(null); // failed: let them pick again
  };

  // Keyboard: 1-4 or A-D to answer, Enter or right arrow for the next round.
  // (No dependency array on purpose: it re-subscribes with fresh state.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!answered) {
        const idx = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : LETTERS.indexOf(e.key.toUpperCase());
        if (idx >= 0 && idx < options.length) void choose(idx);
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const waiting = !answered && picked !== null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto w-full max-w-xl space-y-4 font-game"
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
          const isCorrect = answered && idx === correctIndex;
          const isPicked = picked === idx;
          const state = !answered ? (waiting ? (isPicked ? 'pending' : 'dim') : 'idle') : isCorrect ? 'correct' : isPicked ? 'wrong' : 'dim';

          const card = {
            idle: 'border-white/10 bg-white/[0.07] hover:border-[var(--accent)] hover:bg-white/[0.12] active:scale-[0.99]',
            pending: 'border-[var(--accent)] bg-white/[0.12]',
            correct: 'anim-pop border-emerald-400 bg-emerald-500/15',
            wrong: 'anim-shake border-red-400 bg-red-500/15',
            dim: 'border-white/5 bg-white/[0.04] opacity-50',
          }[state];

          const badge = {
            idle: 'bg-white/10 text-gray-200',
            pending: 'bg-white/20 text-white',
            correct: 'bg-emerald-400 text-black',
            wrong: 'bg-red-400 text-black',
            dim: 'bg-white/10 text-gray-300',
          }[state];

          return (
            <button
              key={`${opt.title}-${opt.artist}-${idx}`}
              type="button"
              disabled={answered || picked !== null}
              onClick={() => void choose(idx)}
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
              {state === 'pending' && <Loader2 className="h-5 w-5 shrink-0 animate-spin text-gray-300" aria-hidden />}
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

      <ErrorNote message={error} />

      {outcome && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-md"
        >
          <Cover src={outcome.reveal.albumArt} />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className={`font-extrabold ${wasCorrect ? 'text-emerald-300' : 'text-red-300'}`}>
              {wasCorrect ? 'Correct!' : 'Not this time'} <span className="text-white">+{outcome.points}</span>
            </p>
            <p className="truncate text-sm text-gray-300">
              {wasCorrect ? '' : 'It was '}
              <span className="font-bold text-white">{outcome.reveal.title}</span> by {outcome.reveal.artist}
            </p>
          </div>
          <button
            type="button"
            onClick={onNext}
            className="flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {outcome.finished ? 'See my score' : 'Next'} <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </motion.div>
      )}
    </motion.div>
  );
}

// ---- Finish the next line ----------------------------------------------------

function Finish({ round, hint, outcome, submitting, error, onSubmitText, onSkip, onHint, onNext }: Props) {
  const finish = round.finish;
  const [input, setInput] = useState('');
  const [sent, setSent] = useState<{ text: string; skipped: boolean } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // The page remounts this component for every round (key), so state resets
  // itself; we only need to focus the right thing.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    if (outcome) nextRef.current?.focus(); // Enter = next round
  }, [outcome]);

  if (!finish) return null;

  const busy = submitting || sent !== null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (outcome) {
      onNext();
      return;
    }
    const text = input.trim();
    if (!text || busy) return;
    setSent({ text, skipped: false });
    if (!(await onSubmitText(text))) setSent(null);
  };

  const skip = async () => {
    if (busy) return;
    setSent({ text: '', skipped: true });
    if (!(await onSkip())) setSent(null);
  };

  const getHint = async () => {
    if (hint || hintLoading || busy) return;
    setHintLoading(true);
    await onHint();
    setHintLoading(false);
  };

  const tone = outcome ? TONE[sent?.skipped ? 'skipped' : outcome.result] : null;
  // Display only: the colouring of your words. The points come from the server.
  const words =
    outcome && outcome.reveal.nextPhrase ? scoreAnswer(sent?.text ?? '', outcome.reveal.nextPhrase).words : [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto w-full max-w-xl space-y-4 font-game"
    >
      {outcome && (
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 backdrop-blur-md">
          <Cover src={outcome.reveal.albumArt} />
          <div className="min-w-0">
            <p className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
              The song
            </p>
            <p className="truncate font-bold text-white">{outcome.reveal.title}</p>
            <p className="truncate text-sm text-gray-400">{outcome.reveal.artist}</p>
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
            {finish.wordCount} {finish.wordCount === 1 ? 'word' : 'words'}
          </span>
        </div>

        {finish.contextLines.length > 0 && (
          <div className="space-y-1">
            {finish.contextLines.map((line, i) => (
              <p key={i} className="text-base leading-snug text-gray-500">
                {line}
              </p>
            ))}
          </div>
        )}

        <p className="text-balance text-2xl font-bold leading-snug text-white sm:text-[1.75rem]">{finish.promptLine}</p>

        {!outcome && (
          <div className="border-b-2 border-dashed border-white/20 pb-2">
            {hint ? (
              <span className="font-mono text-base tracking-wide" style={{ color: 'var(--accent)' }}>
                {hint}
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
            disabled={busy}
            placeholder="Type the next line…"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={300}
            className="w-full rounded-2xl border border-white/10 bg-white/[0.08] px-5 py-4 text-lg text-white placeholder-gray-500 transition focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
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
                {outcome.hintUsed && !sent?.skipped && (
                  <span className="text-xs font-normal text-gray-400"> (hint −{HINT_PENALTY})</span>
                )}
              </p>
            </div>
            <p className="text-xl font-bold leading-relaxed">
              {words.map((w, i) => (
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
            {sent?.text && (
              <p className="text-sm text-gray-400">
                You wrote: <span className="text-gray-200">{sent.text}</span>
              </p>
            )}
          </motion.div>
        )}

        <ErrorNote message={error} />

        <div className="flex gap-2">
          {!outcome ? (
            <>
              <button
                type="button"
                onClick={() => void getHint()}
                disabled={!!hint || hintLoading || busy}
                className="flex items-center gap-1.5 rounded-2xl bg-white/[0.08] px-4 py-3.5 text-sm font-bold text-gray-100 transition hover:bg-white/[0.14] disabled:opacity-40"
              >
                {hintLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Lightbulb className="h-4 w-4" aria-hidden />
                )}{' '}
                Hint <span className="text-xs text-gray-400">−{HINT_PENALTY}</span>
              </button>
              <button
                type="button"
                onClick={() => void skip()}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-2xl bg-white/[0.08] px-4 py-3.5 text-sm font-bold text-gray-100 transition hover:bg-white/[0.14] disabled:opacity-40"
              >
                <SkipForward className="h-4 w-4" aria-hidden /> Skip
              </button>
              <button
                type="submit"
                disabled={!input.trim() || busy}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 font-extrabold text-black transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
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
              {outcome.finished ? 'See my score' : 'Next round'} <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </form>
    </motion.div>
  );
}

export default function ChallengeRound(props: Props) {
  return props.round.mode === 'choice' ? <Choice {...props} /> : <Finish {...props} />;
}