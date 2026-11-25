import { useMemo, useEffect } from "react";
import { useTexture } from "@react-three/drei";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import { getElevation } from "@/lib/geo/elevation";
import type { ParkData, TerrainMesh } from "@/types/park";
import { usePark } from "@/stores/parkStore";

const finishes = {
  ground: ["#bfd59c", "grass", 5],
  grass: ["#b3cf8e", "grass", 5],
  plaza: ["#e4dccb", "pavers", 1.65],
  path: ["#e4dccb", "pavers", 1.65],
  parking: ["#c3c1b9", "asphalt", 4],
  court: ["#6f9e89", "asphalt", 4],
  playingSurface: ["#507597", "", 1],
  road: ["#bdbcb5", "asphalt", 4],
  footway: ["#efe8d8", "pavers", 1.65],
  paint: ["#f6f5ef", "", 1],
  water: ["#76abc2", "", 5],
} as const;
const keys = Object.keys(finishes) as (keyof typeof finishes)[];
const names = ["grass", "asphalt", "pavers"];
function surface({ xz, index }: TerrainMesh, scale: number) {
  const vertices = [],
    uv = [];
  for (let i = 0; i < xz.length; i += 2) {
    vertices.push(xz[i], getElevation(xz[i], xz[i + 1]), xz[i + 1]);
    uv.push(xz[i] / scale, -xz[i + 1] / scale);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
export function Terrain({ park }: { park: ParkData }) {
  const layers = usePark((s) => s.layers),
    view = usePark((s) => s.view);
  const ripples = useTexture("/materials/park/ripples.webp", (t) => {
    if (!Array.isArray(t)) {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.needsUpdate = true;
    }
  });
  const textures = useTexture(
    names.flatMap((n) =>
      ["", "-normal"].map((s) => "/materials/park/" + n + s + ".webp"),
    ),
    (loaded) => {
      if (!Array.isArray(loaded)) return;
      loaded.forEach((t, i) => {
        t.wrapS = t.wrapT = RepeatWrapping;
        t.anisotropy = 4;
        if (i % 2 === 0) t.colorSpace = SRGBColorSpace;
        t.needsUpdate = true;
      });
    },
  );
  const meshes = useMemo(
    () =>
      keys.map((kind) =>
        park.terrainMeshes[kind]
          ? surface(park.terrainMeshes[kind], finishes[kind][2])
          : new BufferGeometry(),
      ),
    [park],
  );
  useEffect(() => () => meshes.forEach((g) => g.dispose()), [meshes]);
  return (
    <>
      {keys.map((kind, i) => {
        const [color, texture] = finishes[kind],
          t = names.indexOf(texture) * 2;
        return (
          <mesh
            key={kind}
            geometry={meshes[i]}
            receiveShadow
            position-y={i * 0.018}
            visible={
              view === "walk" ||
              (kind === "water"
                ? layers.water
                : kind === "grass"
                  ? layers.grass
                  : ["road", "path", "footway"].includes(kind)
                    ? layers.roads
                    : true)
            }
            onClick={(e) => {
              if (e.delta >= 5) return;
              e.stopPropagation();
              if (view === "pick")
                usePark.getState().changeView("walk", [e.point.x, e.point.z]);
              else if (view === "map") usePark.getState().select(null);
            }}
          >
            <meshStandardMaterial
              color={color}
              map={t >= 0 ? textures[t] : null}
              normalMap={
                kind === "water" ? ripples : t >= 0 ? textures[t + 1] : null
              }
              roughness={kind === "water" ? 0.23 : 0.92}
              side={DoubleSide}
              polygonOffset
              polygonOffsetFactor={-i}
              polygonOffsetUnits={-i}
            />
          </mesh>
        );
      })}
    </>
  );
}
