import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getServerConfig } from "../config";

/** Request-scoped client carrying the caller's session cookies (RLS applies as that user). */
export async function createSupabaseServerClient() {
  const cfg = getServerConfig();
  const store = await cookies();
  return createServerClient(cfg.supabaseUrl!, cfg.supabaseKey!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

