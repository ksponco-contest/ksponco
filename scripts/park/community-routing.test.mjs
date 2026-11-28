import test from "node:test";
import assert from "node:assert/strict";
import { postPath } from "../../src/features/community/client.ts";

test("게시글 카드는 공유 가능한 상세 페이지 URL로 이동한다", () => {
  assert.equal(postPath("abc 123/한글"), "/community/abc%20123%2F%ED%95%9C%EA%B8%80");
});
