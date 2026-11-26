import type { ParkData, Vec2 } from "@/types/park";
import { getElevation } from "./elevation";

const CLEARANCE = 0.12; // deck top above the bank it lands on
const SAMPLE = 2; // metres between deck profile samples

export type BridgeSpan = {
  kind: "road" | "footway";
  width: number;
  /** Samples along the centreline with the deck-top height at each. */
  points: Vec2[];
  heights: number[];
};

// Deck height runs straight between the two banks with a slight arch, and never
// dips below the ground it passes over. Water is flattened below its banks, so the
// span clears it.
function span(kind: BridgeSpan["kind"], width: number, line: Vec2[]): BridgeSpan {
  const points: Vec2[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1],
      [c, d] = line[i];
    const n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / SAMPLE));
    for (let k = i === 1 ? 0 : 1; k <= n; k++)
      points.push([a + ((c - a) * k) / n, b + ((d - b) * k) / n]);
  }
  const along = [0];
  for (let i = 1; i < points.length; i++)
    along.push(
      along[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  const total = along[along.length - 1] || 1;
  const start = getElevation(...points[0]),
    end = getElevation(...points[points.length - 1]);
  const arch = Math.min(0.6, total / 60);
  const heights = points.map((p, i) => {
    const s = along[i] / total;
    return (
      Math.max(
        start + (end - start) * s + arch * Math.sin(Math.PI * s),
        getElevation(...p),
      ) + CLEARANCE
    );
  });
  return { kind, width, points, heights };
}

const cache = new WeakMap<ParkData, BridgeSpan[]>();
export function bridgeSpans(park: ParkData) {
  let spans = cache.get(park);
  if (!spans) {
    spans = park.lines
      .filter((l) => l.bridge)
      .map((l) => span(l.kind, l.width, l.points));
    cache.set(park, spans);
  }
  return spans;
}

/** Deck-top height at (x, z) when the point is on a bridge, else null. */
export function deckHeight(park: ParkData, x: number, z: number) {
  let best: number | null = null;
  for (const s of bridgeSpans(park)) {
    const half = s.width / 2;
    for (let i = 1; i < s.points.length; i++) {
      const [a, b] = s.points[i - 1],
        [c, d] = s.points[i];
      const dx = c - a,
        dz = d - b;
      const t = Math.min(
        1,
        Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
      );
      if (Math.hypot(a + t * dx - x, b + t * dz - z) > half) continue;
      const h = s.heights[i - 1] + (s.heights[i] - s.heights[i - 1]) * t;
      if (best === null || h > best) best = h;
    }
  }
  return best;
}

/** Walking surface height: a bridge deck where there is one, else the terrain. */
export function surfaceHeight(park: ParkData, x: number, z: number) {
  return deckHeight(park, x, z) ?? getElevation(x, z);
}
