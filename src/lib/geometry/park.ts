import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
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
// Wall and roof tones by category; roofs read lighter from the aerial view.
const tones = {
  concert: ["#d8cfc2", "#f1ede6"],
  sports: ["#cfd3d2", "#eef0ee"],
  facility: ["#d6cdbd", "#ece6da"],
  other: ["#cdc8bb", "#e4e0d6"],
} as const;
const FOOTING = 2;
export function building(b: ParkBuilding) {
  const g = new ExtrudeGeometry(shape(b.footprint), {
    depth: b.height + FOOTING,
    bevelEnabled: false,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, getElevation(...b.center) - FOOTING, 0);
  const [wallHex, roofHex] = tones[b.category] ?? tones.other;
  const wall = new Color(wallHex),
    roof = new Color(roofHex),
    c = new Color();
  const pos = g.attributes.position,
    normal = g.attributes.normal,
    base = getElevation(...b.center) - FOOTING;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    if (normal.getY(i) > 0.5) c.copy(roof);
    else {
      // Darker toward the ground: a cheap contact-shadow cue.
      const t = Math.min(1, Math.max(0, (pos.getY(i) - base) / (b.height + FOOTING)));
      c.copy(wall).multiplyScalar(0.7 + 0.3 * t);
    }
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return g;
}
export function merge(geos: BufferGeometry[]) {
  if (!geos.length) return null;
  const result = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return result;
}
