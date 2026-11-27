import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BOARDS,
  TOPICS,
  LIMITS,
  TOPIC_DAYS,
  validatePost,
  expiresAt,
  contactHref,
  hasPhoneNumber,
  rateLimiter,
  BURST_MS,
  DAILY_LIMIT,
  REPORTS_HIDDEN,
  hasPlaceName,
  postPasswordError,
  hasDraftContent,
} from "../../src/lib/community/post.ts";
import { openCommunity, hashAuthor } from "../../src/server/community/db.ts";
import { seedIfEmpty } from "../../src/server/community/seed.ts";

// 공원 데이터에 실제로 있는 id만 글에 붙일 수 있다.
const known = {
  facilityIds: ["venue_kspodome", "venue_hall", "plaza_평화의광장"],
  eventIds: ["event_1001", "event_1002"],
};
const NOW = new Date("2026-11-27T12:00:00+09:00");

test("게시글 비밀번호와 확인값의 실패 이유를 화면에 보여준다", () => {
  assert.match(postPasswordError("", ""), /6자/);
  assert.match(postPasswordError("secret1", ""), /일치/);
  assert.equal(postPasswordError("secret1", "secret1"), "");
});

test("작성한 값이 있을 때만 닫기 전 확인한다", () => {
  assert.equal(hasDraftContent({ title: "", body: "   " }), false);
  assert.equal(hasDraftContent({ title: "작성 중", body: "" }), true);
  assert.equal(hasDraftContent({ title: "", eventId: "event_1" }), true);
});

/** 검증을 통과하는 최소 입력. 테스트마다 필요한 칸만 덮어쓴다. */
function draft(over = {}) {
  return {
    board: "꿀팁",
    title: "KSPO DOME 스탠딩 대기 꿀팁",
    body: "북문 쪽 그늘이 낫습니다.",
    nickname: "올공러",
    facilityId: "venue_kspodome",
    ...over,
  };
}
const ok = (over, now = NOW) => {
  const result = validatePost(draft(over), known, now);
  assert.equal(result.ok, true, "거부됨: " + result.message);
  return result.value;
};
const no = (over, now = NOW) => {
  const result = validatePost(draft(over), known, now);
  assert.equal(result.ok, false, "통과하면 안 되는 입력이 통과함");
  return result.message;
};

// ── 길이 경계와 빈 값 ─────────────────────────────────────────────────
test("제목·본문·닉네임은 상한을 넘기면 거부하고 경계값은 통과한다", () => {
  assert.deepEqual(
    { title: LIMITS.title, body: LIMITS.body, nickname: LIMITS.nickname },
    { title: 60, body: 600, nickname: 12 },
  );
  ok({ title: "가".repeat(LIMITS.title) });
  no({ title: "가".repeat(LIMITS.title + 1) });
  ok({ body: "나".repeat(LIMITS.body) });
  no({ body: "나".repeat(LIMITS.body + 1) });
  ok({ nickname: "다".repeat(LIMITS.nickname) });
  no({ nickname: "다".repeat(LIMITS.nickname + 1) });
});

test("빈 제목·본문·닉네임은 공백만 있어도 거부한다", () => {
  for (const field of ["title", "body", "nickname"]) {
    no({ [field]: "" });
    no({ [field]: "   \n\t " });
  }
});

test("제목과 닉네임의 앞뒤 공백은 저장 전에 정리한다", () => {
  const value = ok({ title: "  스탠딩 꿀팁  ", nickname: " 올공러 " });
  assert.equal(value.title, "스탠딩 꿀팁");
  assert.equal(value.nickname, "올공러");
});

// ── 게시판·유형 화이트리스트 ──────────────────────────────────────────
test("게시판은 정해진 세 가지뿐이고 위조한 값은 거부한다", () => {
  assert.deepEqual([...BOARDS], ["찾아요", "동행", "꿀팁"]);
  no({ board: "공지" });
  no({ board: "" });
  no({ board: 1 });
  no({ board: undefined });
});

test("이름이 있는 장소만 글에 태그할 수 있다", () => {
  assert.equal(hasPlaceName({ name: { ko: "KSPO DOME" } }), true);
  assert.equal(hasPlaceName({ name: { ko: "  평화의광장  " } }), true);
  assert.equal(hasPlaceName({ name: { ko: "" } }), false);
  assert.equal(hasPlaceName({ name: { ko: "   " } }), false);
  assert.equal(hasPlaceName({}), false);
});

