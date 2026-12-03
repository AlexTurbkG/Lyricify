'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, Copy, Loader2, RotateCw, Swords, Trophy, Users } from 'lucide-react';
import ChallengeRound from '@/components/ChallengeRound';
import ThemeBackdrop from '@/components/ThemeBackdrop';
import { themeStyle, useAlbumTheme } from '@/lib/albumTheme';
import { rememberChallenge } from '@/lib/pendingChallenge';
import type { AnswerOutcome, ChallengeState } from '@/lib/challenge';

type Load =
  | { kind: 'loading' }
  | { kind: 'login' }
  | { kind: 'error'; message: string; canRetry: boolean }
  | { kind: 'ready' };

interface Reply {
  status: number; // 0 = the request never got an answer (network error)
  ok: boolean;
  body: any;
}

async function requestJson(url: string, init?: RequestInit): Promise<Reply> {
  try {
    const res = await fetch(url, { cache: 'no-store', ...init });
    const body = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, body };
  } catch {
    return { status: 0, ok: false, body: null };
  }
}

const SQUARE_EMOJI: Record<string, string> = { g: '🟩', y: '🟨', r: '🟥' };
const SQUARE_BG: Record<string, string> = { g: 'bg-emerald-400', y: 'bg-amber-400', r: 'bg-red-400' };

