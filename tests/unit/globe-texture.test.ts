import { describe, expect, it } from "vitest";
import { isSoftwareRenderer, sharpDayTexture } from "@/lib/globe/texture";

describe("sharpDayTexture (지구 사진 해상도)", () => {
  const gpu = "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)";

  it("큰 화면 + 8k를 쓸 수 있는 GPU는 8k", () => {
    expect(sharpDayTexture({ small: false, maxTextureSize: 16384, rendererName: gpu })).toBe("8k");
  });

  it("휴대폰(좁은 화면)이나 8k를 못 쓰는 GPU는 4k", () => {
    expect(sharpDayTexture({ small: true, maxTextureSize: 16384, rendererName: "Apple GPU" })).toBe("4k");
    expect(sharpDayTexture({ small: false, maxTextureSize: 4096, rendererName: gpu })).toBe("4k");
  });

  it("장치 이름을 모르면 GPU로 본다", () => {
    expect(sharpDayTexture({ small: false, maxTextureSize: 8192, rendererName: null })).toBe("8k");
  });

  it("그래픽 카드 없이 CPU로 그리면 바꿔 끼우지 않는다 (2k 그대로)", () => {
    for (const name of [
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      "llvmpipe (LLVM 15.0.7, 256 bits)",
      "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
    ]) {
      expect(isSoftwareRenderer(name)).toBe(true);
      expect(sharpDayTexture({ small: false, maxTextureSize: 8192, rendererName: name })).toBeNull();
    }
    expect(isSoftwareRenderer(gpu)).toBe(false);
  });
});
