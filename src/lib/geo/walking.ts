import type { ParkData, Vec2 } from "@/types/park";

function inside(x: number, z: number, ring: Vec2[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}
export function walkingArea(park: ParkData) {
  const obstacles = [
    ...park.buildings.map((b) => b.footprint),
    ...park.layers
      .filter((l) => l.kind === "water")
      .flatMap((l) => l.polygons.map((p, i) => [p, ...l.holes[i]])),
  ].map(([outer, ...holes]) => {
    const xs = outer.map((p) => p[0]),
      zs = outer.map((p) => p[1]);
    return {
      outer,
      holes,
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...zs),
      bottom: Math.max(...zs),
    };
  });
  // Bridge decks pass over the water obstacles (see bridges.ts for their heights).
  const decks = park.lines.filter((l) => l.bridge);
  function onDeck(x: number, z: number) {
    return decks.some(({ points, width }) =>
      points.slice(1).some(([c, d], i) => {
        const [a, b] = points[i],
          dx = c - a,
          dz = d - b;
        const t = Math.min(
          1,
          Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
        );
        return Math.hypot(a + t * dx - x, b + t * dz - z) <= width / 2;
      }),
    );
  }
  function allowed(x: number, z: number) {
    if (!inside(x, z, park.boundary)) return false;
    if (onDeck(x, z)) return true;
    return (
      !obstacles.some(
        (o) =>
          x >= o.left &&
          x <= o.right &&
          z >= o.top &&
          z <= o.bottom &&
          inside(x, z, o.outer) &&
          !o.holes.some((r) => inside(x, z, r)),
      )
    );
  }
  function start([x, z]: Vec2, exact = false) {
    let best = Infinity,
      position: Vec2 | undefined,
      yaw = 0;
    for (const l of park.lines) {
      if (l.kind !== "footway") continue;
      for (let i = 1; i < l.points.length; i++) {
        const [a, b] = l.points[i - 1],
          [c, d] = l.points[i],
          dx = c - a,
          dz = d - b;
        const t = Math.min(
          1,
          Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
        );
        const px = a + t * dx,
          pz = b + t * dz,
          distance = Math.hypot(px - x, pz - z);
        if (distance < best && allowed(px, pz)) {
          position = [px, pz];
          best = distance;
          yaw = Math.atan2(dx, -dz);
        }
      }
    }
    if (!position) throw Error("공원 산책로의 시작 지점을 찾지 못했습니다.");
    if (exact && allowed(x, z)) position = [x, z];
    const [px, pz] = position;
    const landmarks = park.buildings
      .filter((b) => b.modelUrl)
      .map((b) => b.center)
      .sort(
        (a, b) =>
          Math.hypot(a[0] - px, a[1] - pz) - Math.hypot(b[0] - px, b[1] - pz),
      );
    const near = landmarks[0];
    if (near && Math.hypot(near[0] - px, near[1] - pz) < 180)
      yaw = Math.atan2(near[0] - px, pz - near[1]);
    return { position, yaw };
  }
  return { allowed, start };
}
