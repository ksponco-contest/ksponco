import { randomUUID } from "node:crypto";
import { connect, type Config } from "@tursodatabase/serverless";
import { REPORTS_HIDDEN } from "../../lib/community/post.ts";
import type { Comment, Post, PostDraft } from "../../lib/community/post.ts";
import type {
  Community,
  PostOwner,
  StoredOwner,
  Viewer,
} from "./db.ts";

type Row = Record<string, unknown>;
type Result = { changes: number };
export interface TursoConnection {
  get(sql: string, ...args: unknown[]): Promise<Row | undefined>;
  all(sql: string, ...args: unknown[]): Promise<Row[]>;
  run(sql: string, ...args: unknown[]): Promise<Result>;
  close(): void | Promise<void>;
}

const FIELDS = [
  "id", "board", "topic", "title", "body", "nickname", "contact",
  "eventId", "eventTitle", "facilityId", "placeName", "happensOn", "reports",
  "createdAt", "expiresAt", "updatedAt",
] as const;
const PUBLIC = FIELDS.join(", ");
const MUTABLE = FIELDS.filter(
  (field) => !["id", "reports", "createdAt", "updatedAt"].includes(field),
);

function publicPost(row: Row, viewer: Viewer = {}): Post {
  const access = row.passwordHash ? "password" : "legacy";
  const canManage =
    access === "legacy" && Boolean(viewer.authorKey) && row.authorKey === viewer.authorKey;
  const post = Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as unknown as Post;
  return { ...post, access, canManage };
}

function publicComment(row: Row): Comment {
  return {
    id: row.id as string,
    postId: row.postId as string,
    nickname: row.nickname as string,
    body: row.body as string,
    reports: row.reports as number,
    createdAt: row.createdAt as string,
    canDelete: true,
  };
}

export function resolveTursoConfig(
  env: Record<string, string | undefined> = process.env,
): Config | null {
  const url = env.TURSO_DATABASE_URL?.trim();
  const authToken = env.TURSO_AUTH_TOKEN?.trim();
  if (url && authToken) return { url, authToken };
  if (url || authToken)
    throw new Error("TURSO_DATABASE_URL과 TURSO_AUTH_TOKEN을 모두 설정해주세요.");
  if (env.VERCEL)
    throw new Error("Vercel에서는 Turso 환경변수 설정이 필요합니다.");
  return null;
}

