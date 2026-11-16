/** 지구본에서 나라를 눌렀을 때 다음 선택: 이미 선택한 나라를 다시 누르면 선택 취소(null). */
export function nextSelection(current: string | null, clicked: string): string | null {
  return current === clicked ? null : clicked;
}