test("찾아요 하위 유형은 정해진 세 가지뿐이다", () => {
  assert.deepEqual([...TOPICS], ["일행", "분실", "인연"]);
  no({
    board: "찾아요",
    topic: "구인",
    happensOn: "2026-11-27T19:30",
    contact: "https://open.kakao.com/o/abc",
  });
});

// ── 연락처 ────────────────────────────────────────────────────────────
test("연락처 링크는 http·https만 열어주고 나머지 스킴은 링크로 만들지 않는다", () => {
  assert.equal(
    contactHref("https://open.kakao.com/o/abc"),
    "https://open.kakao.com/o/abc",
  );
  assert.equal(contactHref("http://example.com/x"), "http://example.com/x");
  assert.equal(contactHref("javascript:alert(1)"), null);
  assert.equal(contactHref("JavaScript:alert(1)"), null);
  assert.equal(contactHref("data:text/html,<script>"), null);
  assert.equal(contactHref("오픈카톡 검색: 올공모임"), null);
  assert.equal(contactHref(undefined), null);
});

// ── 전화번호 차단 ─────────────────────────────────────────────────────
test("휴대폰 번호는 형태를 바꿔 적어도 찾아내고 오픈카톡 링크는 통과시킨다", () => {
  assert.equal(hasPhoneNumber("010-1234-5678"), true);
  assert.equal(hasPhoneNumber("01012345678"), true);
  assert.equal(hasPhoneNumber("010 1234 5678"), true);
  assert.equal(hasPhoneNumber("연락주세요 011.123.4567 입니다"), true);
  assert.equal(hasPhoneNumber("https://open.kakao.com/o/abc123"), false);
  assert.equal(hasPhoneNumber("B구역 3열에 계셨어요"), false);
});

test("본문이나 연락처에 전화번호를 적으면 거부하고 오픈채팅을 안내한다", () => {
  const message = no({ body: "제 번호는 010-1234-5678 입니다" });
  assert.match(message, /오픈채팅/);
  no({
    board: "찾아요",
    topic: "일행",
    happensOn: "2026-11-27T19:30",
    contact: "01012345678",
  });
});

