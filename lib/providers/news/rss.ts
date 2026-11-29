import type { Lang } from "../../contracts/ai";
import type { Category } from "../../contracts/domain";
import type { FetchResult, NewsProvider, RawArticle } from "./types";

/**
 * Publishers' official RSS/Atom feeds (no key). Unlike GDELT they carry the publisher's own
 * publication time and usually a short description, stored as an `excerpt`. Only the title,
 * link, time, description and image link are kept; the article page itself is never fetched
 * (no crawling, PRD). Feed list verified 2026-11-15 (docs/DATA_SOURCES.md).
 */

export interface RssFeed {
  url: string;
  /** Publisher domain shown as the source. */
  source: string;
  /** Publisher country (not the event country). */
  source_country: string;
  language: Lang;
  /** Section of the feed; null for mixed "all news" feeds rather than a guess. */
  category: Category | null;
  /** Provisional country for the globe panel until analysis replaces it (Korean outlets → KR). */
  query_country: string | null;
}

// 분야(category)는 피드로만 정한다: 경제 피드 → economy, 국제 뉴스 피드 → politics(화면 "국제·정치"), 사회 피드 → society, IT 피드 → technology.
// 여러 주제가 섞인 피드(전체 뉴스)는 null — 뉴스 화면 "전체" 탭에만 보인다.
export const DEFAULT_FEEDS: RssFeed[] = [
  { url: "https://www.yna.co.kr/rss/economy.xml", source: "yna.co.kr", source_country: "KR", language: "ko", category: "economy", query_country: "KR" },
  { url: "https://www.yna.co.kr/rss/international.xml", source: "yna.co.kr", source_country: "KR", language: "ko", category: "politics", query_country: null },
  // 사회 탭용 (11/29 추가 — AI 하루 분석 상한을 생각해 사회 피드는 하나만)
  { url: "https://www.yna.co.kr/rss/society.xml", source: "yna.co.kr", source_country: "KR", language: "ko", category: "society", query_country: "KR" },
  { url: "https://www.hankyung.com/feed/economy", source: "hankyung.com", source_country: "KR", language: "ko", category: "economy", query_country: "KR" },
  { url: "https://www.hankyung.com/feed/international", source: "hankyung.com", source_country: "KR", language: "ko", category: "politics", query_country: null },
  // 산업·기술 탭용 (11/29 추가 — 이전에는 GDELT 검색으로만 들어와 GDELT가 막힌 뒤 새 기사가 없었다)
  { url: "https://www.hankyung.com/feed/it", source: "hankyung.com", source_country: "KR", language: "ko", category: "technology", query_country: "KR" },
  { url: "https://www.mk.co.kr/rss/30100041/", source: "mk.co.kr", source_country: "KR", language: "ko", category: "economy", query_country: "KR" },
  { url: "https://www.mk.co.kr/rss/30300018/", source: "mk.co.kr", source_country: "KR", language: "ko", category: "politics", query_country: null },
  { url: "https://en.yna.co.kr/RSS/news.xml", source: "en.yna.co.kr", source_country: "KR", language: "en", category: null, query_country: "KR" },
  { url: "https://www.koreaherald.com/rss/newsAll", source: "koreaherald.com", source_country: "KR", language: "en", category: null, query_country: "KR" },
  { url: "https://feeds.bbci.co.uk/news/business/rss.xml", source: "bbc.co.uk", source_country: "GB", language: "en", category: "economy", query_country: null },
  { url: "https://www.cnbc.com/id/20910258/device/rss/rss.html", source: "cnbc.com", source_country: "US", language: "en", category: "economy", query_country: "US" },
  { url: "https://www.cnbc.com/id/100727362/device/rss/rss.html", source: "cnbc.com", source_country: "US", language: "en", category: "politics", query_country: null },
];

const USER_AGENT = "GlobeBrief/0.1 (university project; headlines and links only)";
const FEED_SPACING_MS = 300;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Text content of a tag: CDATA unwrapped, entities decoded, HTML tags removed, whitespace collapsed. */
function textOf(raw: string | undefined): string {
  if (raw == null) return "";
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  s = decodeEntities(s); // publishers escape HTML both inside and outside CDATA
  s = s.replace(/<\/?(?:p|br|div|li|ul|ol|h[1-6]|tr|td|blockquote)\b[^>]*>/gi, " "); // block breaks → space
  s = s.replace(/<[^>]*>/g, ""); // inline tags (<b>, <a>, …) vanish without splitting words
  return s.replace(/\s+/g, " ").trim();
}

function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m?.[1];
}

function attr(block: string, tagName: string, attrName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*\\b${attrName}="([^"]*)"`, "i");
  return block.match(re)?.[1];
}

function httpUrl(s: string | undefined): string | null {
  const v = decodeEntities((s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim());
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function isoTime(s: string): string | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function parseRss(xml: string, feed: RssFeed): RawArticle[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const out: RawArticle[] = [];
  for (const b of blocks) {
    const title = textOf(tag(b, "title"));
    const linkText = tag(b, "link");
    const url =
      httpUrl(linkText) ??
      httpUrl(attr(b, "link", "href")) ??
      (/isPermaLink="true"/i.test(b) ? httpUrl(tag(b, "guid")) : null);
    if (!title || !url) continue;
    const description = textOf(tag(b, "description") ?? tag(b, "summary"));
    const image = attr(b, "media:content", "url") ?? attr(b, "media:thumbnail", "url") ?? attr(b, "enclosure", "url");
    out.push({
      url,
      title,
      published_at: isoTime(textOf(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date"))),
      seen_at: null,
      language: feed.language,
      source: feed.source,
      source_country: feed.source_country,
      text: description || null,
      image_url: image?.startsWith("https://") ? decodeEntities(image) : null,
      basis: description ? "excerpt" : "title_only",
      query_country: feed.query_country,
      category: feed.category,
    });
  }
  return out;
}

export function rssProvider(feeds: RssFeed[] = DEFAULT_FEEDS, fetchImpl: typeof fetch = fetch, spacingMs = FEED_SPACING_MS): NewsProvider {
  return {
    name: "rss",
    async fetch({ since, until }) {
      const result: FetchResult = { articles: [], saturated: false, errors: [] };
      for (const [i, feed] of feeds.entries()) {
        if (i > 0 && spacingMs > 0) await new Promise((r) => setTimeout(r, spacingMs));
        try {
          const res = await fetchImpl(feed.url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
          if (!res.ok) throw new Error(`RSS_HTTP_${res.status}`);
          for (const a of parseRss(await res.text(), feed)) {
            // Items without a publisher time are kept (dedupe is by URL); dated ones must be in the window.
            if (a.published_at) {
              const t = Date.parse(a.published_at);
              if (t < since.getTime() || t > until.getTime()) continue;
            }
            result.articles.push(a);
          }
        } catch (e) {
          result.errors.push(`rss/${feed.source}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      return result;
    },
  };
}

/** Run several sources in one ingest: articles and errors are merged; saturated if any was. */
export function combineProviders(providers: NewsProvider[]): NewsProvider {
  return {
    name: providers.map((p) => p.name).join("+"),
    async fetch(window) {
      const merged: FetchResult = { articles: [], saturated: false, errors: [] };
      for (const p of providers) {
        const r = await p.fetch(window);
        merged.articles.push(...r.articles);
        merged.saturated ||= r.saturated;
        merged.errors.push(...r.errors);
      }
      return merged;
    },
  };
}
