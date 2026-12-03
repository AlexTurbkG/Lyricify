// Shared profile types and validation. No React, no I/O, so both the API
// route and the profile page use the exact same rules.

export interface Profile {
  userId: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  createdAt: string;
}

export const AVATAR_EMOJIS = [
  '🎵', '🎸', '🎤', '🎧', '🥁', '🎹', '🎷', '🎺', '🎻', '🪩',
  '🔥', '⭐', '🌙', '🦄', '🐱', '🐼', '🦊', '🐸', '👾', '🚀',
];

export const AVATAR_COLORS = [
  '#1DB954', '#3B82F6', '#8B5CF6', '#EC4899',
  '#F97316', '#EAB308', '#14B8A6', '#EF4444',
];

export const NAME_MIN = 3;
export const NAME_MAX = 20;

// Trim and collapse repeated spaces.
export function normalizeDisplayName(raw: unknown): string {
  return typeof raw === 'string' ? raw.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
}

// Returns an error message, or null when the (normalized) name is fine.
export function validateDisplayName(name: string): string | null {
  const length = Array.from(name).length;
  if (length < NAME_MIN) return `Use at least ${NAME_MIN} characters.`;
  if (length > NAME_MAX) return `Use at most ${NAME_MAX} characters.`;
  if (!/^[\p{L}\p{N}_\- ]+$/u.test(name)) return 'Only letters, numbers, spaces, - and _ are allowed.';
  return null;
}

export const isAvatarEmoji = (v: unknown): v is string => typeof v === 'string' && AVATAR_EMOJIS.includes(v);
export const isAvatarColor = (v: unknown): v is string => typeof v === 'string' && AVATAR_COLORS.includes(v);