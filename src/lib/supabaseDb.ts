
import { createClient } from '@/lib/supabase/server';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  albumArt?: string;
  previewUrl?: string | null;
  lyrics?: string[];
  hasLyrics?: boolean;
}

export interface Playlist {
  id: string;
  spotifyId: string;
  name: string;
  coverImage?: string;
  trackCount?: number;
  tracks: Track[];
}

export async function getPlaylistSummaries() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('playlists')
    .select('id, name, cover_image, track_count, tracks(count)')
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).map((p: any) => ({
    id: p.id,
    name: p.name,
    coverImage: p.cover_image ?? '',
    trackCount: p.track_count ?? 0,
    totalTracks: p.tracks?.[0]?.count ?? 0,
  }));
}

export async function getPlaylist(id: string): Promise<Playlist | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('playlists')
    .select(`
      id,
      spotify_id,
      name,
      cover_image,
      track_count,
      tracks (
        spotify_track_id,
        title,
        artist,
        album,
        album_art,
        preview_url,
        position,
        lyrics,
        has_lyrics
        )
    `)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const tracks = [...(data.tracks ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((t) => ({
      id: t.spotify_track_id,
      title: t.title,
      artist: t.artist,
      album: t.album ?? '',
      albumArt: t.album_art ?? '',
      previewUrl: t.preview_url,
      lyrics: t.lyrics ?? [],
      hasLyrics: t.has_lyrics ?? false,
    }));

  return {
    id: data.id,
    spotifyId: data.spotify_id,
    name: data.name,
    coverImage: data.cover_image ?? '',
    trackCount: data.track_count ?? 0,
    tracks,
  };
}

export async function savePlaylist(
  ownerId: string,
  playlist: Playlist
): Promise<Playlist> {
  const supabase = await createClient();

  const { data: saved, error: playlistError } = await supabase
    .from('playlists')
    .upsert(
      {
        owner_id: ownerId,
        spotify_id: playlist.spotifyId,
        name: playlist.name,
        cover_image: playlist.coverImage ?? '',
        track_count: playlist.trackCount ?? 0,
      },
      { onConflict: 'owner_id,spotify_id' }
    )
    .select('id')
    .single();

  if (playlistError) throw playlistError;

  // Replace the previous track list if this playlist was imported before.
  const { error: deleteError } = await supabase
    .from('tracks')
    .delete()
    .eq('playlist_id', saved.id);

  if (deleteError) throw deleteError;

  if (playlist.tracks.length > 0) {
    const rows = playlist.tracks.map((t, index) => ({
        playlist_id: saved.id,
        spotify_track_id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album ?? '',
        album_art: t.albumArt ?? '',
        preview_url: t.previewUrl ?? null,
        position: index,
        lyrics: null,
        has_lyrics: t.hasLyrics ?? false,
        }));

    const { error: tracksError } = await supabase
      .from('tracks')
      .insert(rows);

    if (tracksError) throw tracksError;
  }

  return {
    ...playlist,
    id: saved.id,
  };
}

export async function deletePlaylist(id: string): Promise<boolean> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('playlists')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) throw error;

  return !!data;
}
