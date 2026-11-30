// Looks up a 30-second audio preview for a song via the iTunes Search API
// (free, no key). Returns null when nothing trustworthy is found, so callers
// can simply hide the player.

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\(.*?\)|\[.*?\]/g, '') // "(Remastered)", "[Live]"
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Search results are full of karaoke / tribute / "made famous by" versions.
const BAD = /karaoke|tribute|cover|instrumental|made famous|originally performed|backing track/i;

export async function fetchPreviewUrl(title: string, artist: string): Promise<string | null> {
  const wantTitle = norm(title);
  const wantArtist = norm(artist);
  if (!wantTitle) return null;

  const url =
    `https://itunes.apple.com/search?term=${encodeURIComponent(`${title} ${artist}`)}` +
    `&media=music&entity=song&limit=10`;

  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const results: any[] = Array.isArray(data?.results) ? data.results : [];

    const matches = results.filter((r) => {
      if (typeof r?.previewUrl !== 'string' || !r.previewUrl) return false;
      if (BAD.test(`${r.trackName ?? ''} ${r.artistName ?? ''} ${r.collectionName ?? ''}`)) return false;
      const t = norm(String(r.trackName ?? ''));
      const a = norm(String(r.artistName ?? ''));
      return (t === wantTitle || t.startsWith(wantTitle)) && a.includes(wantArtist);
    });

    // Prefer an exact title match over "Title - Live" style variants.
    const best = matches.find((r) => norm(String(r.trackName)) === wantTitle) ?? matches[0];
    return best ? best.previewUrl : null;
  } catch (err) {
    console.warn(`[preview] lookup failed for "${title}":`, (err as Error)?.message);
    return null;
  }
}