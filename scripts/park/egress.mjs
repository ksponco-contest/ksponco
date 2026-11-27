// Precomputes every walk from a venue to a station exit or a car park, so the
// egress planner needs no pathfinding at runtime. Combinations the pedestrian
// graph cannot connect are simply absent from the output: the planner can only
// ever offer a route that was measured here.
import { readFileSync, writeFileSync } from "node:fs";
import { pedestrianGraph } from "../../src/lib/geo/route.ts";
import { getElevation } from "../../src/lib/geo/elevation.ts";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const park = read("public/data/park.json");
const graph = pedestrianGraph(read("public/data/walk-network.json"));

const name = (p) => p.name.ko;
const pois = (test) => park.pois.filter(test);
const venues = pois((p) => p.kind === "venue");
const gates = pois((p) => p.kind === "gate");
const targets = [
  ...pois((p) => p.id.startsWith("exit_")).map((p) => ({ ...p, kind: "exit" })),
  ...pois((p) => p.kind === "parking"),
];

// ponytail: terrain is an 8 m grid, so sampling at that pitch is as fine as the
// source gets — a shorter interval interpolates noise rather than real slope.
const STEP = 8;

export function profile(points) {
  let meters = 0,
    ascent = 0,
    last = getElevation(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i],
      span = Math.hypot(bx - ax, bz - az),
      samples = Math.max(1, Math.ceil(span / STEP));
    meters += span;
    for (let s = 1; s <= samples; s++) {
      const t = s / samples,
        h = getElevation(ax + (bx - ax) * t, az + (bz - az) * t);
      if (h > last) ascent += h - last;
      last = h;
    }
  }
  return { meters: Math.round(meters), ascent: Math.round(ascent * 10) / 10 };
}

// The gate a route runs closest to is the one to send the visitor out through.
// ponytail: nearest point, not a real crossing test — enough while every way
// out of the park funnels through a gate anyway.
function nearestGate(points) {
  let best = null,
    bestDistance = Infinity;
  for (const gate of gates)
    for (const [x, z] of points) {
      const d = Math.hypot(x - gate.position[0], z - gate.position[1]);
      if (d < bestDistance) {
        bestDistance = d;
        best = gate;
      }
    }
  return bestDistance > 150 ? null : { id: best.id, name: name(best) };
}

// Running the file precomputes; importing it exposes the maths for tests.
if (import.meta.filename === process.argv[1]) {
  const routes = [];
  let unreachable = 0;
  for (const venue of venues)
    for (const target of targets) {
      const points = graph(venue.position, target.position);
      if (points.length < 2) {
        unreachable++;
        continue;
      }
      routes.push({
        venue: venue.id,
        venueName: name(venue),
        target: target.id,
        targetName: name(target),
        kind: target.kind,
        station: target.stationId,
        lines: target.subwayLines,
        via: nearestGate(points),
        ...profile(points),
        points,
      });
    }

  writeFileSync(
    "public/data/egress.json",
    JSON.stringify({ origin: park.origin, routes }),
  );
  console.log(
    `egress.json: ${routes.length}/${routes.length + unreachable} routes` +
      ` (${unreachable} unreachable)`,
  );
}
