import type { DatabaseSync } from "node:sqlite";

const BASE_SCHEMA = `
CREATE TABLE IF NOT EXISTS post (
  id         TEXT PRIMARY KEY,
  board      TEXT NOT NULL,
  topic      TEXT,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  nickname   TEXT NOT NULL,
  contact    TEXT,
  eventId    TEXT,
  eventTitle TEXT,
  facilityId TEXT,
  happensOn  TEXT,
  authorKey  TEXT NOT NULL,
  reports    INTEGER NOT NULL DEFAULT 0,
  createdAt  TEXT NOT NULL,
  expiresAt  TEXT
);
CREATE INDEX IF NOT EXISTS post_board ON post(board, createdAt DESC);
`;

function hasColumn(db: DatabaseSync, table: string, column: string) {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(
    (item) => item.name === column,
  );
}

/** 기존 SQLite 파일을 버리지 않고 순서대로 필요한 구조만 더한다. */
export function migrateCommunity(db: DatabaseSync) {
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_migration (
      name TEXT PRIMARY KEY,
      appliedAt TEXT NOT NULL
    );
  `);
  const applied = db.prepare(
    "SELECT 1 FROM community_migration WHERE name = ?",
  );
  const record = db.prepare(
    "INSERT INTO community_migration (name, appliedAt) VALUES (?, ?)",
  );

  if (!applied.get("001_current_post")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(BASE_SCHEMA);
      record.run("001_current_post", new Date().toISOString());
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (!applied.get("002_post_owner_and_comment")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!hasColumn(db, "post", "authorId"))
        db.exec("ALTER TABLE post ADD COLUMN authorId TEXT");
      if (!hasColumn(db, "post", "passwordHash"))
        db.exec("ALTER TABLE post ADD COLUMN passwordHash TEXT");
      if (!hasColumn(db, "post", "updatedAt"))
        db.exec("ALTER TABLE post ADD COLUMN updatedAt TEXT");
      db.exec(`
        CREATE TABLE IF NOT EXISTS comment (
          id        TEXT PRIMARY KEY,
          postId    TEXT NOT NULL REFERENCES post(id) ON DELETE CASCADE,
          authorId  TEXT NOT NULL,
          nickname  TEXT NOT NULL,
          body      TEXT NOT NULL,
          reports   INTEGER NOT NULL DEFAULT 0,
          createdAt TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS comment_post ON comment(postId, createdAt ASC);
      `);
      record.run("002_post_owner_and_comment", new Date().toISOString());
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (!applied.get("003_local_auth")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS community_user (
          id           TEXT PRIMARY KEY,
          nickname     TEXT NOT NULL UNIQUE COLLATE NOCASE,
          passwordHash TEXT NOT NULL,
          createdAt    TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS community_session (
          tokenHash TEXT PRIMARY KEY,
          userId    TEXT NOT NULL REFERENCES community_user(id) ON DELETE CASCADE,
          createdAt TEXT NOT NULL,
          expiresAt TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS community_session_expiry ON community_session(expiresAt);
      `);
      record.run("003_local_auth", new Date().toISOString());
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  if (!applied.get("004_anonymous_comments")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        CREATE TABLE comment_anonymous (
          id           TEXT PRIMARY KEY,
          postId       TEXT NOT NULL REFERENCES post(id) ON DELETE CASCADE,
          nickname     TEXT NOT NULL,
          body         TEXT NOT NULL,
          passwordHash TEXT,
          reports      INTEGER NOT NULL DEFAULT 0,
          createdAt    TEXT NOT NULL
        );
        INSERT INTO comment_anonymous (id, postId, nickname, body, reports, createdAt)
          SELECT id, postId, nickname, body, reports, createdAt FROM comment;
        DROP TABLE comment;
        ALTER TABLE comment_anonymous RENAME TO comment;
        CREATE INDEX comment_post ON comment(postId, createdAt ASC);
        DROP TABLE IF EXISTS community_session;
        DROP TABLE IF EXISTS community_user;
      `);
      record.run("004_anonymous_comments", new Date().toISOString());
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}
