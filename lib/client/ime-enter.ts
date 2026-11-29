/**
 * 한글처럼 조합해서 치는 입력에서 Enter를 "한 번 누르면 정확히 한 번" 처리한다 (2026-11-29).
 * - Windows 한글 입력기: 조합 중 Enter 한 번만 온다 → 조합이 끝나 입력값이 반영된 뒤(settled) 실행.
 * - macOS: 조합 중 Enter 뒤에 보통 Enter가 한 번 더 온다 → 그 Enter에서 한 번만 실행.
 * 조합 중 Enter를 그냥 무시하면 Windows에서 Enter를 두 번 눌러야 했다(상단 검색창).
 */
export function createImeEnter() {
  let pending = false;
  return {
    /** Enter keydown. true면 지금 실행, false면 조합이 끝날 때까지 미룬다 */
    keydown(isComposing: boolean): boolean {
      if (isComposing) {
        pending = true;
        return false;
      }
      pending = false;
      return true;
    },
    /** 조합이 끝나고 입력값이 반영된 뒤 부른다. 미뤄 둔 Enter가 있으면 true(지금 실행) */
    settled(): boolean {
      const run = pending;
      pending = false;
      return run;
    },
    /** Escape 등: 미뤄 둔 Enter를 버린다 */
    cancel() {
      pending = false;
    },
  };
}
