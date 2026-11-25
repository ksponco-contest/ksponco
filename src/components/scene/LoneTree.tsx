import { useLayoutEffect, useMemo, useRef } from "react";
import { useGLTF, useTexture } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import {
  Color,
  FileLoader,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { getElevation } from "@/lib/geo/elevation";
import { usePark } from "@/stores/parkStore";
import type { ParkData } from "@/types/park";

// 나홀로나무: 공원 랜드마크라 장식용 수목과 따로, 사진 잎 텍스처로 그린다
// (scripts/park/model-lone-tree.py).
export const LONE_TREE = {
  id: "lawn_tree",
  height: 14,
  /** 이 반경 안의 장식용 수목은 그리지 않는다. */
  clearance: 7,
} as const;
const BASE = "/models/park/lone-tree";

interface Clumps {
  tiles: number;
  /** [x, y, z, size(음수면 좌우 반전), tile, shade] — 나무 밑동 기준 m, Y-up */
  clumps: [number, number, number, number, number, number][];
}

// 잎 뭉치를 항상 카메라를 향하는 스프라이트로 그린다. 평면 카드는 비스듬히 보면
// 텍스처가 늘어져 줄무늬로 보이기 때문이다.
function leafMaterial(map: MeshStandardMaterial["map"]) {
  const material = new MeshStandardMaterial({
    map,
    alphaTest: 0.5,
    roughness: 1,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 aTile;\nattribute float aFlip;",
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = vec2(aFlip < 0.0 ? 1.0 - vMapUv.x : vMapUv.x, vMapUv.y) * 0.5 + aTile;
#endif`,
      )
      .replace(
        "#include <normal_vertex>",
        // 사진에 빛이 이미 들어 있으므로 법선은 화면 위쪽으로 기울여 밝기 변화를 줄인다.
        `transformedNormal = normalize(vec3(0.0, 0.0, 0.6) + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
#include <normal_vertex>`,
      )
      .replace(
        "#include <project_vertex>",
        `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  return material;
}

function Model({ x, z }: { x: number; z: number }) {
  const { scene } = useGLTF(BASE + ".glb");
  const raw = useLoader(FileLoader, BASE + ".json") as string;
  const atlas = useTexture(BASE + "-leaves.webp", (t) => {
    if (!Array.isArray(t)) {
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
    }
  });
  const data = useMemo(() => JSON.parse(raw) as Clumps, [raw]);
  const { geometry, material } = useMemo(() => {
    const g = new PlaneGeometry(1, 1);
    g.setAttribute(
      "aTile",
      new InstancedBufferAttribute(
        new Float32Array(
          data.clumps.flatMap(([, , , , tile]) => {
            const row = Math.floor(tile / data.tiles),
              col = tile % data.tiles;
            return [col / data.tiles, 1 - (row + 1) / data.tiles];
          }),
        ),
        2,
      ),
    );
    g.setAttribute(
      "aFlip",
      new InstancedBufferAttribute(
        new Float32Array(data.clumps.map(([, , , size]) => Math.sign(size))),
        1,
      ),
    );
    return { geometry: g, material: leafMaterial(atlas) };
  }, [data, atlas]);
  const leaves = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = leaves.current;
    if (!mesh) return;
    const o = new Object3D(),
      tint = new Color();
    data.clumps.forEach(([cx, cy, cz, size, , shade], i) => {
      o.position.set(cx, cy, cz);
      o.scale.setScalar(Math.abs(size));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, tint.setScalar(shade));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [data, geometry]);
  useLayoutEffect(
    () =>
      scene.traverse((part) => {
        if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
      }),
    [scene],
  );
  useLayoutEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  const visible = usePark((s) => s.layers.grass || s.view === "walk");
  return (
    <group
      position={[x, getElevation(x, z), z]}
      visible={visible}
      onClick={(e) => {
        const state = usePark.getState();
        if (e.delta > 4 || state.view !== "map" || state.interior) return;
        e.stopPropagation();
        state.select(LONE_TREE.id, [x, z]);
      }}
    >
      <primitive object={scene} />
      <instancedMesh
        ref={leaves}
        args={[geometry, material, data.clumps.length]}
      />
    </group>
  );
}

export function LoneTree({ park }: { park: ParkData }) {
  const poi = park.pois.find((p) => p.id === LONE_TREE.id);
  return poi ? <Model x={poi.position[0]} z={poi.position[1]} /> : null;
}
