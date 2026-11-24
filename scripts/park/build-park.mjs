import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { project } from "../../src/lib/geo/projection.ts";
const raw = JSON.parse(readFileSync("data/park/osm_raw.json"));
const dome = raw.elements.find((e) => e.type === "way" && e.id === 75956855);
// Shift before accumulating the shoelace sum to preserve precision.
const anchor = dome.geometry[0];
let twiceArea = 0,
  x = 0,
  y = 0;
for (let i = 1; i < dome.geometry.length; i++) {
  const a = project(dome.geometry[i - 1], anchor),
    b = project(dome.geometry[i], anchor);
  const cross = a[0] * b[1] - b[0] * a[1];
  twiceArea += cross;
  x += (a[0] + b[0]) * cross;
  y += (a[1] + b[1]) * cross;
}
const { unproject } = await import("../../src/lib/geo/projection.ts");
const origin = unproject([x / (3 * twiceArea), y / (3 * twiceArea)], anchor);
function localize(e) {
  if (e.lat != null) e.point = project(e, origin);
  if (e.geometry) e.geometry = e.geometry.map((p) => p && project(p, origin));
  e.members?.forEach(localize);
}
raw.elements.forEach(localize);
const payload = JSON.stringify({
  origin,
  // Local metre scales from the same projection used for the OSM geometry.
  unit: unproject([1, 1], origin),
  elements: raw.elements,
  timestamp: raw.osm3s.timestamp_osm_base,
});
// assemble.py builds the park scene; context.py the surrounding city blocks.
// walk-network.py reads park.json from disk, so it gets an empty stdin
// (piping the payload to a reader that never reads it fails with EPIPE).
for (const [script, input] of [
  ["assemble.py", payload],
  ["context.py", payload],
  ["walk-network.py", ""],
]) {
  const result = spawnSync(
    existsSync(".venv/bin/python") ? ".venv/bin/python" : "python3",
    ["scripts/park/" + script],
    {
      input,
      stdio: ["pipe", "inherit", "inherit"],
      maxBuffer: 1 << 30,
    },
  );
  if (result.error) throw result.error;
  if (result.status) {
    process.exitCode = result.status;
    break;
  }
}
