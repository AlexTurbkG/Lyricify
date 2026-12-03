// Remembers which challenge link someone opened before logging in, so after
// login or signup (even through the email confirmation link, which may open in
// another tab) the home page can send them there. Browser only.

import { normalizeCode } from '@/lib/challenge';

const KEY = 'lyricify:pending-challenge';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function rememberChallenge(code: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // Storage blocked (private mode): they just land on the home page instead.
  }
}

// Returns the remembered code once, then forgets it.
export function takePendingChallenge(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    localStorage.removeItem(KEY);

    const saved = JSON.parse(raw);
    if (typeof saved?.at !== 'number' || Date.now() - saved.at > MAX_AGE_MS) return null;
    return normalizeCode(saved.code);
  } catch {
    return null;
  }
}