import { NextRequest, NextResponse } from 'next/server';
import { openChallenge } from '@/lib/challengePlay';
import { finishPlayer, getOrCreateAnswer, saveAnswer } from '@/lib/challengePlayDb';
import {
  MAX_GUESS_LENGTH,
  SKIPPED,
  scoreChoice,
  scoreFinish,
  tally,
  type RoundScore,
} from '@/lib/challengeScoring';
import { toPublicRound, toReveal, type AnswerOutcome } from '@/lib/challenge';

// Body: { round, choice }       for a multiple-choice round (index of the option)
//       { round, text }         for a finish-the-lyric round
//       { round, skipped: true } to skip a finish-the-lyric round
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const gate = await openChallenge(code, { requirePlayer: true, forbidExpired: true, forbidFinished: true });
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

    const body = await req.json().catch(() => null);
    if (!Number.isInteger(body?.round)) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const { challenge, rounds, userId, answers } = gate;

    // Rounds must be answered in order, one time each. The current round is
    // simply "how many are already scored", which only the server controls.
    const current = tally(answers).answered;
    if (body.round !== current) {
      return NextResponse.json({ error: 'That is not your current round.', current }, { status: 409 });
    }

    const secret = rounds[current];
    if (!secret) {
      return NextResponse.json({ error: 'No round to answer.' }, { status: 409 });
    }

    const row = await getOrCreateAnswer(challenge.id, userId, current);
    if (row.answeredAt) {
      return NextResponse.json({ error: 'This round was already answered.' }, { status: 409 });
    }

    // Score the guess on the server.
    let score: RoundScore;
    let guess: string | null = null;

    if (secret.mode === 'choice' && secret.choice) {
      const choice = body.choice;
      if (!Number.isInteger(choice) || choice < 0 || choice >= secret.choice.options.length) {
        return NextResponse.json({ error: 'Pick one of the options.' }, { status: 400 });
      }
      score = scoreChoice(choice, secret.choice.correctIndex);
      guess = secret.choice.options[choice].title.slice(0, MAX_GUESS_LENGTH);
    } else if (secret.finish) {
      if (body.skipped === true) {
        score = SKIPPED;
      } else {
        const text = typeof body.text === 'string' ? body.text.trim() : '';
        if (!text) {
          return NextResponse.json({ error: 'Type your answer or skip the round.' }, { status: 400 });
        }
        if (text.length > MAX_GUESS_LENGTH) {
          return NextResponse.json({ error: 'That answer is too long.' }, { status: 400 });
        }
        guess = text;
        score = scoreFinish(text, secret.finish.nextPhrase, row.hintUsed);
      }
    } else {
      return NextResponse.json({ error: 'This round is broken.' }, { status: 500 });
    }

    if (!(await saveAnswer(challenge.id, userId, current, { guess, ...score }))) {
      return NextResponse.json({ error: 'This round was already answered.' }, { status: 409 });
    }

    // Totals come from the stored rows plus the one just saved.
    const updated = [
      ...answers.filter((a) => a.roundIndex !== current),
      {
        roundIndex: current,
        hintUsed: row.hintUsed,
        answeredAt: new Date().toISOString(),
        guess,
        result: score.result,
        points: score.points,
      },
    ];
    const totals = tally(updated);
    const finished = totals.answered >= rounds.length;
    if (finished) await finishPlayer(challenge.id, userId, totals.totalPoints, totals.squares);

    const outcome: AnswerOutcome = {
      round: current,
      result: score.result,
      points: score.points,
      hintUsed: row.hintUsed,
      reveal: toReveal(secret), // the answer is revealed only now that it is scored
      totalPoints: totals.totalPoints,
      squares: totals.squares,
      finished,
      nextRound: finished ? null : toPublicRound(rounds[current + 1], current + 1),
    };
    return NextResponse.json(outcome, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Failed to score answer:', err);
    return NextResponse.json({ error: 'Failed to score your answer.' }, { status: 500 });
  }
}