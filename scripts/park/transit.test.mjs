import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  durationMinutes,
  TRANSFER_WAIT,
  buildNetwork,
  travelMinutes,
  readLine9,
  readSegments,
  readTransfers,
  TERMINALS,
  PARK_STATIONS,
  directJourneys,
} from "./transit.mjs";

test("durations in the operator's files are minutes and seconds, not hours", () => {
  // 서울역 → 시청 is 1.1 km in "02:00"; two minutes, not two hours.
  assert.equal(durationMinutes("02:00"), 2);
  assert.equal(durationMinutes("00:00"), 0);
  // A 159 m transfer at the stated 1.2 m/s works out at "02:13".
  assert.ok(Math.abs(durationMinutes("02:13") - 159 / 1.2 / 60) < 0.02);
});

test("a journey adds every segment it rides and every transfer it makes", () => {
  const segments = [
    // Line 1 runs A - B - C, line 2 runs C - D.
    { line: 1, station: "A", minutes: 0 },
    { line: 1, station: "B", minutes: 3 },
    { line: 1, station: "C", minutes: 4 },
    { line: 2, station: "C", minutes: 0 },
    { line: 2, station: "D", minutes: 5 },
  ];
  const transfers = [{ line: 1, station: "C", to: 2, minutes: 2 }];
  // Priced without the wait so the arithmetic of the ride is visible.
  const net = buildNetwork(segments, transfers, { transferWait: 0 });
  assert.deepEqual(travelMinutes(net, "A", "B"), { minutes: 3, transfers: 0 });
  assert.deepEqual(travelMinutes(net, "A", "C"), { minutes: 7, transfers: 0 });
  // A to D must pay the 2 minute change at C on top of the two rides, and the
  // change has to be counted: waiting for the next train is not in the files.
  assert.deepEqual(travelMinutes(net, "A", "D"), { minutes: 14, transfers: 1 });
  // Travel is symmetric, and an unknown station has no journey at all.
  assert.deepEqual(travelMinutes(net, "D", "A"), { minutes: 14, transfers: 1 });
  assert.equal(travelMinutes(net, "A", "없는역"), null);
});

test("changing trains costs the wait, so the route stops zig-zagging for seconds", () => {
  // Riding A - B - C on line 1 takes 7. Hopping onto line 2 at B rides faster,
  // and arriving on either line counts as arriving, so without a wait priced in
  // the search takes the hop. It gains nothing once the wait is paid for.
  const segments = [
    { line: 1, station: "A", minutes: 0 },
    { line: 1, station: "B", minutes: 3 },
    { line: 1, station: "C", minutes: 4 },
    { line: 2, station: "B", minutes: 0 },
    { line: 2, station: "C", minutes: 1 },
  ];
  const transfers = [
    { line: 1, station: "B", to: 2, minutes: 0.5 },
    { line: 1, station: "C", to: 2, minutes: 0.5 },
  ];
  assert.ok(TRANSFER_WAIT > 0, "환승 대기는 추정이라도 0이어서는 안 된다");
  const hurried = buildNetwork(segments, transfers, { transferWait: 0 });
  assert.equal(travelMinutes(hurried, "A", "C").transfers, 1);
  // With the wait priced in, staying on line 1 wins.
  const real = buildNetwork(segments, transfers);
  assert.equal(travelMinutes(real, "A", "C").transfers, 0);
  assert.equal(travelMinutes(real, "A", "C").minutes, 7);
});

test("a change is only offered where the operator records one", () => {
  const segments = [
    { line: 1, station: "A", minutes: 0 },
    { line: 1, station: "C", minutes: 4 },
    { line: 2, station: "C", minutes: 0 },
    { line: 2, station: "D", minutes: 5 },
  ];
  // Same station on both lines, but no transfer row: the lines stay separate.
  assert.equal(travelMinutes(buildNetwork(segments, []), "A", "D"), null);
});

test("the distance files still reach every terminal they can serve", () => {
  const net = buildNetwork(readSegments(), readTransfers());
  // The files stop at line 8, so they cover the two stations on lines 5 and 8.
  // 한성백제 is line 9 only and is timed by the journey planner instead.
  for (const station of ["올림픽공원", "몽촌토성"])
    for (const terminal of TERMINALS) {
      const ride = travelMinutes(net, station, terminal.station);
      assert.ok(ride && ride.minutes > 0, `${station} → ${terminal.station}`);
      // Nothing inside Seoul's own network is a two hour ride.
      assert.ok(ride.minutes < 120, `${station} → ${terminal.station}`);
      assert.ok(Number.isInteger(ride.transfers) && ride.transfers >= 0);
      // Crossing Seoul never needs four changes; that would mean the search is
      // hopping between lines to shave seconds off the ride.
      assert.ok(ride.transfers <= 3, `${station} → ${terminal.station}`);
    }
  // Nearer places must not come out further away than distant ones.
  assert.ok(
    travelMinutes(net, "올림픽공원", "천호").minutes <
      travelMinutes(net, "올림픽공원", "서울역").minutes,
  );
});

test("the published snapshot times every park station to every terminal", () => {
  const snapshot = JSON.parse(readFileSync("public/data/transit.json"));
  for (const station of PARK_STATIONS)
    for (const terminal of TERMINALS) {
      const ride = snapshot.rides.find(
        (row) => row.station === station && row.terminal === terminal.id,
      );
      assert.ok(ride, `${station} → ${terminal.label}`);
      assert.ok(ride.minutes > 0 && ride.minutes < 120, `${station} ${ride.minutes}`);
      // A ride measured against the journey planner carries its own legs, and
      // those legs have to start and finish where the ride says they do.
      if (ride.via === "api") {
        assert.ok(ride.legs.length, `${station} → ${terminal.label} legs`);
        assert.equal(ride.legs[0].from, station);
        assert.equal(ride.legs.at(-1).to, terminal.station);
        for (const leg of ride.legs)
          assert.match(leg.departAt + leg.arriveAt, /^(\d{2}:\d{2}){2}$/);
        // The quoted duration has to be the one the legs actually draw, or the
        // timeline arrives after the deadline the same number was used to set.
        const at = (clock) =>
          Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
        const first = at(ride.legs[0].departAt);
        const last = at(ride.legs.at(-1).arriveAt);
        assert.equal(
          ride.minutes,
          last >= first ? last - first : last + 1440 - first,
          `${station} → ${terminal.label}`,
        );
      }
    }
});

test("a destination chooses the direct line and direction without crossing line 5 branches", () => {
  const net = buildNetwork(readSegments(), readTransfers());
  const journeys = directJourneys(net);
  const fromOlympic = journeys.filter((j) => j.station === "올림픽공원");
  assert.deepEqual(
    fromOlympic.find((j) => j.destination === "방화"),
    {
      station: "올림픽공원",
      destination: "방화",
      minutes: 60,
      transfers: 0,
      line: 5,
      direction: "상행·내선",
    },
  );
  assert.equal(
    fromOlympic.find((j) => j.destination === "마천")?.direction,
    "하행·외선",
  );
  assert.equal(
    fromOlympic.some((j) => j.destination === "하남검단산"),
    false,
  );
});

test("the destination picker includes transfer-only stations", () => {
  const stations = new Set([...readSegments(), ...readLine9()].map((row) => row.station));
  assert.ok(stations.has("강남"));
  assert.ok(stations.has("서울역"));
  assert.ok(stations.size > 250);
});
