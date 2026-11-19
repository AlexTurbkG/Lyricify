import { describeNetworkError } from './netError';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const MARKET = 'US';
const ENRICH_CONCURRENCY = 5;

// The import route already reads `err.httpStatus`, so user mistakes (bad link,
// private playlist) come back as 4xx instead of a generic 500.
export class SpotifyImportError extends Error {
  httpStatus: number;
  constructor(message: string, httpStatus = 400) {
    super(message);
    this.name = 'SpotifyImportError';
    this.httpStatus = httpStatus;
  }
}

export function extractSpotifyInfo(input: string): { id: string; type: 'playlist' | 'album' } | null {
  const cleanInput = input.replace(/[\[\]'"]/g, '').trim();

  // Handles open.spotify.com/playlist/ID, /intl-xx/playlist/ID, spotify:playlist:ID
  // and the old spotify:user:NAME:playlist:ID form.
  const playlistMatch = cleanInput.match(/(?:playlist\/|:playlist:)([a-zA-Z0-9]+)/);
  if (playlistMatch) return { id: playlistMatch[1], type: 'playlist' };

  const albumMatch = cleanInput.match(/(?:album\/|:album:)([a-zA-Z0-9]+)/);
  if (albumMatch) return { id: albumMatch[1], type: 'album' };

  if (/^[a-zA-Z0-9]{22}$/.test(cleanInput)) return { id: cleanInput, type: 'playlist' };

  return null;
}

// --- Access token caching ---------------------------------------------------
// Client-credentials tokens are valid for ~1 hour, so cache the token in
// memory and only re-authenticate once it's about to expire.
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
    throw new Error('Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET in .env.local file.');
  }

  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
    cache: 'no-store',
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Spotify Access Token Error:', errorText);
    throw new Error('Failed to authenticate with Spotify API. Check your .env.local credentials.');
  }

  const data = await response.json();
  // Refresh a bit early (60s buffer) so we never hand out a token that's
  // about to expire mid-request.
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  return cachedToken.value;
}

async function spotifyFetch(url: string, token: string, retries = 1): Promise<Response> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (res.status === 429 && retries > 0) {
    const retryAfter = Number(res.headers.get('Retry-After') || '1');
    await new Promise((r) => setTimeout(r, Math.min(retryAfter, 10) * 1000));
    return spotifyFetch(url, token, retries - 1);
  }

  return res;
}

interface RawTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  previewUrl: string | null;
}

interface ImportedList {
  name: string;
  coverImage: string;
  tracks: RawTrack[];
}

const notNull = <T,>(v: T | null): v is T => v !== null;

function mapTrackItem(
  item: any,
  type: 'playlist' | 'album',
  fallbackName: string,
  fallbackArt: string
): RawTrack | null {
  // Album items contain tracks directly. Playlist items wrap the track: it was
  // `item.track` and, since Spotify's February 2026 API change, `item.item`.
  const t = type === 'album' ? item : item?.track || item?.item;
  if (!t || !t.id || !t.name || item?.is_local) return null;
  if (t.type && t.type !== 'track') return null; // podcast episodes

  return {
    id: t.id,
    title: t.name,
    artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist',
    album: t.album?.name || fallbackName,
    albumArt: t.album?.images?.[0]?.url || fallbackArt,
    previewUrl: t.preview_url || null,
  };
}

// Walks every page of a Spotify paging object ({ items, next }).
async function collectItems(container: any, token: string): Promise<any[]> {
  let items: any[] = Array.isArray(container?.items) ? container.items : [];
  let next: string | null = container?.next || null;

  while (next) {
    const res = await spotifyFetch(next, token);
    if (!res.ok) break;
    const page = await res.json();
    items = items.concat(page.items || []);
    next = page.next || null;
  }
  return items;
}

// --- Albums -----------------------------------------------------------------