// ── 게시판별 필수 입력 ────────────────────────────────────────────────
test("동행 글은 공연과 공연 날짜가 필수이고 연락 링크는 선택이다", () => {
  const value = ok({
    board: "동행",
    title: "12/6 같이 가실 분",
    eventId: "event_1001",
    eventTitle: "올림픽공원 겨울 콘서트",
    happensOn: "2026-12-06",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
  assert.equal(value.board, "동행");
  no({
    board: "동행",
    happensOn: "2026-12-06",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
  no({
    board: "동행",
    eventId: "event_1001",
    eventTitle: "콘서트",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
  no({
    board: "동행",
    eventId: "event_1001",
    eventTitle: "콘서트",
    facilityId: undefined,
  });
  const withoutContact = ok({
    board: "동행",
    eventId: "event_1001",
    eventTitle: "콘서트",
    happensOn: "2026-12-06",
    contact: undefined,
    facilityId: undefined,
  });
  assert.equal(withoutContact.contact, undefined);
});

test("꿀팁 글은 공연장이 있어야 한다", () => {
  ok({ board: "꿀팁", facilityId: "venue_hall" });
  no({ board: "꿀팁", facilityId: undefined });
});

test("장소가 필요한 글에도 공연을 함께 태그할 수 있다", () => {
  for (const value of [
    ok({
      board: "꿀팁",
      facilityId: "venue_hall",
      eventId: "event_1001",
      eventTitle: "올림픽공원 겨울 콘서트",
    }),
    ok({
      board: "찾아요",
      topic: "분실",
      facilityId: "venue_hall",
      eventId: "event_1001",
      eventTitle: "올림픽공원 겨울 콘서트",
      happensOn: "2026-11-27T19:30",
      contact: "https://open.kakao.com/o/abc",
    }),
  ]) {
    assert.equal(value.facilityId, "venue_hall");
    assert.equal(value.eventId, "event_1001");
    assert.equal(value.eventTitle, "올림픽공원 겨울 콘서트");
  }
});

// ── 찾아요는 유형이 필수 ──────────────────────────────────────────────
test("찾아요 글에 유형이 없으면 거부한다", () => {
  no({
    board: "찾아요",
    happensOn: "2026-11-27T19:30",
    contact: "https://open.kakao.com/o/abc",
  });
});

test("일행·분실 글은 장소와 시각이 필수이고 연락 링크는 선택이다", () => {
  for (const topic of ["일행", "분실"]) {
    ok({
      board: "찾아요",
      topic,
      facilityId: "plaza_평화의광장",
      happensOn: "2026-11-27T19:30",
      contact: undefined,
    });
    no({
      board: "찾아요",
      topic,
      happensOn: "2026-11-27T19:30",
      contact: "https://open.kakao.com/o/abc",
      facilityId: undefined,
    });
  }
});

// ── 인연 글의 공연 지목 ───────────────────────────────────────────────
test("인연 글은 공연 id가 없어도 공연 제목만 적으면 받는다", () => {
  const picked = ok({
    board: "찾아요",
    topic: "인연",
    title: "B구역 3열에서 같이 떼창하신 분",
    eventId: "event_1002",
    eventTitle: "올림픽공원 가을 콘서트",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
  assert.equal(picked.eventId, "event_1002");

  // 달이 바뀌어 공연 피드에서 사라진 공연은 제목만 직접 적는다.
  const typed = ok({
    board: "찾아요",
    topic: "인연",
    eventTitle: "지난달 그 콘서트",
    contact: undefined,
    facilityId: undefined,
  });
  assert.equal(typed.eventId, undefined);
  assert.equal(typed.eventTitle, "지난달 그 콘서트");

  // 둘 다 없으면 어느 공연인지 알 수 없어 거부한다.
  no({
    board: "찾아요",
    topic: "인연",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
});

// ── 모르는 id 거부 ────────────────────────────────────────────────────
test("공원에 없는 시설이나 공연을 가리키는 글은 거부한다", () => {
  no({ facilityId: "venue_없는곳" });
  no({
    board: "동행",
    eventId: "event_9999",
    eventTitle: "없는 공연",
    happensOn: "2026-12-06",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
});

// ── 게시판·유형별 만료 ────────────────────────────────────────────────
test("찾아요 글 수명은 유형마다 다르다 — 일행 하루, 분실 이레, 인연 두 주", () => {
  assert.deepEqual({ ...TOPIC_DAYS }, { 일행: 1, 분실: 7, 인연: 14 });
  for (const [topic, days] of Object.entries(TOPIC_DAYS)) {
    assert.equal(
      expiresAt({ board: "찾아요", topic, happensOn: "2026-11-27T19:30" }, NOW),
      new Date(NOW.getTime() + days * 86400000).toISOString(),
      topic + " 수명이 " + days + "일이 아님",
    );
  }
});

test("동행 글은 공연 다음 날 서울 자정에, 꿀팁 글은 영영 사라지지 않는다", () => {
  assert.equal(
    expiresAt({ board: "동행", happensOn: "2026-12-06" }, NOW),
    "2026-12-06T15:00:00.000Z", // 서울 12월 7일 0시
  );
  assert.equal(expiresAt({ board: "꿀팁" }, NOW), null);
});

test("검증을 통과한 글에는 만료 시각이 함께 붙는다", () => {
  assert.equal(ok({ board: "꿀팁" }).expiresAt, null);
  const lost = ok({
    board: "찾아요",
    topic: "분실",
    facilityId: "venue_kspodome",
    happensOn: "2026-11-27T19:30",
    contact: "https://open.kakao.com/o/abc",
  });
  assert.equal(
    lost.expiresAt,
    new Date(NOW.getTime() + 7 * 86400000).toISOString(),
  );
});

// ── 도배 막기 ─────────────────────────────────────────────────────────
test("같은 사람이 연달아 쓰면 막고 시간이 지나면 다시 열어준다", () => {
  assert.equal(BURST_MS, 30000);
  const limit = rateLimiter();
  const t = NOW.getTime();
  assert.equal(limit.check("key", t).ok, true);
  const blocked = limit.check("key", t + 1000);
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /초/);
  // 다른 사람은 영향을 받지 않는다.
  assert.equal(limit.check("other", t + 1000).ok, true);
  assert.equal(limit.check("key", t + BURST_MS).ok, true);
});

test("하루에 쓸 수 있는 글 수를 넘기면 막고 하루가 지나면 풀린다", () => {
  assert.equal(DAILY_LIMIT, 10);
  const limit = rateLimiter();
  const t = NOW.getTime();
  for (let i = 0; i < DAILY_LIMIT; i++)
    assert.equal(
      limit.check("key", t + i * BURST_MS).ok,
      true,
      i + "번째 글이 막힘",
    );
  const over = limit.check("key", t + DAILY_LIMIT * BURST_MS);
  assert.equal(over.ok, false);
  assert.match(over.message, /하루/);
  assert.equal(limit.check("key", t + 86400000 + 1).ok, true);
});

// ── 저장소 왕복 ───────────────────────────────────────────────────────
const mine = hashAuthor("token-mine");
const yours = hashAuthor("token-yours");

/** 메모리 저장소와 거기에 글 하나를 넣는 도우미. */
function store() {
  const db = openCommunity(":memory:");
  const put = (over = {}, author = mine, now = NOW) =>
    db.create(ok(over, now), author, now);
  return { db, put };
}

test("쓴 글은 그대로 다시 읽히고 최신 글이 위에 온다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  const first = put({ title: "먼저 쓴 글" }, mine, NOW);
  const second = put(
    { title: "나중 쓴 글" },
    mine,
    new Date(NOW.getTime() + 60000),
  );
  assert.notEqual(first.id, second.id);
  const list = db.list({ board: "꿀팁", now: NOW });
  assert.deepEqual(
    list.map((p) => p.title),
    ["나중 쓴 글", "먼저 쓴 글"],
  );
  assert.equal(list[0].nickname, "올공러");
  assert.equal(list[0].facilityId, "venue_kspodome");
  assert.equal(list[0].reports, 0);
  // 글쓴이를 알아보는 열쇠는 원문 그대로 보관하지 않는다.
  assert.equal(JSON.stringify(list).includes("token-mine"), false);
});

test("게시판이 다르면 서로의 글이 섞이지 않는다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  put({ board: "꿀팁", title: "꿀팁 글" });
  put({
    board: "찾아요",
    topic: "일행",
    title: "일행 찾아요",
    happensOn: "2026-11-27T19:30",
    contact: "https://open.kakao.com/o/abc",
  });
  assert.deepEqual(
    db.list({ board: "꿀팁", now: NOW }).map((p) => p.title),
    ["꿀팁 글"],
  );
  assert.deepEqual(
    db.list({ board: "찾아요", now: NOW }).map((p) => p.title),
    ["일행 찾아요"],
  );
});

test("찾아요 게시판은 유형으로 좁혀 볼 수 있다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  const base = {
    board: "찾아요",
    facilityId: "venue_kspodome",
    happensOn: "2026-11-27T19:30",
    contact: "https://open.kakao.com/o/abc",
  };
  put({ ...base, topic: "일행", title: "일행 글" });
  put({ ...base, topic: "분실", title: "분실 글" });
  put({
    ...base,
    topic: "인연",
    title: "인연 글",
    eventTitle: "콘서트",
    facilityId: undefined,
  });
  assert.equal(db.list({ board: "찾아요", now: NOW }).length, 3);
  assert.deepEqual(
    db.list({ board: "찾아요", topic: "인연", now: NOW }).map((p) => p.title),
    ["인연 글"],
  );
});

// ── 공연 피드에서 사라진 공연 ─────────────────────────────────────────
test("공연 id 없이 제목만 적은 인연 글도 멀쩡히 조회된다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  put({
    board: "찾아요",
    topic: "인연",
    title: "지난달 그 공연에서",
    eventTitle: "피드에서 사라진 콘서트",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
  const [post] = db.list({ board: "찾아요", topic: "인연", now: NOW });
  assert.equal(post.eventId, null);
  assert.equal(post.eventTitle, "피드에서 사라진 콘서트");
});

// ── 만료 글 정리 ──────────────────────────────────────────────────────
test("수명이 다한 글은 목록에서 사라지고 남은 글은 그대로다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  put({
    board: "찾아요",
    topic: "일행",
    title: "하루살이 글",
    happensOn: "2026-11-27T19:30",
    contact: "https://open.kakao.com/o/abc",
  });
  put({
    board: "찾아요",
    topic: "인연",
    title: "두 주 가는 글",
    eventTitle: "콘서트",
    contact: "https://open.kakao.com/o/abc",
    facilityId: undefined,
  });
  assert.deepEqual(
    db
      .list({ board: "찾아요", now: new Date(NOW.getTime() + 2 * 86400000) })
      .map((p) => p.title),
    ["두 주 가는 글"],
  );
  assert.deepEqual(
    db.list({ board: "찾아요", now: new Date(NOW.getTime() + 30 * 86400000) }),
    [],
  );
});

test("수명이 없는 꿀팁 글은 한참 지나도 남아 있다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  put({ board: "꿀팁", title: "오래 가는 꿀팁" });
  assert.equal(
    db.list({ board: "꿀팁", now: new Date(NOW.getTime() + 365 * 86400000) })
      .length,
    1,
  );
});

// ── 본인 글만 지운다 ──────────────────────────────────────────────────
test("자기 글은 지울 수 있고 남의 글은 지우지 못한다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  const post = put({ title: "내 글" }, mine);
  assert.equal(db.remove(post.id, yours), false);
  assert.equal(db.list({ board: "꿀팁", now: NOW }).length, 1);
  assert.equal(db.remove(post.id, mine), true);
  assert.equal(db.list({ board: "꿀팁", now: NOW }).length, 0);
  // 이미 지운 글을 다시 지우면 조용히 실패한다.
  assert.equal(db.remove(post.id, mine), false);
});

test("자기 글만 수정하고 글의 식별 정보와 신고 수는 보존한다", (t) => {
  const { db, put } = store();
  t.after(() => db.close());
  const post = put({ title: "고치기 전" }, mine);
  db.report(post.id);
  const changed = db.update(
    post.id,
    ok({
      title: "고친 제목",
      eventId: "event_1001",
      eventTitle: "올림픽공원 겨울 콘서트",
    }),
    mine,
  );
  assert.equal(changed?.id, post.id);
  assert.equal(changed?.createdAt, post.createdAt);
  assert.equal(changed?.reports, 1);
  assert.equal(changed?.title, "고친 제목");
  assert.equal(changed?.facilityId, "venue_kspodome");
  assert.equal(changed?.eventTitle, "올림픽공원 겨울 콘서트");
  assert.equal(db.update(post.id, ok({ title: "훔친 수정" }), yours), null);
  assert.equal(db.list({ board: "꿀팁", now: NOW })[0].title, "고친 제목");
});

// ── 신고 ──────────────────────────────────────────────────────────────
test("신고가 쌓이면 목록에서 감추되 글을 지우지는 않는다", (t) => {
  assert.equal(REPORTS_HIDDEN, 3);
  const { db, put } = store();
  t.after(() => db.close());
  const post = put({ title: "신고당할 글" });
  for (let i = 1; i < REPORTS_HIDDEN; i++) {
    assert.equal(db.report(post.id), i);
    assert.equal(
      db.list({ board: "꿀팁", now: NOW }).length,
      1,
      i + "회 신고에 숨겨짐",
    );
  }
  assert.equal(db.report(post.id), REPORTS_HIDDEN);
  assert.equal(db.list({ board: "꿀팁", now: NOW }).length, 0);
  // 글쓴이는 여전히 자기 글을 지울 수 있다.
  assert.equal(db.remove(post.id, mine), true);
});

test("없는 글을 신고하면 아무 일도 일어나지 않는다", (t) => {
  const { db } = store();
  t.after(() => db.close());
  assert.equal(db.report("없는-id"), 0);
});

// ── 글쓴이 열쇠 ───────────────────────────────────────────────────────
test("글쓴이 열쇠는 같은 값이면 같은 해시, 다르면 다른 해시를 낸다", () => {
  assert.equal(hashAuthor("token-mine"), hashAuthor("token-mine"));
  assert.notEqual(hashAuthor("token-mine"), hashAuthor("token-yours"));
  assert.match(hashAuthor("token-mine"), /^[0-9a-f]{64}$/);
});

// ── 보기글 ────────────────────────────────────────────────────────────
test("저장소가 비어 있을 때만 보기글을 넣는다", (t) => {
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  assert.equal(seedIfEmpty(db, NOW), true);
  const tips = db.list({ board: "꿀팁", now: NOW });
  assert.ok(tips.length, "꿀팁 보기글이 없음");

  // 두 번째로 열어도 같은 글이 또 쌓이지 않는다.
  assert.equal(seedIfEmpty(db, NOW), false);
  assert.equal(db.list({ board: "꿀팁", now: NOW }).length, tips.length);
});

test("보기글은 세 게시판과 세 유형을 모두 채운다", (t) => {
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  seedIfEmpty(db, NOW);
  for (const board of BOARDS)
    assert.ok(db.list({ board, now: NOW }).length, board + " 보기글이 없음");
  for (const topic of TOPICS)
    assert.ok(
      db.list({ board: "찾아요", topic, now: NOW }).length,
      topic + " 보기글이 없음",
    );
});

test("보기글은 공원에 실제로 있는 장소만 가리키고 아직 살아 있다", (t) => {
  const park = JSON.parse(readFileSync("public/data/park.json", "utf8"));
  const ids = new Set([
    ...park.buildings.map((b) => b.id),
    ...park.pois.map((p) => p.id),
  ]);
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  seedIfEmpty(db, NOW);
  for (const board of BOARDS)
    for (const post of db.list({ board, now: NOW })) {
      if (post.facilityId)
        assert.ok(ids.has(post.facilityId), "없는 장소: " + post.facilityId);
      if (post.expiresAt)
        assert.ok(
          Date.parse(post.expiresAt) > NOW.getTime(),
          post.title + " 보기글이 이미 만료됨",
        );
    }
});
