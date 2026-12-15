import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EGRESS_DELAY,
  TERMINAL_BUFFER,
  TRAIN_WAIT,
  lastTrainFor,
  minutesOf,
  walkMinutes,
} from "../../src/lib/park/egress.ts";
import { parkStationName, planLastRun } from "../../src/lib/park/plan.ts";

const read = (name) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8"));
const { routes } = read("egress");
const transit = read("transit");
const trains = read("lasttrain");

const venue = "venue_kspodome";
const candidates = routes.filter((r) => r.venue === venue && r.kind === "exit");
const base = {
  candidates,
  transit,
  trains,
  subwayRoutes: null,
  departure: "",
  day: "saturday",
  endsAt: minutesOf("21:00"),
  closes: "22:00",
};

test("기차: 출발 시각에서 터미널·이동·승강장·보행·퇴장을 차례로 뺀다", () => {
  const terminal = transit.terminals.find((t) => t.id === "suseo");
  const { plans, alternatives } = planLastRun({
    ...base,
    mode: "기차",
    terminal,
    departure: "23:00",
  });
  assert.ok(plans.length > 0);
  for (const plan of plans) {
    const expected =
      minutesOf("23:00") - TERMINAL_BUFFER - plan.ride.minutes - TRAIN_WAIT -
      walkMinutes(plan.route) - EGRESS_DELAY;
    assert.equal(plan.leaveAt, expected);
    assert.equal(plan.slack, expected - minutesOf("21:00"));
    assert.equal(plan.ride.terminal, "suseo");
  }
  // 늦게 나와도 되는 순서.
  for (let i = 1; i < plans.length; i++)
    assert.ok(plans[i - 1].leaveAt >= plans[i].leaveAt);
  // 대안은 역마다 하나.
  const stations = alternatives.map((p) => parkStationName(p.route.targetName));
  assert.equal(new Set(stations).size, stations.length);
});

test("기차: 출발 시각이 없으면 마감이 없어 추천하지 않는다", () => {
  const terminal = transit.terminals.find((t) => t.id === "suseo");
  assert.deepEqual(planLastRun({ ...base, mode: "기차", terminal }).plans, []);
});

test("지하철: 공식 경로가 없으면 막차 스냅샷의 그 요일·방향 막차를 쓴다", () => {
  const { plans } = planLastRun({ ...base, mode: "지하철", destinationStation: "강동" });
  assert.ok(plans.length > 0);
  for (const plan of plans) {
    assert.equal(plan.journey.destination, "강동");
    const due = lastTrainFor(trains, {
      station: plan.route.station,
      day: "saturday",
      line: plan.journey.line,
      direction: plan.journey.direction,
      destination: "강동",
    });
    assert.equal(plan.due.minutes, minutesOf(due));
    assert.equal(plan.due.source, "lasttrain");
  }
});

test("지하철: 그 날짜로 조회한 공식 경로가 있으면 그 출발 시각이 이긴다", () => {
  const subwayRoutes = [
    {
      from: "올림픽공원",
      path: { departAt: "23:41", arriveAt: "23:45", minutes: 4, transfers: [], legs: [] },
    },
  ];
  const { plans } = planLastRun({
    ...base,
    mode: "지하철",
    destinationStation: "강동",
    subwayRoutes,
  });
  const official = plans.filter((p) => parkStationName(p.route.targetName) === "올림픽공원");
  assert.ok(official.length > 0);
  for (const plan of official) {
    assert.equal(plan.due.minutes, minutesOf("23:41"));
    assert.equal(plan.journey, undefined);
  }
});

test("지하철: 목적역이 없으면 계산하지 않는다", () => {
  assert.deepEqual(planLastRun({ ...base, mode: "지하철" }).plans, []);
});
