import { describe, expect, it, vi } from "vitest";
import { combineProviders, DEFAULT_FEEDS, parseRss, rssProvider, type RssFeed } from "@/lib/providers/news/rss";
import { CATEGORIES } from "@/lib/contracts/domain";
import type { NewsProvider } from "@/lib/providers/news/types";

// Shapes follow the publishers' real feeds as fetched on 2026-11-15 (docs/DATA_SOURCES.md);
// titles and text here are made up.
const KO: RssFeed = { url: "https://example.kr/rss/economy.xml", source: "yna.co.kr", source_country: "KR", language: "ko", category: "economy", query_country: "KR" };
const EN: RssFeed = { url: "https://example.co.uk/business/rss.xml", source: "bbc.co.uk", source_country: "GB", language: "en", category: "economy", query_country: null };

const yna = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>경제</title>
<item>
  <title><![CDATA[반도체 수출 "역대 최대"…3분기 &apos;호조&apos;]]></title>
  <link>https://example.kr/view/AKR1</link>
  <guid isPermaLink="true">https://example.kr/view/AKR1</guid>
  <pubDate>Sat, 14 Nov 2026 20:42:24 +0900</pubDate>
  <description><![CDATA[(서울=연합뉴스) 기자 = 반도체 수출이 &quot;역대 최대&quot;를 기록했다...]]></description>
  <media:content url="https://img.example.kr/photo.jpg" type="image/jpeg"></media:content>
</item>
<item>
  <title><![CDATA[링크 없는 항목]]></title>
  <pubDate>Sat, 14 Nov 2026 20:00:00 +0900</pubDate>