async function fetchAlbum(id: string, token: string): Promise<ImportedList> {
  const res = await spotifyFetch(`https://api.spotify.com/v1/albums/${id}?market=${MARKET}`, token);

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    console.error(`Spotify API Error (${res.status}):`, errJson);
    if (res.status === 404) throw new SpotifyImportError('Album not found. Check the link and try again.', 404);
    throw new Error(errJson.error?.message || 'Failed to fetch album details from Spotify.');
  }

  const data = await res.json();
  const name = data.name || 'Untitled';
  const coverImage = data.images?.[0]?.url || '';
  const container = data.tracks ?? (!Array.isArray(data.items) ? data.items : undefined);
  const raw = await collectItems(container, token);

  return {
    name,
    coverImage,
    tracks: raw.map((item) => mapTrackItem(item, 'album', name, coverImage)).filter(notNull),
  };
}

// --- Playlists --------------------------------------------------------------
//
// Why two strategies: Spotify's Web API now only returns a playlist's tracks
// for apps in Development Mode when the playlist belongs to (or is shared
// with) the account that owns the app. For anybody else's public playlist you
// get the name and cover but no tracks. Albums are unaffected, which is why
// they kept working.
//
// 1. Ask the official API first. This works for your own playlists, and for
//    every playlist if the app ever gets extended quota.
// 2. If that returns no tracks, read the public embed page that Spotify
//    serves for any public playlist (the same data the "share > embed" player
//    uses). It needs no login, but it is not a documented API, so it can
//    change without notice, and it usually lists at most 100 tracks.

async function fetchEmbedPlaylist(id: string): Promise<ImportedList | null> {
  let html: string;
  try {
    const res = await fetch(`https://open.spotify.com/embed/playlist/${id}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Lyricify/1.0)',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(`[spotify] embed page returned HTTP ${res.status} for playlist ${id}`);
      return null;
    }
    html = await res.text();
  } catch (err) {
    console.warn(`[spotify] embed page request failed: ${describeNetworkError(err)}`);
    return null;
  }

  const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) {
    console.warn('[spotify] embed page has no __NEXT_DATA__ block (Spotify may have changed the page)');
    return null;
  }

  let json: any;
  try {
    json = JSON.parse(match[1]);
  } catch {
    return null;
  }

  const entity = json?.props?.pageProps?.state?.data?.entity;

  // Look in the usual place first, then search the whole payload for an array
  // of track objects so a small layout change doesn't break the import.
  const list: any[] | null = Array.isArray(entity?.trackList) ? entity.trackList : findTrackArray(json);
  if (!list) return null;

  const clean = (s: unknown) => String(s ?? '').replace(/\u00a0/g, ' ').trim();

  const tracks: RawTrack[] = list
    .filter((t) => typeof t?.uri === 'string' && t.uri.startsWith('spotify:track:'))
    .map((t) => ({
      id: String(t.uri).split(':')[2],
      title: clean(t.title ?? t.name),
      artist:
        clean(t.subtitle) ||
        (Array.isArray(t.artists) ? t.artists.map((a: any) => a.name).join(', ') : '') ||
        'Unknown Artist',
      album: '',
      albumArt: '',
      previewUrl: t.audioPreview?.url || null,
    }))
    .filter((t) => t.id && t.title);

  return {
    name: clean(entity?.name ?? entity?.title),
    coverImage: entity?.coverArt?.sources?.[0]?.url || entity?.images?.[0]?.url || '',
    tracks,
  };
}

function findTrackArray(node: unknown, depth = 0): any[] | null {
  if (!node || typeof node !== 'object' || depth > 8) return null;

  if (Array.isArray(node)) {
    if (node.some((x) => typeof (x as any)?.uri === 'string' && (x as any).uri.startsWith('spotify:track:'))) {
      return node;
    }
    for (const child of node) {
      const found = findTrackArray(child, depth + 1);
      if (found) return found;
    }
    return null;
  }

  for (const child of Object.values(node as Record<string, unknown>)) {
    const found = findTrackArray(child, depth + 1);
    if (found) return found;
  }
  return null;
}

// The embed data only has titles and artists. Single-track lookups are still
// allowed, so fill in each song's own cover art and album name. Best effort:
// on the first auth/rate-limit failure we stop and the playlist cover is used.
async function enrichTracks(tracks: RawTrack[], token: string, fallbackArt: string): Promise<void> {
  for (const t of tracks) t.albumArt = fallbackArt;

  let stop = false;
  let next = 0;

  async function worker() {
    while (!stop && next < tracks.length) {
      const t = tracks[next++];
      try {
        const res = await spotifyFetch(`https://api.spotify.com/v1/tracks/${t.id}?market=${MARKET}`, token);
        if (!res.ok) {
          if ([401, 403, 429].includes(res.status)) stop = true;
          continue;
        }
        const d = await res.json();
        t.album = d.album?.name || t.album;
        t.albumArt = d.album?.images?.[0]?.url || t.albumArt;
        t.previewUrl = d.preview_url || t.previewUrl;
        if (Array.isArray(d.artists) && d.artists.length > 0) {
          t.artist = d.artists.map((a: any) => a.name).join(', ');
        }
      } catch {
        stop = true;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(ENRICH_CONCURRENCY, tracks.length) }, worker));
}

