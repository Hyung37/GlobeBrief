// 이용약관·개인정보 처리방침 공통 값. 문서를 고치면 POLICY_VERSION(시행일)을 바꾸고, 가입 동의 기록에 이 값이 남는다.

/** 이용약관·개인정보 처리방침 시행일 (가입 동의 기록에 남는 버전) */
export const POLICY_VERSION = "2026-12-01"; // 2026-12-01: 아이디·비밀번호 찾기를 관리자 직접 연락으로 — 요청 저장 항목 삭제

/**
 * 관리자 연락 이메일 (2026-12-01, 사용자 결정) — 아이디·비밀번호 찾기·계정 잠김 안내에 글자로 보여 준다(메일 쓰기 링크는 만들지 않음).
 * 개인 메일이 아니라 서비스 전용 계정이다. 바꿀 때는 이 한 줄만 고친다.
 */
export const ADMIN_EMAIL = "globebrief026@gmail.com";

/**
 * 운영자 정보 (처리방침에 반드시 적어야 하는 개인정보 보호책임자·연락처). 배포 환경 변수로 넣는다 — 코드에 개인 연락처를 쓰지 않는다.
 * 비어 있으면 처리방침 화면에 "운영자 정보 미입력" 경고를 보여 준다.
 */
export function operatorInfo() {
  return {
    name: process.env.NEXT_PUBLIC_OPERATOR_NAME?.trim() || null,
    contact: process.env.NEXT_PUBLIC_PRIVACY_CONTACT?.trim() || null,
    /** Supabase 프로젝트 지역 (예: "대한민국(서울)", "미국 동부"). 국외 이전 고지에 쓴다 */
    dataRegion: process.env.NEXT_PUBLIC_SUPABASE_REGION?.trim() || null,
  };
}
