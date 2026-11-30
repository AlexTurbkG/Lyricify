import { squareFor } from '@/lib/daily';

interface RecordInput {
  source: 'playlist' | 'daily' | 'practice';
  mode: 'choice' | 'finish' | 'artist';
  playlistId?: string;
  track: { id: string; title: string; artist: string };
  isCorrect: boolean;
  points?: number; // what FinishLyric reports; MultipleChoice reports only isCorrect
}

// Fire-and-forget: saving stats must never break or slow down the game.
// The returned promise never rejects, so a caller can await it if it wants to
// be sure the answer is saved before doing something else.
export function recordAnswer(input: RecordInput): Promise<void> {
  const square = squareFor(input.isCorrect, input.points);
  const result = square === 'g' ? 'correct' : square === 'y' ? 'close' : 'wrong';
  const points = Math.max(0, Math.min(100, Math.round(input.points ?? (input.isCorrect ? 100 : 0))));

  return fetch('/api/answers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: input.source,
      mode: input.mode,
      playlistId: input.playlistId ?? null,
      trackId: input.track.id,
      title: input.track.title,
      artist: input.track.artist,
      result,
      points,
    }),
    keepalive: true,
  })
    .then((res) => {
      if (!res.ok && res.status !== 401) console.warn('[stats] answer not saved, HTTP', res.status);
    })
    .catch(() => {});
}