import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPlaylist } from '@/lib/supabaseDb';
import { DAILY_POOL } from '@/lib/dailyPool';
import { buildChallengeRounds, ChallengeBuildError } from '@/lib/challengeRounds';
import { countRecentChallenges, createChallenge } from '@/lib/challengeDb';
import { generateSeed, type ChallengeTrack } from '@/lib/challenge';

// Looking up lyrics for the rounds can take a few seconds (same as /api/daily).
export const maxDuration = 30;

const MAX_PER_DAY = 20;
const MIN_PLAYABLE_TRACKS = 4;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in to create a challenge.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const source = body?.source;
    if (source !== 'pool' && source !== 'playlist') {
      return NextResponse.json({ error: 'Invalid challenge source.' }, { status: 400 });
    }

    // Building a challenge costs a burst of lyric lookups, so cap it per user.
    const since = new Date(Date.now() - 86_400_000).toISOString();
    if ((await countRecentChallenges(user.id, since)) >= MAX_PER_DAY) {
      return NextResponse.json(
        { error: `You can create up to ${MAX_PER_DAY} challenges per day. Try again tomorrow.` },
        { status: 429 }
      );
    }

    let tracks: ChallengeTrack[];
    let sourceName: string;

    if (source === 'pool') {
      tracks = DAILY_POOL.map(({ id, title, artist }) => ({ id, title, artist }));
      sourceName = 'Mixed hits';
    } else {
      const playlistId = typeof body?.playlistId === 'string' ? body.playlistId : '';
      if (!playlistId) {
        return NextResponse.json({ error: 'Playlist ID is required.' }, { status: 400 });
      }

      // Row-level security means this only finds the user's own playlists.
      const playlist = await getPlaylist(playlistId);
      if (!playlist) {
        return NextResponse.json({ error: 'Playlist not found.' }, { status: 404 });
      }

      tracks = playlist.tracks
        .filter((t) => t.hasLyrics)
        .map((t) => ({ id: t.id, title: t.title, artist: t.artist, albumArt: t.albumArt ?? null }));

      if (tracks.length < MIN_PLAYABLE_TRACKS) {
        return NextResponse.json(
          { error: `This playlist needs at least ${MIN_PLAYABLE_TRACKS} tracks with lyrics to make a challenge.` },
          { status: 400 }
        );
      }
      sourceName = playlist.name;
    }

    const seed = generateSeed();
    const rounds = await buildChallengeRounds(seed, tracks);
    const challenge = await createChallenge({ creatorId: user.id, source, sourceName, seed, rounds });

    // Only public metadata goes back. The rounds (with answers) stay on the server.
    return NextResponse.json(
      {
        challenge: {
          code: challenge.code,
          sourceName: challenge.sourceName,
          roundCount: challenge.roundCount,
          expiresAt: challenge.expiresAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof ChallengeBuildError) {
      return NextResponse.json({ error: err.message }, { status: err.httpStatus });
    }
    console.error('Failed to create challenge:', err);
    return NextResponse.json({ error: 'Failed to create the challenge.' }, { status: 500 });
  }
}