</item>
</channel></rss>`;

const mk = `<rss><channel><item>
  <title><![CDATA[금리 동결]]></title>
  <link><![CDATA[https://example.kr/news/economy/2]]></link>
  <pubDate>Sat, 14 Nov 2026 14:44:16 +09:00</pubDate>
  <description><![CDATA[<p>한국은행이 기준금리를 <b>동결</b>했다.</p>]]></description>
  <media:content medium="image" url="http://insecure.example.kr/a.png" />
</item></channel></rss>`;

const bbcNoCdata = `<rss><channel><item>
  <title>Fed &amp; markets: rates on hold</title>
  <description>Officials said rates stay &lt;b&gt;unchanged&lt;/b&gt; for now.</description>
  <link>https://example.co.uk/news/articles/c1?at_medium=RSS&amp;at_campaign=rss</link>
  <pubDate>Sat, 14 Nov 2026 06:42:27 GMT</pubDate>
  <media:thumbnail width="240" height="135" url="https://ichef.example.co.uk/x.jpg"/>
</item></channel></rss>`;

const titleOnly = `<rss><channel><item>
  <title><![CDATA["방송 한 번에 한 달 치" [트렌드+]]]></title>
  <link><![CDATA[https://example.kr/article/3]]></link>
  <pubDate>Sat, 14 Nov 2026 21:00:01 +0900</pubDate>
</item></channel></rss>`;

const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
  <title type="html">Chip export curbs widen</title>
  <link rel="alternate" href="https://example.com/2026/11/14/chips"/>
  <published>2026-11-14T01:00:00Z</published>
  <summary>New curbs cover memory.</summary>
</entry></feed>`;

describe("parseRss", () => {
  it("reads CDATA titles, decodes entities, and converts the publisher time to ISO", () => {
    const [a] = parseRss(yna, KO);
    expect(a.title).toBe(`반도체 수출 "역대 최대"…3분기 '호조'`);
    expect(a.url).toBe("https://example.kr/view/AKR1");
    expect(a.published_at).toBe("2026-11-14T11:42:24.000Z");
    expect(a.text).toBe(`(서울=연합뉴스) 기자 = 반도체 수출이 "역대 최대"를 기록했다...`);
    expect(a.basis).toBe("excerpt");
    expect(a.image_url).toBe("https://img.example.kr/photo.jpg");
    expect(a).toMatchObject({ language: "ko", source: "yna.co.kr", source_country: "KR", query_country: "KR", category: "economy" });
  });

  it("skips items without a usable link", () => {
    expect(parseRss(yna, KO)).toHaveLength(1);
  });

  it("accepts '+09:00' offsets, CDATA links, strips HTML, and refuses non-https images", () => {
    const [a] = parseRss(mk, KO);
    expect(a.url).toBe("https://example.kr/news/economy/2");
    expect(a.published_at).toBe("2026-11-14T05:44:16.000Z");
    expect(a.text).toBe("한국은행이 기준금리를 동결했다.");
    expect(a.image_url).toBeNull();
  });

  it("handles plain-text items, escaped HTML, GMT dates and media:thumbnail", () => {
    const [a] = parseRss(bbcNoCdata, EN);
    expect(a.title).toBe("Fed & markets: rates on hold");
    expect(a.url).toBe("https://example.co.uk/news/articles/c1?at_medium=RSS&at_campaign=rss");
    expect(a.text).toBe("Officials said rates stay unchanged for now.");
    expect(a.published_at).toBe("2026-11-14T06:42:27.000Z");
    expect(a.image_url).toBe("https://ichef.example.co.uk/x.jpg");
    expect(a.source_country).toBe("GB");
  });

  it("falls back to title-only when the feed has no description", () => {
    const [a] = parseRss(titleOnly, KO);
    expect(a.title).toBe(`"방송 한 번에 한 달 치" [트렌드+]`);
    expect(a.text).toBeNull();
    expect(a.basis).toBe("title_only");
  });

  it("reads Atom entries", () => {
    const [a] = parseRss(atom, EN);
    expect(a).toMatchObject({ url: "https://example.com/2026/11/14/chips", title: "Chip export curbs widen", published_at: "2026-11-14T01:00:00.000Z", text: "New curbs cover memory." });
  });

  it("never invents a publication time", () => {
    const xml = `<rss><channel><item><title>t</title><link>https://example.com/a</link><pubDate>not a date</pubDate></item></channel></rss>`;
    expect(parseRss(xml, EN)[0].published_at).toBeNull();
  });
});

describe("rssProvider", () => {
  it("keeps items inside the window, reports a failing feed, and keeps the others", async () => {
    const ok = `<rss><channel>
      <item><title>new</title><link>https://example.com/new</link><pubDate>Sat, 14 Nov 2026 10:00:00 GMT</pubDate></item>
      <item><title>old</title><link>https://example.com/old</link><pubDate>Sat, 07 Nov 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>`;
    const fetchImpl = vi.fn(async (url: URL | string) =>
      String(url).includes("broken") ? new Response("nope", { status: 503 }) : new Response(ok, { status: 200 }),
    );
    const feeds = [EN, { ...EN, url: "https://broken.example/rss", source: "broken.example" }];
    const res = await rssProvider(feeds, fetchImpl as unknown as typeof fetch, 0).fetch({ since: new Date("2026-11-14T00:00:00Z"), until: new Date("2026-11-15T00:00:00Z") });
    expect(res.articles.map((a) => a.title)).toEqual(["new"]);
    expect(res.errors).toEqual(["rss/broken.example: RSS_HTTP_503"]);
  });
});

describe("combineProviders", () => {
  it("merges articles and errors from every provider", async () => {
    const a: NewsProvider = { name: "a", fetch: async () => ({ articles: [], saturated: false, errors: ["a failed"] }) };
    const b: NewsProvider = { name: "b", fetch: async () => ({ articles: [], saturated: true, errors: [] }) };
    const c = combineProviders([a, b]);
    expect(c.name).toBe("a+b");
    const res = await c.fetch({ since: new Date(0), until: new Date() });
    expect(res).toEqual({ articles: [], saturated: true, errors: ["a failed"] });
  });
});

// 11/28: 뉴스 화면의 "국제·정치"·"사회" 탭이 늘 비어 있었다. 분야는 RSS로만 정해지는데(AI는 분야를 정하지 않음)
// 정치·사회로 지정된 피드가 하나도 없었기 때문. 국제 뉴스 피드는 국제·정치로, 사회 피드를 하나 더한다.
describe("news category coverage", () => {
  it("every news tab (category) has at least one feed", () => {
    for (const c of CATEGORIES) expect(DEFAULT_FEEDS.some((f) => f.category === c), c).toBe(true);
  });
  it("international-news feeds are filed under politics (국제·정치), not left uncategorised", () => {
    const intl = DEFAULT_FEEDS.filter((f) => /international|30300018|100727362/.test(f.url));
    expect(intl.length).toBeGreaterThanOrEqual(4);
    for (const f of intl) expect(f.category, f.url).toBe("politics");
  });
});
