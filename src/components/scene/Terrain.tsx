import { useMemo, useEffect } from "react";
import { DoubleSide, type BufferGeometry } from "three";
import type { ParkData, LayerKind } from "@/types/park";
import { merge, ribbon, surface } from "@/lib/geometry/park";
import { usePark } from "@/stores/parkStore";
export const palette = {
  ground: "#d4dac7",
  grass: "#90b88f",
  water: "#75b9c9",
  plaza: "#e7d6b8",
  path: "#eee6d3",
  road: "#bdbaa9",
  footway: "#f4ead6",
};
export function Terrain({ park }: { park: ParkData }) {
  const visible = usePark((s) => s.layers);
  const groups = useMemo(() => {
    const out: {
      kind: LayerKind | "footway";
      geometry: BufferGeometry;
      y: number;
    }[] = [];
    for (const [i, kind] of (
      ["ground", "grass", "plaza", "path", "road", "water"] as const
    ).entries()) {
      const polys = park.layers
        .filter((l) => l.kind === kind)
        .flatMap((l) => l.polygons.map((p, j) => surface([p, ...l.holes[j]])));
      const g = merge(polys);
      if (g) out.push({ kind, geometry: g, y: i * 0.035 });
    }
    for (const kind of ["road", "footway"] as const) {
      const g = merge(
        park.lines
          .filter((l) => l.kind === kind)
          .map((l) => ribbon(l.points, l.width)),
      );
      if (g) out.push({ kind, geometry: g, y: kind === "road" ? 0.22 : 0.21 });
    }
    return out;
  }, [park]);
  useEffect(() => () => groups.forEach((v) => v.geometry.dispose()), [groups]);
  return (
    <>
      {groups.map((v) => (
        <mesh
          key={v.kind}
          geometry={v.geometry}
          receiveShadow
          visible={
            v.kind === "grass"
              ? visible.grass
              : v.kind === "water"
                ? visible.water
                : ["path", "road", "footway"].includes(v.kind)
                  ? visible.roads
                  : true
          }
          position-y={v.y}
          onClick={(e) => {
            if (e.delta < 5) usePark.getState().select(null);
          }}
        >
          <meshStandardMaterial
            color={palette[v.kind]}
            side={DoubleSide}
            polygonOffset
            polygonOffsetFactor={-v.y * 10}
          />
        </mesh>
      ))}
    </>
  );
}
export function CrowdDensityLayer() {
  return null;
}
export function NavigationRouteLayer() {
  return null;
}
