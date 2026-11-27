import test from "node:test";
import assert from "node:assert/strict";
import {
  authConfigured,
  sessionActor,
} from "../../src/lib/auth.ts";

test("카카오와 세션 환경변수가 모두 있을 때만 로그인을 켠다", () => {
  assert.equal(authConfigured({}), false);
  assert.equal(
    authConfigured({
      BETTER_AUTH_SECRET: "a".repeat(32),
      KAKAO_CLIENT_ID: "client",
      KAKAO_CLIENT_SECRET: "secret",
    }),
    true,
  );
  assert.equal(
    authConfigured({
      BETTER_AUTH_SECRET: "short",
      KAKAO_CLIENT_ID: "client",
      KAKAO_CLIENT_SECRET: "secret",
    }),
    false,
  );
});

test("권한 actor는 서버 세션의 사용자 id와 닉네임으로만 만든다", () => {
  assert.equal(sessionActor(null), null);
  assert.deepEqual(
    sessionActor({ user: { id: "user-1", name: " 카카오 올공러 " } }),
    { userId: "user-1", nickname: "카카오 올공러" },
  );
  assert.deepEqual(
    sessionActor({ user: { id: "user-2", name: "" } }),
    { userId: "user-2", nickname: "올공러" },
  );
});
