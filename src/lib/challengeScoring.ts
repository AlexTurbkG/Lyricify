// Server-side scoring for challenge rounds. Pure functions (no I/O) so they
// are easy to test. The browser never computes a challenge score: it only
// sends a guess, and these functions decide what it is worth.

import { scoreAnswer } from '@/lib/lyricScoring';
import { squareFor } from '@/lib/daily';

export const HINT_PENALTY = 30;
export const MAX_GUESS_LENGTH = 300;

export type RoundResult = 'correct' | 'close' | 'wrong';

export interface RoundScore {
  result: RoundResult;
  points: number;
}

export const SKIPPED: RoundScore = { result: 'wrong', points: 0 };

export function scoreChoice(choice: number, correctIndex: number): RoundScore {
  return choice === correctIndex ? { result: 'correct', points: 100 } : { result: 'wrong', points: 0 };
}

// Same rules the finish-the-lyric screen uses: typo-tolerant word alignment,
// 100 / 50 / 0 base points, minus HINT_PENALTY if the hint was used.
export function scoreFinish(text: string, nextPhrase: string, hintUsed: boolean): RoundScore {
  const { verdict, basePoints } = scoreAnswer(text, nextPhrase);
  return { result: verdict, points: Math.max(0, basePoints - (hintUsed ? HINT_PENALTY : 0)) };
}

interface Scored {
  roundIndex: number;
  answeredAt: string | null;
  points: number | null;
}

// Running totals from the stored answers. Used for the progress shown while
// playing and for the final result, so both always come from server data.
export function tally(answers: Scored[]): { answered: number; totalPoints: number; squares: string } {
  const done = answers
    .filter((a) => a.answeredAt !== null && a.points !== null)
    .sort((a, b) => a.roundIndex - b.roundIndex)
    .map((a) => a.points as number);

  return {
    answered: done.length,
    totalPoints: done.reduce((sum, p) => sum + p, 0),
    // squareFor ignores its first argument when points are given.
    squares: done.map((p) => squareFor(false, p)).join(''),
  };
}