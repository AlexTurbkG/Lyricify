import { createAdminClient } from '@/lib/supabase/admin';
import { CHALLENGE_MAX_PLAYERS, type PlayerSummary } from '@/lib/challenge';
import type { RoundResult } from '@/lib/challengeScoring';

// Service-role access to players and answers. These tables have no policies,
// so every caller must already have checked who the user is.

export interface PlayerRow {
  finishedAt: string | null;
  totalPoints: number;
  squares: string;
}

export interface AnswerRow {
  roundIndex: number;
  hintUsed: boolean;
  answeredAt: string | null;
  guess: string | null;
  result: RoundResult | null;
  points: number | null;
}

const ANSWER_COLUMNS = 'round_index, hint_used, answered_at, guess, result, points';

function answerFromRow(r: any): AnswerRow {
  return {
    roundIndex: r.round_index,
    hintUsed: r.hint_used,
    answeredAt: r.answered_at,
    guess: r.guess,
    result: r.result,
    points: r.points,
  };
}

export async function getPlayer(challengeId: string, userId: string): Promise<PlayerRow | null> {
  const { data, error } = await createAdminClient()
    .from('challenge_players')
    .select('finished_at, total_points, squares')
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ? { finishedAt: data.finished_at, totalPoints: data.total_points, squares: data.squares } : null;
}

export async function countPlayers(challengeId: string): Promise<number> {
  const { count, error } = await createAdminClient()
    .from('challenge_players')
    .select('user_id', { count: 'exact', head: true })
    .eq('challenge_id', challengeId);

  if (error) throw error;
  return count ?? 0;
}

// The cap is checked before inserting, so two people joining in the same
// instant could squeeze one extra player in. That is harmless here.
export async function joinChallenge(challengeId: string, userId: string): Promise<'joined' | 'already' | 'full'> {
  if (await getPlayer(challengeId, userId)) return 'already';
  if ((await countPlayers(challengeId)) >= CHALLENGE_MAX_PLAYERS) return 'full';

  const { error } = await createAdminClient()
    .from('challenge_players')
    .insert({ challenge_id: challengeId, user_id: userId });

  if (error?.code === '23505') return 'already'; // joined in a parallel request
  if (error) throw error;
  return 'joined';
}

export async function listAnswers(challengeId: string, userId: string): Promise<AnswerRow[]> {
  const { data, error } = await createAdminClient()
    .from('challenge_answers')
    .select(ANSWER_COLUMNS)
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .order('round_index', { ascending: true });

  if (error) throw error;
  return (data ?? []).map(answerFromRow);
}

// Opens a round for this player (no-op if it is already open) and returns it.
export async function getOrCreateAnswer(challengeId: string, userId: string, roundIndex: number): Promise<AnswerRow> {
  const db = createAdminClient();

  const { error: upsertError } = await db
    .from('challenge_answers')
    .upsert(
      { challenge_id: challengeId, user_id: userId, round_index: roundIndex },
      { onConflict: 'challenge_id,user_id,round_index', ignoreDuplicates: true }
    );
  if (upsertError) throw upsertError;

  const { data, error } = await db
    .from('challenge_answers')
    .select(ANSWER_COLUMNS)
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .eq('round_index', roundIndex)
    .single();

  if (error) throw error;
  return answerFromRow(data);
}

// Returns false if the round was already answered (a hint after the answer is useless).
export async function markHint(challengeId: string, userId: string, roundIndex: number): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('challenge_answers')
    .update({ hint_used: true })
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .eq('round_index', roundIndex)
    .is('answered_at', null)
    .select('round_index');

  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

// Scores a round exactly once: the `answered_at is null` condition makes a
// double submit (two tabs, a retry) update nothing, and we report false.
export async function saveAnswer(
  challengeId: string,
  userId: string,
  roundIndex: number,
  value: { guess: string | null; result: RoundResult; points: number }
): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('challenge_answers')
    .update({
      answered_at: new Date().toISOString(),
      guess: value.guess,
      result: value.result,
      points: value.points,
    })
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .eq('round_index', roundIndex)
    .is('answered_at', null)
    .select('round_index');

  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function finishPlayer(
  challengeId: string,
  userId: string,
  totalPoints: number,
  squares: string
): Promise<void> {
  const { error } = await createAdminClient()
    .from('challenge_players')
    .update({ finished_at: new Date().toISOString(), total_points: totalPoints, squares })
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .is('finished_at', null);

  if (error) throw error;
}

export async function getPublicProfiles(userIds: string[]): Promise<Map<string, PlayerSummary>> {
  const result = new Map<string, PlayerSummary>();
  if (userIds.length === 0) return result;

  const { data, error } = await createAdminClient()
    .from('profiles')
    .select('user_id, display_name, avatar_emoji, avatar_color')
    .in('user_id', userIds);

  if (error) throw error;
  for (const p of data ?? []) {
    result.set(p.user_id, {
      displayName: p.display_name,
      avatarEmoji: p.avatar_emoji,
      avatarColor: p.avatar_color,
    });
  }
  return result;
}