import test from "node:test";
import assert from "node:assert/strict";
import { community } from "../../src/server/community/handle.ts";
import { hashAuthor, openCommunity } from "../../src/server/community/db.ts";
import { rateLimiter } from "../../src/lib/community/post.ts";
import { passwordAttempts } from "../../src/lib/community/password.ts";

const known = {
  facilityIds: ["venue_kspodome", "plaza_평화의광장"],
  eventIds: ["event_1001"],
};
const NOW = new Date("2026-11-27T12:00:00+09:00");
const URL_BASE = "http://localhost/api/park/community";

/** 요청 하나를 처리할 준비가 된 서버. 글쓴이 토큰은 헤더로 보낸다. */
function server() {
  const db = openCommunity(":memory:");
  const limit = rateLimiter();
  const passwordLimit = passwordAttempts();
  let clock = NOW;
  const call = (method, query = "", { body, author, actor, at } = {}) => {
    if (at) clock = at;
    return community(
      new Request(URL_BASE + query, {
        method,
        headers: author ? { "x-park-author": author } : {},
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { db, known, limit, passwordLimit, actor, now: () => clock },
    );
  };
  return { db, call };
}

const tip = {
  board: "꿀팁",
  title: "스탠딩 대기 꿀팁",
  body: "북문 쪽 그늘이 낫습니다.",
  nickname: "올공러",
  facilityId: "venue_kspodome",
  password: "secret1",
  passwordConfirm: "secret1",
};

test("게시판을 주면 글 목록을 돌려준다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("GET", "?board=꿀팁");
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.items, []);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
});

test("없는 게시판을 물으면 400으로 막는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  for (const query of ["", "?board=공지", "?board="]) {
    const res = await call("GET", query);
    assert.equal(res.status, 400, query + " 가 통과함");
    assert.match((await res.json()).message, /게시판/);
  }
});

test("글을 올리면 201로 받고 바로 목록에 보인다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("POST", "", { body: tip, author: "token-mine" });
  assert.equal(res.status, 201);
  const { post } = await res.json();
  assert.equal(post.title, "스탠딩 대기 꿀팁");
  assert.ok(post.id);
  // 글쓴이 열쇠는 응답에 섞여 나가지 않는다.
  assert.equal(JSON.stringify(post).includes("token-mine"), false);
  assert.equal(JSON.stringify(post).includes("authorKey"), false);

  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.deepEqual(
    list.items.map((p) => p.title),
    ["스탠딩 대기 꿀팁"],
  );
});

test("비로그인 글은 브라우저 토큰 없이도 비밀번호로 작성한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("POST", "", { body: tip });
  assert.equal(res.status, 201);
  const text = await res.clone().text();
  assert.equal(text.includes("secret1"), false);
  assert.equal(text.includes("passwordHash"), false);
});

test("비로그인 글은 게시글 비밀번호와 확인이 필수다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  for (const body of [
    { ...tip, password: undefined, passwordConfirm: undefined },
    { ...tip, passwordConfirm: "different" },
  ]) {
    const res = await call("POST", "", { body, author: "token-mine" });
    assert.equal(res.status, 400);
    assert.match((await res.json()).message, /비밀번호/);
  }
});

test("검증에 걸린 글은 400과 함께 이유를 알려준다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("POST", "", {
    body: { ...tip, body: "제 번호는 010-1234-5678 입니다" },
    author: "token-mine",
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /오픈채팅/);
  // 막힌 글은 저장소에 남지 않는다.
  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.deepEqual(list.items, []);
});

test("작성·수정 본문이 JSON이 아니면 500이 아니라 400으로 답한다", async (t) => {
  const { db } = server();
  t.after(() => db.close());
  for (const [method, query] of [
    ["POST", ""],
    ["PUT", "?id=아무거나"],
  ]) {
    const res = await community(
      new Request(URL_BASE + query, {
        method,
        headers: { "x-park-author": "token-mine" },
        body: "이건 JSON이 아닙니다",
      }),
      { db, known, limit: rateLimiter(), now: () => NOW },
    );
    assert.equal(res.status, 400, method);
  }
});

