import { describeNetworkError } from './netError';

const LRCLIB_BASE_URL = 'https://lrclib.net/api';
const REQUEST_HEADERS = {
  'User-Agent': 'Lyricify/0.1.0 (https://github.com/AlexTurbkG/Lyricify)',
};
const MIN_LYRIC_LINES = 4;
const MIN_TITLE_SCORE = 0.62;
const MIN_ARTIST_SCORE = 0.4;
const MIN_TOTAL_SCORE = 0.58;

type LrcLibRecord = {
  trackName?: string;
  name?: string;
  artistName?: string;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  instrumental?: boolean;
};

/** Keep meaningful title text while removing common Spotify credit suffixes. */
function cleanTrackTitle(title: string): string {
  return title
    .normalize('NFKC')
    .replace(/\s*\((?:feat(?:uring)?|ft)\.?\s+[^)]*\)\s*/gi, ' ')
    .replace(/\s*\[(?:feat(?:uring)?|ft)\.?\s+[^\]]*\]\s*/gi, ' ')
    .replace(/\s+(?:feat(?:uring)?|ft)\.?\s+.+$/i, '')
    .replace(/[\u2010-\u2015]\s*(?:\d{4}\s*)?(?:remaster(?:ed)?|live|acoustic|radio edit|extended mix|mono|stereo).*$/i, '')
    .replace(/[\s\u2010-\u2015]+/g, ' ')
    .trim();
}

/** Remove featuring credits, but retain all credited primary artists. */
function cleanArtistName(artist: string): string {
  return artist
    .normalize('NFKC')
    .replace(/\s*\((?:feat(?:uring)?|ft)\.?\s+[^)]*\)\s*/gi, ' ')
    .replace(/\s+(?:feat(?:uring)?|ft)\.?\s+.+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Unicode-aware normalization: works with Latin, Cyrillic, Greek, CJK, etc. */
function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(left: string, right: string): number {
  if (!left || !right) return 0;
  if (left === right) return 1;

  const leftTokens = new Set(left.split(' '));
  const rightTokens = new Set(right.split(' '));
  let overlap = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) overlap++;
  }

  const dice = (2 * overlap) / (leftTokens.size + rightTokens.size);
  const contains = left.includes(right) || right.includes(left);
  return contains ? Math.max(dice, 0.88) : dice;
}

function bigramSimilarity(left: string, right: string): number {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length < 2 || right.length < 2) return 0;

  const bigrams = (value: string) => {
    const result = new Map<string, number>();
    for (let i = 0; i < value.length - 1; i++) {
      const pair = value.slice(i, i + 2);
      result.set(pair, (result.get(pair) ?? 0) + 1);
    }
    return result;
  };

  const a = bigrams(left);
  const b = bigrams(right);
  let overlap = 0;
  let totalA = 0;
  let totalB = 0;
  for (const count of a.values()) totalA += count;
  for (const count of b.values()) totalB += count;
  for (const [pair, count] of a) overlap += Math.min(count, b.get(pair) ?? 0);
  return (2 * overlap) / (totalA + totalB);
}

function similarity(left: string, right: string): number {
  const a = normalizeForMatch(left);
  const b = normalizeForMatch(right);
  if (!a || !b) return 0;
  return Math.max(tokenSimilarity(a, b), bigramSimilarity(a, b) * 0.9);
}

function artistSimilarity(requestedArtist: string, resultArtist: string): number {
  const requested = normalizeForMatch(requestedArtist);
  const found = normalizeForMatch(resultArtist);
  if (!requested || !found) return 0;

  // A result may list collaborators in a different order or use "and" / "&".
  const requestedParts = requested.split(/\s+(?:and| x |with)\s+/);
  const foundParts = found.split(/\s+(?:and| x |with)\s+/);
  const bestPartMatch = Math.max(
    ...requestedParts.flatMap((part) => foundParts.map((candidate) => similarity(part, candidate))),
  );
  return Math.max(similarity(requested, found), bestPartMatch * 0.9);
}

function parseLyricsToLines(rawLyrics: string): string[] {
  if (!rawLyrics) return [];

  // Supports common LRC timestamps with optional centiseconds or milliseconds.
  const clean = rawLyrics.replace(/^\s*\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/gm, '');
  const lines = clean
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line || line.length <= 3) return false;
      if (/^\[[^\]]+\]$/.test(line)) return false;
      const lower = line.toLocaleLowerCase();
      if (lower.includes('embed')) return false;
      if (lower.endsWith('lyrics') && line.split(/\s+/).length < 8) return false;
      return true;
    });

  return lines.filter((line, index) => line !== lines[index - 1]);
}

