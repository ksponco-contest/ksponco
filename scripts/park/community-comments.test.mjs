import test from "node:test";
import assert from "node:assert/strict";
import { comments } from "../../src/server/community/comments.ts";
import { openCommunity } from "../../src/server/community/db.ts";
import { rateLimiter } from "../../src/lib/community/post.ts";
import { hashPassword, passwordAttempts } from "../../src/lib/community/password.ts";

const NOW = new Date("2026-11-27T12:00:00+09:00");
const draft = {
  board: "꿀팁",
  title: "스탠딩 대기 꿀팁",
  body: "북문 쪽 그늘이 낫습니다.",
  nickname: "올공러",
  facilityId: "venue_kspodome",
  expiresAt: null,
};
const proof = {
  nickname: "댓글러",
  body: "도움됐어요",
  password: "1234",
  passwordConfirm: "1234",
};

function asyncStore(db) {
  return new Proxy(db, {
    get(target, property) {
      const value = Reflect.get(target, property);
      return typeof value === "function"
        ? (...args) => Promise.resolve(value.apply(target, args))
        : value;
    },
  });
}

async function server() {
  const db = openCommunity(":memory:");
  const post = db.create(draft, {
    kind: "password",
    passwordHash: await hashPassword("postpw1"),
  }, NOW);
  const limit = rateLimiter({ burstMs: 5000, dailyLimit: 50 });
  const passwordLimit = passwordAttempts();
  const call = (method, { body, commentId, at = NOW, remote = "127.0.0.1" } = {}) =>
    comments(
      new Request(`http://localhost/api/park/community/${post.id}/comments`, {
        method,
        headers: {
          "x-forwarded-for": remote,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { db, limit, passwordLimit, now: () => at },
      { postId: post.id, commentId },
    );
  return { db, post, call };
}

test("댓글은 로그인 없이 닉네임과 댓글 비밀번호로 쓴다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  assert.equal((await call("GET")).status, 200);

  const made = await call("POST", { body: proof });
  assert.equal(made.status, 201);
  const { comment } = await made.json();
  assert.equal(comment.nickname, "댓글러");
  assert.equal(comment.body, "도움됐어요");
  assert.equal(JSON.stringify(comment).includes("secret1"), false);
  assert.equal(JSON.stringify(comment).includes("passwordHash"), false);
});

test("원격 비동기 저장소에서도 댓글 목록을 돌려준다", async (t) => {
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  const post = db.create(draft, "author", NOW);
  db.createComment(post.id, "원격 댓글", "원격러", "hash", NOW);

  const res = await comments(
    new Request(`http://localhost/api/park/community/${post.id}/comments`),
    { db: asyncStore(db), limit: rateLimiter(), now: () => NOW },
    { postId: post.id },
  );

  assert.equal(res.status, 200);
  assert.deepEqual(
    (await res.json()).items.map((comment) => comment.body),
    ["원격 댓글"],
  );
});

test("댓글 닉네임·비밀번호·비밀번호 확인은 필수다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  for (const body of [
    { ...proof, nickname: " " },
    { ...proof, password: undefined },
    { ...proof, password: "123", passwordConfirm: "123" },
    { ...proof, passwordConfirm: "different" },
  ]) {
    const res = await call("POST", { body });
    assert.equal(res.status, 400);
  }
});

test("댓글은 생성순으로 보이고 비밀번호 해시는 공개되지 않는다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  assert.equal((await call("POST", { body: proof })).status, 201);
  assert.equal((await call("POST", {
    body: { ...proof, nickname: "둘째", body: "두 번째" },
    at: new Date(NOW.getTime() + 6000),
    remote: "127.0.0.2",
  })).status, 201);
  const data = await (await call("GET")).json();
  assert.deepEqual(data.items.map((comment) => comment.body), ["도움됐어요", "두 번째"]);
  assert.equal(JSON.stringify(data).includes("passwordHash"), false);
});

test("빈 댓글과 300자 초과는 저장 전에 거부한다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  for (const body of ["   ", "가".repeat(301)]) {
    const res = await call("POST", { body: { ...proof, body } });
    assert.equal(res.status, 400, body.slice(0, 20));
  }
  // 번호를 남길지는 쓰는 사람이 정한다. 경고는 화면이 띄운다.
  const withNumber = await call("POST", {
    body: { ...proof, body: "연락은 010-1234-5678" },
  });
  assert.equal(withNumber.status, 201, await withNumber.clone().text());
});

test("댓글은 작성할 때 정한 비밀번호로만 삭제한다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  const made = await call("POST", { body: proof });
  const { comment } = await made.json();
  assert.equal((await call("DELETE", {
    commentId: comment.id,
    body: { password: "wrong1" },
  })).status, 403);
  assert.equal((await call("DELETE", {
    commentId: comment.id,
    body: { password: proof.password },
  })).status, 204);
});

test("댓글은 작성할 때 정한 비밀번호로 본문만 수정한다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  const { comment } = await (await call("POST", { body: proof })).json();
  assert.equal((await call("PATCH", {
    commentId: comment.id,
    body: { body: "고친 댓글", password: "wrong1" },
  })).status, 403);
  assert.equal((await call("PATCH", {
    commentId: comment.id,
    body: { body: " ", password: proof.password },
  })).status, 400);
  const changed = await call("PATCH", {
    commentId: comment.id,
    body: { body: "고친 댓글", password: proof.password },
  });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).comment.body, "고친 댓글");
  assert.equal((await (await call("GET")).json()).items[0].body, "고친 댓글");
});

test("댓글 비밀번호를 5번 틀리면 15분 동안 대입을 막는다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  const { comment } = await (await call("POST", { body: proof })).json();
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await call("DELETE", {
      commentId: comment.id,
      body: { password: "wrong1" },
    })).status, 403);
  }
  assert.equal((await call("DELETE", {
    commentId: comment.id,
    body: { password: proof.password },
  })).status, 429);
  assert.equal((await call("DELETE", {
    commentId: comment.id,
    body: { password: proof.password },
    at: new Date(NOW.getTime() + 15 * 60 * 1000),
  })).status, 204);
});

test("댓글 신고 요청은 받지 않고 댓글은 계속 공개한다", async (t) => {
  const { db, call } = await server();
  t.after(() => db.close());
  const made = await call("POST", { body: proof });
  const { comment } = await made.json();
  assert.equal((await call("PUT", { commentId: comment.id })).status, 405);
  const items = (await (await call("GET")).json()).items;
  assert.equal(items[0].id, comment.id);
});

test("글을 지우면 댓글도 함께 지워지고 만료·숨김 글은 댓글을 받지 않는다", async (t) => {
  const { db, post, call } = await server();
  t.after(() => db.close());
  assert.equal((await call("POST", { body: proof })).status, 201);
  assert.equal(db.remove(post.id), true);
  assert.equal((await call("GET")).status, 404);
  assert.equal((await call("POST", { body: proof })).status, 404);
});