test("연달아 올리면 429로 막는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal(
    (await call("POST", "", { body: tip, author: "token-mine" })).status,
    201,
  );
  const blocked = await call("POST", "", {
    body: tip,
    author: "token-mine",
    at: new Date(NOW.getTime() + 1000),
  });
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).message, /초/);
  // 다른 사람은 막히지 않는다.
  assert.equal(
    (await call("POST", "", { body: tip, author: "token-other" })).status,
    201,
  );
});

test("자기 글만 지울 수 있다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip, author: "token-mine" })
  ).json();

  const stolen = await call("DELETE", "?id=" + post.id, {
    author: "token-other",
    body: { password: "wrong1" },
  });
  assert.equal(stolen.status, 403);

  const mine = await call("DELETE", "?id=" + post.id, {
    author: "token-mine",
    body: { password: tip.password },
  });
  assert.equal(mine.status, 204);
  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.deepEqual(list.items, []);
});

test("비로그인 글은 게시글 비밀번호로만 수정할 수 있다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip, author: "token-mine" })
  ).json();
  const changed = await call("PUT", "?id=" + post.id, {
    author: "token-mine",
    body: {
      ...tip,
      title: "공연 태그를 더한 꿀팁",
      eventId: "event_1001",
      eventTitle: "올림픽공원 겨울 콘서트",
    },
  });
  assert.equal(changed.status, 200);
  const updated = (await changed.json()).post;
  assert.equal(updated.id, post.id);
  assert.equal(updated.createdAt, post.createdAt);
  assert.equal(updated.title, "공연 태그를 더한 꿀팁");
  assert.equal(updated.facilityId, "venue_kspodome");
  assert.equal(updated.eventTitle, "올림픽공원 겨울 콘서트");
  assert.equal(JSON.stringify(updated).includes("authorKey"), false);

  const stolen = await call("PUT", "?id=" + post.id, {
    author: "token-other",
    body: { ...tip, title: "훔친 수정", password: "wrong1" },
  });
  assert.equal(stolen.status, 403);
  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.equal(list.items[0].title, "공연 태그를 더한 꿀팁");
});

test("게시글 비밀번호를 5번 틀리면 15분 동안 대입을 막는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (await call("POST", "", { body: tip, author: "attacker" })).json();
  for (let attempt = 0; attempt < 5; attempt++) {
    const denied = await call("DELETE", "?id=" + post.id, {
      author: "attacker",
      body: { password: "wrong1" },
    });
    assert.equal(denied.status, 403);
  }
  const blocked = await call("DELETE", "?id=" + post.id, {
    author: "attacker",
    body: { password: tip.password },
  });
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).message, /15분/);

  const recovered = await call("DELETE", "?id=" + post.id, {
    author: "attacker",
    body: { password: tip.password },
    at: new Date(NOW.getTime() + 15 * 60 * 1000),
  });
  assert.equal(recovered.status, 204);
});

test("잘못된 수정은 기존 글을 바꾸지 않는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip, author: "token-mine" })
  ).json();
  const invalid = await call("PUT", "?id=" + post.id, {
    author: "token-mine",
    body: { ...tip, title: "", password: tip.password },
  });
  assert.equal(invalid.status, 400);
  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.equal(list.items[0].title, tip.title);
});

test("수정할 글이나 소유권 증명이 없으면 거부한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal(
    (await call("PUT", "", { body: tip, author: "token-mine" })).status,
    400,
  );
  assert.equal(
    (
      await call("PUT", "?id=아무거나", {
        body: { ...tip, password: undefined, passwordConfirm: undefined },
      })
    ).status,
    404,
  );
});

test("지울 글을 가리키지 않으면 400으로 막는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal((await call("DELETE", "", { author: "token-mine" })).status, 400);
  assert.equal((await call("DELETE", "?id=아무거나")).status, 404);
});

test("신고가 쌓이면 목록에서 사라진다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip, author: "token-mine" })
  ).json();
  for (const expected of [1, 2, 3]) {
    const res = await call("PATCH", "?id=" + post.id);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).reports, expected);
  }
  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.deepEqual(list.items, []);
});

