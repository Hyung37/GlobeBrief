import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claimedNumbers, sourceNumbers } from "@/lib/pipeline/text";

// Korean amounts are written with 만/억/조 units ("4억", "5천800만"); English uses
// million/billion ("400 million"). The same amount must be accepted in either form, and a wrong
// scale must still fail. Cases are shared with services/ai/tests/test_validate.py.
const cases = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../fixtures/number-units.json"), "utf8")) as {
  source: string;
  claim: string;
  ok: boolean;
  why: string;
}[];

describe("number units", () => {
  it.each(cases)("$why: $claim ← $source", ({ source, claim, ok }) => {
    const allowed = new Set(sourceNumbers(source));
    const extra = claimedNumbers(claim).filter((n) => !allowed.has(n));
    expect(extra.length === 0, `extra ${extra.join(",")}`).toBe(ok);
  });
});
