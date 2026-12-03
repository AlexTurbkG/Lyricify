// Shared challenge types and pure helpers (no React, no I/O).
//
// The rule behind the whole feature: answers live ONLY in SecretRound, which
// is stored in a table players can't read. Anything sent to a browser goes
// through toPublicRound(), which leaves the answers out. The answer comes
// back only after the server has scored the guess (toReveal()).

import { wordCount } from '@/lib/lyricScoring';

export const CHALLENGE_ROUNDS = 5;
export const CHALLENGE_TTL_DAYS = 7;
export const CHALLENGE_MAX_PLAYERS = 10;

export type ChallengeSource = 'pool' | 'playlist';
export type RoundMode = 'choice' | 'finish';

export interface ChallengeTrack {
  id: string;
  title: string;
  artist: string;
  albumArt?: string | null;
}

// What the server stores. Contains the answers.
export interface SecretRound {
  mode: RoundMode;
  track: { id: string; title: string; artist: string; albumArt: string | null };
  choice?: {
    snippet: string;
    options: { title: string; artist: string }[];
    correctIndex: number;
  };
  finish?: { promptLine: string; nextPhrase: string; contextLines: string[] };
}

// What a player's browser gets while the round is open. No title, no cover,
// no correct option, no next line (only how many words it has).
export interface PublicRound {
  index: number;
  mode: RoundMode;
  choice?: { snippet: string; options: { title: string; artist: string }[] };
  finish?: { promptLine: string; contextLines: string[]; wordCount: number };
}

// What the browser gets after the server has scored the answer.
export interface RoundReveal {
  title: string;
  artist: string;
  albumArt: string | null;
  correctIndex?: number;
  nextPhrase?: string;
}

export function toPublicRound(round: SecretRound, index: number): PublicRound {
  if (round.mode === 'choice' && round.choice) {
    return {
      index,
      mode: 'choice',
      choice: { snippet: round.choice.snippet, options: round.choice.options },
    };
  }
  const f = round.finish!;
  return {
    index,
    mode: 'finish',
    finish: { promptLine: f.promptLine, contextLines: f.contextLines, wordCount: wordCount(f.nextPhrase) },
  };
}

export function toReveal(round: SecretRound): RoundReveal {
  return {
    title: round.track.title,
    artist: round.track.artist,
    albumArt: round.track.albumArt,
    ...(round.choice ? { correctIndex: round.choice.correctIndex } : {}),
    ...(round.finish ? { nextPhrase: round.finish.nextPhrase } : {}),
  };
}

// ---- Codes and seeds --------------------------------------------------------

// 32 symbols (no I, O, 0, 1) so a code is easy to read out loud, and a random
// byte maps onto it evenly with `& 31`. 8 symbols = 32^8 (about 10^12) codes.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b & 31]).join('');
}

// The seed that fixes which songs, lines and options a challenge uses.
export function generateSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Accepts what a person might paste ("abcd2345 ", lower case) and returns the
// canonical code, or null if it can't be a valid code.
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

// ---- API payloads shared by the routes and the pages ------------------------

export interface PlayerSummary {
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
}

// Everything a page needs to show a challenge. `round` is only the round to
// play right now: later rounds are never sent, so nobody can read ahead.
export interface ChallengeState {
  challenge: {
    code: string;
    sourceName: string;
    roundCount: number;
    expiresAt: string;
    expired: boolean;
    creator: PlayerSummary | null;
    playerCount: number;
    isCreator: boolean;
  };
  me: null | { finished: boolean; answered: number; totalPoints: number; squares: string };
  round: PublicRound | null; // null before joining and after finishing
  hint: string | null; // set again after a refresh if the hint was already used
}

// The server's verdict on one guess, plus what to show afterwards.
export interface AnswerOutcome {
  round: number;
  result: 'correct' | 'close' | 'wrong';
  points: number;
  hintUsed: boolean;
  reveal: RoundReveal;
  totalPoints: number;
  squares: string;
  finished: boolean;
  nextRound: PublicRound | null;
}