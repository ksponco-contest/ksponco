import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  communityFromTurso,
  resolveTursoConfig,
} from "../../src/server/community/turso.ts";
import { TURSO_SCHEMA } from "../../src/server/community/turso-schema.ts";
import { seedRemoteIfEmpty } from "../../src/server/community/seed.ts";

const NOW = new Date("2026-11-27T12:00:00+09:00");
const draft = {
  board: "꿀팁",
  title: "원격 DB 테스트",
  body: "Turso에 저장되는 글입니다.",
  nickname: "테스터",
  facilityId: "venue_kspodome",
  expiresAt: null,
};

function asyncConnection(db) {
  return {
    get: async (sql, ...args) => db.prepare(sql).get(...args),
    all: async (sql, ...args) => db.prepare(sql).all(...args),
    run: async (sql, ...args) => db.prepare(sql).run(...args),
    close() {
      db.close();
    },
  };
}

test("Turso 설정은 URL과 토큰을 함께 요구하고 Vercel에서 로컬 DB로 대체하지 않는다", () => {
  assert.equal(resolveTursoConfig({}), null);
  assert.deepEqual(
    resolveTursoConfig({
      TURSO_DATABASE_URL: "libsql://community.example.turso.io",
      TURSO_AUTH_TOKEN: "secret",
    }),
    {
      url: "libsql://community.example.turso.io",
      authToken: "secret",
    },
  );
  assert.throws(
    () => resolveTursoConfig({ TURSO_DATABASE_URL: "libsql://community.example.turso.io" }),
    /TURSO_DATABASE_URL.*TURSO_AUTH_TOKEN/,
  );
  assert.throws(() => resolveTursoConfig({ VERCEL: "1" }), /Turso.*설정/);
});

test("Turso 스키마는 빈 DB에 반복 적용해도 같은 구조를 유지한다", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys = ON");

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const sql of TURSO_SCHEMA) db.exec(sql);
  }

  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM community_migration").get().count,
    1,
  );
  assert.deepEqual(
    db.prepare("PRAGMA table_info(post)").all().map((column) => column.name),
    [
      "id", "board", "topic", "title", "body", "nickname", "contact",
      "eventId", "eventTitle", "facilityId", "placeName", "happensOn",
      "authorKey", "passwordHash", "reports", "createdAt", "expiresAt", "updatedAt",
    ],
  );
  assert.equal(
    db.prepare("PRAGMA foreign_key_list(comment)").get().on_delete,
    "CASCADE",
  );
});

test("Turso 저장소가 게시글과 댓글 CRUD를 비동기로 처리한다", async (t) => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const sql of TURSO_SCHEMA) sqlite.exec(sql);
  const db = communityFromTurso(asyncConnection(sqlite));
  t.after(() => db.close());

  const post = await db.create(
    draft,
    { kind: "password", passwordHash: "post-hash" },
    NOW,
  );
  assert.equal((await db.owner(post.id)).passwordHash, "post-hash");
  assert.equal((await db.get(post.id, {}, NOW)).title, draft.title);
  assert.deepEqual((await db.list({ board: "꿀팁", now: NOW })).map((item) => item.id), [post.id]);
  assert.equal(await db.report("없는-글"), 0);
  assert.equal(await db.report(post.id), 1);

  const changed = await db.update(post.id, { ...draft, title: "수정된 글" });
  assert.equal(changed.title, "수정된 글");

  const comment = await db.createComment(
    post.id,
    "첫 댓글",
    "댓글러",
    "comment-hash",
    NOW,
  );
  assert.equal(await db.commentPassword(post.id, comment.id), "comment-hash");
  assert.equal((await db.updateComment(post.id, comment.id, "수정 댓글")).body, "수정 댓글");
  assert.equal((await db.listComments(post.id, NOW))[0].body, "수정 댓글");
  assert.equal(await db.reportComment(post.id, "없는-댓글"), 0);
  assert.equal(await db.reportComment(post.id, comment.id), 1);

  const disposable = await db.createComment(post.id, "삭제할 댓글", "댓글러", "hash", NOW);
  assert.equal(await db.removeComment(post.id, disposable.id), true);

  assert.equal(await db.remove(post.id), true);
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS count FROM comment").get().count,
    0,
  );
});

test("원격 DB 예시 글은 빈 저장소에 한 번만 만든다", async (t) => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const sql of TURSO_SCHEMA) sqlite.exec(sql);
  const db = communityFromTurso(asyncConnection(sqlite));
  t.after(() => db.close());

  assert.equal(await seedRemoteIfEmpty(db, NOW), true);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM post").get().count, 6);
  assert.equal(await seedRemoteIfEmpty(db, NOW), false);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM post").get().count, 6);
});

test("목록 조회는 만료 글을 조건으로 거르고 쿼리 한 번으로 끝난다", async (t) => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const sql of TURSO_SCHEMA) sqlite.exec(sql);
  const connection = asyncConnection(sqlite);
  const queries = [];
  const counted = {
    ...connection,
    get: (sql, ...args) => (queries.push(sql), connection.get(sql, ...args)),
    all: (sql, ...args) => (queries.push(sql), connection.all(sql, ...args)),
    run: (sql, ...args) => (queries.push(sql), connection.run(sql, ...args)),
  };
  const db = communityFromTurso(counted);
  t.after(() => db.close());

  const owner = { kind: "password", passwordHash: "h" };
  const lasting = await db.create(draft, owner, NOW);
  const expiring = await db.create(
    { ...draft, title: "곧 사라질 글", expiresAt: "2026-11-27T13:00:00.000Z" },
    owner,
    NOW,
  );
  const later = new Date("2026-11-28T00:00:00+09:00");

  queries.length = 0;
  const items = await db.list({ board: "꿀팁", now: later });
  assert.deepEqual(items.map((item) => item.id), [lasting.id]);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /^\s*SELECT/);
  // 조회는 지우지 않는다. 만료 글은 다음 글쓰기 때 정리된다.
  assert.ok(sqlite.prepare("SELECT 1 FROM post WHERE id = ?").get(expiring.id));
  await db.create(draft, owner, later);
  assert.equal(sqlite.prepare("SELECT 1 FROM post WHERE id = ?").get(expiring.id), undefined);
});
