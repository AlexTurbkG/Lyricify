import { createAdminClient } from '@/lib/supabase/admin';
import {
  CHALLENGE_TTL_DAYS,
  generateCode,
  normalizeCode,
  type ChallengeSource,
  type SecretRound,
} from '@/lib/challenge';

// Service-role access only. These tables have no policies, so every route
// that calls these helpers must check the logged-in user itself.

export interface Challenge {
  id: string;
  code: string;
  seed: string;
  creatorId: string;
  source: ChallengeSource;
  sourceName: string;
  roundCount: number;
  createdAt: string;
  expiresAt: string;
}

const COLUMNS = 'id, code, seed, creator_id, source, source_name, round_count, created_at, expires_at';

function fromRow(r: any): Challenge {
  return {
    id: r.id,
    code: r.code,
    seed: r.seed,
    creatorId: r.creator_id,
    source: r.source,
    sourceName: r.source_name ?? '',
    roundCount: r.round_count,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
  };
}

export const isExpired = (c: Challenge): boolean => new Date(c.expiresAt).getTime() <= Date.now();

export async function createChallenge(input: {
  creatorId: string;
  source: ChallengeSource;
  sourceName: string;
  seed: string;
  rounds: SecretRound[];
}): Promise<Challenge> {
  const db = createAdminClient();
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_DAYS * 86_400_000).toISOString();

  // A code collision is astronomically unlikely, but the unique constraint
  // makes it safe to just try again.
  let challenge: Challenge | null = null;
  for (let attempt = 0; attempt < 5 && !challenge; attempt++) {
    const { data, error } = await db
      .from('challenges')
      .insert({
        code: generateCode(),
        seed: input.seed,
        creator_id: input.creatorId,
        source: input.source,
        source_name: input.sourceName,
        round_count: input.rounds.length,
        expires_at: expiresAt,
      })
      .select(COLUMNS)
      .single();

    if (error?.code === '23505') continue; // code already taken
    if (error) throw error;
    challenge = fromRow(data);
  }
  if (!challenge) throw new Error('Could not generate a unique challenge code.');

  const { error: roundsError } = await db
    .from('challenge_rounds')
    .insert({ challenge_id: challenge.id, rounds: input.rounds });

  if (roundsError) {
    // Don't leave a challenge without rounds behind.
    await db.from('challenges').delete().eq('id', challenge.id);
    throw roundsError;
  }

  return challenge;
}

export async function getChallengeByCode(rawCode: string): Promise<Challenge | null> {
  const code = normalizeCode(rawCode);
  if (!code) return null;

  const { data, error } = await createAdminClient()
    .from('challenges')
    .select(COLUMNS)
    .eq('code', code)
    .maybeSingle();

  if (error) throw error;
  return data ? fromRow(data) : null;
}

// The rounds WITH answers. Never send this to a browser: use toPublicRound().
export async function getSecretRounds(challengeId: string): Promise<SecretRound[] | null> {
  const { data, error } = await createAdminClient()
    .from('challenge_rounds')
    .select('rounds')
    .eq('challenge_id', challengeId)
    .maybeSingle();

  if (error) throw error;
  return Array.isArray(data?.rounds) ? (data.rounds as SecretRound[]) : null;
}

// How many challenges a user created since a point in time (for rate limiting).
export async function countRecentChallenges(creatorId: string, sinceIso: string): Promise<number> {
  const { count, error } = await createAdminClient()
    .from('challenges')
    .select('id', { count: 'exact', head: true })
    .eq('creator_id', creatorId)
    .gte('created_at', sinceIso);

  if (error) throw error;
  return count ?? 0;
}