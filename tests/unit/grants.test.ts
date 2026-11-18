import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Supabase no longer grants Data API access to new public tables by default
// (changelog 45329). Table privileges must be explicit and match the RLS policies:
// RLS decides which rows, grants decide whether the role can touch the table at all.

const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
const sql = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(dir, f), "utf8"))
  .join("\n")
  .replace(/--[^\n]*/g, "")
  .replace(/\s+/g, " ")
  .toLowerCase();

function grantsMigration(): string {
  const file = readdirSync(dir).find((f) => f.endsWith("_explicit_grants.sql"));
  if (!file) throw new Error("explicit grants migration missing");
  return readFileSync(path.join(dir, file), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
}

const tables = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/g)].map((m) => m[1]);

type Grant = { privs: string[]; tables: string[] | "all"; roles: string[] };
const grants: Grant[] = [...sql.matchAll(/grant ([^;]+?) on (?!function)(all tables in schema public|[\w., ]+?) to ([\w, ]+);/g)].map((m) => ({
  privs: m[1].replace(/\([^)]*\)/g, "").split(",").map((p) => p.trim()),
  tables: m[2] === "all tables in schema public" ? "all" : m[2].split(",").map((t) => t.trim().replace(/^public\./, "")),
  roles: m[3].split(",").map((r) => r.trim()),
}));

function privsOf(role: string, table: string): Set<string> {
  const out = new Set<string>();
  for (const g of grants) {
    if (!g.roles.includes(role)) continue;
    if (g.tables !== "all" && !g.tables.includes(table)) continue;
    g.privs.forEach((p) => out.add(p));
  }
  return out;
}

const policies = [...sql.matchAll(/create policy \w+ on public\.(\w+) for (select|insert|update|delete) (?:to [\w, ]+ )?(using|with check) \((.*?)\);/g)].map((m) => ({
  table: m[1],
  cmd: m[2],
  ownerOnly: m[4].includes("auth.uid()"),
}));
const selectPolicies = policies.filter((p) => p.cmd === "select");
const publicRead = [...new Set(selectPolicies.filter((p) => !p.ownerOnly).map((p) => p.table))];
const ownerRead = [...new Set(selectPolicies.filter((p) => p.ownerOnly).map((p) => p.table))];
const withPolicy = new Set(policies.map((p) => p.table));

