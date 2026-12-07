import { useLayoutEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { Color, InstancedMesh, Mesh, Object3D } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { usePark } from "@/stores/parkStore";
import type { Vec2 } from "@/types/park";
import { placeLeaves, useLeafSprites, useParkTree } from "./parkTree";

const CROWNS = "/models/park/crowns.glb";
const DARK = new Color("#03462E"),
  LIGHT = new Color("#27824A");
// 활엽수 잎은 사진 텍스처에 곱해지므로 흰색 근처에서만 나무마다 살짝 다르게 한다.
const LEAF_SHADE = new Color(0.8, 0.88, 0.74),
  LEAF_BRIGHT = new Color(1.04, 1.06, 0.96);

/** Deterministic per-tree shape: variant, crown width and total height (metres). */
function shapeOf(i: number) {
  const r = ((i * 2654435761) >>> 0) % 100;
  const variant = r < 55 ? 0 : r < 85 ? 1 : 2;
  const w = 6.2 + (i % 11) * 0.57;
  const h = w * (0.76 + (i % 3) * 0.09) + 1.7 + (i % 5) * 0.24;
  return variant === 2
    ? { variant, w: w * 0.72, h: h * 1.18 }
    : { variant, w, h: h * 0.92 };
}

/**
 * 장식용 수목. 활엽수(round·cluster 자리)는 공원 활엽수(parkTree), 침엽수는 crowns.glb의
 * 저폴리 수관이다. 지도와 보행 시점 모두 같은 나무를 쓴다.
 */
export function Trees({ points }: { points: Vec2[] }) {
  const { nodes } = useGLTF(CROWNS);
  const { wood, leafMap, barkMap, clumps } = useParkTree();
  // 0: 활엽수 줄기·가지, 1: 침엽수 수관. 활엽수 잎은 leaves 한 메시에 나무마다 clumps.length개씩.
  const refs = useRef<(InstancedMesh | null)[]>([]);
  const leaves = useRef<InstancedMesh>(null);
  const visible = usePark((s) => s.layers.grass || s.view === "walk");
  // Which mesh (broadleaf or pine) and slot each tree occupies.
  const layout = useMemo(() => {
    const counts = [0, 0];
    const slots = points.map((_, i) => {
      const group = shapeOf(i).variant === 2 ? 1 : 0;
      return { group, index: counts[group]++ };
    });
    return { counts, slots };
  }, [points]);
  const sprites = useLeafSprites(clumps, layout.counts[0], leafMap);

  useLayoutEffect(() => {
    const o = new Object3D();
    const tint = new Color();
    points.forEach(([x, z], i) => {
      const { w, h, variant } = shapeOf(i);
      const { group, index } = layout.slots[i];
      const y = getElevation(x, z) - 0.15,
        angle = i * 2.39996;
      o.position.set(x, y, z);
      o.rotation.set(0, angle, 0);
      o.scale.set(w, h, w);
      o.updateMatrix();
      const mesh = refs.current[group]!;
      mesh.setMatrixAt(index, o.matrix);
      // Leaf colour: pines mix the two greens; broadleaf photos get a light per-tree shade.
      const r = ((i * 7919) % 101) / 100;
      if (variant === 2)
        mesh.setColorAt(index, tint.copy(DARK).lerp(LIGHT, r * 0.45));
      else
        placeLeaves(
          leaves.current!,
          clumps,
          index,
          [x, y, z],
          w,
          h,
          angle,
          tint.copy(LEAF_SHADE).lerp(LEAF_BRIGHT, r),
        );
    });
    for (const m of [...refs.current, leaves.current]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [points, layout, clumps, sprites]);

  return (
    <group visible={visible}>
      <instancedMesh
        ref={(m) => {
          refs.current[0] = m;
        }}
        args={[wood.geometry, undefined, Math.max(1, layout.counts[0])]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={barkMap} roughness={0.92} />
      </instancedMesh>
      <instancedMesh
        ref={(m) => {
          refs.current[1] = m;
        }}
        args={[
          (nodes.crown_pine as Mesh).geometry,
          undefined,
          Math.max(1, layout.counts[1]),
        ]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial vertexColors roughness={0.88} flatShading />
      </instancedMesh>
      {/* 잎 뭉치는 그림자를 드리우기만 한다. 화면과 빛을 향하는 방향이 달라 스스로 받으면 얼룩이 진다. */}
      <instancedMesh
        key={sprites.count}
        ref={leaves}
        args={[sprites.geometry, sprites.material, sprites.count]}
        customDepthMaterial={sprites.depth}
        castShadow
      />
    </group>
  );
}

useGLTF.preload(CROWNS);
