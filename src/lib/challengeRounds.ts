// Builds the rounds of a challenge on the server. The result is saved once
// when the challenge is created, so every player gets exactly the same rounds
// even if the lyrics service changes its answer later.
//
// Everything random comes from generators seeded with the challenge seed, so
// the same seed and the same song list always give the same rounds (a song
// without usable lyrics is skipped, which is the only thing that can differ).

import { fetchLyrics } from '@/lib/lyrics';
import { wordCount } from '@/lib/lyricScoring';
import { seededRng, seededShuffle } from '@/lib/daily';
import { CHALLENGE_ROUNDS, type ChallengeTrack, type RoundMode, type SecretRound } from '@/lib/challenge';

const BATCH = 8; // songs whose lyrics are looked up in parallel
const MIN_LYRIC_LINES = 6;
const MIN_DISTINCT_TITLES = 4; // 1 correct option + 3 distractors

// httpStatus lets the API route turn a user-facing problem into a 4xx/5xx
// (same convention as SpotifyImportError).
export class ChallengeBuildError extends Error {
  httpStatus: number;
  constructor(message: string, httpStatus = 400) {
    super(message);
    this.name = 'ChallengeBuildError';
    this.httpStatus = httpStatus;
  }
}

const titleKey = (s: string) => s.trim().toLowerCase();

function makeRound(track: ChallengeTrack, lyrics: string[], mode: RoundMode, seed: string, pool: ChallengeTrack[]): SecretRound {
  const rnd = seededRng(`${seed}:${track.id}`);
  const info = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    albumArt: track.albumArt ?? null,
  };

  if (mode === 'choice') {
    const start = Math.floor(rnd() * (lyrics.length - 1));
    const snippet = lyrics.slice(start, start + 2).join(' / ');

    // Distractors need distinct titles, otherwise two options would look the same.
    const seen = new Set([titleKey(track.title)]);
    const distractors: ChallengeTrack[] = [];
    for (const t of seededShuffle(pool.filter((x) => x.id !== track.id), rnd)) {
      const key = titleKey(t.title);
      if (seen.has(key)) continue;
      seen.add(key);
      distractors.push(t);
      if (distractors.length === 3) break;
    }

    const shuffled = seededShuffle([track, ...distractors], rnd);
    return {
      mode,
      track: info,
      choice: {
        snippet,
        options: shuffled.map((t) => ({ title: t.title, artist: t.artist })),
        correctIndex: shuffled.findIndex((t) => t.id === track.id),
      },
    };
  }

  // Same line-picking rules as /api/game and the daily challenge: prefer a
  // short, singable next line.
  const good: number[] = [];
  for (let i = 0; i < lyrics.length - 1; i++) {
    const answerWords = wordCount(lyrics[i + 1]);
    if (answerWords >= 3 && answerWords <= 14 && wordCount(lyrics[i]) >= 2) good.push(i);
  }
  const candidates = good.length > 0 ? good : Array.from({ length: lyrics.length - 1 }, (_, i) => i);
  const lineIndex = candidates[Math.floor(rnd() * candidates.length)];

  return {
    mode,
    track: info,
    finish: {
      promptLine: lyrics[lineIndex],
      nextPhrase: lyrics[lineIndex + 1],
      contextLines: lyrics.slice(Math.max(0, lineIndex - 2), lineIndex),
    },
  };
}

export async function buildChallengeRounds(
  seed: string,
  tracks: ChallengeTrack[],
  count = CHALLENGE_ROUNDS
): Promise<SecretRound[]> {
  // One entry per song id.
  const unique = [...new Map(tracks.map((t) => [t.id, t])).values()];

  if (new Set(unique.map((t) => titleKey(t.title))).size < MIN_DISTINCT_TITLES) {
    throw new ChallengeBuildError(`A challenge needs at least ${MIN_DISTINCT_TITLES} different songs.`);
  }

  const order = seededShuffle(unique, seededRng(`lyricify-challenge:${seed}`));
  const rounds: SecretRound[] = [];

  for (let i = 0; i < order.length && rounds.length < count; i += BATCH) {
    const batch = order.slice(i, i + BATCH);
    const lyricsList = await Promise.all(batch.map((t) => fetchLyrics(t.title, t.artist).catch(() => [] as string[])));

    batch.forEach((track, idx) => {
      if (rounds.length >= count) return;
      const lyrics = lyricsList[idx];
      if (lyrics.length < MIN_LYRIC_LINES) return; // no usable lyrics: skip
      // Alternate the modes: choice, finish, choice, finish, choice.
      const mode: RoundMode = rounds.length % 2 === 0 ? 'choice' : 'finish';
      rounds.push(makeRound(track, lyrics, mode, seed, unique));
    });
  }

  if (rounds.length < count) {
    throw new ChallengeBuildError(
      `Could only find lyrics for ${rounds.length} of ${count} rounds. Try again or pick a different source.`,
      503
    );
  }
  return rounds;
}