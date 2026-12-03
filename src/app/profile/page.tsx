'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Loader2 } from 'lucide-react';
import {
  AVATAR_COLORS,
  AVATAR_EMOJIS,
  NAME_MAX,
  normalizeDisplayName,
  validateDisplayName,
  type Profile,
} from '@/lib/profile';

interface StatsSummary {
  answers: number;
  accuracy: number | null;
  bestStreak: number;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🎵');
  const [color, setColor] = useState('#1DB954');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyProfile = (p: Profile) => {
    setProfile(p);
    setName(p.displayName);
    setEmoji(p.avatarEmoji);
    setColor(p.avatarColor);
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/profile', { cache: 'no-store' });
        if (res.status === 401) {
          router.push('/login');
          return;
        }
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.profile) {
          setError(data?.error || 'Could not load your profile.');
          return;
        }
        applyProfile(data.profile);
        setStats(data.stats ?? null);
      } catch {
        setError('Network error while loading your profile.');
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const cleanName = normalizeDisplayName(name);
  const nameProblem = validateDisplayName(cleanName);
  const dirty =
    !!profile &&
    (cleanName !== profile.displayName || emoji !== profile.avatarEmoji || color !== profile.avatarColor);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || nameProblem || saving) return;

    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: cleanName, avatarEmoji: emoji, avatarColor: color }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.profile) {
        setError(data?.error || 'Could not save your profile.');
        return;
      }
      applyProfile(data.profile);
      setSaved(true);
    } catch {
      setError('Network error while saving.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto min-h-screen max-w-xl space-y-8 bg-[#121212] p-6 text-white md:p-12">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm font-semibold text-gray-300 transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Home
      </Link>

      <h1 className="text-3xl font-black tracking-tight">Your profile</h1>

      {loading ? (
        <div className="space-y-4 animate-pulse" aria-busy="true">
          <div className="h-24 w-24 rounded-full bg-[#282828]" />
          <div className="h-12 rounded-xl bg-[#181818]" />
          <div className="h-32 rounded-xl bg-[#181818]" />
        </div>
      ) : !profile ? (
        <p className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
          {error ?? 'Could not load your profile.'}
        </p>
      ) : (
        <>
          <form onSubmit={save} className="space-y-6">
            <div className="flex items-center gap-5">
              <div
                className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full text-5xl shadow-lg"
                style={{ backgroundColor: color }}
                aria-hidden
              >
                {emoji}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <label htmlFor="display-name" className="text-sm font-bold text-gray-300">
                  Display name
                </label>
                <input
                  id="display-name"
                  type="text"
                  value={name}
                  maxLength={NAME_MAX + 5}
                  onChange={(e) => {
                    setName(e.target.value);
                    setSaved(false);
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-white/10 bg-[#181818] px-4 py-3 text-white transition focus:border-[#1DB954] focus:outline-none"
                />
                {nameProblem && cleanName !== profile.displayName && (
                  <p className="text-xs text-red-400">{nameProblem}</p>
                )}
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-bold text-gray-300">Avatar</legend>
              <div className="flex flex-wrap gap-2">
                {AVATAR_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setEmoji(em);
                      setSaved(false);
                    }}
                    aria-pressed={emoji === em}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-2xl transition ${
                      emoji === em ? 'bg-white/20 ring-2 ring-[#1DB954]' : 'bg-white/[0.07] hover:bg-white/[0.14]'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-bold text-gray-300">Color</legend>
              <div className="flex flex-wrap gap-3">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setColor(c);
                      setSaved(false);
                    }}
                    aria-pressed={color === c}
                    aria-label={`Color ${c}`}
                    className={`h-9 w-9 rounded-full transition ${
                      color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121212]' : 'hover:scale-110'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </fieldset>

            {error && (
              <p className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={!dirty || !!nameProblem || saving}
                className="flex items-center gap-2 rounded-xl bg-[#1DB954] px-6 py-3 font-bold text-black transition hover:bg-[#1ed760] disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Save changes
              </button>
              {saved && !dirty && (
                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#1DB954]">
                  <Check className="h-4 w-4" aria-hidden /> Saved
                </span>
              )}
            </div>
          </form>

          <section className="space-y-3">
            <h2 className="text-xl font-bold">Your numbers</h2>
            {stats ? (
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Answers', value: stats.answers },
                  { label: 'Accuracy', value: stats.accuracy === null ? '–' : `${stats.accuracy}%` },
                  { label: 'Best streak', value: stats.bestStreak },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl border border-white/5 bg-[#181818] p-4 text-center">
                    <p className="text-2xl font-extrabold tabular-nums text-[#1DB954]">{s.value}</p>
                    <p className="mt-1 text-xs text-gray-400">{s.label}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500">Stats aren&apos;t available right now.</p>
            )}
            <p className="text-xs text-gray-500">
              Member since {new Date(profile.createdAt).toLocaleDateString()}. Challenge wins and losses will show up
              here too.
            </p>
          </section>
        </>
      )}
    </main>
  );
}