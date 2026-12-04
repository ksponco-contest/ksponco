import test from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { getElevation } from "../../src/lib/geo/elevation.ts";
import { project, unproject } from "../../src/lib/geo/projection.ts";
import { zones } from "../../src/lib/park/zones.ts";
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
  const venueOsmIds = {
    kspodome: 75956855,
    handball: 75956853,
    hall: 75956846,
    art: 75956852,
    stage: 609827759,
  };
  for (const b of venues) {
    const original = raw.find((e) => e.id === venueOsmIds[b.venueId]);
    const real = project(original.geometry[0], park.origin);
    assert.ok(
      b.footprint[0].some(
        (p) => Math.hypot(p[0] - real[0], p[1] - real[1]) < 0.1,
      ),
    );
    assert.deepEqual(park.pois.find((p) => p.id === b.id).position, b.center);
  }
  const parking = park.pois.filter((p) => p.kind === "parking");
  assert.equal(parking.length, 12);
  assert.ok(parking.every((p) => p.info["진입 방면"] && p.info["인근 시설"]));
  assert.ok(
    parking.every((p) => facilities.details[p.id]?.info["최근 기록"] === undefined),
  );
  assert.equal(park.terrainMeshes.parkingBay, undefined);
  assert.ok(
    park.layers.every(
      (l) =>
        l.polygons.length === l.holes.length &&
        l.polygons.every((r) => r.length >= 4),
    ),
  );
});

test("mapped zone places share the names shown in search and place cards", () => {
  const { buildings, pois } = JSON.parse(readFileSync("public/data/park.json"));
  const names = new Map([...buildings, ...pois].map((place) => [place.id, place.name?.ko]));
  for (const zone of zones) {
    for (const { id, name } of zone.places) {
      if (!id) continue;
      const label = [id].flat().map((key) => names.get(key)).join("·");
      assert.equal(label, name);
    }
  }
});

test("park relief surfaces and Blender landmarks ship with the static scene", () => {
  const park = JSON.parse(readFileSync("public/data/park.json"));
  const grid = JSON.parse(readFileSync("src/lib/geo/park-heights.json"));
  assert.equal(grid.step, 8);
  const originIndex = (-grid.z0 / grid.step) * grid.cols - grid.x0 / grid.step;
  assert.equal(grid.heights[originIndex], 0);
  assert.equal(grid.heights.length, grid.rows * grid.cols);
  assert.ok(grid.heights.every(Number.isFinite));
  assert.ok(Math.max(...grid.heights) - Math.min(...grid.heights) > 10);
  for (const mesh of Object.values(park.terrainMeshes)) {
    assert.equal(mesh.index.length % 3, 0);
    assert.ok(mesh.xz.length > 0 && mesh.xz.every(Number.isFinite));
    assert.ok(
      mesh.index.every(
        (i) => Number.isInteger(i) && i >= 0 && i < mesh.xz.length / 2,
      ),
    );
    const { xz } = mesh;
    for (let i = 0; i < mesh.index.length; i += 3) {
      const a = mesh.index[i] * 2;
      const b = mesh.index[i + 1] * 2;
      const c = mesh.index[i + 2] * 2;
      const cross =
        (xz[b] - xz[a]) * (xz[c + 1] - xz[a + 1]) -
        (xz[b + 1] - xz[a + 1]) * (xz[c] - xz[a]);
      assert.ok(cross < 0, "terrain faces must be nondegenerate and face up");
    }
  }
  const models = park.buildings.filter((b) => b.modelUrl);
  assert.equal(models.length, 8);
  for (const b of models) {
    const file = readFileSync("public" + b.modelUrl);
    assert.equal(file.toString("ascii", 0, 4), "glTF");
    assert.equal(file.readUInt32LE(8), file.length);
    const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
    assert.ok(gltf.meshes[0].primitives[0].attributes.COLOR_0 !== undefined);
  }
});

test("velodrome infield clears the surrounding park terrain", async () => {
  const { buildings } = JSON.parse(readFileSync("public/data/park.json"));
  const venue = buildings.find((building) => building.id === "osm_relation_9229376");
  const glb = readFileSync("public" + venue.modelUrl);
  const buffer = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
  const { scene } = await new GLTFLoader().parseAsync(buffer, "");
  const [cx, cz] = venue.center;
  scene.position.set(cx, getElevation(cx, cz), cz);
  scene.updateMatrixWorld(true);

  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  for (const [dx, dz] of [[0, 0], [0, 28], [-10, 31], [15, 31]]) {
    const x = cx + dx;
    const z = cz + dz;
    ray.ray.origin.set(x, scene.position.y + venue.height + 1, z);
    const hit = ray.intersectObject(scene)[0];
    assert.ok(hit && hit.point.y > getElevation(x, z) + 0.2);
  }
});

import { walkingArea } from "../../src/lib/geo/walking.ts";
test("pedestrian departures snap to land and avoid the arena, water and park exterior", () => {
  const park = JSON.parse(readFileSync("public/data/park.json"));
  const area = walkingArea(park);
  const lake = park.pois.find((p) => p.id === "landmark_lake").position;
  for (const p of [
    [0, 0],
    lake,
    [park.bounds.maxX + 50, park.bounds.maxZ + 50],
  ]) {
    assert.equal(area.allowed(...p), false);
    const stop = area.start(p);
    assert.ok(area.allowed(...stop.position));
    assert.ok(Number.isFinite(stop.yaw));
    assert.ok(area.allowed(...area.start(p, true).position));
  }
  const lawn = park.pois.find((p) => p.id === "lawn_tree").position;
  assert.ok(area.allowed(...lawn));
  assert.deepEqual(area.start(lawn, true).position, lawn);
});

import { pedestrianGraph } from "../../src/lib/geo/route.ts";
test("venue routes traverse the mapped pedestrian surface from a connected entrance", () => {
  const data = JSON.parse(readFileSync("public/data/park.json"));
  const network = JSON.parse(readFileSync("public/data/walk-network.json"));
  const graph = pedestrianGraph(network),
    bytes = Buffer.from(network.bits, "base64");
  for (const venue of data.pois.filter((p) => p.kind === "venue")) {
    const path = data.pois
      .filter((p) => p.kind === "gate")
      .map((g) => graph(g.position, venue.position))
      .find((p) => p.length > 1);
    assert.ok(path, venue.name.ko);
    for (const [x, z] of path) {
      const i =
        ((z - network.z) / network.step) * network.cols +
        (x - network.x) / network.step;
      assert.ok(bytes[i >> 3] & (1 << (i % 8)));
    }
  }
});

test("park arrival markers retain station coordinates, lines and exit membership", () => {
  const park = JSON.parse(readFileSync("public/data/park.json"));
  const raw = JSON.parse(readFileSync("data/park/osm_raw.json")).elements;
  const transit = park.pois.filter(p => p.kind === "station");
  const stations = transit.filter(p => !p.stationId);
  assert.deepEqual(Object.fromEntries(stations.map(p => [p.name.ko, p.subwayLines])), {
    "올림픽공원역": [5, 9], "몽촌토성역": [8], "한성백제역": [9],
  });
  for (const p of transit) {
    const node = raw.find(e => e.type === "node" && e.id === Number(p.id.split("_")[1]));
    const [x, z] = project(node, park.origin);
    assert.ok(Math.hypot(x - p.position[0], z - p.position[1]) < .1);
    if (p.stationId) assert.deepEqual(p.subwayLines, stations.find(s => s.id === p.stationId).subwayLines);
  }
  assert.equal(walkingArea(park).allowed(-234.3, 21.5), true);
});