test("찾아요 글은 유형으로 좁혀 받는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const base = {
    board: "찾아요",
    body: "찾습니다",
    nickname: "올공러",
    contact: "https://open.kakao.com/o/abc",
    password: "secret1",
    passwordConfirm: "secret1",
  };
  await call("POST", "", {
    body: {
      ...base,
      topic: "일행",
      title: "일행 글",
      facilityId: "plaza_평화의광장",
      happensOn: "2026-11-27T19:30",
    },
    author: "token-a",
  });
  await call("POST", "", {
    body: {
      ...base,
      topic: "인연",
      title: "인연 글",
      eventTitle: "지난달 그 콘서트",
    },
    author: "token-b",
  });
  const all = await (await call("GET", "?board=찾아요")).json();
  assert.equal(all.items.length, 2);
  const only = await (await call("GET", "?board=찾아요&topic=인연")).json();
  assert.deepEqual(
    only.items.map((p) => p.title),
    ["인연 글"],
  );
});

test("모르는 유형으로 좁히려 하면 400으로 막는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("GET", "?board=찾아요&topic=구인");
  assert.equal(res.status, 400);
});

test("다루지 않는 요청 방식은 405로 답한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal((await call("OPTIONS", "?board=꿀팁")).status, 405);
});

test("막힌 글은 도배 할당량을 깎지 않는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  // 전화번호 때문에 거절당한다.
  const rejected = await call("POST", "", {
    body: { ...tip, body: "제 번호 010-1234-5678" },
    author: "token-mine",
  });
  assert.equal(rejected.status, 400);
  // 곧바로 고쳐 올리면 통과해야 한다. 오타 한 번에 30초를 기다릴 이유가 없다.
  const fixed = await call("POST", "", {
    body: tip,
    author: "token-mine",
    at: new Date(NOW.getTime() + 1500),
  });
  assert.equal(fixed.status, 201, await fixed.clone().text());
});

test("로그인 글은 비밀번호 없이 작성하고 같은 계정만 수정·삭제한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const owner = { userId: "user-1", nickname: "로그인올공러" };
  const other = { userId: "user-2", nickname: "다른사람" };
  const accountTip = {
    ...tip,
    password: undefined,
    passwordConfirm: undefined,
  };
  const created = await call("POST", "", { body: accountTip, actor: owner });
  assert.equal(created.status, 201);
  const { post } = await created.json();

  const detail = await call("GET", "?id=" + post.id, { actor: owner });
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).post.canManage, true);

  const stolen = await call("PUT", "?id=" + post.id, {
    body: { ...accountTip, title: "훔친 글" },
    actor: other,
  });
  assert.equal(stolen.status, 403);

  const changed = await call("PUT", "?id=" + post.id, {
    body: { ...accountTip, title: "계정으로 고친 글" },
    actor: owner,
  });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).post.title, "계정으로 고친 글");
  assert.equal(
    (await call("DELETE", "?id=" + post.id, { actor: owner })).status,
    204,
  );
});

test("기존 글은 기존 브라우저 토큰으로 계속 수정·삭제한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const legacy = db.create(
    {
      board: "꿀팁",
      title: tip.title,
      body: tip.body,
      nickname: tip.nickname,
      facilityId: tip.facilityId,
      expiresAt: null,
    },
    hashAuthor("legacy-token"),
    NOW,
  );
  const changed = await call("PUT", "?id=" + legacy.id, {
    author: "legacy-token",
    body: { ...tip, title: "기존 글 수정", password: undefined, passwordConfirm: undefined },
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (await call("DELETE", "?id=" + legacy.id, { author: "legacy-token" }))
      .status,
    204,
  );
});

test("요청 본문의 authorId로 글 소유권을 위조할 수 없다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const owner = { userId: "user-1", nickname: "주인" };
  const accountTip = { ...tip, password: undefined, passwordConfirm: undefined };
  const { post } = await (
    await call("POST", "", { body: accountTip, actor: owner })
  ).json();
  const forged = await call("DELETE", "?id=" + post.id, {
    body: { authorId: "user-1" },
    actor: { userId: "user-2", nickname: "공격자" },
  });
  assert.equal(forged.status, 403);
});

test("상세 조회는 만료·숨김·없는 글을 404로 답한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal((await call("GET", "?id=missing")).status, 404);
  const { post } = await (
    await call("POST", "", { body: tip, author: "token" })
  ).json();
  for (let i = 0; i < 3; i++) await call("PATCH", "?id=" + post.id);
  assert.equal((await call("GET", "?id=" + post.id)).status, 404);
});
