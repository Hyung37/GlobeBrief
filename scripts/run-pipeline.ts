/**
 * News pipeline worker (TRD §7). Runs outside web requests (GitHub Actions schedule / manual).
 *
 *   npm run pipeline -- --once --dry-run                 # fetch + plan only: no DB writes, no AI calls
 *   npm run pipeline -- --once --dry-run --provider fixture
 *   npm run pipeline -- --once                           # live: requires DATA_MODE=live + env below
 *   npm run pipeline -- --once --suppress-notifications  # bulk / first backfill
 *
 * Live env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AI_SERVICE_URL, AI_SERVICE_TOKEN,
 * AI_MAX_ARTICLES_PER_RUN (20), AI_MAX_ARTICLES_PER_DAY (100), AI_DAILY_TOKEN_BUDGET (100000).
 */
import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AnalyzeRequest, AnalyzeResponse } from "../lib/contracts/ai";
import { normalizeUrl } from "../lib/pipeline/url";
import { cpLength, cpSlice } from "../lib/pipeline/text";
import { validateAnalysis } from "../lib/pipeline/validate";
import { withoutTranslatedText } from "../lib/news/display";
import { assignCluster, type ClusterState } from "../lib/pipeline/cluster";
import { decideDelivery, type DeliveryInterest } from "../lib/pipeline/delivery";
import { callAnalyze, AiCallError } from "../lib/pipeline/ai-client";
import { afterFailure, nextRetryAt } from "../lib/pipeline/retry";
import { gdeltProvider } from "../lib/providers/news/gdelt";
import { combineProviders, rssProvider } from "../lib/providers/news/rss";
import { fixtureNewsProvider } from "../lib/providers/news/fixture";
import type { NewsProvider, RawArticle } from "../lib/providers/news/types";

const PROMPT_VERSION = "article-v2"; // services/ai/app/schemas.py와 같아야 한다 (v2: 제목만 번역)
const MAX_TEXT = 8000;
const BACKFILL_HOURS = 24;
const OVERLAP_MIN = 30;
const EST_TOKENS_PER_ARTICLE = 3000;

const args = new Set(process.argv.slice(2));
const argValue = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const DRY = args.has("--dry-run");
const SUPPRESS = args.has("--suppress-notifications");
const providerName = argValue("--provider") ?? process.env.NEWS_PROVIDER ?? "gdelt";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));

function oneProvider(name: string): NewsProvider {
  if (name === "gdelt") return gdeltProvider();
  if (name === "rss") return rssProvider();
  if (name === "fixture") {
    if (!DRY) throw new Error("fixture provider is synthetic: allowed only with --dry-run");
    return fixtureNewsProvider;
  }
  throw new Error(`unknown NEWS_PROVIDER ${name}`);
}

/** NEWS_PROVIDER may list several sources, e.g. "rss,gdelt". */
function provider(): NewsProvider {
  const names = providerName.split(",").map((s) => s.trim()).filter(Boolean);
  return names.length === 1 ? oneProvider(names[0]) : combineProviders(names.map(oneProvider));
}

interface Prepared extends RawArticle {
  canonical_url: string;
  url_hash: string;
  content_hash: string;
}

function prepare(raw: RawArticle[]): { items: Prepared[]; invalid: number; duplicates: number } {
  const seen = new Set<string>();
  const items: Prepared[] = [];
  let invalid = 0;
  let duplicates = 0;
  for (const r of raw) {
    let canonical: string;
    try {
      canonical = normalizeUrl(r.url);
    } catch {
      invalid++;
      continue;
    }
    const url_hash = sha256(canonical);
    if (seen.has(url_hash)) {
      duplicates++;
      continue;
    }
    seen.add(url_hash);
    const text = r.text ? cpSlice(r.text, 0, MAX_TEXT) : null;
    items.push({ ...r, text, canonical_url: canonical, url_hash, content_hash: sha256(`${r.title}\n${text ?? ""}`) });
  }
  return { items, invalid, duplicates };
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

async function must<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`DB: ${error.message}`);
  return data as T;
}

// ───────────────────────── Ingest ─────────────────────────

