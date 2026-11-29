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

  it("macOS, the other order: the composition settles first, then the trailing Enter arrives → still run once", () => {
    // 2026-11-29 리뷰: 조합 끝(settled)이 뒤따르는 Enter보다 먼저 돌면 같은 선택이 두 번 실행될 수 있었다
    let now = 1_000;
    const g = createImeEnter(() => now);
    expect(g.keydown(true)).toBe(false);
    expect(g.settled()).toBe(true); // 여기서 실행
    now += 30;
    expect(g.keydown(false)).toBe(false); // 바로 뒤따른 Enter는 같은 누름 — 다시 실행하지 않음
    now += 1_000;
    expect(g.keydown(false)).toBe(true); // 한참 뒤 새로 누른 Enter는 실행
  });

  it("typing without Enter never runs, and Escape drops a pending Enter", () => {
    const g = createImeEnter();
    expect(g.settled()).toBe(false);
    g.keydown(true);
    g.cancel();
    expect(g.settled()).toBe(false);
  });
});
