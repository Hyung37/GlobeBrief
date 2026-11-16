import { describe, expect, it } from "vitest";
import { nextSelection } from "@/lib/globe/select";

describe("지구본 나라 클릭 → 다음 선택", () => {
  it("아무것도 선택 안 했으면 누른 나라를 선택", () => {
    expect(nextSelection(null, "JP")).toBe("JP");
  });
  it("다른 나라를 누르면 그 나라로 바꿈", () => {
    expect(nextSelection("KR", "JP")).toBe("JP");
  });
  it("이미 선택한 나라를 한 번 더 누르면 선택 취소", () => {
    expect(nextSelection("JP", "JP")).toBeNull();
  });
});
