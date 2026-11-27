import test from "node:test";
import assert from "node:assert/strict";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  hashPassword,
  validatePassword,
  verifyPassword,
} from "../../src/lib/community/password.ts";

test("게시글 비밀번호는 6~64자만 받는다", () => {
  assert.equal(PASSWORD_MIN, 6);
  assert.equal(PASSWORD_MAX, 64);
  assert.equal(validatePassword("가".repeat(5)).ok, false);
  assert.equal(validatePassword("가".repeat(6)).ok, true);
  assert.equal(validatePassword("가".repeat(64)).ok, true);
  assert.equal(validatePassword("가".repeat(65)).ok, false);
});

test("같은 게시글 비밀번호도 salt가 달라 평문과 서로 다른 해시가 된다", async () => {
  const first = await hashPassword("안전한비밀번호");
  const second = await hashPassword("안전한비밀번호");
  assert.notEqual(first, second);
  assert.equal(first.includes("안전한비밀번호"), false);
  assert.match(first, /^scrypt\$/);
});

test("게시글 비밀번호는 맞는 값만 검증하고 깨진 해시는 안전하게 거부한다", async () => {
  const hash = await hashPassword("안전한비밀번호");
  assert.equal(await verifyPassword("안전한비밀번호", hash), true);
  assert.equal(await verifyPassword("틀린비밀번호", hash), false);
  assert.equal(await verifyPassword("안전한비밀번호", "not-a-hash"), false);
});
