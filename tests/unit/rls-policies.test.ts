import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Inside an EXISTS subquery Postgres resolves an unqualified column against the subquery's own
// tables first. The original analysis_read policy wrote `a.latest_analysis_id = id`, which became
// `a.latest_analysis_id = a.id` — never true — so signed-in users could read no analysis at all
// (found 11/15: article pages showed no AI summary, evidence or translation in live mode).

const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
const sql = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(dir, f), "utf8"))
  .join("\n")
  .replace(/--[^\n]*/g, "")
  .replace(/\s+/g, " ")
  .toLowerCase();

/** The effective definition of each policy: the last `create policy` after any drop. */
function effectivePolicies(): Map<string, string> {
  const out = new Map<string, string>();
  const re = /(drop policy (?:if exists )?(\w+) on public\.\w+;)|(create policy (\w+) on public\.\w+ for \w+ (?:to [\w, ]+ )?(?:using|with check) \((.*?)\);)/g;
  for (const m of sql.matchAll(re)) {
    if (m[1]) out.delete(m[2]);
    else out.set(m[4], m[5]);
  }
  return out;
}

/** Text of every `exists (...)` subquery, balanced on parentheses. */
function existsBodies(expr: string): string[] {
  const bodies: string[] = [];
  let i = expr.indexOf("exists (");
  while (i !== -1) {
    let depth = 0;
    let j = i + "exists ".length;
    for (; j < expr.length; j++) {
      if (expr[j] === "(") depth++;
      else if (expr[j] === ")" && --depth === 0) break;
    }
    bodies.push(expr.slice(i, j + 1));
    i = expr.indexOf("exists (", j);
  }
  return bodies;
}

describe("RLS policy expressions", () => {
  const policies = effectivePolicies();

  it("parses the policies", () => {
    expect(policies.has("analysis_read")).toBe(true);
    expect(policies.has("article_countries_read")).toBe(true);
  });

  it("never compares a bare `id` inside an EXISTS subquery (it binds to the inner table)", () => {
    for (const [name, expr] of policies) {
      for (const body of existsBodies(expr)) {
        expect(/(?<![\w.])id\b/.test(body), `${name}: ${body}`).toBe(false);
      }
    }
  });

  it("analysis_read links the article to this analysis row explicitly", () => {
    expect(policies.get("analysis_read")).toMatch(/latest_analysis_id = analysis_runs\.id/);
  });
});
