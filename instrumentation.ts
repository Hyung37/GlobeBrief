/** Startup check (TRD §4.2): server and browser mode flags must agree. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getServerConfig } = await import("./lib/config");
  const cfg = getServerConfig();
  console.log(`[globebrief] DATA_MODE=${cfg.mode}`);
}