async function fetchPlaylist(id: string, token: string): Promise<ImportedList> {
  let name = '';
  let coverImage = '';
  let tracks: RawTrack[] = [];

  // Strategy 1: the official API.
  const res = await spotifyFetch(`https://api.spotify.com/v1/playlists/${id}?market=${MARKET}`, token);
  if (res.ok) {
    const data = await res.json();
    name = data.name || '';
    coverImage = data.images?.[0]?.url || '';

    // New shape: `items` is the paging object. Old shape: `tracks`.
    const container = data.items && !Array.isArray(data.items) ? data.items : data.tracks;
    const raw = await collectItems(container, token);
    tracks = raw.map((item) => mapTrackItem(item, 'playlist', name, coverImage)).filter(notNull);
  } else {
    const errJson = await res.json().catch(() => ({}));
    console.warn(`[spotify] playlist API returned ${res.status}:`, errJson?.error?.message ?? '');
  }

  if (tracks.length > 0) {
    return { name: name || 'Untitled', coverImage, tracks };
  }

  // Strategy 2: the public embed page.
  console.info(`[spotify] no tracks from the API for playlist ${id}, trying the public embed page`);
  const embed = await fetchEmbedPlaylist(id);

  if (!embed || embed.tracks.length === 0) {
    throw new SpotifyImportError(
      "Couldn't read this playlist. Make sure it is set to Public in Spotify. " +
        "Playlists made by Spotify itself (Daily Mix, Discover Weekly) can't be imported.",
      404
    );
  }

  const finalName = name || embed.name || 'Untitled';
  const finalCover = coverImage || embed.coverImage;
  await enrichTracks(embed.tracks, token, finalCover);
  for (const t of embed.tracks) t.album ||= finalName;

  return { name: finalName, coverImage: finalCover, tracks: embed.tracks };
}

// --- Entry point ------------------------------------------------------------

export async function getPlaylistData(inputUrl: string) {
  const info = extractSpotifyInfo(inputUrl);
  if (!info) {
    throw new SpotifyImportError('That doesn\'t look like a Spotify link. Paste a public playlist or album link.');
  }

  const token = await getAccessToken();
  const { name, coverImage, tracks } =
    info.type === 'album' ? await fetchAlbum(info.id, token) : await fetchPlaylist(info.id, token);

  if (tracks.length === 0) {
    throw new SpotifyImportError('No playable tracks found. Make sure the playlist or album is public and not empty.');
  }

  return {
    id: info.id,
    name,
    coverImage,
    trackCount: tracks.length,
    tracks,
  };
}