import { useEffect, useMemo, useState } from "react";
import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  ShapeGeometry,
  Vector2,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec2 } from "@/types/park";

/** City blocks around the park, from OSM (public/data/context.json). */
interface ContextData {
  frame: Vec2[];
  ground: Vec2[][][];
  buildings: { footprint: Vec2[][]; height: number; heightSource: string }[];
  roads: Vec2[][][];
  water: Vec2[][][];
  green: Vec2[][][];
}

function shape([outer, ...holes]: Vec2[][]) {
  const v = (ring: Vec2[]) => ring.map(([x, z]) => new Vector2(x, -z));
  const s = new Shape(v(outer));
  s.holes = holes.map((h) => new Path(v(h)));
  return s;
}

function flat(polys: Vec2[][][], y: number) {
  if (!polys.length) return null;
  const g = new ShapeGeometry(polys.map(shape), 1);
  g.rotateX(-Math.PI / 2).translate(0, y, 0);
  return g;
}

const SINK = 3; // Footings start below the city plane so slopes never show gaps.
const wall = new Color("#d9d4c8"),
  tall = new Color("#c3cbd0"),
  roof = new Color("#efece5");

function blocks(data: ContextData) {
  const parts: BufferGeometry[] = [];
  for (const b of data.buildings) {
    const g = new ExtrudeGeometry(shape(b.footprint), {
      depth: b.height + SINK,
      bevelEnabled: false,
      curveSegments: 1,
    })
      .rotateX(-Math.PI / 2)
      .translate(0, -SINK, 0);
    const pos = g.attributes.position,
      normal = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const body = wall.clone().lerp(tall, Math.min(1, b.height / 60));
    const c = new Color();
    for (let i = 0; i < pos.count; i++) {
      const top = normal.getY(i) > 0.5;
      // Darken walls toward the ground for a cheap ambient-occlusion cue.
      const t = Math.max(0, Math.min(1, (pos.getY(i) + SINK) / (b.height + SINK)));
      if (top) c.copy(roof);
      else c.copy(body).multiplyScalar(0.72 + 0.28 * t);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new Float32BufferAttribute(colors, 3));
    g.deleteAttribute("uv");
    parts.push(g);
  }
  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

export function Surroundings({ night }: { night: boolean }) {
  const [data, setData] = useState<ContextData | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/data/context.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setData(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const geo = useMemo(() => {
    if (!data) return null;
    return {
      ground: flat(data.ground, -0.9),
      green: flat(data.green, -0.7),
      water: flat(data.water, -0.6),
      roads: flat(data.roads, -0.5),
      buildings: blocks(data),
    };
  }, [data]);
  useEffect(
    () => () => {
      if (geo) Object.values(geo).forEach((g) => g?.dispose());
    },
    [geo],
  );
  if (!geo) return null;
  const none = () => null;
  return (
    <group>
      {geo.ground && (
        <mesh geometry={geo.ground} receiveShadow raycast={none}>
          <meshStandardMaterial color={night ? "#676261" : "#c8c5bd"} roughness={1} />
        </mesh>
      )}
      {geo.green && (
        <mesh geometry={geo.green} receiveShadow raycast={none}>
          <meshStandardMaterial color={night ? "#596b62" : "#bfd3a3"} roughness={1} />
        </mesh>
      )}
      {geo.water && (
        <mesh geometry={geo.water} raycast={none}>
          <meshStandardMaterial color={night ? "#465d77" : "#86b4c9"} roughness={0.3} />
        </mesh>
      )}
      {geo.roads && (
        <mesh geometry={geo.roads} receiveShadow raycast={none}>
          <meshStandardMaterial color={night ? "#86919b" : "#e6e4dd"} roughness={0.95} />
        </mesh>
      )}
      {geo.buildings && (
        <mesh
          geometry={geo.buildings}
          castShadow
          receiveShadow
          raycast={none}
        >
          <meshStandardMaterial vertexColors color={night ? "#939ca9" : "#ffffff"} roughness={0.85} />
        </mesh>
      )}
    </group>
  );
}
