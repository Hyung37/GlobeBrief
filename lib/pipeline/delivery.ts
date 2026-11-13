import type { Importance, MatchType, Relevance } from "../contracts/ai";
import type { Localized } from "../contracts/domain";

/**
 * Feed/notification decision rules (PRD §6.2, TRD §7.4). Pure: the caller persists the
 * result, and the store's unique constraints (feed: user+article, notification: user+event_key)
 * make re-runs idempotent.
 */

export const BACKFILL_DAYS = 7;
export const LATE_INGEST_HOURS = 24;

export interface DeliveryMatch {
  target_entity_id: string;
  type: MatchType;
  relevance: Relevance;
  importance: Importance;
  /** Passed worker-side validation (evidence + relation checks). */
  validated: boolean;
  explanation: Localized;
}

export interface DeliveryInterest {
  id: string;
  user_id: string;
  entity_id: string;
  include_indirect: boolean;
  high_importance_only: boolean;
  notifications_enabled: boolean;
  created_at: string;
}

export interface ClusterAssignment {
  cluster_id: string;
  novelty_key: string;
  /** False when same-event grouping could not be decided with high confidence. */
  certain: boolean;
  /** When this novelty key (set of facts) was first seen. Older than the interest → repeat of known news. */
  novelty_first_seen_at: string;
}

export interface DeliveryInput {
  /**
   * `source_seen_at`: when the news source itself first saw the article (GDELT seendate). Used only
   * to bound freshness when `published_at` is unknown; never shown as the publication time.
   */
  article: { id: string; first_seen_at: string; published_at: string | null; source_seen_at?: string | null };
  analysis_id: string;
  matches: DeliveryMatch[];
  interests: DeliveryInterest[];
  cluster: ClusterAssignment | null;
  /** Initial full ingest / bulk reprocessing: update feeds only. */
  suppress_notifications: boolean;
}

export interface FeedWrite {
  user_id: string;
  article_id: string;
  analysis_id: string;
  interest_ids: string[];
}

export interface NotificationWrite {
  user_id: string;
  article_id: string;
  event_key: string;
  interest_ids: string[];
  reason: Localized;
}

export type NotifyHoldReason =
  | "suppressed"
  | "before_interest"
  | "no_published_at"
  | "late_ingest"
  | "cluster_uncertain"
  | "known_before_interest"
  | "not_high"
  | "disabled";

const HOUR = 3600_000;

function matchFitsInterest(m: DeliveryMatch, i: DeliveryInterest): boolean {
  if (!m.validated) return false;
  if (m.type !== "direct" && m.type !== "indirect") return false;
  if (m.relevance === "low") return false;
  if (m.type === "indirect" && !i.include_indirect) return false;
  if (i.high_importance_only && m.importance !== "high") return false;
  return true;
}

export function notifyHoldReason(
  input: Pick<DeliveryInput, "article" | "cluster" | "suppress_notifications">,
  m: DeliveryMatch,
  i: DeliveryInterest,
): NotifyHoldReason | null {
  const { article } = input;
  if (input.suppress_notifications) return "suppressed";
  if (!i.notifications_enabled) return "disabled";
  if (m.relevance !== "high") return "not_high";
  if (Date.parse(article.first_seen_at) < Date.parse(i.created_at)) return "before_interest";
  const freshAt = article.published_at ?? article.source_seen_at ?? null;
  if (freshAt == null) return "no_published_at";
  if (Date.parse(article.first_seen_at) - Date.parse(freshAt) > LATE_INGEST_HOURS * HOUR) {
    return "late_ingest";
  }
  if (!input.cluster || !input.cluster.certain) return "cluster_uncertain";
  if (Date.parse(input.cluster.novelty_first_seen_at) < Date.parse(i.created_at)) return "known_before_interest";
  return null;
}

function inFeedWindow(article: DeliveryInput["article"], i: DeliveryInterest): boolean {
  if (Date.parse(article.first_seen_at) >= Date.parse(i.created_at)) return true;
  const articleTime = Date.parse(article.published_at ?? article.first_seen_at);
  return articleTime >= Date.parse(i.created_at) - BACKFILL_DAYS * 24 * HOUR;
}

export function decideDelivery(input: DeliveryInput): { feed: FeedWrite[]; notifications: NotificationWrite[] } {
  const matchByEntity = new Map(input.matches.map((m) => [m.target_entity_id, m]));
  const perUser = new Map<string, { feed: string[]; notify: string[]; reasons: Localized[] }>();

  for (const i of input.interests) {
    const m = matchByEntity.get(i.entity_id);
    if (!m || !matchFitsInterest(m, i) || !inFeedWindow(input.article, i)) continue;
    const u = perUser.get(i.user_id) ?? { feed: [], notify: [], reasons: [] };
    u.feed.push(i.id);
    if (notifyHoldReason(input, m, i) === null) {
      u.notify.push(i.id);
      u.reasons.push(m.explanation);
    }
    perUser.set(i.user_id, u);
  }

  const feed: FeedWrite[] = [];
  const notifications: NotificationWrite[] = [];
  for (const [user_id, u] of perUser) {
    feed.push({ user_id, article_id: input.article.id, analysis_id: input.analysis_id, interest_ids: u.feed });
    if (u.notify.length && input.cluster) {
      notifications.push({
        user_id,
        article_id: input.article.id,
        event_key: `${input.cluster.cluster_id}:${input.cluster.novelty_key}`,
        interest_ids: u.notify,
        reason: {
          ko: u.reasons.map((r) => r.ko).join(" / "),
          en: u.reasons.map((r) => r.en).join(" / "),
        },
      });
    }
  }
  return { feed, notifications };
}
