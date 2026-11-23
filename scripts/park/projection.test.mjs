import test from "node:test";
import assert from "node:assert/strict";
import { project, unproject } from "../../src/lib/geo/projection.ts";
test("local metres agree with haversine distance and round-trip", () => {
  const a = { lat: 37.519, lon: 127.127 },
    b = { lat: 37.514, lon: 127.113 };
  const rad = (n) => (n * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  const metres = 12742000 * Math.asin(Math.sqrt(h)),
    local = project(b, a);
  assert.ok(local[0] < 0 && local[1] > 0);
  assert.ok(Math.abs(Math.hypot(...local) / metres - 1) < 0.01);
  assert.deepEqual(unproject(local, a), b);
});
import { readFileSync } from "node:fs";
test("exported metre axes, venue identities, CSV links and geometry stay consistent", () => {
  const park = JSON.parse(readFileSync("public/data/park.json"));
  const facilities = JSON.parse(readFileSync("public/data/facilities.json"));
  const raw = JSON.parse(readFileSync("data/park/osm_raw.json")).elements;
  const venues = park.buildings.filter((b) => b.venueId);
  assert.equal(venues.length, 5);
  assert.equal(new Set(park.pois.map((p) => p.id)).size, park.pois.length);
  const dome = venues.find((b) => b.venueId === "kspodome");
  assert.ok(Math.hypot(...dome.center) < 0.1);
  for (const b of venues) {
    const original = raw.find(
      (e) => e.tags?.building && e.tags.name === b.name.aliases[0],
    );
    const real = project(original.geometry[0], park.origin);
    assert.ok(
      b.footprint[0].some(
        (p) => Math.hypot(p[0] - real[0], p[1] - real[1]) < 0.1,
      ),
    );
    assert.deepEqual(park.pois.find((p) => p.id === b.id).position, b.center);
  }
  const parking = park.pois.filter((p) => p.kind === "parking");
  assert.equal(parking.length, 11);
  assert.ok(parking.every((p) => facilities.details[p.id].info["최근 기록"]));
  assert.ok(
    park.layers.every(
      (l) =>
        l.polygons.length === l.holes.length &&
        l.polygons.every((r) => r.length >= 4),
    ),
  );
});