async function ingest(db: SupabaseClient, src: NewsProvider, runId: string) {
  const cur = await must<{ cursor: string } | null>(db.from("source_cursors").select("cursor").eq("source", src.name).maybeSingle());
  const until = new Date();
  const since = cur ? new Date(Date.parse(cur.cursor) - OVERLAP_MIN * 60_000) : new Date(until.getTime() - BACKFILL_HOURS * 3600_000);
  const fetched = await src.fetch({ since, until });
  const { items, invalid, duplicates } = prepare(fetched.articles);

  let inserted = 0;
  for (const a of items) {
    const row = await must<{ id: string }[]>(
      db
        .from("articles")
        .upsert(
          {
            canonical_url: a.canonical_url,
            url_hash: a.url_hash,
            source: a.source,
            source_country: a.source_country,
            original_language: a.language,
            category: a.category,
            title: a.title,
            published_at: a.published_at,
            source_seen_at: a.seen_at,
            content_hash: a.content_hash,
            analysis_basis: a.basis,
            text: a.text,
            image_url: a.image_url,
          },
          { onConflict: "url_hash", ignoreDuplicates: true },
        )
        .select("id"),
    );
    if (!row.length) continue; // already known: no re-analysis for the same URL
    inserted++;
    const id = row[0].id;
    if (a.query_country) {
      await must(db.from("article_countries").upsert({ article_id: id, country_code: a.query_country, role: "participant", source: "source_query" }, { ignoreDuplicates: true }));
    }
    await must(
      db.from("processing_jobs").upsert(
        { job_key: `analyze:${id}:${a.content_hash}:${PROMPT_VERSION}`, type: "analyze", payload_ref: id },
        { onConflict: "job_key", ignoreDuplicates: true },
      ),
    );
  }

  // Advance the cursor only after articles and their jobs are stored (TRD §7.1-12).
  if (fetched.errors.length === 0) {
    await must(db.from("source_cursors").upsert({ source: src.name, cursor: until.toISOString(), updated_at: new Date().toISOString() }));
  }
  const counts = { fetched: fetched.articles.length, prepared: items.length, inserted, invalid, duplicates, saturated: fetched.saturated, errors: fetched.errors };
  await must(db.from("pipeline_runs").update({ cursor_before: cur?.cursor ?? null, cursor_after: until.toISOString(), counts_json: counts }).eq("id", runId));
  log("ingest", counts);
  return counts;
}

// ───────────────────────── Analyze ─────────────────────────

interface EntityRow { id: string; type: AnalyzeRequest["candidate_entities"][number]["type"]; name_ko: string; name_en: string; country_code: string | null; entity_aliases: { alias: string }[] }
interface RelationRow { id: string; from_entity_id: string; to_entity_id: string; relation_type: string; scope_json: Record<string, unknown>; evidence_text: string; valid_from: string | null; valid_to: string | null }

async function catalog(db: SupabaseClient) {
  const entities = await must<EntityRow[]>(db.from("entities").select("id,type,name_ko,name_en,country_code,entity_aliases(alias)").eq("active", true).limit(20));
  // Only approved, non-synthetic relations may support live alerts (TRD §5.3).
  const relations = await must<RelationRow[]>(db.from("entity_relations").select("*").eq("approved", true).eq("synthetic", false).limit(50));
  const relationVersion = sha256(JSON.stringify(relations.map((r) => [r.id, r.valid_from, r.valid_to, r.scope_json]))).slice(0, 12);
  return { entities, relations, relationVersion };
}