export function communityFromTurso(db: TursoConnection): Community {
  return {
    // 조회는 쿼리 한 번(HTTP 왕복 한 번)으로 끝낸다. 만료된 글은 조건으로 거르고,
    // 실제 삭제는 글을 쓸 때(create) 한다.
    async list({ board, topic, now = new Date() }, viewer = {}) {
      const rows = await db.all(
        `SELECT ${PUBLIC}, authorKey, passwordHash FROM post
          WHERE board = ? AND (? IS NULL OR topic = ?) AND reports < ?
            AND (expiresAt IS NULL OR expiresAt > ?)
          ORDER BY createdAt DESC, rowid DESC`,
        board, topic ?? null, topic ?? null, REPORTS_HIDDEN, now.toISOString(),
      );
      return rows.map((row) => publicPost(row, viewer));
    },
    async get(id, viewer = {}, now = new Date()) {
      const row = await db.get(
        `SELECT ${PUBLIC}, authorKey, passwordHash FROM post
          WHERE id = ? AND reports < ? AND (expiresAt IS NULL OR expiresAt > ?)`,
        id, REPORTS_HIDDEN, now.toISOString(),
      );
      return row ? publicPost(row, viewer) : null;
    },
    async owner(id) {
      return (await db.get(
        "SELECT passwordHash, authorKey FROM post WHERE id = ?",
        id,
      ) as unknown as StoredOwner | undefined) ?? null;
    },
    async create(draft, inputOwner, now = new Date()) {
      const owner: PostOwner = typeof inputOwner === "string"
        ? { kind: "legacy", authorKey: inputOwner }
        : inputOwner;
      const post: Post = {
        ...draft,
        id: randomUUID(),
        reports: 0,
        createdAt: now.toISOString(),
        updatedAt: null,
        access: owner.kind,
        canManage: owner.kind !== "password",
      };
      await db.run("DELETE FROM post WHERE expiresAt IS NOT NULL AND expiresAt <= ?", post.createdAt);
      await db.run(
        `INSERT INTO post (${PUBLIC}, authorKey, passwordHash)
          VALUES (${FIELDS.map(() => "?").join(", ")}, ?, ?)`,
        ...FIELDS.map((field) => post[field] ?? null),
        owner.kind === "legacy" ? owner.authorKey : "",
        owner.kind === "password" ? owner.passwordHash : null,
      );
      return post;
    },
    async update(id, draft, legacyAuthorKey) {
      const values = MUTABLE.map((field) => draft[field as keyof PostDraft] ?? null);
      const legacy = legacyAuthorKey ? " AND authorKey = ?" : "";
      const row = await db.get(
        `UPDATE post SET ${MUTABLE.map((field) => `${field} = ?`).join(", ")}, updatedAt = ?
          WHERE id = ?${legacy} RETURNING ${PUBLIC}, authorKey, passwordHash`,
        ...values,
        new Date().toISOString(),
        id,
        ...(legacyAuthorKey ? [legacyAuthorKey] : []),
      );
      return row ? publicPost(row, { authorKey: legacyAuthorKey }) : null;
    },
    async remove(id, legacyAuthorKey) {
      const legacy = legacyAuthorKey ? " AND authorKey = ?" : "";
      const result = await db.run(
        `DELETE FROM post WHERE id = ?${legacy}`,
        id,
        ...(legacyAuthorKey ? [legacyAuthorKey] : []),
      );
      return result.changes > 0;
    },
    async report(id) {
      const changed = await db.run("UPDATE post SET reports = reports + 1 WHERE id = ?", id);
      if (changed.changes === 0) return 0;
      return (await db.get("SELECT reports FROM post WHERE id = ?", id))!.reports as number;
    },
    async listComments(postId, now = new Date()) {
      const active = await db.get(
        `SELECT 1 FROM post WHERE id = ? AND reports < ?
          AND (expiresAt IS NULL OR expiresAt > ?)`,
        postId, REPORTS_HIDDEN, now.toISOString(),
      );
      if (!active) return null;
      const rows = await db.all(
        `SELECT id, postId, nickname, body, reports, createdAt FROM comment
          WHERE postId = ? AND reports < ? ORDER BY createdAt ASC, rowid ASC LIMIT 100`,
        postId, REPORTS_HIDDEN,
      );
      return rows.map(publicComment);
    },
    async createComment(postId, body, nickname, passwordHash, now = new Date()) {
      const active = await db.get(
        `SELECT 1 FROM post WHERE id = ? AND reports < ?
          AND (expiresAt IS NULL OR expiresAt > ?)`,
        postId, REPORTS_HIDDEN, now.toISOString(),
      );
      if (!active) return null;
      const comment: Comment = {
        id: randomUUID(), postId, nickname, body, reports: 0,
        createdAt: now.toISOString(), canDelete: true,
      };
      await db.run(
        `INSERT INTO comment (id, postId, nickname, body, passwordHash, reports, createdAt)
          VALUES (?, ?, ?, ?, ?, 0, ?)`,
        comment.id, postId, nickname, body, passwordHash, comment.createdAt,
      );
      return comment;
    },
    async commentPassword(postId, commentId) {
      const found = await db.get(
        "SELECT passwordHash FROM comment WHERE id = ? AND postId = ?",
        commentId, postId,
      );
      return found?.passwordHash as string | null | undefined;
    },
    async updateComment(postId, commentId, body) {
      const row = await db.get(
        `UPDATE comment SET body = ? WHERE id = ? AND postId = ?
          RETURNING id, postId, nickname, body, reports, createdAt`,
        body, commentId, postId,
      );
      return row ? publicComment(row) : null;
    },
    async removeComment(postId, commentId) {
      return (await db.run(
        "DELETE FROM comment WHERE id = ? AND postId = ?",
        commentId, postId,
      )).changes > 0;
    },
    async reportComment(postId, commentId) {
      const changed = await db.run(
        "UPDATE comment SET reports = reports + 1 WHERE id = ? AND postId = ?",
        commentId, postId,
      );
      if (changed.changes === 0) return 0;
      return (await db.get(
        "SELECT reports FROM comment WHERE id = ? AND postId = ?",
        commentId, postId,
      ))!.reports as number;
    },
    close() {
      return db.close();
    },
  };
}

export function openTursoCommunity(config: Config): Community {
  return communityFromTurso(connect(config));
}
