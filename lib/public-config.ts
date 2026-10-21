/** Browser-visible mode flag. Must match DATA_MODE on the server (checked in instrumentation.ts). */
export const PUBLIC_DATA_MODE: "demo" | "live" =
  process.env.NEXT_PUBLIC_DATA_MODE === "live" ? "live" : "demo";

export const DEMO_STORAGE_KEY = "globebrief.demo.v1";
