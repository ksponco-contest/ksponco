export const TURSO_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS community_migration (
    name TEXT PRIMARY KEY,
    appliedAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS post (
    id TEXT PRIMARY KEY,
    board TEXT NOT NULL,
    topic TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    nickname TEXT NOT NULL,
    contact TEXT,
    eventId TEXT,
    eventTitle TEXT,
    facilityId TEXT,
    placeName TEXT,
    happensOn TEXT,
    authorKey TEXT NOT NULL,
    passwordHash TEXT,
    reports INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    expiresAt TEXT,
    updatedAt TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS post_board ON post(board, createdAt DESC)",
  `CREATE TABLE IF NOT EXISTS comment (
    id TEXT PRIMARY KEY,
    postId TEXT NOT NULL REFERENCES post(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL,
    body TEXT NOT NULL,
    passwordHash TEXT,
    reports INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS comment_post ON comment(postId, createdAt ASC)",
  `INSERT OR IGNORE INTO community_migration (name, appliedAt)
    VALUES ('001_turso_baseline', CURRENT_TIMESTAMP)`,
] as const;
