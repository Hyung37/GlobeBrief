import type { Lang } from "../../contracts/ai";
import type { Category } from "../../contracts/domain";
import { COUNTRY_LIST } from "../../countries";
import type { FetchResult, NewsProvider, RawArticle } from "./types";

/**
 * GDELT DOC 2.0 API (no key). Discovery metadata only: URL, title, seen date, language,
 * domain, source country. No body text → analysis_basis "title_only".
 *
 * Queries are topic-based, not company-name-based, so articles that never name a followed
 * company can still be found (TRD §5.1-6). `sourcecountry` is the publisher's country and is
 * NOT used as the event country.
 */

interface Query {
  q: string;
  lang: Lang;
  country: string;
  category: Category;
}

const LANG_FILTER: Record<Lang, string> = { en: "sourcelang:english", ko: "sourcelang:korean" };

export const DEFAULT_QUERIES: Query[] = [
  { q: '(semiconductor OR "export controls" OR HBM) (Korea OR Korean)', lang: "en", country: "KR", category: "technology" },
  // GDELT rejects OR terms shorter than 3 characters, so short Korean words go in quoted phrases.
  { q: '(반도체 OR 수출규제 OR 수출통제)', lang: "ko", country: "KR", category: "technology" },
  { q: '("Commerce Department" OR tariff OR "export controls") (chip OR semiconductor)', lang: "en", country: "US", category: "economy" },
  { q: '("미국 정부" OR "대미 투자" OR "한미 관세" OR "미국 상무부")', lang: "ko", country: "US", category: "economy" },
  { q: '(Japan OR Japanese) (economy OR "Bank of Japan" OR Toyota OR battery)', lang: "en", country: "JP", category: "economy" },
  { q: '("일본 정부" OR 일본은행 OR 도요타 OR "일본 경제")', lang: "ko", country: "JP", category: "economy" },
];

const MAX_RECORDS = 75;
const MIN_INTERVAL_MS = 6_000; // GDELT asks for ≤ 1 request / 5 s

const NAME_TO_ISO = new Map(COUNTRY_LIST.map((c) => [c.name_en.toLowerCase(), c.code]));
NAME_TO_ISO.set("united states", "US");
NAME_TO_ISO.set("south korea", "KR");

function gdeltTime(d: Date): string {
  return d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

/** "20261014T013000Z" → ISO */
function parseSeen(s: string | undefined): string | null {
  const m = s?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
}

function mapLang(l: string | undefined): Lang | null {
  const v = (l ?? "").toLowerCase();
  return v === "english" ? "en" : v === "korean" ? "ko" : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function parseGdeltResponse(text: string, query: Query): RawArticle[] {
  if (!text.trim().startsWith("{")) throw new Error(`GDELT_NON_JSON: ${text.slice(0, 80)}`);
  const body = JSON.parse(text) as { articles?: { url: string; title: string; seendate?: string; domain?: string; language?: string; sourcecountry?: string; socialimage?: string }[] };
  const out: RawArticle[] = [];
  for (const a of body.articles ?? []) {
    const language = mapLang(a.language);
    if (!language || !a.url || !a.title) continue; // only ko/en are supported (PRD §5.1)
    out.push({
      url: a.url,
      title: a.title.trim(),
      published_at: null, // seendate is GDELT's crawl time, not the publication time
      seen_at: parseSeen(a.seendate),
      language,
      source: a.domain ?? new URL(a.url).hostname,
      source_country: a.sourcecountry ? (NAME_TO_ISO.get(a.sourcecountry.toLowerCase()) ?? null) : null,
      text: null,
      image_url: a.socialimage?.startsWith("https://") ? a.socialimage : null,
      basis: "title_only",
      query_country: query.country,
      category: query.category,
    });
  }
  return out;
}

export function gdeltProvider(queries: Query[] = DEFAULT_QUERIES, fetchImpl: typeof fetch = fetch, intervalMs = MIN_INTERVAL_MS): NewsProvider {
  return {
    name: "gdelt-doc",
    async fetch({ since, until }) {
      const result: FetchResult = { articles: [], saturated: false, errors: [] };
      // GDELT throttles per IP: once it refuses, the rest of this run would only wait and fail.
      let stop = false;
      let failuresInRow = 0;
      for (const [i, q] of queries.entries()) {
        if (stop) {
          result.errors.push(`${q.country}/${q.lang}: GDELT_SKIPPED`);
          continue;
        }
        if (i > 0) await sleep(intervalMs);
        const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
        url.searchParams.set("query", `${q.q} ${LANG_FILTER[q.lang]}`);
        url.searchParams.set("mode", "artlist");
        url.searchParams.set("format", "json");
        url.searchParams.set("maxrecords", String(MAX_RECORDS));
        url.searchParams.set("sort", "datedesc");
        url.searchParams.set("startdatetime", gdeltTime(since));
        url.searchParams.set("enddatetime", gdeltTime(until));
        try {
          const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
          const text = await res.text();
          if (/limit requests/i.test(text)) throw new Error("GDELT_RATE_LIMITED");
          if (!res.ok) throw new Error(`GDELT_HTTP_${res.status}`);
          const items = parseGdeltResponse(text, q);
          if (items.length >= MAX_RECORDS) result.saturated = true;
          result.articles.push(...items);
          failuresInRow = 0;
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          result.errors.push(`${q.country}/${q.lang}: ${message}`);
          failuresInRow++;
          if (message === "GDELT_RATE_LIMITED" || failuresInRow >= 2) stop = true;
        }
      }
      return result;
    },
  };
}
