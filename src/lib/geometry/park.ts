import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  ShapeGeometry,
  Vector2,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getElevation } from "../geo/elevation";
import type { ParkBuilding, Vec2 } from "@/types/park";
function shape([outer, ...holes]: Vec2[][]) {
  const vectors = (ring: Vec2[]) => ring.map(([x, z]) => new Vector2(x, -z));
  const s = new Shape(vectors(outer));
  s.holes = holes.map((h) => new Path(vectors(h)));
  return s;
}
export function surface(rings: Vec2[][]) {
  return new ShapeGeometry(shape(rings))
    .rotateX(-Math.PI / 2)
    .translate(0, getElevation(...rings[0][0]), 0);
}
export function building(b: ParkBuilding) {
  return new ExtrudeGeometry(shape(b.footprint), {
    depth: b.height,
    bevelEnabled: false,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, getElevation(...b.center), 0);
}
export function merge(geos: BufferGeometry[]) {
  if (!geos.length) return null;
  const result = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return result;
}
export function ribbon(points: Vec2[], width: number) {
  const vertices: number[] = [],
    indices: number[] = [];
  points.forEach(([x, z], i) => {
    const prev = points[Math.max(0, i - 1)],
      next = points[Math.min(i + 1, points.length - 1)];
    const dx = next[0] - prev[0],
      dz = next[1] - prev[1],
      s = width / (2 * (Math.hypot(dx, dz) || 1));
    const h = getElevation(x, z);
    vertices.push(x - dz * s, h, z + dx * s, x + dz * s, h, z - dx * s);
    const n = 2 * i;
    if (i) indices.push(n - 2, n, n - 1, n - 1, n, n + 1);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