async function analyzeOne(
  db: SupabaseClient,
  job: { id: string; attempts: number; payload_ref: string },
  cat: Awaited<ReturnType<typeof catalog>>,
  ai: { url: string; token: string },
  limits: { maxPerDay: number; tokenBudget: number },
) {
  const art = await must<{ id: string; title: string; text: string | null; original_language: "ko" | "en"; analysis_basis: AnalyzeRequest["article"]["analysis_basis"]; published_at: string | null; source_seen_at: string | null; first_seen_at: string; content_hash: string } | null>(
    db.from("articles").select("id,title,text,original_language,analysis_basis,published_at,source_seen_at,first_seen_at,content_hash").eq("id", job.payload_ref).maybeSingle(),
  );
  if (!art) return finish(db, job.id, "dead", "ARTICLE_MISSING");

  const reserved = await must<boolean>(
    db.rpc("reserve_usage", { p_provider: "ai", p_articles: 1, p_tokens: EST_TOKENS_PER_ARTICLE, p_max_articles: limits.maxPerDay, p_max_tokens: limits.tokenBudget }),
  );
  if (!reserved) {
    // Over budget: keep the article visible, defer analysis (TRD §16.1).
    await must(db.from("articles").update({ analysis_status: "disabled" }).eq("id", art.id));
    return finish(db, job.id, "skipped_budget", "BUDGET");
  }

  const req: AnalyzeRequest = {
    request_id: job.id,
    article: { id: art.id, language: art.original_language, title: art.title, text: art.text, analysis_basis: art.analysis_basis, published_at: art.published_at },
    target_languages: ["ko", "en"],
    candidate_entities: cat.entities.map((e) => ({ id: e.id, type: e.type, name: e.name_ko, aliases: [e.name_en, ...e.entity_aliases.map((a) => a.alias)], country_code: e.country_code })),
    approved_relations: cat.relations.map((r) => ({ id: r.id, from_entity_id: r.from_entity_id, to_entity_id: r.to_entity_id, relation_type: r.relation_type, scope: r.scope_json, evidence_text: r.evidence_text, valid_from: r.valid_from, valid_to: r.valid_to })),
    prompt_version: PROMPT_VERSION,
  };

  let raw: unknown;
  try {
    raw = await callAnalyze(req, ai);
  } catch (e) {
    await must(db.rpc("settle_usage", { p_provider: "ai", p_reserved_tokens: EST_TOKENS_PER_ARTICLE, p_used_tokens: 0, p_completed: false }));
    const err = e instanceof AiCallError ? e : new AiCallError("retryable", "AI_UNKNOWN");
    const status = afterFailure(err.kind, job.attempts);
    if (err.kind === "disabled") await must(db.from("articles").update({ analysis_status: "disabled" }).eq("id", art.id));
    if (status === "dead") await must(db.from("articles").update({ analysis_status: "failed" }).eq("id", art.id));
    return finish(db, job.id, status, err.code, new Date(nextRetryAt(job.attempts, Date.now(), err.retryAfterSec)).toISOString());
  }

  const check = validateAnalysis(req, raw);
  const res = raw as AnalyzeResponse;
  const tokens = (res?.usage?.input_tokens ?? 0) + (res?.usage?.output_tokens ?? 0);
  await must(db.rpc("settle_usage", { p_provider: "ai", p_reserved_tokens: EST_TOKENS_PER_ARTICLE, p_used_tokens: tokens, p_completed: true }));

  if (!check.ok || res.validation?.status !== "passed") {
    // Evidence/structure failure: keep the article, publish nothing, don't alert (TRD §16.3).
    await must(
      db.from("analysis_runs").insert({
        article_id: art.id, content_hash: art.content_hash, model: res?.model ?? "unknown", prompt_version: PROMPT_VERSION,
        relation_version: cat.relationVersion, status: "validation_failed", input_tokens: res?.usage?.input_tokens ?? null,
        output_tokens: res?.usage?.output_tokens ?? null, error_code: "VALIDATION", validation_issues: [...check.issues, ...(res?.validation?.issues ?? [])],
      }),
    );
    const status = afterFailure("retryable", job.attempts);
    if (status === "dead") await must(db.from("articles").update({ analysis_status: "failed" }).eq("id", art.id));
    log("validation_failed", { article: art.id, issues: check.issues.map((i) => i.code) });
    return finish(db, job.id, status, "VALIDATION", new Date(nextRetryAt(job.attempts, Date.now())).toISOString());
  }

  // 번역 본문은 저장하지 않는다(제목만) — 기사 저작권, lib/news/display.ts
  const stored = withoutTranslatedText(res);
  const run = await must<{ id: string }>(
    db
      .from("analysis_runs")
      .insert({
        article_id: art.id, content_hash: art.content_hash, model: res.model, prompt_version: res.prompt_version,
        relation_version: cat.relationVersion, status: "succeeded", input_tokens: res.usage.input_tokens,
        output_tokens: res.usage.output_tokens, result_json: stored,
      })
      .select("id")
      .single(),
  );
  const ev = new Map(res.evidence.map((e) => [e.id, e]));
  const evs = (refs: string[]) => refs.map((r) => ev.get(r)).filter(Boolean);

  for (const s of res.summaries) {
    const t = stored.translations.find((x) => x.language === s.language);
    await must(db.from("article_localizations").insert({
      article_id: art.id, analysis_id: run.id, language: s.language,
      translated_title: t?.title ?? (s.language === art.original_language ? art.title : s.title),
      summary_json: { title: s.title, key_points: s.key_points }, translated_excerpt: null,
    }));
  }
  if (res.entities.length) {
    await must(db.from("article_entities").insert(res.entities.map((e) => ({ analysis_id: run.id, entity_id: e.entity_id, role: e.role, evidence_json: evs(e.evidence_refs) }))));
  }
  if (res.matches.length) {
    await must(db.from("article_matches").insert(res.matches.map((m) => ({
      analysis_id: run.id, target_entity_id: m.target_entity_id, relation_type: m.type, relevance: m.relevance,
      importance: m.importance, explanation: m.explanation, evidence_json: evs(m.article_evidence_refs),
      kb_relation_ids: m.relation_ids, validation_status: "passed",
    }))));
  }
  // Analysis-derived countries replace the provisional source-query hint.
  await must(db.from("article_countries").delete().eq("article_id", art.id));
  if (res.countries.length) {
    await must(db.from("article_countries").insert(res.countries.map((c) => ({ article_id: art.id, country_code: c.code, role: c.role, evidence: evs(c.evidence_refs), source: "analysis" }))));
  }
  await must(db.from("articles").update({ latest_analysis_id: run.id, analysis_status: "ready", updated_at: new Date().toISOString() }).eq("id", art.id));

  await clusterAndDeliver(db, art, run.id, res);
  return finish(db, job.id, "succeeded", null);
}

