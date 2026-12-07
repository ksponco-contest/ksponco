import {
  MeshDepthMaterial,
  MeshStandardMaterial,
  RGBADepthPacking,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from "three";

// 잎 뭉치를 항상 카메라를 향하는 사진 스프라이트로 그린다. 고정 방향 카드는 비스듬히 보면
// 텍스처가 늘어져 줄무늬나 가시 같은 선으로 보이기 때문이다.
// 인스턴스 행렬에서는 위치(4열)와 크기(1열 길이)만 쓴다. aTile은 2x2 아틀라스 타일의
// 왼쪽 아래 UV, aFlip이 음수면 좌우를 뒤집는다.

const ATTRIBUTES =
  "#include <common>\nattribute vec2 aTile;\nattribute float aFlip;";
const TILE_UV = `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = vec2(aFlip < 0.0 ? 1.0 - vMapUv.x : vMapUv.x, vMapUv.y) * 0.5 + aTile;
#endif`;
const BILLBOARD = `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
gl_Position = projectionMatrix * mvPosition;`;

function billboard(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", ATTRIBUTES)
    .replace("#include <uv_vertex>", TILE_UV)
    .replace("#include <project_vertex>", BILLBOARD);
}

export function leafSpriteMaterial(map: Texture) {
  const material = new MeshStandardMaterial({
    map,
    alphaTest: 0.5,
    roughness: 1,
  });
  material.onBeforeCompile = (shader) => {
    billboard(shader);
    // 사진에 빛이 이미 들어 있으므로 법선은 화면 위쪽으로 기울여 밝기 변화를 줄인다.
    shader.vertexShader = shader.vertexShader.replace(
      "#include <normal_vertex>",
      `transformedNormal = normalize(vec3(0.0, 0.0, 0.6) + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
#include <normal_vertex>`,
    );
  };
  return material;
}

/** 그림자 패스용: 빛을 향하는 같은 스프라이트로, 잎 모양대로 둥근 그림자를 떨어뜨린다. */
export function leafSpriteDepthMaterial(map: Texture) {
  const material = new MeshDepthMaterial({
    map,
    alphaTest: 0.5,
    depthPacking: RGBADepthPacking,
  });
  material.onBeforeCompile = billboard;
  return material;
}
