import { describe, expect, it } from "vitest";
import { normalizeUrl } from "@/lib/pipeline/url";
import { cpFind, cpLength, cpSlice, extractNumbers } from "@/lib/pipeline/text";

describe("normalizeUrl", () => {
  it("strips allow-listed tracking params and fragment", () => {
    expect(normalizeUrl("https://News.Example.com/a?utm_source=x&fbclid=1&id=42#top")).toBe(
      "https://news.example.com/a?id=42",
    );
  });

  it("keeps article-identifying params so different articles stay different", () => {
    const a = normalizeUrl("https://n.example.kr/view?no=100&utm_medium=sns");
    const b = normalizeUrl("https://n.example.kr/view?no=101");
    expect(a).toBe("https://n.example.kr/view?no=100");
    expect(a).not.toBe(b);
  });

  it("is order-insensitive for the remaining params", () => {
    expect(normalizeUrl("https://x.com/p?b=2&a=1")).toBe(normalizeUrl("https://x.com/p?a=1&b=2"));
  });

  it("rejects non-http schemes", () => {
    expect(() => normalizeUrl("javascript:alert(1)")).toThrow();
  });
});

describe("code point offsets", () => {
  const s = "🇰🇷 삼성전자가 발표했다";

  it("counts emoji flags as code points, not UTF-16 units", () => {
    expect(cpLength("🇰🇷")).toBe(2);
    expect("🇰🇷".length).toBe(4);
  });

  it("cpFind/cpSlice round-trip on Korean text after emoji", () => {
    const r = cpFind(s, "삼성전자")!;
    expect(r).toEqual({ start: 3, end: 7 });
    expect(cpSlice(s, r.start, r.end)).toBe("삼성전자");
  });

  it("extractNumbers normalises thousands separators", () => {
    expect(extractNumbers("1,200억 and 3.5% in 2026")).toEqual(["1200", "3.5", "2026"]);
  });
});
