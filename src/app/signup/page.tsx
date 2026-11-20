
import Link from 'next/link';
import { signUp } from '@/app/auth/actions';
import { Music, ArrowLeft } from 'lucide-react';

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="min-h-screen bg-[#121212] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Lyricify
        </Link>

        <div className="text-center space-y-3">
          <div className="inline-flex p-3 rounded-2xl bg-[#1DB954]/10 text-[#1DB954]">
            <Music className="w-8 h-8" />
          </div>
          <h1 className="text-4xl font-black">
            Lyric<span className="text-[#1DB954]">ify</span>
          </h1>
          <p className="text-gray-400 text-sm">
            Create an account and save your playlists.
          </p>
        </div>

        {params.error && (
            <p className="text-center text-sm text-red-400">
                {params.error === 'invalid_input'
                ? 'Enter a valid email and a password of at least 8 characters.'
                : params.error === 'account_exists'
                    ? 'An account with this email may already exist. Try signing in.'
                    : 'Unable to create your account. Please try again.'}
            </p>
        )}

        <form action={signUp} className="space-y-4">
          <input
            name="email"
            type="email"
            placeholder="Email address"
            required
            className="w-full px-4 py-3.5 bg-[#181818] border border-white/10 rounded-xl focus:outline-none focus:border-[#1DB954]"
          />

          <input
            name="password"
            type="password"
            placeholder="Password (at least 8 characters)"
            minLength={8}
            required
            className="w-full px-4 py-3.5 bg-[#181818] border border-white/10 rounded-xl focus:outline-none focus:border-[#1DB954]"
          />

          <button
            type="submit"
            className="w-full py-3.5 bg-[#1DB954] text-black font-bold rounded-xl hover:bg-[#1ed760] transition"
          >
            Create account
          </button>
        </form>

        <p className="text-center text-sm text-gray-400">
          Already have an account?{' '}
          <Link href="/login" className="text-[#1DB954] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
