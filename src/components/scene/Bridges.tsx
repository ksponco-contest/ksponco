import { useEffect, useMemo } from "react";
import { useTexture } from "@react-three/drei";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import type { ParkData } from "@/types/park";
import { bridgeSpans, type BridgeSpan } from "@/lib/geo/bridges";
import { usePark } from "@/stores/parkStore";

type V = [number, number, number];
const DECK = 0.42; // deck slab thickness
const RAIL = 1.05; // handrail height above the deck
const POST_EVERY = 2; // posts on every second profile sample (about 4 m)

function quad(out: number[], a: V, b: V, c: V, d: V) {
  out.push(...a, ...b, ...c, ...a, ...c, ...d);
}

// A closed tube of rectangular section swept through the given centre points.
function beam(out: number[], centre: V[], side: V[], half: number, depth: number) {
  const corner = (i: number, s: number, up: number): V => [
    centre[i][0] + side[i][0] * half * s,
    centre[i][1] + up,
    centre[i][2] + side[i][2] * half * s,
  ];
  for (let i = 1; i < centre.length; i++) {
    const [a, b] = [i - 1, i];
    quad(out, corner(a, -1, 0), corner(b, -1, 0), corner(b, 1, 0), corner(a, 1, 0));
    quad(out, corner(a, -1, -depth), corner(b, -1, -depth), corner(b, 1, -depth), corner(a, 1, -depth));
    for (const s of [-1, 1])
      quad(out, corner(a, s, 0), corner(b, s, 0), corner(b, s, -depth), corner(a, s, -depth));
  }
  for (const i of [0, centre.length - 1])
    quad(out, corner(i, -1, 0), corner(i, 1, 0), corner(i, 1, -depth), corner(i, -1, -depth));
}

function build({ points, heights, width }: BridgeSpan, deck: number[], metal: number[]) {
  const n = points.length;
  // Unit vector across the deck at each sample, from the averaged direction.
  const side: V[] = points.map((_, i) => {
    const [a, b] = points[Math.max(0, i - 1)],
      [c, d] = points[Math.min(n - 1, i + 1)];
    const l = Math.hypot(c - a, d - b) || 1;
    return [-(d - b) / l, 0, (c - a) / l];
  });
  const centre: V[] = points.map(([x, z], i) => [x, heights[i], z]);
  beam(deck, centre, side, width / 2 + 0.25, DECK);
  for (const s of [-1, 1]) {
    const offset = (width / 2 + 0.12) * s;
    const along = (up: number): V[] =>
      centre.map(([x, y, z], i) => [x + side[i][0] * offset, y + up, z + side[i][2] * offset]);
    beam(metal, along(RAIL), side, 0.05, 0.07);
    beam(metal, along(RAIL * 0.5), side, 0.025, 0.04);
    along(RAIL).forEach((top, i) => {
      if (i % POST_EVERY && i !== n - 1) return;
      const forward: V = [side[i][2], 0, -side[i][0]];
      beam(metal, [
        [top[0] - forward[0] * 0.05, top[1], top[2] - forward[2] * 0.05],
        [top[0] + forward[0] * 0.05, top[1], top[2] + forward[2] * 0.05],
      ], [side[i], side[i]], 0.05, RAIL);
    });
  }
}

// Planar UVs at the terrain's scale so the road deck continues the asphalt around it.
function geometry(values: number[], scale = 1) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(values, 3));
  const uv: number[] = [];
  for (let i = 0; i < values.length; i += 3)
    uv.push(values[i] / scale, -values[i + 2] / scale);
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function Bridges({ park }: { park: ParkData }) {
  // Same asphalt maps and colour as the terrain's road surface (Terrain.tsx).
  const [asphalt, asphaltNormal] = useTexture(
    ["/materials/park/asphalt.webp", "/materials/park/asphalt-normal.webp"],
    ([map, normal]) => {
      for (const t of [map, normal]) t.wrapS = t.wrapT = RepeatWrapping;
      map.colorSpace = SRGBColorSpace;
    },
  );
  const meshes = useMemo(() => {
    const foot: number[] = [],
      road: number[] = [],
      metal: number[] = [];
    for (const s of bridgeSpans(park))
      build(s, s.kind === "road" ? road : foot, metal);
    return [
      [geometry(foot), "#d6c7ad", 0.85],
      [geometry(road, 4), "#bdbcb5", 0.92],
      [geometry(metal), "#6f7a80", 0.45],
    ] as const;
  }, [park]);
  useEffect(() => () => meshes.forEach(([g]) => g.dispose()), [meshes]);
  return (
    <>
      {meshes.map(([g, color, roughness], i) => (
        <mesh
          key={i}
          geometry={g}
          castShadow
          receiveShadow
          onClick={(e) => {
            if (e.delta >= 5) return;
            e.stopPropagation();
            const { view, changeView, select } = usePark.getState();
            if (view === "pick") changeView("walk", [e.point.x, e.point.z]);
            else if (view === "map") select(null);
          }}
        >
          <meshStandardMaterial
            color={color}
            roughness={roughness}
            metalness={i === 2 ? 0.35 : 0}
            map={i === 1 ? asphalt : null}
            normalMap={i === 1 ? asphaltNormal : null}
            side={DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
}
