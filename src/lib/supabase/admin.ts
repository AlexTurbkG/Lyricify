import { createClient } from '@supabase/supabase-js';

// Server-only client that bypasses row-level security. Only import this from
// API routes, and only for data that no user should write directly (the daily
// puzzle). Never import it from a component.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY in .env.local');

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}