import { describe, expect, it } from "vitest";
import { decideDelivery, type DeliveryInput, type DeliveryInterest, type DeliveryMatch } from "@/lib/pipeline/delivery";

const T0 = "2026-10-10T00:00:00Z"; // interest registration
const after = (h: number) => new Date(Date.parse(T0) + h * 3600_000).toISOString();

function interest(over: Partial<DeliveryInterest> = {}): DeliveryInterest {
  return {
    id: "i-a-samsung",
    user_id: "user-a",
    entity_id: "samsung",
    include_indirect: true,
    high_importance_only: false,
    notifications_enabled: true,
    created_at: T0,
    ...over,
  };
}

function match(over: Partial<DeliveryMatch> = {}): DeliveryMatch {
  return {
    target_entity_id: "samsung",
    type: "direct",
    relevance: "high",
    importance: "high",
    validated: true,
    explanation: { ko: "직접", en: "direct" },
    ...over,
  };
}

function input(over: Partial<DeliveryInput> = {}): DeliveryInput {
  return {
    article: { id: "art-1", first_seen_at: after(2), published_at: after(1) },
    analysis_id: "an-1",
    matches: [match()],
    interests: [interest()],
    cluster: { cluster_id: "c1", novelty_key: "base", certain: true, novelty_first_seen_at: after(2) },
    suppress_notifications: false,
    ...over,
  };
}

describe("decideDelivery", () => {
  it("new high direct match → feed + notification with event key", () => {
    const out = decideDelivery(input());
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toEqual([
      expect.objectContaining({ user_id: "user-a", event_key: "c1:base", interest_ids: ["i-a-samsung"] }),
    ]);
  });

  it("medium relevance → feed only", () => {
    const out = decideDelivery(input({ matches: [match({ relevance: "medium" })] }));
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toHaveLength(0);
  });

  it("none / insufficient / failed validation → nothing", () => {
    for (const m of [match({ type: "none", relevance: "low" }), match({ type: "insufficient", relevance: "low" }), match({ validated: false })]) {
      expect(decideDelivery(input({ matches: [m] }))).toEqual({ feed: [], notifications: [] });
    }
  });

  it("indirect is excluded when the interest is direct-only", () => {
    const out = decideDelivery(input({ matches: [match({ type: "indirect" })], interests: [interest({ include_indirect: false })] }));
    expect(out).toEqual({ feed: [], notifications: [] });
  });

  it("high-importance-only skips normal importance", () => {
    const out = decideDelivery(input({ matches: [match({ importance: "normal" })], interests: [interest({ high_importance_only: true })] }));
    expect(out.feed).toHaveLength(0);
  });

  it("articles before registration: 7-day feed backfill, never a notification", () => {
    const recent = decideDelivery(input({ article: { id: "old", first_seen_at: after(-48), published_at: after(-49) } }));
    expect(recent.feed).toHaveLength(1);
    expect(recent.notifications).toHaveLength(0);
    const tooOld = decideDelivery(input({ article: { id: "older", first_seen_at: after(-24 * 8), published_at: after(-24 * 8) } }));
    expect(tooOld.feed).toHaveLength(0);
  });

  it("late ingest of an old article (>24h after publication) → no notification", () => {
    const out = decideDelivery(input({ article: { id: "late", first_seen_at: after(40), published_at: after(5) } }));
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toHaveLength(0);
  });

  it("unknown published_at and no source sighting → feed only", () => {
    const out = decideDelivery(input({ article: { id: "nodate", first_seen_at: after(2), published_at: null, source_seen_at: null } }));
    expect(out.notifications).toHaveLength(0);
  });

  // GDELT gives no publication time, only when it first saw the article (seendate). That sighting
  // bounds freshness for the late-ingest rule; it is never shown as the publication time.
  it("unknown published_at but a recent source sighting → notification", () => {
    const out = decideDelivery(input({ article: { id: "gdelt", first_seen_at: after(2), published_at: null, source_seen_at: after(1.5) } }));
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toHaveLength(1);
  });

  it("source sighting more than 24h before our ingest → late ingest, no notification", () => {
    const out = decideDelivery(input({ article: { id: "gdelt-late", first_seen_at: after(40), published_at: null, source_seen_at: after(5) } }));
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toHaveLength(0);
  });

  it("a known publication time wins over a later source sighting", () => {
    const out = decideDelivery(input({ article: { id: "republished", first_seen_at: after(40), published_at: after(5), source_seen_at: after(39) } }));
    expect(out.notifications).toHaveLength(0);
  });

  it("uncertain or missing cluster → feed only", () => {
    expect(decideDelivery(input({ cluster: null })).notifications).toHaveLength(0);
    expect(decideDelivery(input({ cluster: { cluster_id: "c", novelty_key: "base", certain: false, novelty_first_seen_at: after(2) } })).notifications).toHaveLength(0);
  });

  it("repeat coverage of news first seen before registration → feed only", () => {
    const out = decideDelivery(input({ cluster: { cluster_id: "c1", novelty_key: "base", certain: true, novelty_first_seen_at: after(-30) } }));
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toHaveLength(0);
  });

  it("bulk reprocessing suppresses notifications", () => {
    expect(decideDelivery(input({ suppress_notifications: true })).notifications).toHaveLength(0);
  });

  it("one article matching several interests of a user → one notification aggregating them", () => {
    const out = decideDelivery(
      input({
        matches: [match(), match({ target_entity_id: "US", type: "direct" })],
        interests: [interest(), interest({ id: "i-a-us", entity_id: "US" })],
      }),
    );
    expect(out.notifications).toHaveLength(1);
    expect(out.notifications[0].interest_ids).toEqual(["i-a-samsung", "i-a-us"]);
  });

  it("SC-05: users get only their own interests' deliveries", () => {
    const out = decideDelivery(
      input({
        matches: [match()],
        interests: [interest(), interest({ id: "i-b-us", user_id: "user-b", entity_id: "US" })],
      }),
    );
    expect(out.feed.map((f) => f.user_id)).toEqual(["user-a"]);
  });

  it("notifications disabled → feed only", () => {
    const out = decideDelivery(input({ interests: [interest({ notifications_enabled: false })] }));
    expect(out.feed).toHaveLength(1);
    expect(out.notifications).toHaveLength(0);
  });
});
