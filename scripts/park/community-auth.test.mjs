import test from "node:test";
import assert from "node:assert/strict";
import { openCommunityAuth } from "../../src/server/community/auth.ts";
import { localAuth } from "../../src/server/community/auth-handle.ts";
import { passwordAttempts } from "../../src/lib/community/password.ts";

const URL = "http://localhost/api/auth";
const NOW = new Date("2026-11-28T00:00:00.000Z");

function server() {
  const store = openCommunityAuth(":memory:");
  let now = NOW;
  const loginLimit = passwordAttempts();
  const call = (method, body, cookie) =>
    localAuth(new Request(URL, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }), { store, loginLimit, now: () => now });
  return { store, call, setNow(value) { now = value; } };
}

const credentials = { nickname: "올공러", password: "secret1" };

test("닉네임과 비밀번호로 가입하고 HttpOnly 세션을 만든다", async (t) => {
  const { store, call } = server();
  t.after(() => store.close());
  const response = await call("POST", { action: "register", ...credentials });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.user.nickname, "올공러");
  assert.equal(JSON.stringify(data).includes("secret1"), false);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /^park-session=/);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
});

test("가입한 비밀번호만 로그인되고 중복 닉네임은 막는다", async (t) => {
  const { store, call } = server();
  t.after(() => store.close());
  assert.equal((await call("POST", { action: "register", ...credentials })).status, 201);
  assert.equal((await call("POST", { action: "register", ...credentials })).status, 409);
  assert.equal((await call("POST", { action: "login", ...credentials, password: "wrong1" })).status, 401);
  assert.equal((await call("POST", { action: "login", ...credentials })).status, 200);
});

test("세션 쿠키로 사용자를 읽고 로그아웃하면 세션을 지운다", async (t) => {
  const { store, call } = server();
  t.after(() => store.close());
  const joined = await call("POST", { action: "register", ...credentials });
  const cookie = joined.headers.get("set-cookie").split(";")[0];
  const session = await call("GET", undefined, cookie);
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.nickname, "올공러");
  const logout = await call("DELETE", undefined, cookie);
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await call("GET", undefined, cookie)).status, 401);
});

test("닉네임·비밀번호 경계와 만료된 세션을 거부한다", async (t) => {
  const { store, call, setNow } = server();
  t.after(() => store.close());
  for (const body of [
    { action: "register", nickname: " ", password: "secret1" },
    { action: "register", nickname: "올공러", password: "short" },
    { action: "register", nickname: "가".repeat(13), password: "secret1" },
  ]) assert.equal((await call("POST", body)).status, 400);

  const joined = await call("POST", { action: "register", ...credentials });
  const cookie = joined.headers.get("set-cookie").split(";")[0];
  setNow(new Date(NOW.getTime() + 8 * 86400000));
  assert.equal((await call("GET", undefined, cookie)).status, 401);
});

test("로그인 비밀번호를 5번 틀리면 15분 동안 대입을 막는다", async (t) => {
  const { store, call, setNow } = server();
  t.after(() => store.close());
  await call("POST", { action: "register", ...credentials });
  for (let attempt = 0; attempt < 5; attempt++)
    assert.equal((await call("POST", { action: "login", ...credentials, password: "wrong1" })).status, 401);
  const blocked = await call("POST", { action: "login", ...credentials });
  assert.equal(blocked.status, 429);
  setNow(new Date(NOW.getTime() + 15 * 60 * 1000));
  assert.equal((await call("POST", { action: "login", ...credentials })).status, 200);
});