async function clusterAndDeliver(
  db: SupabaseClient,
  art: { id: string; first_seen_at: string; published_at: string | null; source_seen_at: string | null },
  analysisId: string,
  res: AnalyzeResponse,
) {
  // Re-analysis of an article already in a cluster never creates a second membership or alert.
  const member = await must<{ cluster_id: string; novelty_key: string } | null>(db.from("cluster_members").select("cluster_id,novelty_key").eq("article_id", art.id).maybeSingle());
  let assignment = null as ReturnType<typeof assignCluster>["assignment"];
  if (member) {
    const c = await must<{ facts: Record<string, string>; canonical_event_json: { novelty_seen?: Record<string, string> } }>(db.from("story_clusters").select("facts,canonical_event_json").eq("id", member.cluster_id).single());
    assignment = { cluster_id: member.cluster_id, novelty_key: member.novelty_key, certain: true, novelty_first_seen_at: c.canonical_event_json.novelty_seen?.[member.novelty_key] ?? art.first_seen_at };
  } else if (res.event) {
    const { eventKey } = await import("../lib/pipeline/cluster");
    const key = eventKey(res.event);
    const rows = key
      ? await must<{ id: string; event_key: string; occurred_at: string | null; facts: Record<string, string>; canonical_event_json: { novelty_seen?: Record<string, string>; latest?: string } }[]>(db.from("story_clusters").select("*").eq("event_key", key))
      : [];
    const states: ClusterState[] = rows.map((r) => ({ id: r.id, event_key: r.event_key, occurred_at: r.occurred_at, facts: r.facts, latest_novelty_key: r.canonical_event_json.latest ?? "base", novelty_seen: r.canonical_event_json.novelty_seen ?? {} }));
    const out = assignCluster(res.event, states, () => randomUUID(), art.first_seen_at);
    assignment = out.assignment;
    if (out.updated) {
      const u = out.updated;
      await must(db.from("story_clusters").upsert({
        id: u.id, event_key: u.event_key, occurred_at: u.occurred_at, facts: u.facts,
        canonical_event_json: { ...res.event, novelty_seen: u.novelty_seen, latest: u.latest_novelty_key },
        last_material_update_at: new Date().toISOString(),
      }));
    }
    if (assignment) {
      await must(db.from("cluster_members").insert({
        cluster_id: assignment.cluster_id, article_id: art.id, novelty_key: assignment.novelty_key,
        novelty_status: out.updated ? (assignment.novelty_key === "base" ? "base" : "new_fact") : "repeat",
      }));
    }
  }

  const linkedIds = res.matches.filter((m) => m.type === "direct" || m.type === "indirect").map((m) => m.target_entity_id);
  if (!linkedIds.length) return;
  // Latest interest settings are read right before writing; apply_delivery re-checks inside the transaction.
  const interests = await must<DeliveryInterest[]>(db.from("interests").select("id,user_id,entity_id,include_indirect,high_importance_only,notifications_enabled,created_at").in("entity_id", linkedIds));
  const out = decideDelivery({
    article: art,
    analysis_id: analysisId,
    matches: res.matches.map((m) => ({ ...m, validated: true })),
    interests,
    cluster: assignment,
    suppress_notifications: SUPPRESS,
  });
  const byId = new Map(interests.map((i) => [i.id, i]));
  const notifications = out.notifications.map((n) => ({
    ...n,
    reason: {
      ...n.reason,
      entities: n.interest_ids.map((iid) => ({ interest_id: iid, entity_id: byId.get(iid)!.entity_id, type: res.matches.find((m) => m.target_entity_id === byId.get(iid)!.entity_id)!.type })),
    },
  }));
  const applied = await must<{ feed: number; notifications: number }>(db.rpc("apply_delivery", { p_feed: out.feed, p_notifications: notifications }));
  log("delivery", { article: art.id, ...applied });
}

