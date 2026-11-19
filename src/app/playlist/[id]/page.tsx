'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Play, Download, ExternalLink, Music, Search } from 'lucide-react';
import ThemeBackdrop from '@/components/ThemeBackdrop';
import { useAlbumTheme, themeStyle } from '@/lib/albumTheme';
import { tracksToCsv, safeFileName, downloadTextFile } from '@/lib/exportCsv';

interface TrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  lyricLines: number;
  hasLyrics: boolean;
}

interface PlaylistDetail {
  id: string;
  name: string;
  coverImage: string;
  trackCount: number;
  tracks: TrackItem[];
}

export default function PlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // The page takes its colours from the playlist cover.
  const theme = useAlbumTheme(playlist?.coverImage);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !data || !Array.isArray(data.tracks)) {
          setError(data?.error || `Could not load this playlist (HTTP ${res.status}).`);
          return;
        }
        setPlaylist(data);
      } catch {
        if (!cancelled) setError('Network error while loading this playlist.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const visible = useMemo(() => {
    if (!playlist) return [];
    const q = query.trim().toLowerCase();
    if (!q) return playlist.tracks;
    return playlist.tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  }, [playlist, query]);

  const exportCsv = () => {
    if (!playlist) return;
    downloadTextFile(`${safeFileName(playlist.name)}.csv`, tracksToCsv(playlist.tracks));
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#121212] text-white" style={themeStyle(theme)}>
      <ThemeBackdrop height={520} />

      <div className="relative z-10 max-w-5xl mx-auto p-6 md:p-12 space-y-8">
        <Link href="/" className="inline-flex items-center gap-2 text-gray-300 hover:text-white text-sm">
          <ArrowLeft className="w-4 h-4" /> All playlists
        </Link>

        {error ? (
          <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl p-4">{error}</p>
        ) : !playlist ? (
          <p className="text-gray-400 animate-pulse">Loading tracks...</p>
        ) : (
          <>
            <header className="flex flex-col sm:flex-row sm:items-end gap-6">
              <div className="w-44 h-44 sm:w-52 sm:h-52 shrink-0 rounded-xl overflow-hidden bg-[#282828] shadow-2xl flex items-center justify-center">
                {playlist.coverImage ? (
                  <img src={playlist.coverImage} alt={playlist.name} className="w-full h-full object-cover" />
                ) : (
                  <Music className="w-14 h-14 text-gray-600" />
                )}
              </div>
              <div className="min-w-0 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-200">Playlist</p>
                <h1 className="text-4xl sm:text-5xl font-black tracking-tight break-words">{playlist.name}</h1>
                <p className="text-sm text-gray-300">
                  {playlist.trackCount} playable · {playlist.tracks.length} tracks imported
                </p>
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/game/${playlist.id}`}
                className="flex items-center gap-2 px-6 py-3 text-black font-bold rounded-full hover:brightness-110 transition"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Play className="w-4 h-4 fill-current" /> Play Game
              </Link>
              <button
                onClick={exportCsv}
                className="flex items-center gap-2 px-5 py-3 border border-white/25 hover:border-white text-white text-sm font-semibold rounded-full transition"
                title="Download the track list as a spreadsheet (CSV)"
              >
                <Download className="w-4 h-4" /> Export track list
              </button>

              <div className="relative ml-auto w-full sm:w-64">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tracks"
                  className="w-full pl-9 pr-3 py-2.5 bg-[#181818]/90 border border-white/10 rounded-full text-sm text-white placeholder-gray-500 focus:outline-none focus:border-white/40"
                />
              </div>
            </div>

            <ul className="space-y-1">
              {visible.map((t) => (
                <li
                  key={t.id}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-white/5 transition ${t.hasLyrics ? '' : 'opacity-60'}`}
                >
                  <span className="w-6 text-right text-xs text-gray-500 tabular-nums">
                    {playlist.tracks.indexOf(t) + 1}
                  </span>
                  {t.albumArt ? (
                    <img src={t.albumArt} alt="" loading="lazy" className="w-10 h-10 rounded object-cover" />
                  ) : (
                    <div className="w-10 h-10 rounded bg-[#282828]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate">{t.title}</p>
                    <p className="text-xs text-gray-400 truncate">{t.artist}</p>
                  </div>
                  <p className="hidden md:block w-1/4 truncate text-xs text-gray-500">{t.album}</p>
                  <span
                    className={`hidden sm:inline text-[11px] font-semibold rounded-full px-2.5 py-0.5 ${
                      t.hasLyrics ? 'text-[#1DB954] bg-[#1DB954]/10' : 'text-gray-500 bg-white/5'
                    }`}
                    title={t.hasLyrics ? `${t.lyricLines} lyric lines` : "No lyrics found, so this track won't appear in the game"}
                  >
                    {t.hasLyrics ? 'Lyrics' : 'No lyrics'}
                  </span>
                  <a
                    href={`https://open.spotify.com/track/${t.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 text-gray-400 hover:text-white transition"
                    title="Open in Spotify"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </li>
              ))}
              {visible.length === 0 && <li className="text-center text-sm text-gray-500 py-10">No tracks match “{query}”.</li>}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
