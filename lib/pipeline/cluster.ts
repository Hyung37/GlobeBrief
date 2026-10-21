import type { ClusterAssignment } from "./delivery";

/**
 * High-confidence same-event grouping (FR-13, TRD §7.4). M1 groups only when event type,
 * actor set and target set all match and the dates are close; anything less stays unclustered
 * (feed yes, notification held). Repeat coverage reuses a novelty key; new facts mint one.
 */

export interface EventSignature {
  type: string | null;
  actors: string[];
  targets: string[];
  occurred_at: string | null;
  new_facts: string[];
}

export interface ClusterState {
  id: string;
  event_key: string;
  occurred_at: string | null;
  /** Normalised fact → novelty key that introduced it. */
  facts: Record<string, string>;
  latest_novelty_key: string;
  /** novelty key → first seen (ISO). */
  novelty_seen: Record<string, string>;
}

const MAX_DAYS_APART = 3;

const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const setKey = (xs: string[]) => [...new Set(xs.map(norm))].sort().join("|");

/** Returns null when the event is too incomplete to be clustered confidently. */
export function eventKey(e: EventSignature | null): string | null {
  if (!e || !e.type || e.actors.length === 0 || e.targets.length === 0) return null;
  return `${norm(e.type)}#${setKey(e.actors)}#${setKey(e.targets)}`;
}

function daysApart(a: string | null, b: string | null): number {
  if (!a || !b) return 0;
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/** Stable short hash (FNV-1a) so novelty keys are reproducible across runs. */
export function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (const ch of s) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

export function assignCluster(
  e: EventSignature | null,
  clusters: ClusterState[],
  newClusterId: () => string,
  seenAt: string,
): { assignment: ClusterAssignment | null; updated: ClusterState | null } {
  const key = eventKey(e);
  if (!key || !e) return { assignment: null, updated: null };

  const facts = [...new Set(e.new_facts.map(norm))].filter(Boolean).sort();
  const existing = clusters.find(
    (c) => c.event_key === key && daysApart(c.occurred_at, e.occurred_at) <= MAX_DAYS_APART,
  );

  if (!existing) {
    const id = newClusterId();
    const novelty = "base";
    const created: ClusterState = {
      id,
      event_key: key,
      occurred_at: e.occurred_at,
      facts: Object.fromEntries(facts.map((f) => [f, novelty])),
      latest_novelty_key: novelty,
      novelty_seen: { [novelty]: seenAt },
    };
    return {
      assignment: { cluster_id: id, novelty_key: novelty, certain: true, novelty_first_seen_at: seenAt },
      updated: created,
    };
  }

  const unseen = facts.filter((f) => !(f in existing.facts));
  if (unseen.length === 0) {
    // Repeat coverage: reuse the key that introduced these facts (or the base) → no new notification.
    // Latest key among the repeated facts, so a repeat of a follow-up maps to that follow-up.
    const keys = facts.map((f) => existing.facts[f]);
    const reused = keys.length ? keys.reduce((a, b) => (existing.novelty_seen[a] >= existing.novelty_seen[b] ? a : b)) : "base";
    return {
      assignment: { cluster_id: existing.id, novelty_key: reused, certain: true, novelty_first_seen_at: existing.novelty_seen[reused] ?? seenAt },
      updated: null,
    };
  }
  const novelty = `n-${shortHash(unseen.join("\n"))}`;
  const updated: ClusterState = {
    ...existing,
    facts: { ...existing.facts, ...Object.fromEntries(unseen.map((f) => [f, novelty])) },
    latest_novelty_key: novelty,
    novelty_seen: { ...existing.novelty_seen, [novelty]: seenAt },
  };
  return {
    assignment: { cluster_id: existing.id, novelty_key: novelty, certain: true, novelty_first_seen_at: seenAt },
    updated,
  };
}
