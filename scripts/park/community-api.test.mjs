import test from "node:test";
import assert from "node:assert/strict";
import { community } from "../../src/server/community/handle.ts";
import { hashAuthor, openCommunity } from "../../src/server/community/db.ts";
import { rateLimiter } from "../../src/lib/community/post.ts";
import { passwordAttempts } from "../../src/lib/community/password.ts";

const known = {
  facilityIds: ["venue_kspodome", "plaza_평화의광장"],
  events: [{ id: "event_1001", start: "2026-11-27", end: "2026-12-06" }],
};
const NOW = new Date("2026-11-27T12:00:00+09:00");
const URL_BASE = "http://localhost/api/park/community";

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

/** 요청 하나를 처리할 준비가 된 서버. 글쓴이 토큰은 헤더로 보낸다. */
function server() {
  const db = openCommunity(":memory:");
  const limit = rateLimiter();
  const passwordLimit = passwordAttempts();
  let clock = NOW;
  const call = (method, query = "", { body, author, at } = {}) => {
    if (at) clock = at;
    return community(
      new Request(URL_BASE + query, {
        method,
        headers: author ? { "x-park-author": author } : {},
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { db, known, limit, passwordLimit, now: () => clock },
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

test("원격 비동기 저장소에서도 게시판 목록을 돌려준다", async (t) => {
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  db.create({
    board: "꿀팁",
    title: "원격 저장소 글",
    body: "Turso에서 읽은 글입니다.",
    nickname: "원격러",
    facilityId: "venue_kspodome",
    expiresAt: null,
  }, "author", NOW);

  const res = await community(
    new Request(URL_BASE + "?board=꿀팁"),
    {
      db: asyncStore(db),
      known,
      limit: rateLimiter(),
      now: () => NOW,
    },
  );

  assert.equal(res.status, 200);
  assert.deepEqual(
    (await res.json()).items.map((post) => post.title),
    ["원격 저장소 글"],
  );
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

test("글은 브라우저 토큰 없이도 비밀번호로 작성한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("POST", "", { body: tip });
  assert.equal(res.status, 201);
  const text = await res.clone().text();
  assert.equal(text.includes("secret1"), false);
  assert.equal(text.includes("passwordHash"), false);
});

test("글은 게시글 비밀번호와 확인이 필수다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  for (const body of [
    { ...tip, password: undefined, passwordConfirm: undefined },
    { ...tip, password: "123", passwordConfirm: "123" },
    { ...tip, passwordConfirm: "different" },
  ]) {
    const res = await call("POST", "", { body, author: "token-mine" });
    assert.equal(res.status, 400);
    assert.match((await res.json()).message, /비밀번호/);
  }
  assert.equal((await call("POST", "", {
    body: { ...tip, password: "1234", passwordConfirm: "1234" },
    author: "four-character-password",
  })).status, 201);
});

test("검증에 걸린 글은 400과 함께 이유를 알려준다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const res = await call("POST", "", {
    body: { ...tip, body: "가".repeat(601) },
    author: "token-mine",
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /600자/);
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

test("글은 게시글 비밀번호로만 수정할 수 있다", async (t) => {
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

test("동행 날짜는 API를 직접 호출해도 공연 기간 밖으로 저장되지 않는다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const response = await call("POST", "", {
    body: {
      board: "동행",
      title: "기간 밖 동행",
      body: "API 직접 호출",
      nickname: "검증봇",
      eventId: "event_1001",
      happensOn: "2026-12-07",
      password: "secret1",
      passwordConfirm: "secret1",
    },
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /공연 기간/);
  assert.deepEqual((await (await call("GET", "?board=동행")).json()).items, []);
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

test("신고 요청은 받지 않고 글은 계속 공개한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  const { post } = await (
    await call("POST", "", { body: tip, author: "token-mine" })
  ).json();
  assert.equal((await call("PATCH", "?id=" + post.id)).status, 405);
  const list = await (await call("GET", "?board=꿀팁")).json();
  assert.equal(list.items[0].id, post.id);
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
  // 본문이 비어 거절당한다.
  const rejected = await call("POST", "", {
    body: { ...tip, body: "   " },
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

test("상세 조회는 만료·없는 글을 404로 답한다", async (t) => {
  const { db, call } = server();
  t.after(() => db.close());
  assert.equal((await call("GET", "?id=missing")).status, 404);
});

test("조회는 공연·시설 목록을 부르지 않고, 글쓰기와 수정에서만 부른다", async (t) => {
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  let calls = 0;
  const lazyKnown = async () => {
    calls += 1;
    return known;
  };
  const call = (method, query = "", body) =>
    community(
      new Request(URL_BASE + query, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { db, known: lazyKnown, limit: rateLimiter(), now: () => NOW },
    );

  assert.equal((await call("GET", "?board=꿀팁")).status, 200);
  assert.equal(calls, 0);
  const created = await call("POST", "", tip);
  assert.equal(created.status, 201);
  assert.equal(calls, 1);
  const { post } = await created.json();
  assert.equal((await call("GET", "?id=" + post.id)).status, 200);
  assert.equal(calls, 1);
  const edited = await call("PUT", "?id=" + post.id, { ...tip, title: "고친 꿀팁" });
  assert.equal(edited.status, 200);
  assert.equal(calls, 2);
});

test("로컬 DB도 목록에서 만료 글을 거르고, 실제 삭제는 글쓰기 때 한다", (t) => {
  const db = openCommunity(":memory:");
  t.after(() => db.close());
  const draft = { board: "꿀팁", title: "글", body: "본문", nickname: "n", facilityId: "venue_kspodome" };
  const lasting = db.create({ ...draft, expiresAt: null }, "seed", NOW);
  const expiring = db.create({ ...draft, expiresAt: "2026-11-27T13:00:00.000Z" }, "seed", NOW);
  const later = new Date("2026-11-28T00:00:00+09:00");
  assert.deepEqual(db.list({ board: "꿀팁", now: later }).map((p) => p.id), [lasting.id]);
  assert.ok(db.owner(expiring.id));
  db.create({ ...draft, expiresAt: null }, "seed", later);
  assert.equal(db.owner(expiring.id), null);
});
