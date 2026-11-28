import test from "node:test";
import assert from "node:assert/strict";
import { community } from "../../src/server/community/handle.ts";
import { comments } from "../../src/server/community/comments.ts";
import { openCommunity } from "../../src/server/community/db.ts";
import { rateLimiter } from "../../src/lib/community/post.ts";
import {
  passwordAttempts,
  TARGET_ATTEMPT_MAX,
} from "../../src/lib/community/password.ts";
import { requesterKey } from "../../src/server/community/requester.ts";

const known = { facilityIds: ["venue_kspodome"], events: [] };
const NOW = new Date("2026-11-28T12:00:00+09:00");
const URL_BASE = "http://localhost/api/park/community";

const tip = (over = {}) => ({
  board: "꿀팁",
  title: "스탠딩 대기 꿀팁",
  body: "북문 쪽 그늘이 낫습니다.",
  nickname: "올공러",
  facilityId: "venue_kspodome",
  password: "secret1",
  passwordConfirm: "secret1",
  ...over,
});

/** 한 서버를 띄우고 헤더를 자유롭게 바꿔가며 때릴 수 있는 호출기. */
function server() {
  const db = openCommunity(":memory:");
  const deps = {
    db,
    known,
    limit: rateLimiter(),
    globalLimit: rateLimiter({ burstMs: 0, dailyLimit: 50 }),
    passwordLimit: passwordAttempts(),
  };
  let clock = NOW;
  const call = (method, query = "", { body, headers = {}, at } = {}) => {
    if (at) clock = at;
    return community(
      new Request(URL_BASE + query, {
        method,
        headers: {
          ...(body ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { ...deps, now: () => clock },
    );
  };
  return { db, call };
}

// ── 신원을 서버가 정한다 ──────────────────────────────────────────────
test("프록시 뒤에 있다고 밝히지 않으면 x-forwarded-for를 신원으로 쓰지 않는다", () => {
  delete process.env.PARK_TRUSTED_PROXY;
  const spoofed = new Request(URL_BASE, {
    headers: { "x-forwarded-for": "1.1.1.1", "x-park-author": "token" },
  });
  const key = requesterKey(spoofed, "token");
  assert.equal(key.includes("1.1.1.1"), false, "스푸핑한 IP가 신원이 됨");
  assert.match(key, /token/);
});

test("프록시 뒤라고 밝히면 맨 앞 전달 IP를 신원으로 쓴다", () => {
  process.env.PARK_TRUSTED_PROXY = "1";
  try {
    const forwarded = new Request(URL_BASE, {
      headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
    });
    assert.match(requesterKey(forwarded, "token"), /203\.0\.113\.9/);
    // 프록시 뒤여도 헤더가 없으면 토큰으로 떨어진다.
    assert.match(requesterKey(new Request(URL_BASE), "token"), /token/);
  } finally {
    delete process.env.PARK_TRUSTED_PROXY;
  }
});

test("아무 표시가 없는 요청도 신원 문자열을 받는다", () => {
  delete process.env.PARK_TRUSTED_PROXY;
  assert.equal(typeof requesterKey(new Request(URL_BASE), null), "string");
});

// ── 글 비밀번호 대입 ──────────────────────────────────────────────────
test("헤더를 바꿔가며 두드려도 같은 글의 비밀번호 대입은 멈춘다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip(), headers: { "x-park-author": "owner" } })
  ).json();

  const statuses = [];
  for (let attempt = 0; attempt < TARGET_ATTEMPT_MAX + 3; attempt++)
    statuses.push(
      (
        await call("DELETE", "?id=" + post.id, {
          body: { password: "wrong1" },
          headers: {
            "x-forwarded-for": `9.9.9.${attempt}`,
            "x-park-author": "attacker-" + attempt,
          },
        })
      ).status,
    );
  assert.ok(
    statuses.includes(429),
    "신원을 매번 바꾸면 끝까지 막히지 않음: " + statuses.join(" "),
  );
  // 글은 그대로 살아 있다.
  assert.equal((await call("GET", "?id=" + post.id)).status, 200);
});

test("글 단위 잠금이 걸려도 시간이 지나면 주인이 다시 들어올 수 있다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip(), headers: { "x-park-author": "owner" } })
  ).json();
  for (let attempt = 0; attempt < TARGET_ATTEMPT_MAX + 3; attempt++)
    await call("DELETE", "?id=" + post.id, {
      body: { password: "wrong1" },
      headers: { "x-park-author": "attacker-" + attempt },
    });
  const later = new Date(NOW.getTime() + 16 * 60 * 1000);
  const owner = await call("DELETE", "?id=" + post.id, {
    body: { password: "secret1" },
    headers: { "x-park-author": "owner" },
    at: later,
  });
  assert.equal(owner.status, 204, await owner.clone().text());
});

