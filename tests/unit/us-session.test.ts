import { describe, expect, it } from "vitest";
import { expectedUsSession } from "@/lib/quotes/us.mjs";

// 코드 검토(2026-11-29): 미국 휴장일을 몰라서, 휴장일에는 "그날 종가가 아직 없다"고 보고 Alpha Vantage를 계속 다시 불렀다.
// 배포(Vercel)에서는 서버가 새로 뜰 때마다 1번씩 써서 하루 25회 무료 한도가 바닥나고, 그 뒤 SPY·QQQ가 오류로 보였다.
// 휴장일은 주말처럼 건너뛴다 (NYSE 공식 휴장일, 2026–2027).
const at = (iso: string) => new Date(iso);

describe("expected US session skips NYSE holidays like weekends", () => {
  it("Thanksgiving 2026 (Thu 11/26): the latest session is Wed 11/25", () => {
    expect(expectedUsSession(at("2026-11-26T23:30:00Z"))).toBe("20261125"); // 18:30 ET Thursday
    expect(expectedUsSession(at("2026-11-27T15:00:00Z"))).toBe("20261125"); // 10:00 ET Friday, before that day's close
  });
  it("Christmas 2026 (Fri 12/25): Thu 12/24 until Monday's close", () => {
    expect(expectedUsSession(at("2026-12-26T00:00:00Z"))).toBe("20261224"); // 19:00 ET Friday
    expect(expectedUsSession(at("2026-12-28T15:00:00Z"))).toBe("20261224"); // Monday morning
  });
  it("Independence Day observed (Fri 7/3/2026) and Good Friday 2027 (3/26)", () => {
    expect(expectedUsSession(at("2026-07-04T00:00:00Z"))).toBe("20260702");
    expect(expectedUsSession(at("2027-03-27T00:00:00Z"))).toBe("20270325");
  });
  it("ordinary days are unchanged", () => {
    expect(expectedUsSession(at("2026-11-24T23:30:00Z"))).toBe("20261124"); // Tue after 18:00 ET
    expect(expectedUsSession(at("2026-11-24T15:00:00Z"))).toBe("20261123"); // Tue before 18:00 ET → Mon
    expect(expectedUsSession(at("2026-11-30T15:00:00Z"))).toBe("20261127"); // Mon morning → Fri (11/27 is a trading day)
  });
});
