import { createClient } from '@/lib/supabase/server';
import { getChallengeByCode, getSecretRounds, isExpired, type Challenge } from '@/lib/challengeDb';
import {
  countPlayers,
  finishPlayer,
  getPlayer,
  getPublicProfiles,
  listAnswers,
  type AnswerRow,
  type PlayerRow,
} from '@/lib/challengePlayDb';
import { tally } from '@/lib/challengeScoring';
import { hintFor } from '@/lib/lyricScoring';
import { toPublicRound, type ChallengeState, type SecretRound } from '@/lib/challenge';

export interface OpenChallenge {
  ok: true;
  userId: string;
  challenge: Challenge;
  rounds: SecretRound[]; // WITH answers: server only, never send as is
  player: PlayerRow | null;
  answers: AnswerRow[];
}

export type Gate = OpenChallenge | { ok: false; status: number; error: string };

const fail = (status: number, error: string): Gate => ({ ok: false, status, error });

interface GateOptions {
  requirePlayer?: boolean; // must have joined
  forbidExpired?: boolean;
  forbidFinished?: boolean;
}

// The one place every challenge route starts: who is asking, which challenge,
// are they allowed. Returns what the route needs, or the error to send back.
export async function openChallenge(rawCode: string, opts: GateOptions = {}): Promise<Gate> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return fail(401, 'Please log in to play.');

  const challenge = await getChallengeByCode(rawCode);
  if (!challenge) return fail(404, 'Challenge not found.');
  if (opts.forbidExpired && isExpired(challenge)) return fail(410, 'This challenge has expired.');

  const [rounds, loadedPlayer] = await Promise.all([
    getSecretRounds(challenge.id),
    getPlayer(challenge.id, user.id),
  ]);
  if (!rounds) return fail(500, 'This challenge is missing its rounds.');

  let player = loadedPlayer;
  if (opts.requirePlayer && !player) return fail(403, 'Join the challenge first.');

  const answers = player ? await listAnswers(challenge.id, user.id) : [];

  // Self-heal: if the last answer was saved but the server stopped before the
  // player was marked finished, finish them now instead of leaving them stuck.
  if (player && !player.finishedAt) {
    const t = tally(answers);
    if (t.answered >= rounds.length) {
      await finishPlayer(challenge.id, user.id, t.totalPoints, t.squares);
      player = { finishedAt: new Date().toISOString(), totalPoints: t.totalPoints, squares: t.squares };
    }
  }

  if (opts.forbidFinished && player?.finishedAt) return fail(409, 'You have already finished this challenge.');

  return { ok: true, userId: user.id, challenge, rounds, player, answers };
}

// Builds what the page needs. Only the current round is included, without answers.
export async function buildState(g: OpenChallenge): Promise<ChallengeState> {
  const { challenge, rounds, player, answers } = g;

  const t = tally(answers);
  const finished = !!player?.finishedAt;

  const [playerCount, profiles] = await Promise.all([
    countPlayers(challenge.id),
    getPublicProfiles([challenge.creatorId]),
  ]);

  let round = null;
  let hint: string | null = null;
  if (player && !finished && t.answered < rounds.length) {
    const secret = rounds[t.answered];
    round = toPublicRound(secret, t.answered);
    const open = answers.find((a) => a.roundIndex === t.answered);
    if (open?.hintUsed && secret.finish) hint = hintFor(secret.finish.nextPhrase);
  }

  return {
    challenge: {
      code: challenge.code,
      sourceName: challenge.sourceName,
      roundCount: challenge.roundCount,
      expiresAt: challenge.expiresAt,
      expired: new Date(challenge.expiresAt).getTime() <= Date.now(),
      creator: profiles.get(challenge.creatorId) ?? null,
      playerCount,
      isCreator: challenge.creatorId === g.userId,
    },
    me: player
      ? {
          finished,
          answered: t.answered,
          totalPoints: finished ? player.totalPoints : t.totalPoints,
          squares: finished ? player.squares : t.squares,
        }
      : null,
    round,
    hint,
  };
}