function getLyrics(record: LrcLibRecord): string[] {
  if (record.instrumental) return [];
  // Prefer plain lyrics; synced lyrics are still a useful fallback.
  const text = record.plainLyrics || record.syncedLyrics || '';
  return parseLyricsToLines(text);
}

function scoreRecord(record: LrcLibRecord, title: string, artist: string): number {
  const resultTitle = record.trackName || record.name || '';
  const titleScore = similarity(title, resultTitle);
  if (titleScore < MIN_TITLE_SCORE) return 0;

  // When Spotify supplies an artist, do not accept a same-title song by an
  // unrelated artist just because it happens to be the first search result.
  const artistScore = artist ? artistSimilarity(artist, record.artistName || '') : 0;
  if (artist && artistScore < MIN_ARTIST_SCORE) return 0;

  return artist ? titleScore * 0.68 + artistScore * 0.32 : titleScore;
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers: REQUEST_HEADERS, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readJson<T>(url: string): Promise<T | null> {
  const response = await fetchWithTimeout(url);
  if (!response.ok) return null;
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function buildSearchUrls(title: string, artist: string): string[] {
  const urls: string[] = [];

  // Structured search gives LRCLIB separate title and artist fields to match.
  if (artist) {
    const params = new URLSearchParams({ track_name: title, artist_name: artist });
    urls.push(`${LRCLIB_BASE_URL}/search?${params.toString()}`);
    urls.push(`${LRCLIB_BASE_URL}/search?q=${encodeURIComponent(`${title} ${artist}`)}`);
  }

  // Last-resort title-only search improves recall for compilation credits and
  // inconsistent artist metadata. Results still pass our artist score gate.
  urls.push(`${LRCLIB_BASE_URL}/search?q=${encodeURIComponent(title)}`);
  return [...new Set(urls)];
}

async function findBestLyrics(urls: string[], title: string, artist: string): Promise<string[]> {
  const candidates = new Map<string, { score: number; lines: string[] }>();

  for (let index = 0; index < urls.length; index++) {
    try {
      const records = await readJson<LrcLibRecord[]>(urls[index]);
      if (!Array.isArray(records)) continue;

      for (const record of records.slice(0, 20)) {
        const lines = getLyrics(record);
        if (lines.length < MIN_LYRIC_LINES) continue;

        const score = scoreRecord(record, title, artist);
        if (score < MIN_TOTAL_SCORE) continue;

        const key = `${normalizeForMatch(record.trackName || record.name || '')}|${normalizeForMatch(record.artistName || '')}`;
        const previous = candidates.get(key);
        if (!previous || score > previous.score) candidates.set(key, { score, lines });
      }
    } catch (error) {
      console.warn(`[lyrics] LRCLIB search failed for "${title}": ${describeNetworkError(error)}`);
    }

    // LRCLIB asks clients to space sequential search requests by 200–500 ms.
    if (index < urls.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  let best: { score: number; lines: string[] } | undefined;
  for (const candidate of candidates.values()) {
    if (!best || candidate.score > best.score) best = candidate;
  }
  return best?.lines ?? [];
}

export async function fetchLyrics(rawTitle: string, rawArtist: string): Promise<string[]> {
  const title = cleanTrackTitle(rawTitle);
  const artist = cleanArtistName(rawArtist);
  if (!title) return [];

  // Try LRCLIB's exact signature endpoint first. It is the strongest match
  // available with the metadata currently passed into this function.
  if (artist) {
    try {
      const params = new URLSearchParams({ track_name: title, artist_name: artist });
      const record = await readJson<LrcLibRecord>(`${LRCLIB_BASE_URL}/get?${params.toString()}`);
      if (record) {
        const lines = getLyrics(record);
        const score = scoreRecord(record, title, artist);
        if (lines.length >= MIN_LYRIC_LINES && score >= MIN_TOTAL_SCORE) return lines;
      }
    } catch (error) {
      console.warn(`[lyrics] LRCLIB exact lookup failed for "${title}": ${describeNetworkError(error)}`);
    }
  }

  return findBestLyrics(buildSearchUrls(title, artist), title, artist);
}
