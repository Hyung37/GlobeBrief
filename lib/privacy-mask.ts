// 화면에 보이는 개인정보 일부 가리기 (2026-11-29, 내 정보·설정). 수업 발표·화면 공유 중에 설정을 열어도 학번·이메일이
// 그대로 드러나지 않게 처음엔 가리고, 본인이 "보기"를 누르면 전부 보인다. 가린 자리 수는 원래 글자 수와 같다.

const stars = (n: number) => "*".repeat(Math.max(1, n));

/** 학번: 앞 4자리 + 끝 2자리만 (5~6자리 학번은 처음·끝 1자리만) */
export function maskStudentId(v: string): string {
  const [head, tail] = v.length <= 6 ? [1, 1] : [4, 2];
  return v.slice(0, head) + stars(v.length - head - tail) + v.slice(v.length - tail);
}

/** 이메일: @ 앞은 처음 2글자만(2글자 이하면 1글자), 도메인은 그대로. 이메일 모양이 아니면 전부 가림 */
export function maskEmail(v: string): string {
  const at = v.lastIndexOf("@");
  if (at < 1 || at === v.length - 1) return "***";
  const local = v.slice(0, at);
  const keep = local.length <= 2 ? 1 : 2;
  return local.slice(0, keep) + stars(local.length - keep) + v.slice(at);
}
