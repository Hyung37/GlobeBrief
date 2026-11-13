import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// GitHub delays scheduled workflow runs by hours on this repository (11/12–11/13: 4–8 h), which
// made forecasts land after the open. Supabase pg_cron fires on time and starts the workflow
// through the GitHub API (workflow_dispatch starts within about a minute).

const root = path.resolve(import.meta.dirname, "../..");
const migDir = path.join(root, "supabase/migrations");
const file = readdirSync(migDir).find((f) => f.endsWith("_scheduler.sql"));
const sql = file ? readFileSync(path.join(migDir, file), "utf8") : "";
const flat = sql.replace(/--[^\n]*/g, "").replace(/\s+/g, " ");
const workflow = readFileSync(path.join(root, ".github/workflows/predictions.yml"), "utf8");

const cronJobs = [...flat.matchAll(/cron\.schedule\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*\$\$(.*?)\$\$\s*\)/g)].map((m) => ({
  name: m[1],
  cron: m[2],
  command: m[3],
}));

describe("Supabase scheduler for Predictions", () => {
  it("exists", () => {
    expect(file, "supabase/migrations/*_scheduler.sql").toBeTruthy();
  });

  it("fires the Korean and US forecasts at the same times the workflow documents", () => {
    const kr = cronJobs.find((j) => /"market":"KR"/.test(j.command));
    const us = cronJobs.find((j) => /"market":"US"/.test(j.command));
    expect(kr?.cron).toBe("20 22 * * 0-4"); // 07:20 KST Mon–Fri
    expect(us?.cron).toBe("30 12 * * 1-5"); // 21:30 KST Mon–Fri
    for (const j of [kr!, us!]) {
      expect(workflow).toContain(`cron: "${j.cron}"`);
      expect(j.command).toContain("predictions.yml");
    }
  });

  it("uses fixed job names so re-running the migration replaces instead of duplicating", () => {
    const names = cronJobs.map((j) => j.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^globebrief-/);
  });

  it("reads the GitHub token from Vault and never contains one", () => {
    expect(flat).toMatch(/vault\.decrypted_secrets/);
    expect(sql).not.toMatch(/github_pat_|ghp_[A-Za-z0-9]/);
  });

  it("keeps the dispatch function out of the Data API and away from users", () => {
    expect(flat).toMatch(/create (or replace )?function private\.dispatch_workflow/);
    expect(flat).not.toMatch(/function public\.dispatch_workflow/);
    expect(flat).toMatch(/revoke all on function private\.dispatch_workflow\([^)]*\) from public, anon, authenticated;/);
    expect(flat).toMatch(/revoke all on schema private from public, anon, authenticated;/);
  });
});
