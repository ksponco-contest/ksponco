import { useMemo } from "react";
import { CircleGeometry, RingGeometry } from "three";
import { getElevation } from "@/lib/geo/elevation";

// The OSM stage footprint marks the circular paving west of the lawn POI.
const origin = [-189.2, 16.4];
function surface(inner: number, outer: number, x: number, z: number, stretch: number, lift: number) {
  const geometry = inner ? new RingGeometry(inner, outer, 80, 8) : new CircleGeometry(outer, 80);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) + x, dz = pos.getZ(i) * stretch + z;
    pos.setXYZ(i, dx, getElevation(origin[0] + dx, origin[1] + dz) - getElevation(origin[0], origin[1]) + lift, dz);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function Lawn88({ overview = false }: { overview?: boolean }) {
  const surfaces = useMemo(() => [
    ...(!overview ? [{ geometry: surface(0, 64, 0, 0, 1.2, 0), color: "#8c9960" }] : []),
    { geometry: surface(0, 9, -45.1, 5.1, 1, 0.12), color: "#cfbf97" },
    { geometry: surface(7, 8, -45.1, 5.1, 1, 0.18), color: "#82876e" },
  ], [overview]);
  return <group>{surfaces.map(({ geometry, color }) =>
    <mesh key={color} geometry={geometry} receiveShadow><meshStandardMaterial color={color} /></mesh>
  )}</group>;
}
