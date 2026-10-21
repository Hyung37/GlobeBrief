import "server-only";

export type DataMode = "demo" | "live";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function parseMode(value: string | undefined, name: string): DataMode {
  const v = (value ?? "demo").trim();
  if (v !== "demo" && v !== "live") throw new ConfigError(`${name} must be "demo" or "live" (got "${v}")`);
  return v;
}

/**
 * Server-side configuration. Throws when DATA_MODE and NEXT_PUBLIC_DATA_MODE disagree
 * (TRD §4.2) or when live mode lacks required DB settings. Live never falls back to demo.
 */
export function getServerConfig() {
  const mode = parseMode(process.env.DATA_MODE, "DATA_MODE");
  const publicMode = parseMode(process.env.NEXT_PUBLIC_DATA_MODE, "NEXT_PUBLIC_DATA_MODE");
  if (mode !== publicMode) {
    throw new ConfigError(`DATA_MODE (${mode}) and NEXT_PUBLIC_DATA_MODE (${publicMode}) differ`);
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (mode === "live" && (!supabaseUrl || !supabaseKey)) {
    throw new ConfigError("live mode requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
  return { mode, supabaseUrl, supabaseKey };
}
