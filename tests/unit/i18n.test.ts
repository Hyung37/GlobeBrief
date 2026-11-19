import { describe, expect, it } from "vitest";
import { errorText, localeOf, translator } from "@/lib/i18n";

class CodedError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

describe("translator", () => {
  it("picks the sentence for the display language", () => {
    expect(translator("ko")("관심", "Watchlist")).toBe("관심");
    expect(translator("en")("관심", "Watchlist")).toBe("Watchlist");
  });
  it("maps the language to an Intl locale", () => {
    expect(localeOf("ko")).toBe("ko-KR");
    expect(localeOf("en")).toBe("en-US");
  });
});

describe("errorText", () => {
  const fallback = { ko: "실패했습니다.", en: "Failed." };
  it("Korean screen shows the server's own message", () => {
    expect(errorText(new CodedError("INVALID_CREDENTIALS", "아이디 또는 비밀번호가 맞지 않습니다."), "ko", fallback)).toBe("아이디 또는 비밀번호가 맞지 않습니다.");
  });
  it("English screen never shows the Korean server message: known codes get English text", () => {
    expect(errorText(new CodedError("INVALID_CREDENTIALS", "아이디 또는 비밀번호가 맞지 않습니다."), "en", fallback)).toBe("The ID or password is incorrect.");
    expect(errorText(new CodedError("PENDING_APPROVAL", "관리자 승인 대기 중"), "en", fallback)).toMatch(/approval/);
  });
  it("unknown codes and errors without a code fall back to the screen's sentence", () => {
    expect(errorText(new CodedError("SOMETHING_NEW", "새 오류"), "en", fallback)).toBe("Failed.");
    expect(errorText(new TypeError("boom"), "ko", fallback)).toBe("실패했습니다.");
    expect(errorText("x", "en", fallback)).toBe("Failed.");
  });
});