async function finish(db: SupabaseClient, jobId: string, status: string, error: string | null, nextRetry?: string) {
  await must(db.from("processing_jobs").update({ status, error_code: error, lease_owner: null, lease_until: null, updated_at: new Date().toISOString(), ...(nextRetry ? { next_retry_at: nextRetry } : {}) }).eq("id", jobId));
  return status;
}

// ───────────────────────── Main ─────────────────────────

async function dryRun() {
  const src = provider();
  const until = new Date();
  const since = new Date(until.getTime() - BACKFILL_HOURS * 3600_000);
  log("dry_run_start", { provider: src.name, since: since.toISOString(), until: until.toISOString() });
  const fetched = await src.fetch({ since, until });
  const { items, invalid, duplicates } = prepare(fetched.articles);
  const byLang = items.reduce<Record<string, number>>((m, a) => ((m[a.language] = (m[a.language] ?? 0) + 1), m), {});
  const byBasis = items.reduce<Record<string, number>>((m, a) => ((m[a.basis] = (m[a.basis] ?? 0) + 1), m), {});
  const maxPerRun = Number(process.env.AI_MAX_ARTICLES_PER_RUN ?? 20);
  log("dry_run_plan", {
    fetched: fetched.articles.length,
    unique: items.length,
    invalid_urls: invalid,
    duplicates,
    saturated: fetched.saturated,
    errors: fetched.errors,
    by_language: byLang,
    by_basis: byBasis,
    would_analyze_this_run: Math.min(items.length, maxPerRun),
    missing_published_at: items.filter((a) => !a.published_at).length,
    sample: items.slice(0, 3).map((a) => ({ title: a.title.slice(0, 80), lang: a.language, source: a.source, chars: a.text ? cpLength(a.text) : 0 })),
    note: "dry-run: no DB writes, no AI calls, no notifications",
  });
  return fetched.errors.length && !items.length ? 2 : 0;
}

async function live() {
  if (process.env.DATA_MODE !== "live") throw new Error("pipeline writes require DATA_MODE=live (use --dry-run otherwise)");
  const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const src = provider();
  const run = await must<{ id: string }>(db.from("pipeline_runs").insert({ source: src.name }).select("id").single());
  let status = "succeeded";
  try {
    const ing = await ingest(db, src, run.id);
    if (ing.errors.length) status = "partial";

    const maxPerRun = Number(process.env.AI_MAX_ARTICLES_PER_RUN ?? 20);
    const limits = { maxPerDay: Number(process.env.AI_MAX_ARTICLES_PER_DAY ?? 100), tokenBudget: Number(process.env.AI_DAILY_TOKEN_BUDGET ?? 100_000) };
    const aiUrl = process.env.AI_SERVICE_URL;
    const aiToken = process.env.AI_SERVICE_TOKEN;
    if (!aiUrl || !aiToken) {
      log("analysis_skipped", { reason: "AI_SERVICE_URL/AI_SERVICE_TOKEN not set (live + AI off)" });
    } else {
      const cat = await catalog(db);
      const owner = `run-${run.id}`;
      const jobs = await must<{ id: string; attempts: number; payload_ref: string }[]>(db.rpc("claim_jobs", { p_owner: owner, p_type: "analyze", p_limit: maxPerRun, p_lease_seconds: 600 }));
      const results: Record<string, number> = {};
      for (const job of jobs) {
        const s = await analyzeOne(db, job, cat, { url: aiUrl, token: aiToken }, limits).catch(async (e) => {
          log("job_error", { job: job.id, error: e instanceof Error ? e.message : String(e) });
          return finish(db, job.id, afterFailure("retryable", job.attempts), "WORKER_ERROR", new Date(nextRetryAt(job.attempts, Date.now())).toISOString());
        });
        results[s] = (results[s] ?? 0) + 1;
      }
      log("analysis", { claimed: jobs.length, results });
    }
  } catch (e) {
    status = "failed";
    log("pipeline_error", { error: e instanceof Error ? e.message : String(e) });
  } finally {
    await db.from("pipeline_runs").update({ status, ended_at: new Date().toISOString() }).eq("id", run.id);
  }
  return status === "failed" ? 1 : 0;
}

(DRY ? dryRun() : live())
  .then((code) => process.exit(code))
  .catch((e) => {
    log("fatal", { error: e instanceof Error ? e.message : String(e) });
    process.exit(1);
  });
