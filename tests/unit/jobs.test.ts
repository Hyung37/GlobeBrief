import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// RSS brings ~250 articles a day while AI analysis is capped at 100 a day, so the queue never
// drains. Claiming oldest-first left the newest news unanalyzed (11/15: 339 pending). The worker
// now takes the newest jobs first; older ones wait (they still show in the feed window unanalyzed).

const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const flat = (f: string) => readFileSync(path.join(dir, f), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

/** Body of the last definition of public.claim_jobs across migrations. */
function latestClaimJobs(): string {
  let body = "";
  for (const f of files) {
    const s = flat(f);
    const m = [...s.matchAll(/create (?:or replace )?function public\.claim_jobs\(.*?\$\$(.*?)\$\$/g)].at(-1);
    if (m) body = m[1];
  }
  return body;
}

describe("job queue", () => {
  const body = latestClaimJobs();

  it("claim_jobs exists", () => {
    expect(body).not.toBe("");
  });

  it("claims the newest jobs first", () => {
    expect(body).toMatch(/order by created_at desc/);
    expect(body).not.toMatch(/order by next_retry_at/);
  });

  it("keeps the safety rules: due jobs only, at most 3 attempts, expired leases reclaimed, skip locked", () => {
    expect(body).toMatch(/attempts < 3/);
    expect(body).toMatch(/next_retry_at <= now\(\)/);
    expect(body).toMatch(/status = 'processing' and lease_until < now\(\)/);
    expect(body).toMatch(/for update skip locked/);
  });
});
