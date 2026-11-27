import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  leaveBy,
  clockOf,
  minutesOf,
  walkMinutes,
  EGRESS_DELAY,
  TRAIN_WAIT,
} from "../../src/lib/park/egress.ts";

const route = { meters: 800, ascent: 10, points: [] };

test("departure time counts back through every leg, including past midnight", () => {
  assert.equal(walkMinutes(route), 11);
  const ends = minutesOf("21:00");
  const evening = leaveBy({
    deadline: minutesOf("23:00"),
    homeMinutes: 40,
    route,
    endsAt: ends,
  });
  // 23:00 less 40 home, 5 platform, 11 walking and 10 getting out of the hall.
  assert.equal(clockOf(evening.leaveAt), "21:54");
  assert.equal(Math.round(evening.slack), 54);

  // A last train after midnight is tomorrow's clock, not a deadline already past.
  const night = leaveBy({
    deadline: minutesOf("00:30"),
    homeMinutes: 40,
    route,
    endsAt: ends,
  });
  assert.equal(clockOf(night.leaveAt), "23:24");
  assert.ok(night.slack > evening.slack);

  // Too far from home to make it: the shortfall has to show as negative slack.
  const missed = leaveBy({
    deadline: minutesOf("21:30"),
    homeMinutes: 40,
    route,
    endsAt: ends,
  });
  assert.ok(missed.slack < 0);
  assert.equal(clockOf(missed.leaveAt), "20:24");

  assert.equal(clockOf(minutesOf("00:05") - EGRESS_DELAY - TRAIN_WAIT), "23:50");
});

import { profile } from "./egress.mjs";
import { getElevation } from "../../src/lib/geo/elevation.ts";
test("route distance is the path length, and climb is only the uphill part", () => {
  const square = [
    [-200, 100],
    [-200, 200],
    [-100, 200],
  ];
  assert.equal(profile(square).meters, 200);
  // Walking a path backwards turns every climb into a descent and vice versa,
  // so the two climbs must differ by exactly the net change in ground height.
  const climb = profile(square).ascent,
    descent = profile([...square].reverse()).ascent;
  const net = getElevation(-100, 200) - getElevation(-200, 100);
  assert.ok(climb > 0 || descent > 0, "지형이 평탄하면 이 검사는 무의미하다");
  assert.ok(Math.abs(climb - descent - net) < 0.11, `${climb} ${descent} ${net}`);
});

test("precomputed egress routes only offer walks the pedestrian graph connects", () => {
  const { routes } = JSON.parse(readFileSync("public/data/egress.json"));
  const park = JSON.parse(readFileSync("public/data/park.json"));
  const position = new Map(park.pois.map((p) => [p.id, p.position]));
  const venues = park.pois.filter((p) => p.kind === "venue");
  assert.equal(new Set(routes.map((r) => r.venue)).size, venues.length);
  // Five station exits across the road have no mapped footway to the park, so
  // they must be absent rather than offered as a route nobody can walk.
  const exits = park.pois.filter((p) => p.id.startsWith("exit_"));
  assert.equal(
    new Set(routes.filter((r) => r.kind === "exit").map((r) => r.target)).size,
    exits.length - 5,
  );
  for (const r of routes) {
    assert.ok(r.points.length > 1 && r.meters > 0 && r.ascent >= 0);
    assert.ok(r.kind === "exit" ? r.station && r.lines?.length : !r.station);
    const [sx, sz] = position.get(r.venue);
    const [tx, tz] = position.get(r.target);
    const first = r.points[0],
      last = r.points.at(-1);
    // Endpoints snap to the nearest walkable cell, so allow the graph's radius.
    assert.ok(Math.hypot(first[0] - sx, first[1] - sz) < 90, r.venueName);
    assert.ok(Math.hypot(last[0] - tx, last[1] - tz) < 120, r.targetName);
    // Walking round obstacles can only add to the straight line between the
    // two ends of the route itself. The venue centre is no use as a reference:
    // it sits inside the building, so the walk starts at the wall instead.
    const chord = Math.hypot(last[0] - first[0], last[1] - first[1]);
    assert.ok(r.meters >= Math.round(chord), r.targetName);
  }
});
