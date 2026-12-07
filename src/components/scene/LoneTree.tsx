import { useLayoutEffect, useRef } from "react";
import { Color, InstancedMesh } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { usePark } from "@/stores/parkStore";
import type { ParkData } from "@/types/park";
import { placeLeaves, useLeafSprites, useParkTree } from "./parkTree";

// 나홀로나무: 장식용 수목과 같은 공원 활엽수를 조금 더 크게 한 그루 그린다.
// 랜드마크라 클릭하면 장소 카드를 연다.
const WIDTH = 12.5,
  HEIGHT = 11.5;
export const LONE_TREE = {
  id: "lawn_tree",
  height: HEIGHT,
  /** 이 반경 안의 장식용 수목은 그리지 않는다. */
  clearance: 8,
} as const;
const TINT = new Color(0.96, 1.02, 0.9);

function Model({ x, z }: { x: number; z: number }) {
  const { wood, leafMap, barkMap, clumps } = useParkTree();
  const sprites = useLeafSprites(clumps, 1, leafMap);
  const leaves = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = leaves.current;
    if (!mesh) return;
    placeLeaves(mesh, clumps, 0, [0, 0, 0], WIDTH, HEIGHT, 0, TINT);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [clumps, sprites]);
  const visible = usePark((s) => s.layers.grass || s.view === "walk");
  return (
    <group
      position={[x, getElevation(x, z) - 0.15, z]}
      visible={visible}
      onClick={(e) => {
        const state = usePark.getState();
        if (e.delta > 4 || state.view !== "map" || state.interior) return;
        e.stopPropagation();
        state.select(LONE_TREE.id, [x, z]);
      }}
    >
      <mesh
        geometry={wood.geometry}
        scale={[WIDTH, HEIGHT, WIDTH]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={barkMap} roughness={0.92} />
      </mesh>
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

export function LoneTree({ park }: { park: ParkData }) {
  const poi = park.pois.find((p) => p.id === LONE_TREE.id);
  return poi ? <Model x={poi.position[0]} z={poi.position[1]} /> : null;
}
