'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Flame, Play, Target, Trash2 } from 'lucide-react';
import type { Bucket, StatsPayload } from '@/lib/stats';

const pct = (b: Bucket) => (b.accuracy === null ? '—' : `${b.accuracy}%`);

function Bar({ value }: { value: number | null }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
      <div className="h-full rounded-full bg-[#1DB954]" style={{ width: `${value ?? 0}%` }} />
    </div>
  );
}

function Tile({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-[#181818] p-4 text-center">
      <p className="flex items-center justify-center gap-1.5 text-3xl font-black tabular-nums text-white">
        {icon}
        {value}
      </p>
      <p className="mt-1 text-xs font-semibold text-gray-400">{label}</p>
    </div>
  );
}

export default function StatsPage() {
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Could not load stats (HTTP ${res.status}).`);
        return;
      }
      setError(null);
      setStats(data);
    } catch {
      setError('Network error while loading your stats.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleReset = async () => {
    if (!confirm('Delete all your recorded answers and stats? This cannot be undone.')) return;
    try {
      const res = await fetch('/api/answers', { method: 'DELETE' });
      if (!res.ok) throw new Error();
      await load();
    } catch {
      alert('Failed to reset stats.');
    }
  };

  const hasData = !!stats && (stats.totals.answers > 0 || stats.bySource.practice.total > 0);

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-8 bg-[#121212] p-6 text-white md:p-12">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2 text-sm font-semibold text-gray-300 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Home
        </Link>
        <h1 className="text-2xl font-black tracking-tight">Your stats</h1>
      </div>

      {loading ? (
        <p className="animate-pulse text-center text-sm text-gray-400" aria-busy="true">
          Loading your stats…
        </p>
      ) : error ? (
        <p className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-center text-sm text-red-300">
          {error}
        </p>
      ) : !stats || !hasData ? (
        <div className="rounded-xl border border-dashed border-white/10 py-12 text-center">
          <p className="text-sm text-gray-400">
            No answers recorded yet. Play a round or today&apos;s daily, then come back.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Tile
              label="Accuracy"
              value={stats.totals.accuracy === null ? '—' : `${stats.totals.accuracy}%`}
            />
            <Tile label="Answers" value={String(stats.totals.answers)} />
            <Tile
              label="Best streak"
              value={String(stats.totals.bestStreak)}
              icon={<Flame className="h-6 w-6 text-[#1DB954]" aria-hidden />}
            />
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-bold">By mode</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ['Multiple choice', stats.byMode.choice],
                  ['Finish the lyric', stats.byMode.finish],
                  ['Guess the artist', stats.byMode.artist],
                ] as const
              ).map(([label, b]) => (
                <div key={label} className="space-y-2 rounded-xl border border-white/5 bg-[#181818] p-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">{label}</span>
                    <span className="tabular-nums text-gray-300">
                      {pct(b)} <span className="text-gray-500">· {b.total}</span>
                    </span>
                  </div>
                  <Bar value={b.accuracy} />
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              Daily challenge: {pct(stats.bySource.daily)} over {stats.bySource.daily.total} answers
              {stats.bySource.practice.total > 0 &&
                ` · Practice: ${pct(stats.bySource.practice)} over ${stats.bySource.practice.total} answers`}
              . Practice rounds are not counted in accuracy or streaks.
            </p>
          </section>

          {stats.playlists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Accuracy per playlist</h2>
              <ul className="space-y-3">
                {stats.playlists.map((p) => (
                  <li
                    key={p.playlistId}
                    className="flex items-center gap-4 rounded-xl border border-white/5 bg-[#181818] p-3"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[#282828]">
                      {p.coverImage && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.coverImage} alt="" loading="lazy" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="truncate font-semibold">{p.name}</span>
                        <span className="shrink-0 tabular-nums text-gray-300">
                          {pct(p)} <span className="text-gray-500">· {p.total}</span>
                        </span>
                      </div>
                      <Bar value={p.accuracy} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Target className="h-5 w-5 text-[#1DB954]" aria-hidden /> Weak spots
              </h2>
              {stats.weakCount > 0 ? (
                <Link
                  href="/practice"
                  className="flex items-center gap-2 rounded-full bg-[#1DB954] px-4 py-2 text-sm font-extrabold text-black transition hover:bg-[#1ed760]"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden /> Practice my misses ({stats.weakCount})
                </Link>
              ) : null}
            </div>

            {stats.weakCount === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 py-8 text-center text-sm text-gray-400">
                No weak spots right now. Songs you miss will show up here.
              </p>
            ) : (
              <ol className="space-y-2">
                {stats.weakSpots.map((t, i) => (
                  <li
                    key={t.trackId}
                    className="flex items-center gap-3 rounded-xl border border-white/5 bg-[#181818] p-3 text-sm"
                  >
                    <span className="w-5 shrink-0 text-center font-bold tabular-nums text-gray-500">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-bold text-white">{t.title}</span>
                      <span className="text-gray-400"> — {t.artist}</span>
                    </span>
                    <span className="shrink-0 text-xs text-gray-400">
                      missed {t.attempts - t.correct} of {t.attempts}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {stats.weakCount > stats.weakSpots.length && (
              <p className="text-xs text-gray-500">
                Showing the top {stats.weakSpots.length} of {stats.weakCount}.
              </p>
            )}
          </section>

          <div className="pt-4 text-center">
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs text-gray-400 transition hover:border-red-500/40 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> Reset my stats
            </button>
          </div>
        </>
      )}
    </main>
  );
}