import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEGACY_MEMBER_CUTOFF } from "@/lib/auth/member";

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

// 마이그레이션을 순서대로 적용한다: grant는 더하고 revoke는 뺀다(표 단위·칸 단위 모두 표 권한으로 본다).
const ALL = ["select", "insert", "update", "delete"];
const privMap = new Map<string, Set<string>>();
const key = (role: string, table: string) => `${role}|${table}`;
for (const m of sql.matchAll(/(grant|revoke) ([^;]+?) on (?!function)(all tables in schema public|[\w., ]+?) (to|from) ([\w, ]+);/g)) {
  const list = m[2].replace(/\([^)]*\)/g, "").split(",").map((x) => x.trim());
  const privs = list.includes("all") ? ALL : list;
  const targets = m[3] === "all tables in schema public" ? tables : m[3].split(",").map((t) => t.trim().replace(/^public\./, ""));
  for (const role of m[5].split(",").map((r) => r.trim()))
    for (const t of targets) {
      const set = privMap.get(key(role, t)) ?? new Set<string>();
      for (const pv of privs) if (m[1] === "grant") set.add(pv); else set.delete(pv);
      privMap.set(key(role, t), set);
    }
}

function privsOf(role: string, table: string): Set<string> {
  return new Set(privMap.get(key(role, table)) ?? []);
}

// 정책도 순서대로: drop policy로 지운 정책은 빠진다
type Policy = { name: string; table: string; cmd: string; ownerOnly: boolean; memberOnly: boolean };
const policyMap = new Map<string, Policy>();
for (const m of sql.matchAll(/drop policy (?:if exists )?(\w+) on public\.(\w+);|create policy (\w+) on public\.(\w+) for (select|insert|update|delete) (?:to [\w, ]+ )?(?:using|with check) \((.*?)\);/g)) {
  if (m[1]) policyMap.delete(`${m[2]}.${m[1]}`);
  else policyMap.set(`${m[4]}.${m[3]}`, { name: m[3], table: m[4], cmd: m[5], ownerOnly: m[6].includes("auth.uid()"), memberOnly: m[6].includes("is_member()") });
}
const policies = [...policyMap.values()];
const selectPolicies = policies.filter((p) => p.cmd === "select");
const publicRead = [...new Set(selectPolicies.filter((p) => !p.ownerOnly && !p.memberOnly).map((p) => p.table))];
const ownerRead = [...new Set(selectPolicies.filter((p) => p.ownerOnly).map((p) => p.table))];
const memberRead = [...new Set(selectPolicies.filter((p) => p.memberOnly).map((p) => p.table))];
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

  it("news·analysis·market tables are members-only (approved accounts): anon nothing, authenticated select via is_member()", () => {
    const expected = ["analysis_runs", "article_countries", "article_entities", "article_localizations", "article_matches", "articles", "market_bars", "predictions"];
    // 개인 표(자기 행 + 승인 회원, 20261129010000_personal_member_only.sql)는 rls-policies.test.ts에서 따로 본다
    const personal = ["feed_items", "notifications"];
    expect(memberRead.filter((t) => !personal.includes(t)).sort()).toEqual(expected);
    for (const t of expected) {
      expect(privsOf("anon", t).size, `anon ${t}`).toBe(0);
      expect([...privsOf("authenticated", t)], `authenticated ${t}`).toEqual(["select"]);
      expect(publicRead, t).not.toContain(t);
    }
    // 카탈로그(나라·대상·별칭·관계·종목 목록)는 기사 내용이 아니라 그대로 공개
    for (const t of ["countries", "entities", "entity_aliases", "entity_relations", "instruments"]) expect(publicRead, t).toContain(t);
  });

  it("is_member() = the caller's own approval in Supabase Auth (app_metadata.member_status, same legacy cutoff as lib/auth/member.ts)", () => {
    const fn = /create or replace function public\.is_member\(\) returns boolean language sql stable security definer set search_path = public as \$\$(.*?)\$\$;/.exec(sql);
    expect(fn, "is_member function").not.toBeNull();
    const body = fn![1];
    expect(body).toMatch(/from auth\.users u where u\.id = auth\.uid\(\)/);
    expect(body).toMatch(/u\.raw_app_meta_data ->> 'member_status'/);
    expect(body).toMatch(/= 'approved'/);
    const cutoff = /u\.created_at < timestamptz '([^']+)'/.exec(body)?.[1];
    expect(cutoff && new Date(cutoff.replace(" ", "T")).toISOString()).toBe(new Date(LEGACY_MEMBER_CUTOFF).toISOString());
    expect(sql).toMatch(/revoke all on function public\.is_member\(\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function public\.is_member\(\) to authenticated;/);
  });

  it("approval·role·identity live in Auth app_metadata (server-only), not in user-editable profile columns", () => {
    const m = readFileSync(path.join(dir, readdirSync(dir).find((f) => f.endsWith("_member_approval.sql"))!), "utf8").toLowerCase();
    expect(m).not.toMatch(/alter table public\.profiles/);
    const colGrants = [...sql.matchAll(/grant update \(([^)]*)\) on public\.profiles to [\w, ]+;/g)].map((x) => x[1]);
    for (const cols of colGrants) expect(cols.split(",").map((c) => c.trim()).sort()).toEqual(["display_language", "timezone"]);
  });

  it("article text: still hidden from the public (anon), readable by members for the article page", () => {
    expect(privsOf("anon", "articles").size).toBe(0);
    expect(privsOf("authenticated", "articles").has("select")).toBe(true);
    const repo = readFileSync(path.resolve(import.meta.dirname, "../../lib/repositories/supabase.ts"), "utf8");
    expect(repo).toMatch(/ARTICLE_COLS\},text/);
  });

  it("authenticated writes only where an RLS policy allows that command", () => {
    for (const t of tables) {
      for (const cmd of ["insert", "update", "delete"]) {
        if (!privsOf("authenticated", t).has(cmd)) continue;
        expect(policies.some((p) => p.table === t && p.cmd === cmd), `authenticated ${cmd} ${t} has no policy`).toBe(true);
      }
    }
  });

  it("account recovery requests (account_requests) are server-only: RLS on, no anon/authenticated access", () => {
    expect(tables).toContain("account_requests");
    expect(sql).toMatch(/alter table public\.account_requests enable row level security;/);
    expect(privsOf("anon", "account_requests").size).toBe(0);
    expect(privsOf("authenticated", "account_requests").size).toBe(0);
    expect(withPolicy.has("account_requests")).toBe(false);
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

  it("login attempt counters (reserve/refund_login_attempt) are server-only: security definer, empty search_path, service_role only", () => {
    for (const fn of ["reserve_login_attempt", "refund_login_attempt"]) {
      expect(sql, fn).toContain(`create or replace function public.${fn}(p_user uuid, p_max int) returns int language plpgsql security definer set search_path = ''`);
      expect(sql, fn).toContain(`revoke all on function public.${fn}(uuid, int) from public, anon, authenticated`);
      expect(sql, fn).toContain(`grant execute on function public.${fn}(uuid, int) to service_role`);
    }
  });

  it("signed-in users can call my_feed", () => {
    expect(/grant execute on function public\.my_feed\([^)]*\) to authenticated;/.test(sql)).toBe(true);
  });
});
