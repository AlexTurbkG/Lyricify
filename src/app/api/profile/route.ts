import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateProfile, updateProfile } from '@/lib/profileDb';
import { fetchAnswers } from '@/lib/statsDb';
import { computeStats } from '@/lib/stats';
import {
  isAvatarColor,
  isAvatarEmoji,
  normalizeDisplayName,
  validateDisplayName,
} from '@/lib/profile';

async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  return error || !user ? null : user;
}

export async function GET() {
  try {
    const user = await getUser();
    if (!user) return NextResponse.json({ error: 'Please log in.' }, { status: 401 });

    const profile = await getOrCreateProfile(user.id);

    // The stats summary is a bonus: if it fails, the profile still loads.
    let stats: { answers: number; accuracy: number | null; bestStreak: number } | null = null;
    try {
      const { totals } = computeStats(await fetchAnswers(), new Map());
      stats = { answers: totals.answers, accuracy: totals.accuracy, bestStreak: totals.bestStreak };
    } catch (err) {
      console.error('Profile stats failed:', err);
    }

    return NextResponse.json({ profile, stats }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Failed to load profile:', err);
    return NextResponse.json({ error: 'Failed to load your profile.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getUser();
    if (!user) return NextResponse.json({ error: 'Please log in.' }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const patch: { displayName?: string; avatarEmoji?: string; avatarColor?: string } = {};

    if (body.displayName !== undefined) {
      const name = normalizeDisplayName(body.displayName);
      const problem = validateDisplayName(name);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      patch.displayName = name;
    }
    if (body.avatarEmoji !== undefined) {
      if (!isAvatarEmoji(body.avatarEmoji)) {
        return NextResponse.json({ error: 'Pick an avatar from the list.' }, { status: 400 });
      }
      patch.avatarEmoji = body.avatarEmoji;
    }
    if (body.avatarColor !== undefined) {
      if (!isAvatarColor(body.avatarColor)) {
        return NextResponse.json({ error: 'Pick a color from the list.' }, { status: 400 });
      }
      patch.avatarColor = body.avatarColor;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    }

    // Make sure a row exists before updating it.
    await getOrCreateProfile(user.id);

    const result = await updateProfile(user.id, patch);
    if ('error' in result) {
      return NextResponse.json({ error: 'That name is already taken.' }, { status: 409 });
    }
    return NextResponse.json({ profile: result.profile });
  } catch (err) {
    console.error('Failed to update profile:', err);
    return NextResponse.json({ error: 'Failed to save your profile.' }, { status: 500 });
  }
}