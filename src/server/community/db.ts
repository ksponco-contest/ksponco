import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { REPORTS_HIDDEN } from "../../lib/community/post.ts";
import type {
  Board,
  Post,
  PostDraft,
  Topic,
} from "../../lib/community/post.ts";

/**
 * 글쓴이를 알아보는 열쇠. 브라우저가 들고 있는 토큰은 저장하지 않고
 * 해시만 남겨, 저장소가 새어도 남의 글을 지울 수는 없게 한다.
 */
export function hashAuthor(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const SCHEMA = `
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

/**
 * 화면으로 나가는 칸. 조회 목록도 저장 순서도 여기서만 나오므로 서로 어긋날 수 없다.
 * authorKey는 빠져 있다 — 어떤 경로로도 밖으로 내보내지 않는다.
 */
const FIELDS = [
  "id",
  "board",
  "topic",
  "title",
  "body",
  "nickname",
  "contact",
  "eventId",
  "eventTitle",
  "facilityId",
  "happensOn",
  "reports",
  "createdAt",
  "expiresAt",
] as const;
const PUBLIC = FIELDS.join(", ");

export interface Community {
  list(q: { board: Board; topic?: Topic; now?: Date }): Post[];
  create(draft: PostDraft, authorKey: string, now?: Date): Post;
  update(id: string, draft: PostDraft, authorKey: string): Post | null;
  remove(id: string, authorKey: string): boolean;
  report(id: string): number;
  close(): void;
}

/** 커뮤니티 글 저장소를 연다. 파일이 없으면 만든다. */
export function openCommunity(
  file = process.env.PARK_COMMUNITY_DB || "var/community.db",
): Community {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);

  const insert = db.prepare(
    `INSERT INTO post (${PUBLIC}, authorKey)
      VALUES (${FIELDS.map(() => "?").join(", ")}, ?)`,
  );
  const sweep = db.prepare(
    "DELETE FROM post WHERE expiresAt IS NOT NULL AND expiresAt <= ?",
  );
  const select = db.prepare(
    `SELECT ${PUBLIC} FROM post
      WHERE board = ? AND (? IS NULL OR topic = ?) AND reports < ?
      ORDER BY createdAt DESC, rowid DESC`,
  );
  const del = db.prepare("DELETE FROM post WHERE id = ? AND authorKey = ?");
  const mutable = FIELDS.filter(
    (field) => !["id", "reports", "createdAt"].includes(field),
  );
  const update = db.prepare(
    `UPDATE post SET ${mutable.map((field) => `${field} = ?`).join(", ")}
      WHERE id = ? AND authorKey = ? RETURNING ${PUBLIC}`,
  );
  const flag = db.prepare("UPDATE post SET reports = reports + 1 WHERE id = ?");
  const counted = db.prepare("SELECT reports FROM post WHERE id = ?");

  return {
    list({ board, topic, now = new Date() }) {
      // 수명이 다한 글은 읽을 때 치운다. 따로 도는 청소 작업을 두지 않는다.
      sweep.run(now.toISOString());
      return select.all(
        board,
        topic ?? null,
        topic ?? null,
        REPORTS_HIDDEN,
      ) as unknown as Post[];
    },
    create(draft, authorKey, now = new Date()) {
      const post: Post = {
        ...draft,
        id: randomUUID(),
        reports: 0,
        createdAt: now.toISOString(),
      };
      insert.run(...FIELDS.map((f) => post[f] ?? null), authorKey);
      return post;
    },
    update(id, draft, authorKey) {
      return (
        (update.get(
          ...mutable.map((field) => draft[field as keyof PostDraft] ?? null),
          id,
          authorKey,
        ) as unknown as Post | undefined) ?? null
      );
    },
    remove(id, authorKey) {
      return del.run(id, authorKey).changes > 0;
    },
    report(id) {
      if (flag.run(id).changes === 0) return 0;
      return (counted.get(id) as { reports: number }).reports;
    },
    close() {
      db.close();
    },
  };
}
