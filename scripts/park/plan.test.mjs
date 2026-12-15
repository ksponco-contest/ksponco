import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EGRESS_DELAY,
  TERMINAL_BUFFER,
  TRAIN_WAIT,
  lastTrainFor,
  leaveBy,
  minutesOf,
  serviceDay,
  timetableCovers,
  walkMinutes,
  KOREAN_PUBLIC_HOLIDAYS,
} from "../../src/lib/park/egress.ts";
import {
  parkStationName,
  planLastRun,
  statusOf,
  TIGHT_SLACK,
} from "../../src/lib/park/plan.ts";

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
  date: "2026-11-28",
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

// ── 2단계: 신뢰 상태 ──────────────────────────────────────────────

const walk = { meters: 800, ascent: 10, points: [] };

test("자정: 공연 종료보다 이른 저녁 막차는 내일이 아니라 놓친 막차다", () => {
  const r = leaveBy({ deadline: minutesOf("23:40"), homeMinutes: 0, route: walk, endsAt: minutesOf("23:50") });
  assert.equal(r.missed, true);
  assert.ok(r.slack < 0 && r.slack > -60, `slack ${r.slack}`);
});

test("자정: 자정을 넘겨 끝나는 공연도 같은 운행일로 비교한다", () => {
  const r = leaveBy({ deadline: minutesOf("00:38"), homeMinutes: 0, route: walk, endsAt: minutesOf("00:40") });
  assert.equal(r.missed, true);
  assert.ok(r.slack < 0 && r.slack > -60);
  // 23:00에 끝나는 공연의 00:30 막차는 그날 밤 막차다.
  const ok = leaveBy({ deadline: minutesOf("00:30"), homeMinutes: 0, route: walk, endsAt: minutesOf("23:00") });
  assert.equal(ok.missed, false);
  assert.equal(Math.round(ok.slack), 90 - 5 - 11 - EGRESS_DELAY);
});

test("공휴일: 2027 월력요항의 대체공휴일과 새 공휴일을 휴일 시간표로 읽는다", () => {
  const holidays = [...KOREAN_PUBLIC_HOLIDAYS];
  assert.equal(serviceDay("2027-02-09", holidays), "holiday"); // 설 대체(화)
  assert.equal(serviceDay("2027-05-03", holidays), "holiday"); // 노동절 대체(월)
  assert.equal(serviceDay("2027-12-27", holidays), "holiday"); // 기독탄신일 대체(월)
  assert.equal(serviceDay("2027-02-10", holidays), "weekday");
});

test("시간표 유효: 확인일부터 60일, 공휴일 목록 범위 안만 보증한다", () => {
  assert.equal(timetableCovers("2026-11-26 16:09:09.0", "2027-01-25"), true);
  assert.equal(timetableCovers("2026-11-26 16:09:09.0", "2027-01-26"), false);
  assert.equal(timetableCovers("2027-12-20T00:00:00Z", "2028-01-03"), false);
  assert.equal(timetableCovers("not a date", "2026-12-01"), false);
});

test("상태: 여유에 따라 ok·tight·early로 나뉜다", () => {
  assert.equal(statusOf(TIGHT_SLACK), "ok");
  assert.equal(statusOf(TIGHT_SLACK - 1), "tight");
  assert.equal(statusOf(0), "tight");
  assert.equal(statusOf(-1), "early");
});

test("확인 불가: 공식 조회가 실패하고 막차표가 그 날짜를 보증하지 못하면 탑승을 단정하지 않는다", () => {
  const result = planLastRun({
    ...base,
    mode: "지하철",
    date: "2027-03-02", // 확인일(11-26)에서 60일 넘음
    day: "weekday",
    destinationStation: "강동",
    subwayFailed: true,
    subwayRoutes: [],
  });
  assert.deepEqual(result.plans, []);
  assert.equal(result.unconfirmed.status, "unknown");
  assert.match(result.unconfirmed.reason, /2026-11-26 확인/);
  // 확인된 정보: 공연 직후 나오면 각 역 출구에 몇 시에 닿는지, 역마다 하나씩.
  const { exits } = result.unconfirmed;
  assert.ok(exits.length > 0);
  const stations = exits.map((e) => parkStationName(e.route.targetName));
  assert.equal(new Set(stations).size, stations.length);
  for (const exit of exits)
    assert.equal(exit.reachExitAt, minutesOf("21:00") + EGRESS_DELAY + walkMinutes(exit.route));
});

test("확인 불가: 같은 날짜라도 시간표가 유효하면 막차표로 계산한다", () => {
  const result = planLastRun({
    ...base,
    mode: "지하철",
    destinationStation: "강동",
    subwayFailed: true,
    subwayRoutes: [],
  });
  assert.ok(result.plans.length > 0);
  assert.equal(result.plans[0].basis, "snapshot");
  assert.equal(result.unconfirmed, null);
});

test("확인 불가: 조회 중에는 확인 불가로 단정하지 않는다", () => {
  const result = planLastRun({
    ...base,
    mode: "지하철",
    date: "2027-03-02",
    destinationStation: "강동",
    subwayPending: true,
  });
  assert.equal(result.unconfirmed, null);
});

test("기차: 방문객이 넣은 표 시각은 그 자체가 근거라 ticket으로 표시된다", () => {
  const terminal = transit.terminals.find((t) => t.id === "suseo");
  const { plans } = planLastRun({ ...base, mode: "기차", terminal, departure: "22:10" });
  assert.ok(plans.every((p) => p.basis === "ticket"));
  assert.equal(plans[0].status, statusOf(plans[0].slack));
});
