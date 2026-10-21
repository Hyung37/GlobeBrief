import { describe, expect, it } from "vitest";
import { DEMO_ARTICLES } from "@/fixtures/demo/articles";
import { validateAnalysis } from "@/lib/pipeline/validate";

describe("demo fixtures", () => {
  it.each(DEMO_ARTICLES.filter((a) => a.response).map((a) => [a.id, a] as const))(
    "%s passes the same validation as live AI output",
    (_id, a) => {
      expect(validateAnalysis(a.request!, a.response)).toEqual({ ok: true, issues: [] });
    },
  );

  it("all demo content is marked synthetic in its text", () => {
    for (const a of DEMO_ARTICLES) if (a.text) expect(a.text).toMatch(/^\[(SYNTHETIC|가상 기사)\]/);
  });
});
