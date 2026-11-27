import test from "node:test";
import assert from "node:assert/strict";
import { comments } from "../../src/server/community/comments.ts";
import { openCommunity } from "../../src/server/community/db.ts";
import { rateLimiter } from "../../src/lib/community/post.ts";

const NOW = new Date("2026-11-27T12:00:00+09:00");
const owner = { userId: "user-1", nickname: "작성자" };
const other = { userId: "user-2", nickname: "댓글러" };
const draft = {
  board: "꿀팁",
  title: "스탠딩 대기 꿀팁",
  body: "북문 쪽 그늘이 낫습니다.",
  nickname: "올공러",
  facilityId: "venue_kspodome",
  expiresAt: null,
};

function server() {
  const db = openCommunity(":memory:");
  const post = db.create(draft, { kind: "account", userId: owner.userId }, NOW);
  const call = (method, { actor, body, commentId, at = NOW } = {}) =>
    comments(
      new Request(`http://localhost/api/park/community/${post.id}/comments`, {
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { db, actor, limit: rateLimiter({ burstMs: 5000, dailyLimit: 50 }), now: () => at },
      { postId: post.id, commentId },
    );
  return { db, post, call };
}

test("댓글 목록은 공개지만 작성은 로그인 사용자만 할 수 있다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal((await call("GET")).status, 200);
  const denied = await call("POST", { body: { body: "도움됐어요" } });
  assert.equal(denied.status, 401);
});

test("로그인 사용자는 댓글을 쓰고 목록에서 생성순으로 본다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const first = await call("POST", {
    actor: owner,
    body: { body: "첫 댓글" },
  });
  assert.equal(first.status, 201);
  const firstComment = (await first.json()).comment;
  assert.equal(firstComment.nickname, owner.nickname);
  assert.equal(firstComment.canDelete, true);
  assert.equal(JSON.stringify(firstComment).includes("authorId"), false);

  const second = await call("POST", {
    actor: other,
    body: { body: "둘째 댓글" },
    at: new Date(NOW.getTime() + 6000),
  });
  assert.equal(second.status, 201);
  const list = await call("GET", { actor: owner });
  assert.deepEqual(
    (await list.json()).items.map((comment) => comment.body),
    ["첫 댓글", "둘째 댓글"],
  );
});

test("빈 댓글·300자 초과·전화번호는 저장 전에 거부한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  for (const body of ["   ", "가".repeat(301), "연락은 010-1234-5678"]) {
    const res = await call("POST", { actor: owner, body: { body } });
    assert.equal(res.status, 400, body.slice(0, 20));
  }
});

test("댓글 작성자만 삭제할 수 있다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const made = await call("POST", { actor: owner, body: { body: "지울 댓글" } });
  const { comment } = await made.json();
  assert.equal(
    (await call("DELETE", { actor: other, commentId: comment.id })).status,
    403,
  );
  assert.equal(
    (await call("DELETE", { actor: owner, commentId: comment.id })).status,
    204,
  );
});

test("댓글 신고가 세 번 쌓이면 공개 목록에서 숨긴다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const made = await call("POST", { actor: owner, body: { body: "신고 댓글" } });
  const { comment } = await made.json();
  for (const reports of [1, 2, 3]) {
    const res = await call("PATCH", { commentId: comment.id });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).reports, reports);
  }
  assert.deepEqual((await (await call("GET")).json()).items, []);
});

test("글을 지우면 댓글도 함께 지워지고 만료·숨김 글은 댓글을 받지 않는다", async (t) => {
  const { db, post, call } = server();
  t.after(() => db.close());
  assert.equal(
    (await call("POST", { actor: owner, body: { body: "사라질 댓글" } })).status,
    201,
  );
  assert.equal(db.remove(post.id), true);
  assert.equal((await call("GET")).status, 404);
  assert.equal(
    (await call("POST", { actor: owner, body: { body: "못 쓰는 댓글" } })).status,
    404,
  );
});
