import { NextRequest, NextResponse } from 'next/server';
import { openChallenge } from '@/lib/challengePlay';
import { getOrCreateAnswer, markHint } from '@/lib/challengePlayDb';
import { HINT_PENALTY, tally } from '@/lib/challengeScoring';
import { hintFor } from '@/lib/lyricScoring';

// Asking for a hint is recorded on the server BEFORE the hint is returned, so
// the penalty is applied when the guess is scored. Asking again is free.
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const gate = await openChallenge(code, { requirePlayer: true, forbidExpired: true, forbidFinished: true });
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

    const body = await req.json().catch(() => null);
    if (!Number.isInteger(body?.round)) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const current = tally(gate.answers).answered;
    if (body.round !== current) {
      return NextResponse.json({ error: 'That is not your current round.', current }, { status: 409 });
    }

    const secret = gate.rounds[current];
    if (!secret?.finish) {
      return NextResponse.json({ error: 'Hints are only available in finish-the-lyric rounds.' }, { status: 400 });
    }

    await getOrCreateAnswer(gate.challenge.id, gate.userId, current);
    if (!(await markHint(gate.challenge.id, gate.userId, current))) {
      return NextResponse.json({ error: 'This round was already answered.' }, { status: 409 });
    }

    return NextResponse.json({ hint: hintFor(secret.finish.nextPhrase), penalty: HINT_PENALTY });
  } catch (err) {
    console.error('Failed to give hint:', err);
    return NextResponse.json({ error: 'Failed to get a hint.' }, { status: 500 });
  }
}