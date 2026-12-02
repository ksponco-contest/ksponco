import { useLayoutEffect, useRef } from "react";
import { InstancedMesh, Object3D } from "three";
import type { ParkData } from "@/types/park";
import { getElevation } from "@/lib/geo/elevation";
type Part = {
  kind: "bench" | "lamp";
  offset: [number, number, number];
  size: [number, number, number];
  color: string;
};
const parts: Part[] = [
  {
    kind: "bench",
    offset: [0, 0.47, 0],
    size: [1.85, 0.09, 0.48],
    color: "#986c44",
  },
  {
    kind: "bench",
    offset: [0, 0.77, 0.22],
    size: [1.85, 0.29, 0.06],
    color: "#916641",
  },
  ...[-0.66, 0.66].map(
    (x) =>
      ({
        kind: "bench" as const,
        offset: [x, 0.23, 0],
        size: [0.09, 0.46, 0.42],
        color: "#4d5651",
      }) as Part,
  ),
  {
    kind: "lamp",
    offset: [0, 2.15, 0],
    size: [0.11, 4.3, 0.11],
    color: "#56615e",
  },
  {
    kind: "lamp",
    offset: [0, 4.25, 0.24],
    size: [0.28, 0.12, 0.62],
    color: "#59645f",
  },
  {
    kind: "lamp",
    offset: [0, 4.17, 0.37],
    size: [0.22, 0.035, 0.31],
    color: "#f3eccc",
  },
];
function Instances({
  part,
  fixtures,
  night,
}: {
  night: boolean;
  part: Part;
  fixtures: ParkData["fixtures"];
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new Object3D();
    let i = 0;
    for (const {
      kind,
      position: [x, z],
      yaw,
    } of fixtures) {
      if (kind !== part.kind) continue;
      const [u, h, v] = part.offset;
      o.rotation.y = yaw;
      o.scale.set(...part.size);
      o.position.set(
        x + u * Math.cos(yaw) + v * Math.sin(yaw),
        getElevation(x, z) + h + 0.12,
        z - u * Math.sin(yaw) + v * Math.cos(yaw),
      );
      o.updateMatrix();
      ref.current!.setMatrixAt(i++, o.matrix);
    }
    ref.current!.count = i;
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [part, fixtures]);
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, fixtures.length]}
      castShadow
    >
      <boxGeometry />
      <meshStandardMaterial color={part.color}
        emissive={night && part === parts.at(-1) ? "#ffd59c" : "#000000"} />
    </instancedMesh>
  );
}
export function Fixtures({ park, night }: { park: ParkData; night: boolean }) {
  return (
    <>
      {night && park.fixtures.map(({ kind, source, position: [x, z], yaw }) =>
        kind === "lamp" && source === "osm" ? (
          <pointLight key={x + "," + z} color="#ffcc88" intensity={120}
            distance={23} decay={2}
            position={[x + 0.37 * Math.sin(yaw), getElevation(x, z) + 4.25, z + 0.37 * Math.cos(yaw)]} />
        ) : null
      )}
      {parts.map((p, i) => (
        <Instances night={night} key={i} part={p} fixtures={park.fixtures} />
      ))}
    </>
  );
}
