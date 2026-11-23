import { useLayoutEffect, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { usePark } from "@/stores/parkStore";
import type { Vec2 } from "@/types/park";
export function Trees({ points }: { points: Vec2[] }) {
  const ref = useRef<InstancedMesh>(null);
  const visible = usePark((s) => s.layers.grass);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const obj = new Object3D(),
      tints = ["#719c77", "#689271", "#80a47d", "#739784"];
    points.forEach(([x, z], i) => {
      const radius = 3.4 + (i % 6) * 0.45;
      obj.scale.set(radius, radius * 1.55, radius);
      obj.position.set(x, getElevation(x, z) + radius * 1.35, z);
      obj.rotation.y = i;
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
      mesh.setColorAt(i, new Color(tints[i % 4]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [points]);
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, points.length]}
      visible={visible}
      castShadow
    >
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial flatShading />
    </instancedMesh>
  );
}
