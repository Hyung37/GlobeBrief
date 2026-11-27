// 지구본 왼쪽 조작 버튼 묶음 사이 구분선과 공용 아이콘 (회원 홈·비회원 둘러보기가 같이 쓴다)
import type { LayerId } from "./useGlobeLayers";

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

/** 레이어 대표 색 (패널 스위치·아이콘, 상태 칸 아이콘) — 지구본에 그리는 색에 맞춘다 */
export const LAYER_ACCENT: Record<LayerId, string> = {
  satellites: "#38bdf8",
  earthquakes: "#f87171",
  flights: "#fbbf24",
  conflicts: "#f97316",
};

/**
 * 레이어 아이콘 (이모지 대신: 운영체제마다 모양·크기가 달라 줄이 들쭉날쭉했다).
 * 위성 = 본체 + 태양전지판, 지진 = 지진계 파형, 비행기 = 기체 윤곽, 분쟁·폭력 = 엇갈린 칼
 */
export function LayerGlyph({ id, className = "h-4 w-4", style }: { id: LayerId; className?: string; style?: React.CSSProperties }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} style={style} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {id === "satellites" ? (
        <>
          <rect x="9" y="10" width="6" height="6" rx="1" />
          <rect x="1.5" y="11" width="5" height="4" rx=".5" />
          <rect x="17.5" y="11" width="5" height="4" rx=".5" />
          <path d="M6.5 13H9M15 13h2.5M12 10V6.5M10 5.5h4" />
        </>
      ) : id === "earthquakes" ? (
        <path d="M2 12h4l2-6 4 12 3-9 2 3h5" />
      ) : id === "flights" ? (
        <path d="M12 3c.8 0 1.4.7 1.4 1.5v5l7.1 4.1v1.9l-7.1-2.1v4.1l2.1 1.6V21L12 20l-3.5 1v-1.9l2.1-1.6v-4.1l-7.1 2.1v-1.9l7.1-4.1v-5C10.6 3.7 11.2 3 12 3Z" />
      ) : (
        <path d="M4 4l10.5 10.5M12.5 16.5l4-4M14.5 14.5 19 19M20 4 9.5 14.5M7.5 12.5l4 4M9.5 14.5 5 19" />
      )}
    </svg>
  );
}

/** 잠금 아이콘 (구독자 전용 레이어) */
export function LockIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** 레이어 버튼 위 켜진 레이어 수 (0이면 안 보임). 화면 읽기 프로그램에는 버튼 title·aria로 따로 알린다 */
export function LayerCountBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-sky-400 px-1 text-[10px] font-bold leading-none text-slate-950 ring-2 ring-space">
      {count}
    </span>
  );
}