function Progress({ squares, total, activeIndex }: { squares: string; total: number; activeIndex: number }) {
  return (
    <div className="flex gap-1.5" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-2.5 w-7 rounded-full transition-colors ${SQUARE_BG[squares[i] ?? ''] ?? 'bg-white/15'} ${
            i === activeIndex ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[#121212]' : ''
          }`}
        />
      ))}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full max-w-xl space-y-6 rounded-3xl border border-white/10 bg-black/35 p-8 text-center shadow-2xl backdrop-blur-md">
      {children}
    </div>
  );
}

export default function ChallengePage() {
  const { code } = useParams<{ code: string }>();
  const base = `/api/challenges/${encodeURIComponent(code ?? '')}`;

  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [data, setData] = useState<ChallengeState | null>(null);
  const [outcome, setOutcome] = useState<AnswerOutcome | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [joining, setJoining] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0); // bump to reload the state from the server
  const [copied, setCopied] = useState(false);

  // After a reveal the page takes the song's colours, like the playlist game.
  const theme = useAlbumTheme(outcome?.reveal.albumArt ?? undefined);

  useEffect(() => {
    if (!code) return;
    let cancelled = false; // ignore a response that arrives after we moved on

    setLoad({ kind: 'loading' });
    setActionError(null);

    (async () => {
      const r = await requestJson(base);
      if (cancelled) return;

      if (r.status === 401) {
        // Not logged in: remember the link so the home page can bring them back after login.
        rememberChallenge(code);
        setLoad({ kind: 'login' });
        return;
      }
      if (!r.ok || !r.body?.challenge) {
        setLoad({
          kind: 'error',
          message:
            r.status === 0
              ? 'Network error while loading the challenge.'
              : r.body?.error || `Could not load the challenge (HTTP ${r.status}).`,
          canRetry: r.status !== 404,
        });
        return;
      }
      setData(r.body as ChallengeState);
      setOutcome(null);
      setLoad({ kind: 'ready' });
    })();

    return () => {
      cancelled = true;
    };
  }, [code, base, attempt]);

  const resync = () => setAttempt((a) => a + 1);

  const join = async () => {
    if (joining) return;
    setJoining(true);
    setActionError(null);
    const r = await requestJson(`${base}/join`, { method: 'POST' });
    setJoining(false);

    if (r.status === 401) {
      rememberChallenge(code);
      setLoad({ kind: 'login' });
      return;
    }
    if (!r.ok || !r.body?.challenge) {
      setActionError(r.status === 0 ? 'Network error. Please try again.' : r.body?.error || 'Could not join the challenge.');
      return;
    }
    setData(r.body as ChallengeState);
  };

  // Sends a guess. Resolves true if the server scored it. The page never
  // decides the result: it only shows what the server returns.
  const submit = async (guess: { choice?: number; text?: string; skipped?: boolean }): Promise<boolean> => {
    if (!data?.round || submitting || outcome) return false;
    setSubmitting(true);
    setActionError(null);

    const r = await requestJson(`${base}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ round: data.round.index, ...guess }),
    });
    setSubmitting(false);

    if (r.status === 409) {
      resync(); // we are out of step with the server (second tab, retry): reload
      return false;
    }
    if (!r.ok || !r.body?.reveal) {
      setActionError(r.status === 0 ? 'Network error. Please try again.' : r.body?.error || 'Could not score your answer.');
      return false;
    }
    setOutcome(r.body as AnswerOutcome);
    return true;
  };

  const requestHint = async (): Promise<boolean> => {
    if (!data?.round) return false;
    setActionError(null);

    const r = await requestJson(`${base}/hint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ round: data.round.index }),
    });

    if (r.status === 409) {
      resync();
      return false;
    }
    if (!r.ok || typeof r.body?.hint !== 'string') {
      setActionError(r.status === 0 ? 'Network error. Please try again.' : r.body?.error || 'Could not get a hint.');
      return false;
    }
    const hint: string = r.body.hint;
    setData((d) => (d ? { ...d, hint } : d));
    return true;
  };

  const next = () => {
    if (!outcome) return;
    setData((d) =>
      d && d.me
        ? {
            ...d,
            me: {
              finished: outcome.finished,
              answered: outcome.round + 1,
              totalPoints: outcome.totalPoints,
              squares: outcome.squares,
            },
            round: outcome.nextRound,
            hint: null,
          }
        : d
    );
    setOutcome(null);
    setActionError(null);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/c/${code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: nothing else we can do quietly.
    }
  };

  // ---- What to show ----------------------------------------------------------

  let content: React.ReactNode;

  if (load.kind === 'loading') {
    content = (
      <div className="w-full max-w-xl space-y-4" aria-busy="true">
        <div className="animate-pulse space-y-3 rounded-3xl border border-white/10 bg-black/30 p-8">
          <div className="mx-auto h-16 w-16 rounded-full bg-white/10" />
          <div className="mx-auto h-5 w-2/3 rounded bg-white/10" />
          <div className="mx-auto h-4 w-1/2 rounded bg-white/10" />
        </div>
        <p className="sr-only">Loading the challenge</p>
      </div>
    );
  } else if (load.kind === 'login') {
    content = (
      <Card>
        <Swords className="mx-auto h-10 w-10" style={{ color: 'var(--accent)' }} aria-hidden />
        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold">You&apos;ve been challenged!</h1>
          <p className="text-sm text-gray-300">
            Log in or create an account to play. We&apos;ll bring you right back to this challenge.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/login"
            className="rounded-full px-6 py-3 font-extrabold text-black transition hover:brightness-110"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-white/[0.08] px-6 py-3 font-bold text-white transition hover:bg-white/[0.14]"
          >
            Create account
          </Link>
        </div>
      </Card>
    );
  } else if (load.kind === 'error') {
    content = (
      <div className="w-full max-w-xl space-y-4 text-center">
        <p className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{load.message}</p>
        <div className="flex justify-center gap-3">
          {load.canRetry && (
            <button
              type="button"
              onClick={resync}
              className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <RotateCw className="h-4 w-4" aria-hidden /> Try again
            </button>
          )}
          <Link
            href="/"
            className="rounded-full bg-white/[0.08] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/[0.14]"
          >
            Back home
          </Link>
        </div>
      </div>
    );
  } else if (!data) {
    content = null;
  } else {
    const { challenge, me, round } = data;
    const total = challenge.roundCount;

    if (me?.finished) {
      // Finished: show the score. (The comparison with friends comes next.)
      content = (
        <Card>
          <Trophy className="mx-auto h-10 w-10" style={{ color: 'var(--accent)' }} aria-hidden />
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold">Challenge complete</h1>
            <p className="text-5xl font-black tabular-nums" style={{ color: 'var(--accent)' }}>
              {me.totalPoints}
              <span className="text-xl font-bold text-gray-400"> / {total * 100}</span>
            </p>
            <p className="text-2xl tracking-wider" aria-label="Round results">
              {me.squares
                .split('')
                .map((s) => SQUARE_EMOJI[s] ?? '')
                .join('')}
            </p>
          </div>
          <p className="text-sm text-gray-300">Send the link to a friend so they can play the same rounds.</p>
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => void copyLink()}
              className="flex items-center justify-center gap-2 rounded-full px-6 py-3 font-extrabold text-black transition hover:brightness-110"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy challenge link'}
            </button>
            <Link
              href="/"
              className="rounded-full bg-white/[0.08] px-6 py-3 font-bold text-white transition hover:bg-white/[0.14]"
            >
              Back home
            </Link>
          </div>
        </Card>
      );
    } else if (challenge.expired) {
      content = (
        <Card>
          <h1 className="text-2xl font-extrabold">This challenge has expired</h1>
          <p className="text-sm text-gray-300">Challenges stay open for a week. Ask your friend to send a new one.</p>
          <Link
            href="/"
            className="inline-block rounded-full bg-white/[0.08] px-6 py-3 font-bold text-white transition hover:bg-white/[0.14]"
          >
            Back home
          </Link>
        </Card>
      );
    } else if (!me) {
      const creator = challenge.creator;
      content = (
        <Card>
          {creator ? (
            <span
              className="mx-auto flex h-20 w-20 items-center justify-center rounded-full text-4xl shadow-lg"
              style={{ backgroundColor: creator.avatarColor }}
              aria-hidden
            >
              {creator.avatarEmoji}
            </span>
          ) : (
            <Swords className="mx-auto h-10 w-10" style={{ color: 'var(--accent)' }} aria-hidden />
          )}
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold">
              {challenge.isCreator
                ? 'Your challenge is ready'
                : `${creator?.displayName ?? 'A friend'} challenged you!`}
            </h1>
            <p className="text-sm text-gray-300">
              {challenge.isCreator
                ? 'Play your rounds first, then send the link to a friend.'
                : `The same ${total} lyric rounds for both of you. Highest score wins.`}
            </p>
            <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-400">
              <span>{challenge.sourceName}</span>
              <span>·</span>
              <span>{total} rounds</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" aria-hidden /> {challenge.playerCount}{' '}
                {challenge.playerCount === 1 ? 'player' : 'players'}
              </span>
            </p>
          </div>
          {actionError && (
            <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
              {actionError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void join()}
            disabled={joining}
            className="inline-flex items-center justify-center gap-2 rounded-full px-8 py-3.5 font-extrabold text-black transition hover:brightness-110 disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {joining && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {challenge.isCreator ? 'Play my rounds' : 'Accept challenge'}
          </button>
        </Card>
      );
    } else if (round) {
      // Playing. While a result is on screen, show its running total.
      const squares = outcome ? outcome.squares : me.squares;
      const score = outcome ? outcome.totalPoints : me.totalPoints;

      content = (
        <div className="w-full max-w-xl space-y-4">
          <div className="flex items-end justify-between">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-gray-300">
                Round {round.index + 1} of {total}
              </p>
              <Progress squares={squares} total={total} activeIndex={outcome ? -1 : round.index} />
            </div>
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

          <ChallengeRound
            key={round.index}
            round={round}
            hint={data.hint}
            outcome={outcome}
            submitting={submitting}
            error={actionError}
            onChoose={(index) => submit({ choice: index })}
            onSubmitText={(text) => submit({ text })}
            onSkip={() => submit({ skipped: true })}
            onHint={requestHint}
            onNext={next}
          />
        </div>
      );
    } else {
      content = null;
    }
  }

  return (
    <main
      className="relative flex min-h-screen flex-col items-center overflow-hidden bg-[#121212] px-4 py-6 font-game text-white sm:p-6"
      style={themeStyle(theme)}
    >
      <ThemeBackdrop />

      <div className="relative z-10 flex w-full flex-col items-center">
        <div className="mb-6 w-full max-w-xl">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full py-1 pr-3 text-sm font-semibold text-gray-300 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Home
          </Link>
        </div>
        {content}
      </div>
    </main>
  );
}