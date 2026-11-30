import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  crowdScenario,
  describeGathering,
  mainStation,
  routeShares,
  scenarioKey,
  TRANSIT_SHARE,
} from "../../src/lib/park/crowd-scenario.ts";
import { crowdHeat } from "../../src/lib/park/crowd-heat.ts";

const park = JSON.parse(readFileSync("public/data/park.json", "utf8"));
const { routes } = JSON.parse(readFileSync("public/data/egress.json", "utf8"));

// 2026-11-28(토) 18:00 KSPO DOME, 130분 공연
const concert = {
  id: "event_1",
  title: "콘서트",
  facilityId: "venue_kspodome",
  start: "2026-11-27",
  end: "2026-11-29",
  time: "2026년 11월 27일(금) 오후 7시 2026년 11월 28일(토) 오후 6시 2026년 11월 29일(일) 오후 5시",
  duration: "총 130분",
};
const at = (clock, date = "2026-11-28") => new Date(`${date}T${clock}:00+09:00`);
const sum = (heat) => heat.people.reduce((a, b) => a + b, 0);

/** 공연장 둘레 r m 안에 그려진 인원. */
function near(heat, [x, z], r) {
  let n = 0;
  for (let row = 0; row < heat.rows; row++)
    for (let col = 0; col < heat.cols; col++) {
      const cx = heat.x0 + (col + 0.5) * heat.cell,
        cz = heat.z0 + (row + 0.5) * heat.cell;
      if (Math.hypot(cx - x, cz - z) < r) n += heat.people[row * heat.cols + col];
    }
  return n;
}
const dome = park.pois.find((p) => p.id === "venue_kspodome").position;

test("공연 단계는 그날 일정 문장의 시작 시각과 공연 길이로 정한다", () => {
  assert.deepEqual(crowdScenario([concert], at("15:00")), []);
  assert.equal(crowdScenario([concert], at("17:00"))[0].phase, "arrive");
  const show = crowdScenario([concert], at("19:00"))[0];
  assert.equal(show.phase, "show");
  assert.equal(show.inside, show.attendees);
  assert.equal(show.atVenue, 0);
  assert.equal(crowdScenario([concert], at("20:15"))[0].phase, "leave");
  assert.deepEqual(crowdScenario([concert], at("21:30")), []);
  // 같은 기간이라도 날마다 시각이 다르다.
  assert.equal(crowdScenario([concert], at("17:30", "2026-11-29"))[0].phase, "show");
});

test("기간 안이어도 그날 시각을 읽지 못하면 추정하지 않는다", () => {
  const vague = { ...concert, time: "상세페이지 참고" };
  assert.deepEqual(crowdScenario([vague], at("17:00")), []);
  const outside = crowdScenario([concert], at("17:00", "2026-11-30"));
  assert.deepEqual(outside, []);
});

test("야외 공연은 공연 중에도 관객을 지도 위에 둔다", () => {
  const lawn = { ...concert, facilityId: "lawn_88잔디마당" };
  const g = crowdScenario([lawn], at("19:00"))[0];
  assert.equal(g.inside, 0);
  assert.equal(g.atVenue, g.attendees);
});

test("퇴장 몫은 지하철과 주차로 나뉘고 합이 1이다", () => {
  const shares = routeShares(routes, "venue_kspodome");
  const total = shares.reduce((a, s) => a + s.share, 0);
  const transit = shares.filter((s) => s.route.kind === "exit").reduce((a, s) => a + s.share, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.ok(Math.abs(transit - TRANSIT_SHARE) < 1e-9);
  assert.equal(mainStation(routes, "venue_kspodome"), "올림픽공원역");
});

test("지도 인원과 실내 관객을 합하면 실측 인원이 된다", () => {
  const population = 25000;
  for (const clock of ["12:00", "17:00", "19:00", "20:20"]) {
    const gatherings = crowdScenario([concert], at(clock));
    const heat = crowdHeat(park, population, gatherings, routes);
    const indoor = gatherings.reduce((a, g) => a + g.inside, 0);
    const drawn = sum(heat);
    // 실내 관객은 비율 조정 뒤에도 지도에 없다. 합은 실측 인원 이하, 실내를 빼면 같다.
    assert.ok(drawn <= population + 1, clock);
    if (!indoor) assert.ok(Math.abs(drawn - population) < 1, clock);
  }
});

test("공연 중에는 돔 둘레가 비고, 끝나면 역 쪽 길이 붐빈다", () => {
  const population = 25000;
  const quiet = crowdHeat(park, population, [], routes);
  const show = crowdHeat(park, population, crowdScenario([concert], at("19:00")), routes);
  const arrive = crowdHeat(park, population, crowdScenario([concert], at("17:00")), routes);
  const leave = crowdHeat(park, population, crowdScenario([concert], at("20:25")), routes);
  // 공연 중 실내 관객은 그리지 않으므로 돔 둘레는 대기 시간보다 훨씬 한산하다.
  assert.ok(near(show, dome, 150) < near(arrive, dome, 150) / 3);
  // 퇴장 중에는 돔과 올림픽공원역 사이 길에 평소보다 훨씬 많은 사람이 있다.
  const exit = routes.find((r) => r.venue === "venue_kspodome" && r.targetName.startsWith("올림픽공원역"));
  const mid = exit.points[Math.floor(exit.points.length / 2)];
  assert.ok(near(leave, mid, 40) > near(quiet, mid, 40) * 5);
});

test("범례 근거 문장과 다시 그릴지 정하는 키", () => {
  const leave = crowdScenario([concert], at("20:20"));
  assert.match(describeGathering(leave[0], routes), /20:10 종료 · 올림픽공원역 방향 퇴장 동선/);
  // 같은 단계의 같은 자리면 키가 같아 다시 계산하지 않는다.
  assert.equal(
    scenarioKey(crowdScenario([concert], at("19:00"))),
    scenarioKey(crowdScenario([concert], at("19:30"))),
  );
  assert.notEqual(
    scenarioKey(crowdScenario([concert], at("20:15"))),
    scenarioKey(crowdScenario([concert], at("20:25"))),
  );
});
