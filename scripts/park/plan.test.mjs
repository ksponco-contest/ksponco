import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EGRESS_DELAY,
  TERMINAL_BUFFER,
  TRAIN_WAIT,
  clockOf,
  lastTrainFor,
  leaveBy,
  minutesOf,
  serviceDay,
  timetableCovers,
  walkMinutes,
  KOREAN_PUBLIC_HOLIDAYS,
} from "../../src/lib/park/egress.ts";
import {
  boardingQueries,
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

test("기차: 방문객이 넣은 표 시각이 근거라 ticket으로 표시된다", () => {
  const terminal = transit.terminals.find((t) => t.id === "suseo");
  const { plans } = planLastRun({ ...base, mode: "기차", terminal, departure: "22:10" });
  assert.ok(plans.every((p) => p.basis === "ticket"));
});

// ── 3단계: 터미널행 지하철 막차·환승 마감 ─────────────────────────

const suseo = transit.terminals.find((t) => t.id === "suseo");
const rideFrom = (station, terminal = "suseo") =>
  transit.rides.find((r) => r.terminal === terminal && r.station === station);
const latest = (departAt, arriveAt) =>
  ["올림픽공원", "몽촌토성", "한성백제"].map((from) => ({
    from,
    path: { departAt, arriveAt, minutes: 20, transfers: ["오금"], legs: [] },
  }));
const atStation = (plans, name) =>
  plans.filter((p) => parkStationName(p.route.targetName) === name);
const boardAt = (ticket, station, terminal = "suseo") =>
  clockOf(minutesOf(ticket) - TERMINAL_BUFFER - rideFrom(station, terminal).minutes);
const boardings = (ticket, arriveAt) =>
  Object.fromEntries(
    ["올림픽공원", "몽촌토성", "한성백제"].map((from) => [
      from,
      { at: boardAt(ticket, from), path: { departAt: boardAt(ticket, from), arriveAt, minutes: 10, transfers: [], legs: [] } },
    ]),
  );

test("터미널행: 표 전에 닿는 그날 마지막 연결이 있으면 그 열차가 나올 시각을 정한다", () => {
  // 수서 SRT 23:50 → 23:43까지 터미널. 22:20 출발 22:35 도착하는 마지막 연결.
  const { plans } = planLastRun({
    ...base,
    mode: "기차",
    terminal: suseo,
    departure: "23:50",
    subwayRoutes: latest("22:20", "22:35"),
  });
  for (const plan of atStation(plans, "올림픽공원")) {
    assert.equal(plan.binding, "lastSubway");
    assert.equal(plan.subwayCheck, "ok");
    assert.equal(plan.leaveAt, minutesOf("22:20") - TRAIN_WAIT - walkMinutes(plan.route) - EGRESS_DELAY);
    assert.notEqual(plan.status, "unknown");
  }
});

test("터미널행: 마지막 연결이 늦게 닿으면 표 기준 탑승 시각의 공식 경로로 확인한다", () => {
  const input = {
    ...base,
    mode: "기차",
    terminal: suseo,
    departure: "22:30",
    subwayRoutes: latest("23:17", "00:38"),
  };
  // 무엇을 물어야 하는지: 역마다 한 번, 표 기준 탑승 시각.
  const queries = boardingQueries(input);
  assert.deepEqual(
    queries.map((q) => q.from).sort(),
    ["몽촌토성", "올림픽공원", "한성백제"].filter((s) => rideFrom(s)).sort(),
  );
  for (const q of queries) assert.equal(q.at, boardAt("22:30", q.from));

  // 답이 오기 전에는 확인 중.
  assert.ok(planLastRun(input).plans.every((p) => p.subwayCheck === "pending"));

  // 22:23 전에 닿으면 확인됨, 표 기준 역산 그대로.
  const ok = planLastRun({ ...input, boardings: boardings("22:30", "22:20") }).plans;
  for (const plan of ok) {
    assert.equal(plan.subwayCheck, "ok");
    assert.equal(plan.binding, "deadline");
    assert.equal(plan.status, statusOf(plan.slack));
    assert.equal(
      plan.leaveAt,
      minutesOf("22:30") - TERMINAL_BUFFER - plan.ride.minutes - TRAIN_WAIT - walkMinutes(plan.route) - EGRESS_DELAY,
    );
  }

  // 그 시각에 타도 늦게 닿으면(빠른 경로가 이미 끊김) 단정하지 않는다.
  const late = planLastRun({ ...input, boardings: boardings("22:30", "22:40") }).plans;
  assert.ok(late.every((p) => p.subwayCheck === "late" && p.status === "unknown"));
});

test("터미널행: 다른 탑승 시각으로 받아 둔 답은 쓰지 않는다", () => {
  const stale = boardings("22:00", "21:50");
  const { plans } = planLastRun({
    ...base,
    mode: "기차",
    terminal: suseo,
    departure: "22:30",
    subwayRoutes: latest("23:17", "00:38"),
    boardings: stale,
  });
  assert.ok(plans.every((p) => p.subwayCheck === "pending"));
});

test("터미널행: 자정 넘은 지하철 막차도 그날 밤 막차로 읽는다", () => {
  const { plans } = planLastRun({
    ...base,
    mode: "고속버스",
    terminal: transit.terminals.find((t) => t.id === "dongseoul"),
    departure: "00:40",
    endsAt: minutesOf("23:00"),
    subwayRoutes: latest("00:05", "00:20"),
  });
  assert.ok(plans.length > 0);
  for (const plan of plans) {
    assert.equal(plan.binding, "lastSubway");
    assert.equal(plan.missed, false);
  }
});

test("터미널행: 자정 넘어 타야 하는데 마지막 연결이 늦으면 공식 조회가 안 돼 확인 불가", () => {
  const input = {
    ...base,
    mode: "고속버스",
    terminal: transit.terminals.find((t) => t.id === "dongseoul"),
    departure: "00:50",
    endsAt: minutesOf("23:00"),
    subwayRoutes: latest("00:30", "00:50"),
  };
  assert.deepEqual(boardingQueries(input), []);
  const { plans } = planLastRun(input);
  assert.ok(plans.length > 0);
  assert.ok(plans.every((p) => p.subwayCheck === "midnight" && p.status === "unknown"));
});

test("터미널행: 조회가 실패하거나 진행 중이면 표 기준 시각만 두고 탑승은 확인 불가", () => {
  for (const flags of [{ subwayFailed: true, subwayRoutes: [] }, { subwayPending: true }]) {
    const { plans } = planLastRun({ ...base, mode: "기차", terminal: suseo, departure: "23:00", ...flags });
    assert.ok(plans.length > 0);
    for (const plan of plans) {
      assert.equal(plan.status, "unknown");
      assert.equal(plan.binding, "deadline");
      assert.equal(
        plan.leaveAt,
        minutesOf("23:00") - TERMINAL_BUFFER - plan.ride.minutes - TRAIN_WAIT - walkMinutes(plan.route) - EGRESS_DELAY,
      );
    }
  }
});

test("터미널행: 확인된 출구가 확인 못 한 출구보다 먼저 추천된다", () => {
  const { plans } = planLastRun({
    ...base,
    mode: "기차",
    terminal: suseo,
    departure: "23:00",
    // 올림픽공원에서만 경로를 찾았다.
    subwayRoutes: latest("22:30", "22:45").slice(0, 1),
  });
  const firstUnknown = plans.findIndex((p) => p.status === "unknown");
  assert.ok(firstUnknown > 0, "확인된 추천이 앞에 와야 한다");
  assert.ok(plans.slice(firstUnknown).every((p) => p.status === "unknown"));
  assert.ok(plans.slice(firstUnknown).every((p) => p.subwayCheck === "none"));
});

// ── 4단계: 동시 퇴장 지연 ────────────────────────────────────────

const showing = (venue, endsAt, attendees) => ({
  venue,
  name: venue,
  title: venue + " 공연",
  startsAt: minutesOf(endsAt) - 120,
  endsAt: minutesOf(endsAt) <= 180 ? minutesOf(endsAt) + 1440 : minutesOf(endsAt),
  attendees,
  outdoor: false,
});
const hallExits = routes.filter((r) => r.venue === "venue_hall" && r.kind === "exit");
const hallBase = {
  ...base,
  candidates: hallExits,
  mode: "지하철",
  destinationStation: "강동",
  endsAt: minutesOf("22:00"),
};
const kspoFull = showing("venue_kspodome", "22:00", 12750);
const hallShow = showing("venue_hall", "22:00", 2508);

test("동시 퇴장: 평상시(우리 공연만)는 기본 퇴장 시간이고 결과가 혼잡 미반영과 같다", () => {
  const alone = planLastRun({ ...hallBase, crowd: { routes, showings: [hallShow] } }).plans;
  const without = planLastRun({ ...hallBase, crowd: null }).plans;
  assert.ok(alone.length > 0);
  for (const [i, plan] of alone.entries()) {
    assert.equal(plan.egress, EGRESS_DELAY);
    assert.deepEqual(plan.crowd.sources, []);
    assert.equal(plan.leaveAt, without[i].leaveAt);
  }
  assert.ok(without.every((p) => p.crowd === null), "일정이 없으면 혼잡 미반영으로 남는다");
});

test("동시 퇴장: 큰 공연이 같은 시각 같은 역으로 끝나면 더 일찍 나와야 하고 이유가 남는다", () => {
  const alone = planLastRun({ ...hallBase, crowd: { routes, showings: [hallShow] } }).plans;
  const busy = planLastRun({ ...hallBase, crowd: { routes, showings: [hallShow, kspoFull] } }).plans;
  const olympic = (plans) => atStation(plans, "올림픽공원")[0];
  const a = olympic(alone), b = olympic(busy);
  assert.ok(b.egress > EGRESS_DELAY, `egress ${b.egress}`);
  assert.ok(b.egress <= 20, "공연장이 다 비는 시간(EMPTYING)을 넘지 않는다");
  assert.equal(a.leaveAt - b.leaveAt, b.egress - EGRESS_DELAY);
  assert.equal(b.crowd.sources[0].name, "venue_kspodome");
  assert.ok(b.crowd.sources[0].people > 0);
});

test("동시 퇴장: 종료 시각이 멀어질수록 영향이 줄고, 20분 이상 떨어지면 없다", () => {
  const egressWith = (end) =>
    olympicEgress(planLastRun({ ...hallBase, crowd: { routes, showings: [hallShow, showing("venue_kspodome", end, 12750)] } }).plans);
  const olympicEgress = (plans) => atStation(plans, "올림픽공원")[0].egress;
  const same = egressWith("22:00"), near = egressWith("22:10"), far = egressWith("22:20");
  assert.ok(same >= near && near >= far, `${same} ≥ ${near} ≥ ${far}`);
  assert.equal(far, EGRESS_DELAY);
});

test("동시 퇴장: 작은 공연이 겹치면 큰 공연 관객은 거의 늦어지지 않는다", () => {
  const kspoExits = routes.filter((r) => r.venue === "venue_kspodome" && r.kind === "exit");
  const art = showing("venue_art", "22:00", 1006);
  const plans = planLastRun({
    ...hallBase,
    candidates: kspoExits,
    crowd: { routes, showings: [kspoFull, art] },
  }).plans;
  for (const plan of plans) assert.ok(plan.egress <= EGRESS_DELAY + 1, `egress ${plan.egress}`);
});

test("동시 퇴장: 자정을 넘겨 끝나는 다른 공연도 같은 운행일로 겹침을 잰다", () => {
  const late = { ...hallBase, endsAt: minutesOf("00:05") };
  const plans = planLastRun({
    ...late,
    crowd: { routes, showings: [showing("venue_hall", "00:05", 2508), showing("venue_kspodome", "00:05", 12750)] },
  }).plans;
  assert.ok(atStation(plans, "올림픽공원")[0].egress > EGRESS_DELAY);
});

test("동시 퇴장: 확인 불가일 때 보여주는 역 출구 도착 시각에도 같은 퇴장 시간이 쓰인다", () => {
  const result = planLastRun({
    ...hallBase,
    date: "2027-03-02",
    day: "weekday",
    subwayFailed: true,
    subwayRoutes: [],
    crowd: { routes, showings: [hallShow, kspoFull] },
  });
  const exit = result.unconfirmed.exits.find((e) => parkStationName(e.route.targetName) === "올림픽공원");
  assert.ok(exit.egress > EGRESS_DELAY);
  assert.equal(exit.reachExitAt, minutesOf("22:00") + exit.egress + walkMinutes(exit.route));
});
