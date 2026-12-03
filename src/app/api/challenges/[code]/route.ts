import { NextResponse } from 'next/server';
import { buildState, openChallenge } from '@/lib/challengePlay';

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const gate = await openChallenge(code);
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

    return NextResponse.json(await buildState(gate), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Failed to load challenge:', err);
    return NextResponse.json({ error: 'Failed to load the challenge.' }, { status: 500 });
  }
}