// ── 글 쏟아붓기 ───────────────────────────────────────────────────────
test("토큰을 바꿔가며 쏟아부어도 서버 전체 상한에 걸린다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const statuses = [];
  for (let i = 0; i < 60; i++)
    statuses.push(
      (
        await call("POST", "", {
          body: tip({ title: "도배 " + i }),
          headers: { "x-park-author": "throwaway-" + i },
          at: new Date(NOW.getTime() + i * 1000),
        })
      ).status,
    );
  assert.ok(
    statuses.includes(429),
    "신원을 매번 바꾸면 무제한으로 써짐: 막힌 건 " +
      statuses.filter((s) => s === 429).length +
      "건",
  );
});

// ── 기록이 무한히 쌓이지 않는다 ───────────────────────────────────────
test("도배 기록은 키 상한을 넘겨 쌓이지 않는다", () => {
  const limit = rateLimiter({ maxKeys: 500 });
  for (let i = 0; i < 5000; i++) limit.check("key-" + i, NOW.getTime() + i);
  assert.ok(limit.size() <= 500, "기록 키가 " + limit.size() + "개까지 쌓임");
});

test("비밀번호 실패 기록도 키 상한을 넘겨 쌓이지 않는다", () => {
  const attempts = passwordAttempts({ maxKeys: 500 });
  for (let i = 0; i < 5000; i++) attempts.fail("key-" + i, NOW.getTime() + i);
  assert.ok(attempts.size() <= 500, "실패 키가 " + attempts.size() + "개까지 쌓임");
});

test("창이 지난 기록은 알아서 사라진다", () => {
  const limit = rateLimiter();
  limit.check("오래된 사람", NOW.getTime());
  assert.equal(limit.size(), 1);
  limit.check("새 사람", NOW.getTime() + 2 * 86400000);
  assert.equal(limit.size(), 1, "하루 지난 기록이 남아 있음");
});

// ── 댓글 비밀번호 대입 ────────────────────────────────────────────────
test("헤더를 바꿔가며 두드려도 같은 댓글의 비밀번호 대입은 멈춘다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip(), headers: { "x-park-author": "owner" } })
  ).json();

  const commentLimit = rateLimiter({ burstMs: 0, dailyLimit: 100 });
  const commentPasswordLimit = passwordAttempts();
  let clock = NOW;
  const toComments = (method, path, { body, headers = {} } = {}) =>
    comments(
      new Request(`http://localhost/api/park/community/${post.id}/comments${path}`, {
        method,
        headers: { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { db, limit: commentLimit, passwordLimit: commentPasswordLimit, now: () => clock },
      { postId: post.id, commentId: path.slice(1) || undefined },
    );

  const made = await toComments("POST", "", {
    body: {
      nickname: "댓글쓴이",
      body: "같이 가요",
      password: "comment1",
      passwordConfirm: "comment1",
    },
  });
  assert.equal(made.status, 201, await made.clone().text());
  const { comment } = await made.json();

  const statuses = [];
  for (let attempt = 0; attempt < TARGET_ATTEMPT_MAX + 3; attempt++)
    statuses.push(
      (
        await toComments("DELETE", "/" + comment.id, {
          body: { password: "wrong1" },
          headers: {
            "x-forwarded-for": `9.9.9.${attempt}`,
            "x-park-author": "attacker-" + attempt,
          },
        })
      ).status,
    );
  assert.ok(
    statuses.includes(429),
    "신원을 매번 바꾸면 끝까지 막히지 않음: " + statuses.join(" "),
  );
});
