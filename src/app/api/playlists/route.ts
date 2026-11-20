
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getPlaylistSummaries,
  savePlaylist,
  deletePlaylist,
  type Track,
} from '@/lib/supabaseDb';
import { getPlaylistData } from '@/lib/spotify';
import { fetchLyrics } from '@/lib/lyrics';

const MIN_PLAYABLE_TRACKS = 4;
const LYRICS_FETCH_CONCURRENCY = 5;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const current = next++;
      results[current] = await task(items[current]);
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(limit, items.length) },
      worker
    )
  );

  return results;
}

async function getAuthenticatedUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) return null;

  return user;
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        { error: 'Please log in to view your playlists.' },
        { status: 401 }
      );
    }

    const playlists = await getPlaylistSummaries();

    return NextResponse.json(playlists);
  } catch (err) {
    console.error('Failed to load playlists:', err);

    return NextResponse.json(
      { error: 'Failed to load playlists.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        { error: 'Please log in to import playlists.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    const url = body?.url;

    if (!url || typeof url !== 'string') {
      return NextResponse.json(
        { error: 'Please paste a Spotify playlist or album URL.' },
        { status: 400 }
      );
    }

    const playlistData = await getPlaylistData(url);

    // Fetch lyrics temporarily to check which tracks are playable.
    // The lyric text itself is not saved in Supabase.
    const tracksWithLyrics: Track[] = await mapWithConcurrency(
      playlistData.tracks,
      LYRICS_FETCH_CONCURRENCY,
      async (track) => {
        const lyrics = await fetchLyrics(track.title, track.artist);

        return {
          ...track,
          hasLyrics: !!lyrics && lyrics.length >= 4,
        };
      }
    );

    const playableCount = tracksWithLyrics.filter(
      (track) => track.hasLyrics
    ).length;

    if (playableCount < MIN_PLAYABLE_TRACKS) {
      return NextResponse.json(
        {
          error: `Only found usable lyrics for ${playableCount} of ${tracksWithLyrics.length} tracks. Need at least ${MIN_PLAYABLE_TRACKS} to play. Try a different playlist.`,
        },
        { status: 400 }
      );
    }

    const saved = await savePlaylist(user.id, {
      id: '',
      spotifyId: playlistData.id,
      name: playlistData.name,
      coverImage: playlistData.coverImage,
      trackCount: playableCount,
      tracks: tracksWithLyrics,
    });

    return NextResponse.json({ playlist: saved });
  } catch (err: any) {
    console.error(
      'Failed to import playlist:',
      err?.message,
      err?.cause ?? ''
    );

    return NextResponse.json(
      { error: err?.message || 'Failed to import playlist.' },
      { status: err?.httpStatus ?? 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        { error: 'Please log in to delete playlists.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    let id = searchParams.get('id');

    if (!id) {
      const body = await req.json().catch(() => null);
      id = body?.id ?? null;
    }

    if (!id || typeof id !== 'string') {
      return NextResponse.json(
        { error: 'Missing playlist id.' },
        { status: 400 }
      );
    }

    const removed = await deletePlaylist(id);

    if (!removed) {
      return NextResponse.json(
        { error: 'Playlist not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, id });
  } catch (err) {
    console.error('Failed to delete playlist:', err);

    return NextResponse.json(
      { error: 'Failed to delete playlist.' },
      { status: 500 }
    );
  }
}
