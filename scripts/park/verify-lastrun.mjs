// 막차런 화면 검증: 3D 창과 모바일 탭이 같은 입력에 같은 판단을 내는지, 그리고
// 평상시·동시 퇴장·외부 조회 실패·종료 시각 미입력을 화면에서 확인한다.
// 개발 서버가 떠 있을 때: node scripts/park/verify-lastrun.mjs
// 공연 일정은 고정값으로 바꿔 넣고, 지하철 경로는 실제 공식 API를 쓴다(실패 사례만 끊는다).
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const base = process.env.PARK_URL || "http://localhost:3000";
const DATE = "2026-12-19"; // 토요일

const show = (id, facilityId, title, start) => ({
  id,
  title,
  facilityId,
  start: DATE,
  end: DATE,
  time: `2026년 12월 19일(토) ${start}`,
  duration: "총 120분",
});
const schedule = (items) => ({
  state: "published",
  source: "검증용 일정",
  updatedAt: new Date().toISOString(),
  items,
});
const HALL = show("e_hall", "venue_hall", "올림픽홀 공연", "오후 8시");
const KSPO = show("e_kspo", "venue_kspodome", "KSPO 콘서트", "오후 8시");

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-proxy-server"] });

/** 한 화면(3d·mobile)에서 막차런을 열고 입력을 넣은 뒤 결과를 읽는다. */
async function journey(ui, { shot, events, failSubway = false, mode = "기차", destination, date = DATE, ends = ["22", "00"], ticket = ["23", "30"] }) {
  const mobile = ui === "mobile";
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/park/events", (route) => route.fulfill({ json: schedule(events) }));
  if (failSubway) await page.route("**/api/park/subway**", (route) => route.abort());
  await page.goto(`${base}/?ui=${ui}&mode=lastrun`);

  await page.locator(".egressVenue").filter({ hasText: "올림픽홀" }).click();
  // 그 공연장에 예정 공연이 없으면 공연 고르기 단계를 건너뛴다.
  const manual = page.getByRole("button", { name: /공연 없이 날짜 직접 입력/ });
  await Promise.race([manual.waitFor(), page.getByLabel("공연 날짜").waitFor()]);
  if (await manual.isVisible()) await manual.click();
  await page.getByLabel("공연 날짜").fill(date);
  const go = page.getByRole("button", { name: /추천 동선 보기|정보를 넣어주세요|경로 찾는 중/ });
  if (!ends) {
    // 종료 시각을 모르면 계산하지 않는다.
    await page.locator(".egressHint").filter({ hasText: "끝나는 시각을 넣어주세요" }).waitFor();
    const disabled = await go.isDisabled();
    await page.close();
    return { disabled, errors };
  }
  await page.getByLabel("끝나는 시각", { exact: true }).selectOption(ends[0]);
  await page.getByLabel("끝나는 시각 분").selectOption(ends[1]);
  await page.locator(".egressMode").filter({ hasText: mode }).click();
  if (mode === "지하철") {
    await page.getByLabel("목적역").fill(destination);
  } else {
    await page.getByRole("group", { name: "목적지" }).getByRole("button", { name: new RegExp("^" + destination) }).click();
    await page.getByLabel(`${mode} 출발 시각`, { exact: true }).selectOption(ticket[0]);
    await page.getByLabel(`${mode} 출발 시각 분`).selectOption(ticket[1]);
  }
  await page.getByRole("button", { name: "추천 동선 보기" }).click({ timeout: 60_000 });
  const hero = page.locator(".egressHero");
  // 공식 경로 조회가 끝나 화면 어디에도 '확인하는 중'이 없을 때까지.
  await page.waitForFunction(
    () => !document.querySelector(".egressBody")?.textContent?.includes("확인하는 중"),
    null,
    { timeout: 90_000 },
  );
  const read = async (locator) => ((await locator.count()) ? (await locator.first().innerText()).replace(/\s+/g, " ").trim() : null);
  const result = {
    status: await hero.getAttribute("data-status"),
    hero: await read(hero),
    factors: await read(page.locator(".egressFactors")),
    crowd: await read(page.locator(".egressWarning").filter({ hasText: "함께 나와요" })),
    exits: await read(page.locator(".egressTimeline")),
    errors,
  };
  // SHOTS=1이면 정상·혼잡·확인 불가 화면을 남긴다.
  if (process.env.SHOTS && shot)
    await page.locator(".egressBody").screenshot({ path: `docs/verification/lastrun-${shot}-${ui}.png` });
  await page.close();
  return result;
}

