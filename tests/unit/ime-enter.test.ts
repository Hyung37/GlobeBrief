import { describe, expect, it } from "vitest";
import { createImeEnter } from "@/lib/client/ime-enter";

// 상단 검색창에서 한글을 치고 Enter를 한 번 누르면 반응이 없었다(11/28). 조합 중 Enter는 무시했는데,
// Windows 한글 입력기는 그 Enter 한 번(조합 중)만 보내서 한 번 더 눌러야 했다. macOS는 조합 중 Enter 뒤에
// 조합이 끝난 Enter를 한 번 더 보낸다 — 둘 다 "한 번 눌렀으면 정확히 한 번" 실행돼야 한다.
describe("Enter while composing Korean runs exactly once", () => {
  it("Windows: one composing Enter, then the composition ends → run once after it settles", () => {
    const g = createImeEnter();
    expect(g.keydown(true)).toBe(false); // 조합 중이라 아직 실행하지 않음
    expect(g.settled()).toBe(true); // 조합이 끝나 입력값이 반영된 뒤 실행
    expect(g.settled()).toBe(false); // 한 번만
  });

  it("macOS: composing Enter, then a normal Enter → run once (on the normal Enter)", () => {
    const g = createImeEnter();
    expect(g.keydown(true)).toBe(false);
    expect(g.keydown(false)).toBe(true);
    expect(g.settled()).toBe(false); // 이미 실행했으니 다시 하지 않음
  });

  it("plain Enter (English, or after the composition already ended) runs at once", () => {
    const g = createImeEnter();
    expect(g.keydown(false)).toBe(true);
    expect(g.settled()).toBe(false);
  });

  it("typing without Enter never runs, and Escape drops a pending Enter", () => {
    const g = createImeEnter();
    expect(g.settled()).toBe(false);
    g.keydown(true);
    g.cancel();
    expect(g.settled()).toBe(false);
  });
});
