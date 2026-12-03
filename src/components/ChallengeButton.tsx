'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Check, Copy, Loader2, Share2, Swords, X } from 'lucide-react';

interface Props {
  source: 'pool' | 'playlist';
  playlistId?: string;
  variant?: 'card' | 'compact';
}

interface Created {
  code: string;
  sourceName: string;
  roundCount: number;
  expiresAt: string;
}

type Phase =
  | { kind: 'closed' }
  | { kind: 'creating' }
  | { kind: 'ready'; challenge: Created }
  | { kind: 'error'; message: string };

export default function ChallengeButton({ source, playlistId, variant = 'compact' }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'closed' });
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const create = async () => {
    setCopied(false);
    setPhase({ kind: 'creating' });
    try {
      const res = await fetch('/api/challenges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, playlistId }),
        signal: AbortSignal.timeout(45_000),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.challenge?.code) {
        setPhase({ kind: 'error', message: data?.error || `Could not create the challenge (HTTP ${res.status}).` });
        return;
      }
      setPhase({ kind: 'ready', challenge: data.challenge });
    } catch {
      setPhase({ kind: 'error', message: 'Network error. Please try again.' });
    }
  };

  // Escape closes the dialog, except while the challenge is being built.
  useEffect(() => {
    if (phase.kind === 'closed' || phase.kind === 'creating') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPhase({ kind: 'closed' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase.kind]);

  const busy = phase.kind === 'creating';
  const close = () => {
    if (!busy) setPhase({ kind: 'closed' });
  };

  const linkFor = (code: string) => `${window.location.origin}/c/${code}`;

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      inputRef.current?.select(); // clipboard blocked: let them copy by hand
    }
  };

  const share = async (link: string) => {
    try {
      await navigator.share({
        title: 'Lyricify challenge',
        text: 'I challenge you on Lyricify. Same lyric rounds, let us compare scores.',
        url: link,
      });
    } catch {
      // The person closed the share sheet; nothing to do.
    }
  };

  const trigger =
    variant === 'card' ? (
      <button
        type="button"
        onClick={create}
        className="mx-auto flex w-full max-w-xl items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-left transition hover:bg-white/[0.08]"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
          <Swords className="h-6 w-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold text-white">Challenge a friend</span>
          <span className="block text-xs text-gray-300">
            Share a link. You both play the same 5 rounds and compare scores.
          </span>
        </span>
      </button>
    ) : (
      <button
        type="button"
        onClick={create}
        className="col-span-2 flex items-center justify-center gap-2 rounded-lg bg-[#282828] py-2 text-xs font-semibold transition hover:bg-[#333333]"
      >
        <Swords className="h-3.5 w-3.5" aria-hidden /> Challenge a friend
      </button>
    );

  return (
    <>
      {trigger}

      {phase.kind !== 'closed' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={close}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Challenge a friend"
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md space-y-5 rounded-2xl border border-white/10 bg-[#181818] p-6 text-white shadow-2xl"
            >
              {!busy && (
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="absolute right-4 top-4 rounded-full p-1 text-gray-400 transition hover:text-white"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              )}

              <h2 className="flex items-center gap-2 text-xl font-extrabold">
                <Swords className="h-5 w-5 text-[#1DB954]" aria-hidden /> Challenge a friend
              </h2>

              {phase.kind === 'creating' && (
                <div className="flex items-center gap-3 text-sm text-gray-300" aria-live="polite">
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#1DB954]" aria-hidden />
                  Building the rounds from real lyrics. This can take 10 to 20 seconds.
                </div>
              )}

              {phase.kind === 'error' && (
                <>
                  <p className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
                    {phase.message}
                  </p>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={create}
                      className="flex-1 rounded-xl bg-[#1DB954] py-3 font-bold text-black transition hover:bg-[#1ed760]"
                    >
                      Try again
                    </button>
                    <button
                      type="button"
                      onClick={close}
                      className="rounded-xl bg-white/[0.08] px-5 py-3 font-bold transition hover:bg-white/[0.14]"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}

              {phase.kind === 'ready' && (
                <>
                  <p className="text-sm text-gray-300">
                    Your challenge is ready: {phase.challenge.roundCount} rounds from{' '}
                    <span className="font-bold text-white">{phase.challenge.sourceName}</span>. Send this link to a
                    friend. It works until {new Date(phase.challenge.expiresAt).toLocaleDateString()}.
                  </p>

                  <div className="flex gap-2">
                    <input
                      ref={inputRef}
                      readOnly
                      value={linkFor(phase.challenge.code)}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Challenge link"
                      className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#121212] px-3 py-3 text-sm text-gray-200 focus:border-[#1DB954] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copy(linkFor(phase.challenge.code))}
                      className="flex shrink-0 items-center gap-2 rounded-xl bg-[#1DB954] px-4 py-3 text-sm font-bold text-black transition hover:bg-[#1ed760]"
                    >
                      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="flex gap-3">
                    {typeof navigator.share === 'function' && (
                      <button
                        type="button"
                        onClick={() => share(linkFor(phase.challenge.code))}
                        className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/[0.08] py-3 text-sm font-bold transition hover:bg-white/[0.14]"
                      >
                        <Share2 className="h-4 w-4" aria-hidden /> Share
                      </button>
                    )}
                    <Link
                      href={`/c/${phase.challenge.code}`}
                      className="flex flex-1 items-center justify-center rounded-xl bg-white/[0.08] py-3 text-sm font-bold transition hover:bg-white/[0.14]"
                    >
                      Play it now
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}