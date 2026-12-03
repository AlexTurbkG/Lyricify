import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/profile';

const COLUMNS = 'user_id, display_name, avatar_emoji, avatar_color, created_at';

function fromRow(r: any): Profile {
  return {
    userId: r.user_id,
    displayName: r.display_name,
    avatarEmoji: r.avatar_emoji,
    avatarColor: r.avatar_color,
    createdAt: r.created_at,
  };
}

// Returns the user's profile, creating a default one if the signup trigger
// somehow missed this account. Row-level security limits writes to the user.
export async function getOrCreateProfile(userId: string): Promise<Profile> {
  const supabase = await createClient();

  const { data, error } = await supabase.from('profiles').select(COLUMNS).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (data) return fromRow(data);

  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 6);
  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({ user_id: userId, display_name: `Player${suffix}` })
    .select(COLUMNS)
    .single();
  if (insertError) throw insertError;
  return fromRow(created);
}

export type UpdateResult = { profile: Profile } | { error: 'taken' };

export async function updateProfile(
  userId: string,
  patch: { displayName?: string; avatarEmoji?: string; avatarColor?: string }
): Promise<UpdateResult> {
  const supabase = await createClient();

  const row: Record<string, string> = { updated_at: new Date().toISOString() };
  if (patch.displayName !== undefined) row.display_name = patch.displayName;
  if (patch.avatarEmoji !== undefined) row.avatar_emoji = patch.avatarEmoji;
  if (patch.avatarColor !== undefined) row.avatar_color = patch.avatarColor;

  const { data, error } = await supabase
    .from('profiles')
    .update(row)
    .eq('user_id', userId)
    .select(COLUMNS)
    .single();

  // 23505 = unique violation (the case-insensitive display name index).
  if (error?.code === '23505') return { error: 'taken' };
  if (error) throw error;
  return { profile: fromRow(data) };
}