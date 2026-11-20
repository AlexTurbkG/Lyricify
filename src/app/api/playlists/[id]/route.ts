
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPlaylist } from '@/lib/supabaseDb';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json(
        { error: 'Please log in to view this playlist.' },
        { status: 401 }
      );
    }

    const { id } = await params;
    const playlist = await getPlaylist(id);

    if (!playlist) {
      return NextResponse.json(
        { error: 'Playlist not found.' },
        { status: 404 }
      );
    }

    const tracks = playlist.tracks.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album ?? '',
      albumArt: t.albumArt ?? '',
      lyricLines: t.hasLyrics ? 4 : 0,
      hasLyrics: !!t.hasLyrics,
    }));

    return NextResponse.json({
      id: playlist.id,
      name: playlist.name,
      coverImage: playlist.coverImage ?? '',
      trackCount: playlist.trackCount ?? 0,
      tracks,
    });
  } catch (err) {
    console.error('Failed to load playlist:', err);

    return NextResponse.json(
      { error: 'Failed to load playlist.' },
      { status: 500 }
    );
  }
}
