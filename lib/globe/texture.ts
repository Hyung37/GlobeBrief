// 지구 사진 해상도 고르기: 큰 화면은 8k, 휴대폰·8k를 못 쓰는 GPU는 4k.
// 그래픽 카드 없이 CPU로 그리는 환경(소프트웨어 렌더러)은 큰 사진을 올리는 데만 몇 초가 걸려 화면이 멈추므로
// 처음 입힌 2k를 그대로 쓴다 (하드웨어 가속을 끈 브라우저, 원격 데스크톱, 자동 테스트 등).

export type DayTexture = "8k" | "4k" | null;

/** 소프트웨어 렌더러 이름 (Chrome SwiftShader, Mesa llvmpipe/softpipe, Windows 기본 렌더러) */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;

export function isSoftwareRenderer(rendererName: string | null | undefined): boolean {
  return !!rendererName && SOFTWARE.test(rendererName);
}

/** 2k 다음에 바꿔 끼울 선명한 사진. null이면 2k 그대로 */
export function sharpDayTexture(opts: { small: boolean; maxTextureSize: number; rendererName?: string | null }): DayTexture {
  if (isSoftwareRenderer(opts.rendererName)) return null;
  return !opts.small && opts.maxTextureSize >= 8192 ? "8k" : "4k";
}

/** WebGL이 알려 주는 그래픽 장치 이름 (모르면 null) */
export function webglRendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string | null {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "") || null;
  } catch {
    return null;
  }
}
