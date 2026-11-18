import "server-only";
import { createClient } from "@supabase/supabase-js";
import { ConfigError } from "../config";

/**
 * Service-role client for server routes that must act outside RLS (only: creating accounts in /api/auth/signup,
 * admin approval/removal in /api/admin/users — after requireAdmin(),
 * deleting the signed-in user in /api/auth/delete-account).
 * Never import from client code; the key stays on the server (AGENTS.md 원칙 3).
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new ConfigError("회원가입에는 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