describe("table grants (Data API exposure)", () => {
  it("parses the schema", () => {
    expect(tables.length).toBeGreaterThan(20);
    expect(publicRead).toContain("countries");
    expect(ownerRead).toContain("interests");
  });

  it("worker (service_role) can read and write every table", () => {
    for (const t of tables) {
      expect([...privsOf("service_role", t)].sort(), t).toEqual(["delete", "insert", "select", "update"]);
    }
  });

  it("public-read tables are selectable by anon and authenticated", () => {
    for (const t of publicRead) {
      expect(privsOf("anon", t).has("select"), `anon ${t}`).toBe(true);
      expect(privsOf("authenticated", t).has("select"), `authenticated ${t}`).toBe(true);
    }
  });

  it("owner-only tables are selectable by authenticated, never by anon", () => {
    for (const t of ownerRead) {
      expect(privsOf("authenticated", t).has("select"), t).toBe(true);
      expect(privsOf("anon", t).size, `anon ${t}`).toBe(0);
    }
  });

  it("anon never gets write privileges", () => {
    for (const t of tables) {
      for (const p of ["insert", "update", "delete"]) expect(privsOf("anon", t).has(p), `anon ${p} ${t}`).toBe(false);
    }
  });

  it("users can follow and unfollow (interests insert/delete)", () => {
    const p = privsOf("authenticated", "interests");
    expect(p.has("insert")).toBe(true);
    expect(p.has("delete")).toBe(true);
  });

  it("users can add and remove their own watchlist items, never edit them", () => {
    expect(ownerRead).toContain("watchlist_items");
    const p = privsOf("authenticated", "watchlist_items");
    expect([...p].sort()).toEqual(["delete", "insert", "select"]);
    expect(privsOf("anon", "watchlist_items").size).toBe(0);
    const own = policies.filter((x) => x.table === "watchlist_items");
    expect(own.map((x) => x.cmd).sort()).toEqual(["delete", "insert", "select"]);
    expect(own.every((x) => x.ownerOnly)).toBe(true);
  });

  it("sign-up fields on profiles (username, birth date, gender) are never user-editable", () => {
    const colGrants = [...sql.matchAll(/grant update \(([^)]*)\) on public\.profiles to [\w, ]+;/g)].map((m) => m[1]);
    for (const cols of colGrants) for (const c of ["username", "birth_date", "gender"]) expect(cols, cols).not.toContain(c);
    expect(sql).toMatch(/alter table public\.profiles add column username text/);
    expect(sql).toMatch(/alter table public\.profiles add column birth_date date/);
    expect(sql).toMatch(/alter table public\.profiles add column gender text/);
  });

  it("subscription plan on profiles defaults to free and is never user-editable (admin sets it by SQL)", () => {
    expect(sql).toMatch(/alter table public\.profiles add column plan text not null default 'free' check \(plan in \('free', ?'subscriber'\)\)/);
    const colGrants = [...sql.matchAll(/grant update \(([^)]*)\) on public\.profiles to [\w, ]+;/g)].map((m) => m[1]);
    for (const cols of colGrants) expect(cols, cols).not.toContain("plan");
    // 사용자가 profiles 행을 직접 만들 수도 없다 (가입 트리거만 만든다)
    expect(privsOf("authenticated", "profiles").has("insert")).toBe(false);
    expect(sql).not.toMatch(/grant update on public\.profiles/);
  });

  it("article text (publisher feed excerpt) is not readable through the Data API — copyright", () => {
    const file = readdirSync(dir).find((f) => f.endsWith("_hide_article_text.sql"));
    expect(file, "hide-article-text migration").toBeTruthy();
    const m = readFileSync(path.join(dir, file!), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
    const revokeAt = m.indexOf("revoke select on public.articles from anon, authenticated;");
    expect(revokeAt, "table-level select revoked").toBeGreaterThanOrEqual(0);
    const g = /grant select \(([^)]*)\) on public\.articles to anon, authenticated;/.exec(m);
    expect(g, "column-level grant").not.toBeNull();
    expect(g!.index).toBeGreaterThan(revokeAt);
    const cols = g![1].split(",").map((c) => c.trim());
    expect(cols).not.toContain("text");
    // 앱이 읽는 칸은 모두 열려 있어야 한다 (lib/repositories/supabase.ts ARTICLE_COLS)
    const repo = readFileSync(path.resolve(import.meta.dirname, "../../lib/repositories/supabase.ts"), "utf8");
    // 관계 묶음(article_countries(...) 등)은 다른 표라 빼고 articles 칸만
    let colsExpr = /const ARTICLE_COLS =\s*"([^"]*)"/.exec(repo)![1];
    while (/\w+\([^()]*\)/.test(colsExpr)) colsExpr = colsExpr.replace(/\w+\([^()]*\)/g, "");
    const used = colsExpr.split(",").map((c) => c.trim()).filter(Boolean);
    expect(used).toContain("title");
    for (const c of used) expect(cols, c).toContain(c);
    expect(repo).not.toMatch(/ARTICLE_COLS\},text/);
    // 이 마이그레이션 뒤에 표 전체 select를 다시 주지 않는다
    const later = readdirSync(dir).filter((f) => f.endsWith(".sql") && f > file!).map((f) => readFileSync(path.join(dir, f), "utf8").toLowerCase());
    for (const s of later) expect(s).not.toMatch(/grant select on[^;]*public\.articles[^;]*to[^;]*anon/);
  });

  it("authenticated writes only where an RLS policy allows that command", () => {
    for (const t of tables) {
      for (const cmd of ["insert", "update", "delete"]) {
        if (!privsOf("authenticated", t).has(cmd)) continue;
        expect(policies.some((p) => p.table === t && p.cmd === cmd), `authenticated ${cmd} ${t} has no policy`).toBe(true);
      }
    }
  });

  it("tables without any policy are not exposed to anon or authenticated", () => {
    for (const t of tables.filter((x) => !withPolicy.has(x))) {
      expect(privsOf("anon", t).size, `anon ${t}`).toBe(0);
      expect(privsOf("authenticated", t).size, `authenticated ${t}`).toBe(0);
    }
  });

  it("drops broad default privileges before granting (old projects auto-grant everything)", () => {
    const g = grantsMigration();
    const revokeAt = g.indexOf("revoke all on all tables in schema public from anon, authenticated;");
    expect(revokeAt, "revoke all tables").toBeGreaterThanOrEqual(0);
    expect(g.indexOf("grant select on", revokeAt), "grants come after the revoke").toBeGreaterThan(revokeAt);
    expect(g).toMatch(/alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;/);
    expect(g).toMatch(/alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;/);
  });

  it("re-grants the column-limited updates after the revoke", () => {
    const g = grantsMigration();
    const after = g.slice(g.indexOf("revoke all on all tables in schema public from anon, authenticated;"));
    expect(after).toMatch(/grant update \(read_at\) on public\.notifications to authenticated;/);
    expect(after).toMatch(/grant update \(include_indirect, high_importance_only, notifications_enabled\) on public\.interests to authenticated;/);
    expect(after).toMatch(/grant update \(display_language, timezone\) on public\.profiles to authenticated;/);
  });

  it("signed-in users can call my_feed", () => {
    expect(/grant execute on function public\.my_feed\([^)]*\) to authenticated;/.test(sql)).toBe(true);
  });
});
