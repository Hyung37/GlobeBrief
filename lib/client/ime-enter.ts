/**
 * 한글처럼 조합해서 치는 입력에서 Enter를 "한 번 누르면 정확히 한 번" 처리한다 (2026-11-29).
 * - Windows 한글 입력기: 조합 중 Enter 한 번만 온다 → 조합이 끝나 입력값이 반영된 뒤(settled) 실행.
 * - macOS: 조합 중 Enter 뒤에 보통 Enter가 한 번 더 온다 → 그 Enter에서 한 번만 실행.
 * 조합 중 Enter를 그냥 무시하면 Windows에서 Enter를 두 번 눌러야 했다(상단 검색창).
 * macOS에서 조합 끝(settled)이 뒤따르는 Enter보다 먼저 돌면 그 Enter로 한 번 더 실행될 수 있어(2026-11-29 리뷰),
 * settled로 실행한 직후 짧은 시간(TRAILING_ENTER_MS) 안에 오는 Enter는 같은 누름으로 보고 버린다.
 */
export const TRAILING_ENTER_MS = 150;

export function createImeEnter(now: () => number = () => Date.now()) {
  let pending = false;
  let ranAt = -Infinity;
  return {
    /** Enter keydown. true면 지금 실행, false면 조합이 끝날 때까지 미룬다(또는 방금 실행한 누름의 꼬리라 버린다) */
    keydown(isComposing: boolean): boolean {
      if (isComposing) {
        pending = true;
        return false;
      }
      pending = false;
      if (now() - ranAt < TRAILING_ENTER_MS) return false; // macOS: 조합 끝으로 이미 실행한 같은 누름
      return true;
    },
    /** 조합이 끝나고 입력값이 반영된 뒤 부른다. 미뤄 둔 Enter가 있으면 true(지금 실행) */
    settled(): boolean {
      const run = pending;
      pending = false;
      if (run) ranAt = now();
      return run;
    },
    /** Escape 등: 미뤄 둔 Enter를 버린다 */
    cancel() {
      pending = false;
    },
  };
}
