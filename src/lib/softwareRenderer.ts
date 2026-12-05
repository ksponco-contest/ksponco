/**
 * 브라우저가 WebGL을 GPU 대신 CPU(SwiftShader 등)로 그리는지.
 * 윈도우 크롬에서 하드웨어 가속이 꺼져 있거나 그래픽 드라이버가 차단되면 이렇게 된다.
 * 이때는 그래픽카드 사양과 상관없이 3D 지도가 멈춘 것처럼 느려진다
 * (같은 장면이 GPU로는 약 60fps, SwiftShader로는 1fps 미만).
 */
export function isSoftwareRenderer(): boolean {
  try {
    const canvas = document.createElement("canvas");
    // 크롬은 소프트웨어 렌더링일 때 이 옵션이 켜진 컨텍스트를 만들어 주지 않는다.
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) {
      const fallback = document.createElement("canvas").getContext("webgl2");
      fallback?.getExtension("WEBGL_lose_context")?.loseContext();
      return Boolean(fallback);
    }
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
