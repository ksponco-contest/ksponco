// Run against a local production build. The upstream fixture is private to this test.
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
const calls = new Map();
const upstream = createServer((req, res) => {
  const feed = req.url.slice(1);
  calls.set(feed, (calls.get(feed) ?? 0) + 1);
  if (req.headers.authorization !== "Bearer integration-test") {
    res.writeHead(401).end();
    return;
  }
  res.setHeader("Content-Type", "application/json");
  const observedAt = new Date().toISOString();
  const items =
    feed === "parking"
      ? [
          {
            facilityId: "parking_P1A",
            method: "measured",
            value: "보통",
            available: 12,
            capacity: 20,
            observedAt,
          },
          {
            facilityId: "parking_P1B",
            method: "measured",
            value: "혼잡",
            observedAt: new Date(Date.now() - 16 * 60000).toISOString(),
          },
          {
            facilityId: "parking_P2",
            method: "estimated",
            value: "혼잡",
            observedAt,
          },
        ]
      : feed === "crowd"
        ? [
            {
              facilityId: "landmark_peace",
              method: "estimated",
              value: "혼잡",
              observedAt,
            },
          ]
        : [{ id: "hours", title: "테스트 운영 시간", value: "09:00 – 18:00" }];
  if (calls.get(feed) > 1) {
    if (feed === "crowd") {
      res.end(JSON.stringify({ source: "검증용", items: [] }));
      return;
    }
    res.writeHead(502).end();
    return;
  }
  res.end(JSON.stringify({ source: "검증용", updatedAt: observedAt, items }));
});
upstream.listen(0, "127.0.0.1");
await once(upstream, "listening");
const env = { ...process.env };
for (const feed of ["parking", "crowd", "operations"]) {
  env["PARK_" + feed.toUpperCase() + "_URL"] =
    "http://127.0.0.1:" + upstream.address().port + "/" + feed;
  env["PARK_" + feed.toUpperCase() + "_TOKEN"] = "integration-test";
}
const port = process.env.PARK_TEST_PORT ?? "4192";
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
  { env, stdio: "pipe" },
);
const base = "http://127.0.0.1:" + port + "/api/park/";
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw Error("Test server exited");
    try {
      ready = (await fetch(base + "unknown")).status === 404;
    } catch {}
    if (ready) break;
    await pause(150);
  }
  assert.ok(ready);
  const load = async (key) => (await fetch(base + key)).json();
  const [parking, second, crowd, operations] = await Promise.all(
    ["parking", "parking", "crowd", "operations"].map(load),
  );
  assert.equal(parking.state, "live");
  assert.equal(parking.items.length, 1);
  assert.equal(parking.items[0].available, 12);
  assert.deepEqual(second, parking);
  assert.equal(calls.get("parking"), 1);
  assert.equal(crowd.state, "published");
  assert.equal(crowd.items[0].method, "estimated");
  assert.equal(operations.items[0].id, "hours");
  assert.equal(
    (await fetch(base + "walk?from=missing&to=venue_hall")).status,
    400,
  );
  for (const venue of [
    "venue_kspodome",
    "venue_hall",
    "venue_stage",
    "venue_handball",
    "venue_art",
  ]) {
    const r = await load("walk?from=auto&to=" + venue);
    assert.ok(r.from.startsWith("gate_"));
    assert.ok(r.points.length > 1);
  }
  await pause(30500);
  const [failedParking, empty] = await Promise.all([fetch(base + "parking"), load("crowd")]);
  assert.equal(failedParking.status, 503);
  const failed = await failedParking.json();
  assert.equal(failed.state, "error");
  assert.equal(failed.updatedAt, null);
  assert.deepEqual(failed.items, []);
  assert.deepEqual(empty.items, []);
  assert.notEqual(empty.state, "live");
  console.log(
    "Verified provider authorization, deduplication, live-only parking, empty feed and five venue routes.",
  );
} finally {
  server.kill("SIGTERM");
  upstream.close();
}