/** 같은 입력을 두 화면에 넣고 같은 판단이 나오는지 본다. */
async function both(label, input) {
  const [pc, phone] = [await journey("3d", input), await journey("mobile", input)];
  assert.deepEqual(pc.errors, [], `${label} 3D 페이지 오류`);
  assert.deepEqual(phone.errors, [], `${label} 모바일 페이지 오류`);
  const { errors: _a, ...a } = pc, { errors: _b, ...b } = phone;
  assert.deepEqual(a, b, `${label}: 3D와 모바일의 판단이 다르다`);
  console.log(`✓ ${label} — 3D와 모바일 동일`);
  for (const [k, v] of Object.entries(a)) if (v !== null && v !== undefined) console.log(`    ${k}: ${v}`);
  return a;
}

try {
  const calm = await both("평상시: 올림픽홀 단독 22:00 종료, SRT 수서 23:50", {
    shot: "normal",
    events: [HALL],
    destination: "수서역",
    ticket: ["23", "50"],
  });
  assert.match(calm.factors, /퇴장 10분 · 평소/);
  assert.equal(calm.crowd, null);
  assert.equal(calm.status, "ok");

  const busy = await both("동시 퇴장: KSPO도 22:00 종료", {
    shot: "crowded",
    events: [HALL, KSPO],
    destination: "수서역",
    ticket: ["23", "50"],
  });
  assert.match(busy.factors, /퇴장 \d+분 · 함께 끝나는 공연 때문에 \+\d+분/);
  assert.match(busy.crowd, /KSPO DOME\(KSPO 콘서트\) 22:00 종료 관객 약 [\d,]+명이 .+역으로 함께 나와요/);
  const clock = (text) => text.match(/(\d{2}):(\d{2})/).slice(1).map(Number).reduce((h, m) => h * 60 + m);
  const earlier = clock(calm.hero) - clock(busy.hero);
  const extra = Number(busy.factors.match(/\+(\d+)분/)[1]);
  assert.equal(earlier, extra, "혼잡으로 늘어난 퇴장 시간만큼 일찍 나와야 한다");
  console.log(`  → 동시 퇴장이면 ${earlier}분 일찍`);

  // 측정 소요시간으로는 맞지만, 표 기준 탑승 시각의 공식 경로는 늦게 닿는 경우.
  const late = await both("환승 마감: SRT 수서 23:30은 표 기준 탑승 시각의 공식 경로로 확인", {
    events: [HALL],
    destination: "수서역",
  });
  assert.equal(late.status, "unknown");
  assert.match(late.hero, /표 기준 \d{2}:\d{2}에 타도 수서역에 \d{2}:\d{2} 도착이라 늦어요/);

  const tight = await both("조금 일찍: 23:50 종료, 지하철 강동", {
    events: [HALL],
    mode: "지하철",
    destination: "강동",
    ends: ["23", "50"],
  });
  assert.ok(["tight", "early"].includes(tight.status), tight.hero);

  const failed = await both("외부 조회 실패: 기차는 표 기준 시각만, 탑승 확인 불가", {
    events: [HALL],
    destination: "수서역",
    failSubway: true,
  });
  assert.equal(failed.status, "unknown");
  assert.match(failed.hero, /표 기준.+확인 불가/);

  const stale = await both("외부 조회 실패 + 막차표 유효기간 밖(2027-03-02): 지하철 확인 불가", {
    shot: "unknown",
    events: [HALL],
    mode: "지하철",
    destination: "강동",
    date: "2027-03-02",
    failSubway: true,
  });
  assert.equal(stale.status, "unknown");
  assert.match(stale.hero, /확인 불가.+보증하지 못합니다/);
  assert.match(stale.exits, /\d{2}:\d{2} .+역 \d+번 출구/);

  for (const ui of ["3d", "mobile"]) {
    const { disabled, errors } = await journey(ui, { events: [HALL], ends: null });
    assert.equal(disabled, true, `${ui}: 종료 시각 없이 계산 버튼이 열림`);
    assert.deepEqual(errors, []);
  }
  console.log("✓ 종료 시각 미입력: 두 화면 모두 계산하지 않고 입력을 요청");
} finally {
  await browser.close();
}
