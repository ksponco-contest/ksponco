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
// Match each exterior corner to its corresponding corner on the court side.
function tennisStands(b: ParkBuilding) {
  const outer = b.footprint[0].slice(0, -1);
  const inside = b.footprint[1].slice(0, -1);
  const inner = outer.map(([x, z]) => inside.reduce((best, p) =>
    Math.hypot(p[0]-x,p[1]-z) < Math.hypot(best[0]-x,best[1]-z) ? p : best));
  const floor = getElevation(...b.center);
  const positions: number[] = [], colors: number[] = [];
  const color = new Color();
  for (let side = 0; side < outer.length; side++) {
    const next = (side + 1) % outer.length;
    function point(u: number, depth: number, h: number) {
      const interpolate = (axis: number) =>
        (inner[side][axis]*(1-u) + inner[next][axis]*u)*(1-depth) +
        (outer[side][axis]*(1-u) + outer[next][axis]*u)*depth;
      return [interpolate(0), floor+h, interpolate(1)];
    }
    function quad(a: number[], b: number[], c: number[], d: number[], tint: string) {
      color.set(tint);
      for (const vertex of [a,c,b,a,d,c]) {
        positions.push(...vertex);
        colors.push(color.r,color.g,color.b);
      }
    }
    const blocks = Math.max(1, Math.round(Math.hypot(outer[side][0]-outer[next][0],outer[side][1]-outer[next][1])/14));
    for (let row = 0; row < 18; row++) {
      const near = row/18, far = (row+1)/18, h = 0.8 + row*.47;
      for (let block = 0; block < blocks; block++) {
        const lo = block/blocks, aisle = (block+.09)/blocks, hi = (block+1)/blocks;
        for (const [u,v,stair] of [[lo,aisle,1],[aisle,hi,0]]) {
          quad(point(u,near,h),point(v,near,h),point(v,far,h),point(u,far,h),
            stair || row === 6 || row === 12 ? "#c3c3b9" : row < 4 ? "#829d96" : "#a2aea9");
          quad(point(u,near,h-.47),point(v,near,h-.47),point(v,near,h),point(u,near,h),
            stair ? "#aeafa8" : "#6c8181");
        }
      }
    }
    quad(point(0,1,-2),point(0,1,8.79),point(1,1,8.79),point(1,1,-2),"#b4b7b4");
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}
export function building(b: ParkBuilding) {
  if (b.id === "osm_relation_8679966") return tennisStands(b);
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
  // The building batch uses vertex colours and shares its attributes with the stands.
  g.deleteAttribute("uv");
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return g;
}
export function merge(geos: BufferGeometry[]) {
  if (!geos.length) return null;
  const result = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return result;
}
