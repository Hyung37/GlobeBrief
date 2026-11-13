"use client";
import type { FeedItem, Interest, MatchedInterest, NotificationItem, Preferences } from "../contracts/domain";
import { MAX_INTERESTS_PER_USER } from "../contracts/domain";
import { DEMO_STORAGE_KEY } from "../public-config";
import { BASE_DEMO_ARTICLES, INCOMING_DEMO_ARTICLES, demoNow, demoTimes, toCard } from "../demo/model";
import { DEMO_ARTICLE_BY_ID, type DemoArticle } from "@/fixtures/demo/articles";
import { ENTITY_BY_ID } from "@/fixtures/demo/catalog";
import { decideDelivery, type DeliveryInterest } from "../pipeline/delivery";
import { assignCluster, type ClusterState } from "../pipeline/cluster";
import { apiFetch, ApiClientError } from "./api";

export type InterestSettings = Pick<Interest, "include_indirect" | "high_importance_only" | "notifications_enabled">;

/** Same operations as /api/me/*, so pages don't care which mode they run in. */
export interface PersonalClient {
  kind: "demo" | "live";
  listInterests(): Promise<Interest[]>;
  createInterest(entity_id: string, s: InterestSettings): Promise<Interest>;
  updateInterest(id: string, s: Partial<InterestSettings>): Promise<Interest>;
  deleteInterest(id: string): Promise<void>;
  listFeed(entity_id?: string): Promise<FeedItem[]>;
  listNotifications(): Promise<{ items: NotificationItem[]; unread_count: number }>;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
  getPreferences(): Promise<Preferences>;
  updatePreferences(p: Partial<Preferences>): Promise<Preferences>;
}

// ───────────────────────── Live ─────────────────────────

