import { NextResponse } from 'next/server';
import { getPlaylist } from '@/lib/jsonDb';

// One playlist with its tracks, for the playlist page. Lyrics themselves are
// deliberately NOT sent - the page only needs to know whether a track has any.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const playlist = await getPlaylist(id);

  if (!playlist) {
    return NextResponse.json({ error: 'Playlist not found.' }, { status: 404 });
  }

  const tracks = (playlist.tracks ?? []).map((t) => {
    const lyricLines = t.lyrics?.length ?? 0;
    return {
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album ?? '',
      albumArt: t.albumArt ?? '',
      lyricLines,
      hasLyrics: lyricLines >= 4, // same threshold the game uses
    };
  });

  return NextResponse.json({
    id: playlist.id,
    name: playlist.name,
    coverImage: playlist.coverImage ?? '',
    trackCount: playlist.trackCount ?? tracks.filter((t) => t.hasLyrics).length,
    tracks,
  });
}
