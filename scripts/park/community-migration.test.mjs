import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openCommunity } from "../../src/server/community/db.ts";

const LEGACY_SCHEMA = `
CREATE TABLE post (
  id TEXT PRIMARY KEY, board TEXT NOT NULL, topic TEXT, title TEXT NOT NULL,
  body TEXT NOT NULL, nickname TEXT NOT NULL, contact TEXT, eventId TEXT,
  eventTitle TEXT, facilityId TEXT, happensOn TEXT, authorKey TEXT NOT NULL,
  reports INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL, expiresAt TEXT
);
INSERT INTO post VALUES (
  'legacy-1', '꿀팁', NULL, '기존 글', '내용', '예전 사용자', NULL, NULL,
  NULL, 'venue_kspodome', NULL, 'legacy-hash', 0,
  '2026-11-27T00:00:00.000Z', NULL
);`;

test("현재 운영 스키마를 마이그레이션해도 기존 글과 authorKey가 보존된다", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "community-migration-"));
  const file = join(dir, "community.db");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const legacy = new DatabaseSync(file);
  legacy.exec(LEGACY_SCHEMA);
  legacy.close();

  openCommunity(file).close();
  const migrated = new DatabaseSync(file);
  t.after(() => migrated.close());
  const columns = migrated.prepare("PRAGMA table_info(post)").all().map((c) => c.name);
  assert.equal(columns.includes("authorId"), false);
  assert.ok(columns.includes("passwordHash"));
  assert.ok(columns.includes("updatedAt"));
  assert.ok(columns.includes("placeName"));
  assert.deepEqual(
    { ...migrated.prepare("SELECT id, title, authorKey FROM post").get() },
    { id: "legacy-1", title: "기존 글", authorKey: "legacy-hash" },
  );
  assert.equal(
    migrated.prepare("SELECT COUNT(*) AS count FROM community_migration").get().count,
    5,
  );
  const commentColumns = migrated.prepare("PRAGMA table_info(comment)").all().map((c) => c.name);
  assert.ok(commentColumns.includes("passwordHash"));
});

test("커뮤니티 마이그레이션은 반복 실행해도 한 번만 적용된다", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "community-migration-"));
  const file = join(dir, "community.db");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  openCommunity(file).close();
  openCommunity(file).close();
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM community_migration").get().count,
    5,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='comment'").get().count,
    1,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('community_user', 'community_session')").get().count,
    0,
  );
});