export const livePersonalClient: PersonalClient = {
  kind: "live",
  listInterests: async () => (await apiFetch<Interest[]>("/api/me/interests")).data,
  createInterest: async (entity_id, s) =>
    (await apiFetch<Interest>("/api/me/interests", { method: "POST", body: JSON.stringify({ entity_id, ...s }) })).data,
  updateInterest: async (id, s) =>
    (await apiFetch<Interest>(`/api/me/interests/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(s) })).data,
  deleteInterest: async (id) => {
    await apiFetch(`/api/me/interests/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  listFeed: async (entity_id) =>
    (await apiFetch<FeedItem[]>(`/api/me/feed?limit=50${entity_id ? `&entity_id=${encodeURIComponent(entity_id)}` : ""}`)).data,
  listNotifications: async () =>
    (await apiFetch<{ items: NotificationItem[]; unread_count: number }>("/api/me/notifications?limit=50")).data,
  markRead: async (id) => {
    await apiFetch(`/api/me/notifications/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ read: true }) });
  },
  markAllRead: async () => {
    await apiFetch("/api/me/notifications/read-all", { method: "POST" });
  },
  getPreferences: async () => (await apiFetch<Preferences>("/api/me/preferences")).data,
  updatePreferences: async (p) =>
    (await apiFetch<Preferences>("/api/me/preferences", { method: "PATCH", body: JSON.stringify(p) })).data,
};

// ───────────────────────── Demo (browser-only) ─────────────────────────

const DEMO_USER = "demo-local-user";

interface DemoState {
  v: 1;
  interests: (DeliveryInterest & { removed?: false })[];
  /** articleId → release time (ms) for simulated ingests. */
  released: Record<string, number>;
  feed: Record<string, { article_id: string; analysis_id: string; interest_ids: string[]; created_at: string }>;
  notifications: {
    id: string;
    event_key: string;
    article_id: string;
    interest_ids: string[];
    snapshot: { interest_id: string; entity_id: string; type: MatchedInterest["type"] }[];
    reason: { ko: string; en: string };
    read_at: string | null;
    created_at: string;
  }[];
  prefs: Preferences;
}

const emptyState = (): DemoState => ({
  v: 1,
  interests: [],
  released: {},
  feed: {},
  notifications: [],
  prefs: { display_language: "ko", timezone: "Asia/Seoul" },
});

function load(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    const s = raw ? (JSON.parse(raw) as DemoState) : null;
    return s?.v === 1 ? s : emptyState();
  } catch {
    return emptyState();
  }
}

function save(s: DemoState) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage blocked: state lives for this page only */
  }
}

function uid(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/** Articles visible to the demo user, in ingest order, with their effective first-seen time. */
function timeline(s: DemoState): { a: DemoArticle; t: number; releasedAt?: number }[] {
  const now = demoNow();
  const base = BASE_DEMO_ARTICLES.filter((a) => a.analysis_status === "ready").map((a) => ({ a, t: now - a.hoursAgo * 3600_000, releasedAt: undefined as number | undefined }));
  const inc = Object.entries(s.released).flatMap(([id, t]) => {
    const a = DEMO_ARTICLE_BY_ID.get(id);
    return a ? [{ a, t, releasedAt: t }] : [];
  });
  return [...base, ...inc].sort((x, y) => x.t - y.t);
}

/** Replays clustering over the timeline (deterministic, so it isn't persisted). */
function clusterAssignments(s: DemoState) {
  let clusters: ClusterState[] = [];
  let n = 0;
  const out = new Map<string, ReturnType<typeof assignCluster>["assignment"]>();
  for (const { a, t } of timeline(s)) {
    const seen = new Date(t).toISOString();
    const { assignment, updated } = assignCluster(a.response?.event ?? null, clusters, () => `demo-cluster-${++n}`, seen);
    if (updated) clusters = [...clusters.filter((c) => c.id !== updated.id), updated];
    out.set(a.id, assignment);
  }
  return out;
}

/** Runs the shared delivery rules for one article and applies them with unique-key semantics. */
function deliver(s: DemoState, a: DemoArticle, releasedAt: number | undefined, interests: DeliveryInterest[]) {
  if (!a.response || a.analysis_status !== "ready") return;
  const times = demoTimes(a, demoNow(), releasedAt);
  const clusters = clusterAssignments(s);
  const out = decideDelivery({
    article: { id: a.id, ...times },
    analysis_id: `analysis-${a.id}`,
    matches: a.response.matches.map((m) => ({ ...m, validated: true })),
    interests,
    cluster: clusters.get(a.id) ?? null,
    suppress_notifications: false,
  });
  for (const f of out.feed) {
    const prev = s.feed[f.article_id];
    s.feed[f.article_id] = {
      article_id: f.article_id,
      analysis_id: f.analysis_id,
      interest_ids: [...new Set([...(prev?.interest_ids ?? []), ...f.interest_ids])],
      created_at: prev?.created_at ?? new Date().toISOString(),
    };
  }
  for (const n of out.notifications) {
    // UNIQUE(user_id, event_key) and UNIQUE(user_id, article_id), as in the DB.
    if (s.notifications.some((x) => x.event_key === n.event_key || x.article_id === n.article_id)) continue;
    s.notifications.unshift({
      id: uid("notif"),
      event_key: n.event_key,
      article_id: n.article_id,
      interest_ids: n.interest_ids,
      snapshot: n.interest_ids.map((iid) => {
        const i = s.interests.find((x) => x.id === iid)!;
        const m = a.response!.matches.find((x) => x.target_entity_id === i.entity_id)!;
        return { interest_id: iid, entity_id: i.entity_id, type: m.type };
      }),
      reason: n.reason,
      read_at: null,
      created_at: new Date().toISOString(),
    });
  }
}

function toInterest(i: DeliveryInterest): Interest {
  return {
    id: i.id,
    entity: ENTITY_BY_ID.get(i.entity_id)!,
    include_indirect: i.include_indirect,
    high_importance_only: i.high_importance_only,
    notifications_enabled: i.notifications_enabled,
    created_at: i.created_at,
  };
}

function rebuildFeedFor(s: DemoState, interest: DeliveryInterest) {
  for (const { a, releasedAt } of timeline(s)) deliver(s, a, releasedAt, [interest]);
}

export const demoPersonalClient: PersonalClient & {
  simulateIngest(): Promise<{ released: DemoArticle | null }>;
  reset(): void;
} = {
  kind: "demo",
  async listInterests() {
    return load().interests.map(toInterest);
  },
  async createInterest(entity_id, settings) {
    const s = load();
    const existing = s.interests.find((i) => i.entity_id === entity_id);
    if (existing) return toInterest(existing);
    const e = ENTITY_BY_ID.get(entity_id);
    if (!e?.followable) throw new ApiClientError(404, "ENTITY_NOT_FOUND", "등록할 수 없는 대상입니다.", false);
    if (s.interests.length >= MAX_INTERESTS_PER_USER) {
      throw new ApiClientError(409, "INTEREST_LIMIT", "관심 대상은 최대 10개까지 등록할 수 있습니다.", false);
    }
    const i: DeliveryInterest = { id: uid("int"), user_id: DEMO_USER, entity_id, ...settings, created_at: new Date().toISOString() };
    s.interests.push(i);
    rebuildFeedFor(s, i); // 7-day backfill; never notifies for pre-registration articles
    save(s);
    return toInterest(i);
  },
  async updateInterest(id, patch) {
    const s = load();
    const i = s.interests.find((x) => x.id === id);
    if (!i) throw new ApiClientError(404, "NOT_FOUND", "관심 대상을 찾을 수 없습니다.", false);
    Object.assign(i, patch);
    // Re-evaluate feed eligibility for the new settings (no new notifications for old articles).
    for (const f of Object.values(s.feed)) f.interest_ids = f.interest_ids.filter((x) => x !== id);
    rebuildFeedFor(s, i);
    save(s);
    return toInterest(i);
  },
  async deleteInterest(id) {
    const s = load();
    s.interests = s.interests.filter((i) => i.id !== id);
    save(s);
  },
  async listFeed(entity_id) {
    const s = load();
    const now = demoNow();
    const active = new Map(s.interests.map((i) => [i.id, i]));
    return Object.values(s.feed)
      .map((f) => {
        const a = DEMO_ARTICLE_BY_ID.get(f.article_id)!;
        const matched = f.interest_ids.flatMap<MatchedInterest>((iid) => {
          const i = active.get(iid);
          const m = i && a.response?.matches.find((x) => x.target_entity_id === i.entity_id);
          return i && m ? [{ interest_id: iid, entity: ENTITY_BY_ID.get(i.entity_id)!, type: m.type, relevance: m.relevance, explanation: m.explanation }] : [];
        });
        return { id: `feed-${f.article_id}`, article: toCard(a, now, s.released[a.id]), matched, created_at: f.created_at };
      })
      .filter((f) => f.matched.length > 0 && (!entity_id || f.matched.some((m) => m.entity.id === entity_id)))
      .sort((x, y) => (y.article.published_at ?? y.article.first_seen_at).localeCompare(x.article.published_at ?? x.article.first_seen_at));
  },
  async listNotifications() {
    const s = load();
    const now = demoNow();
    const active = new Set(s.interests.map((i) => i.id));
    const items: NotificationItem[] = s.notifications.map((n) => ({
      id: n.id,
      event_key: n.event_key,
      article: toCard(DEMO_ARTICLE_BY_ID.get(n.article_id)!, now, s.released[n.article_id]),
      matched: n.snapshot.map((x) => ({ entity: ENTITY_BY_ID.get(x.entity_id)!, type: x.type, removed: !active.has(x.interest_id) })),
      reason: n.reason,
      read_at: n.read_at,
      created_at: n.created_at,
    }));
    return { items, unread_count: items.filter((n) => !n.read_at).length };
  },
  async markRead(id) {
    const s = load();
    const n = s.notifications.find((x) => x.id === id);
    if (n && !n.read_at) n.read_at = new Date().toISOString();
    save(s);
  },
  async markAllRead() {
    const s = load();
    const t = new Date().toISOString();
    for (const n of s.notifications) n.read_at ??= t;
    save(s);
  },
  async getPreferences() {
    return load().prefs;
  },
  async updatePreferences(p) {
    const s = load();
    s.prefs = { ...s.prefs, ...p };
    save(s);
    return s.prefs;
  },
  /** Releases the next synthetic “incoming” article and runs delivery for current interests. */
  async simulateIngest() {
    const s = load();
    const next = INCOMING_DEMO_ARTICLES.find((a) => !(a.id in s.released));
    if (!next) return { released: null };
    s.released[next.id] = Date.now();
    deliver(s, next, s.released[next.id], s.interests);
    save(s);
    return { released: next };
  },
  reset() {
    save(emptyState());
  },
};

/**
 * 화면용 시연 클라이언트 (실제 데이터 연결 전). 관심 대상·설정은 이 브라우저에 저장하지만,
 * 가상 기사로 만든 피드·알림은 내보내지 않는다 — 화면은 "준비 중"을 보여준다.
 * demoPersonalClient(가상 기사 기반)는 단위 테스트에서 배달 규칙을 확인하는 데만 쓴다.
 */
export const previewPersonalClient: PersonalClient & { reset(): void } = {
  ...demoPersonalClient,
  kind: "demo",
  listFeed: async () => [],
  listNotifications: async () => ({ items: [], unread_count: 0 }),
  markRead: async () => {},
  markAllRead: async () => {},
  reset: () => demoPersonalClient.reset(),
};
