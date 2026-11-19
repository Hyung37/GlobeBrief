// 지구본 왼쪽 조작 버튼 묶음 사이 구분선과 공용 아이콘 (회원 홈·비회원 둘러보기가 같이 쓴다)

/** 묶음 구분: 보기(처음 위치·확대·축소) | 표시(이름표·레이어) | 회전 */
export function ToolbarDivider() {
  return <div role="separator" aria-orientation="horizontal" className="mx-2 my-0.5 h-px bg-white/20" />;
}

/** 이름표(태그) 아이콘 — 레이어(겹친 판) 아이콘과 헷갈리지 않게 */
export function TagIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12.2V4a1 1 0 0 1 1-1h8.2a1 1 0 0 1 .7.3l8.1 8.1a1 1 0 0 1 0 1.4l-8.2 8.2a1 1 0 0 1-1.4 0l-8.1-8.1a1 1 0 0 1-.3-.7Z" />
      <circle cx="8" cy="8" r="1.5" />
    </svg>
  );
}

/** 레이어(겹친 판) 아이콘 */
export function LayersIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  );
}
