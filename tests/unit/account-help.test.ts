import { describe, expect, it } from "vitest";
import { accountHelpTemplate } from "@/lib/account-help";

// 아이디·비밀번호 찾기 메일 양식 (2026-12-01): 사용자가 복사해 관리자 이메일로 보낸다 — 관리자가 가입 정보와 대조할 항목만 묻는다.

describe("찾기 메일 양식", () => {
  it("제목에 서비스 이름과 요청 종류", () => {
    expect(accountHelpTemplate("ko").subject).toBe("[GlobeBrief] 아이디·비밀번호 찾기 요청");
    expect(accountHelpTemplate("en").subject).toBe("[GlobeBrief] ID / password help request");
  });

  it("본문: 이름·학번·가입한 학교 이메일·요청 내용 칸 (관리자가 대조할 항목)", () => {
    const { body } = accountHelpTemplate("ko");
    for (const field of ["이름:", "학번:", "가입한 학교 이메일:", "요청 내용:", "아이디(기억하시는 경우):"]) expect(body).toContain(field);
    expect(body).toContain("비밀번호 재설정 / 아이디 찾기");
  });

  it("비밀번호는 묻지 않는다 — 기존 비밀번호를 메일에 쓰지 않게", () => {
    for (const lang of ["ko", "en"] as const) {
      const { body } = accountHelpTemplate(lang);
      expect(body).not.toMatch(/비밀번호:|기존 비밀번호|password:/i);
    }
  });

  it("빈 양식에는 예시 값이 들어가지 않는다 (복사해 그대로 채우게)", () => {
    const { body, example } = accountHelpTemplate("ko");
    expect(body).not.toContain("홍길동");
    expect(example).toContain("홍길동");
    expect(example).toContain("@kangnam.ac.kr");
  });
});
