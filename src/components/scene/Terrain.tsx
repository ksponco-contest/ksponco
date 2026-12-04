import { useMemo, useEffect } from "react";
import { useTexture } from "@react-three/drei";
import {
  CanvasTexture,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import { getElevation, getElevationNormal } from "@/lib/geo/elevation";
import type { ParkData, TerrainMesh } from "@/types/park";
import { usePark } from "@/stores/parkStore";

const finishes = {
  ground: ["#bfd59c", "grass", 5],
  grass: ["#b3cf8e", "grass", 5],
  plaza: ["#e4dccb", "pavers", 1.65],
  path: ["#e4dccb", "pavers", 1.65],
  court: ["#6f9e89", "asphalt", 4],
  playingSurface: ["#507597", "", 1],
  road: ["#bdbcb5", "asphalt", 4],
  footway: ["#efe8d8", "pavers", 1.65],
  parking: ["#bdbcb5", "asphalt", 4],
  paint: ["#f6f5ef", "", 1],
  water: ["#76abc2", "", 5],
} as const;
const keys = Object.keys(finishes) as (keyof typeof finishes)[];
const names = ["grass", "asphalt", "pavers"];
// Map metres into a 4 km square centred on the park origin.
const lightMapExtent = 4096;
function pathLighting(park: ParkData) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pixelsPerMetre = canvas.width / lightMapExtent;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(pixelsPerMetre, pixelsPerMetre);
  ctx.lineCap = ctx.lineJoin = "round";

  // Aerial illumination follows the paved approaches and venue forecourts.
  for (const building of park.buildings) {
    if (!building.modelUrl || building.category !== "concert") continue;
    const outline = building.footprint[0];
    if (!outline?.length) continue;
    ctx.beginPath();
    ctx.moveTo(...outline[0]);
    for (const point of outline.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.shadowBlur = 5;
    ctx.shadowColor = "#a77f60";
    ctx.strokeStyle = "#967963";
    ctx.lineWidth = 8;
    ctx.stroke();
  }
  for (const { kind, width, points, bridge } of park.lines) {
    if (bridge || points.length < 2) continue;
    const major = kind === "road";
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.shadowBlur = major ? 3 : 1.5;
    ctx.shadowColor = major ? "#a08265" : "#715d4d";
    ctx.strokeStyle = major ? "#b49c81" : "#776658";
    ctx.lineWidth = width + (major ? 3 : 1);
    ctx.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.channel = 1;
  return texture;
}

function surface({ xz, index }: TerrainMesh, scale: number, water: boolean) {
  const vertices = new Float32Array((xz.length / 2) * 3);
  const normals = new Float32Array(vertices.length);
  const uv = new Float32Array(xz.length);
  const lightUv = new Float32Array(xz.length);
  for (let i = 0, j = 0; i < xz.length; i += 2, j += 3) {
    const x = xz[i],
      z = xz[i + 1];
    vertices[j] = x;
    vertices[j + 1] = getElevation(x, z);
    vertices[j + 2] = z;
    if (water) normals[j + 1] = 1;
    else normals.set(getElevationNormal(x, z), j);
    lightUv[i] = 0.5 + x / lightMapExtent;
    lightUv[i + 1] = 0.5 - z / lightMapExtent;
    uv[i] = x / scale;
    uv[i + 1] = -z / scale;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(vertices, 3));
  g.setAttribute("normal", new BufferAttribute(normals, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setAttribute("uv1", new BufferAttribute(lightUv, 2));
  g.setIndex(index);
  return g;
}
export function Terrain({ park, night }: { park: ParkData; night: boolean }) {
  const lightMap = useMemo(() => night ? pathLighting(park) : null, [night, park]);
  useEffect(() => () => lightMap?.dispose(), [lightMap]);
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
          ? surface(park.terrainMeshes[kind], finishes[kind][2], kind === "water")
          : new BufferGeometry(),
      ),
    [park],
  );
  useEffect(() => () => meshes.forEach((g) => g.dispose()), [meshes]);
  return (
    <>
      {keys.map((kind, i) => {
        const [color, texture] =
            kind === "grass" && view !== "walk" && !layers.grass
              ? finishes.ground
              : finishes[kind],
          t = names.indexOf(texture) * 2;
        return (
          <mesh
            key={kind}
            name={kind === "ground" ? "walk-pick-ground" : undefined}
            geometry={meshes[i]}
            receiveShadow
            position-y={Math.max(i - 1, 0) * 0.018}
            visible={
              view === "walk" ||
              (kind === "water"
                ? layers.water
                : ["road", "path", "footway"].includes(kind)
                  ? layers.roads
                  : true)
            }
            onClick={(e) => {
              if (e.delta >= 5) return;
              e.stopPropagation();
              if (view === "map") usePark.getState().select(null);
            }}
          >
            {/* Adding or removing a light map changes the terrain shader. */}
            <meshStandardMaterial
              key={night ? "night" : "day"}
              lightMap={lightMap}
              lightMapIntensity={2.6}
              color={color}
              map={t >= 0 ? textures[t] : null}
              normalMap={
                kind === "water" ? ripples : t >= 0 ? textures[t + 1] : null
              }
              roughness={kind === "water" ? 0.23 : 0.92}
              side={DoubleSide}
              polygonOffset={i > 1}
              polygonOffsetUnits={-Math.max(i - 1, 0)}
            />
          </mesh>
        );
      })}
    </>
  );
}
