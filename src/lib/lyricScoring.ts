// Scoring for the "Finish the lyric" mode. Pure functions (no React) so they
// can be unit-tested.
//
// The old check was a plain substring test on a letters-only string, which
// meant: all-or-nothing, no partial credit, and non-Latin lyrics (Cyrillic,
// Greek...) normalised to "" and could never be correct. This version:
//   * works in every script and ignores accents/punctuation/apostrophes
//   * tolerates small typos ("wnat" ~ "want")
//   * aligns your words against the real line (so word order matters) and
//     reports WHICH words you got, for the reveal panel
//   * penalises padding the answer with extra words

export type Verdict = 'correct' | 'close' | 'wrong';

export interface WordResult {
  text: string; // the word as it appears in the real lyric
  scored: boolean; // false for pure punctuation like "—"
  matched: boolean;
}

export interface ScoreResult {
  ratio: number; // 0..1
  verdict: Verdict;
  basePoints: number; // before any hint penalty
  words: WordResult[];
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`]/g, '');

const normWord = (w: string) => fold(w).replace(/[^\p{L}\p{N}]/gu, '');

export const tokenize = (s: string): string[] =>
  fold(s)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function wordsClose(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 4) return false; // short words must be exact ("the" vs "she")
  const d = levenshtein(a, b);
  return d <= 1 || (min >= 8 && d <= 2);
}

export const CORRECT_AT = 0.8;
export const CLOSE_AT = 0.5;

export function scoreAnswer(input: string, target: string): ScoreResult {
  const displayWords = target.trim().split(/\s+/).filter(Boolean);
  const words: WordResult[] = displayWords.map((text) => ({
    text,
    scored: normWord(text).length > 0,
    matched: false,
  }));

  const scoredIdx = words.flatMap((w, i) => (w.scored ? [i] : []));
  const t = scoredIdx.map((i) => normWord(displayWords[i]));
  const u = tokenize(input);
  const n = t.length;
  const m = u.length;

  // Longest common subsequence over fuzzy-equal words.
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = wordsClose(t[i - 1], u[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (wordsClose(t[i - 1], u[j - 1]) && dp[i][j] === dp[i - 1][j - 1] + 1) {
      words[scoredIdx[i - 1]].matched = true;
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
    else j--;
  }

  const ratio = n === 0 ? 1 : dp[n][m] / Math.max(n, m, 1);
  const verdict: Verdict = ratio >= CORRECT_AT ? 'correct' : ratio >= CLOSE_AT ? 'close' : 'wrong';
  const basePoints = verdict === 'correct' ? 100 : verdict === 'close' ? 50 : 0;
  return { ratio, verdict, basePoints, words };
}

// "Hold on to the Memories" -> "H___ o_ t_ t__ M______"-style hint: first
// letter of every word, the rest masked, punctuation kept.
export function hintFor(target: string): string {
  return target
    .trim()
    .split(/\s+/)
    .map((word) => {
      let seen = false;
      return Array.from(word)
        .map((ch) => {
          if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
          if (!seen) {
            seen = true;
            return ch;
          }
          return '_';
        })
        .join('');
    })
    .join(' ');
}

export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}
