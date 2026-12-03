import { NextResponse } from 'next/server';
import { buildState, openChallenge } from '@/lib/challengePlay';
import { getPlayer, joinChallenge } from '@/lib/challengePlayDb';

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const gate = await openChallenge(code, { forbidExpired: true });
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

    let player = gate.player;
    if (!player) {
      const outcome = await joinChallenge(gate.challenge.id, gate.userId);
      if (outcome === 'full') {
        return NextResponse.json({ error: 'This challenge is full.' }, { status: 403 });
      }
      player = await getPlayer(gate.challenge.id, gate.userId);
    }

    return NextResponse.json(await buildState({ ...gate, player }), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('Failed to join challenge:', err);
    return NextResponse.json({ error: 'Failed to join the challenge.' }, { status: 500 });
  }
}