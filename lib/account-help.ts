// 아이디·비밀번호 찾기 메일 양식 (2026-12-01). 사용자가 찾기 화면에서 복사해 관리자 이메일(ADMIN_EMAIL)로 보낸다.
// 관리자가 가입 정보와 대조할 항목(이름·학번·가입한 학교 이메일)과 요청 내용만 묻는다 — 비밀번호는 묻지 않는다.
import type { Lang } from "./contracts/ai";

export interface AccountHelpTemplate {
  subject: string;
  /** 복사해 채우는 빈 양식 */
  body: string;
  /** 화면에 보여 주는 작성 예시 (복사 대상 아님) */
  example: string;
}

export function accountHelpTemplate(lang: Lang): AccountHelpTemplate {
  if (lang === "en") {
    return {
      subject: "[GlobeBrief] ID / password help request",
      body: [
        "Name:",
        "Student ID:",
        "School email used to sign up:",
        "Request: Password reset / Find my ID",
        "ID (if you remember it):",
      ].join("\n"),
      example: ["Name: Gildong Hong", "Student ID: 202612345", "School email used to sign up: hong@kangnam.ac.kr", "Request: Password reset", "ID (if you remember it): hong12"].join("\n"),
    };
  }
  return {
    subject: "[GlobeBrief] 아이디·비밀번호 찾기 요청",
    body: ["이름:", "학번:", "가입한 학교 이메일:", "요청 내용: 비밀번호 재설정 / 아이디 찾기", "아이디(기억하시는 경우):"].join("\n"),
    example: ["이름: 홍길동", "학번: 202612345", "가입한 학교 이메일: hong@kangnam.ac.kr", "요청 내용: 비밀번호 재설정", "아이디(기억하시는 경우): hong12"].join("\n"),
  };
}
