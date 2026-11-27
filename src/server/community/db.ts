import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { REPORTS_HIDDEN } from "../../lib/community/post.ts";
import type { Board, Comment, Post, PostDraft, Topic } from "../../lib/community/post.ts";
import { migrateCommunity } from "./migrate.ts";

export function hashAuthor(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const FIELDS = [
  "id", "board", "topic", "title", "body", "nickname", "contact",
  "eventId", "eventTitle", "facilityId", "happensOn", "reports",
  "createdAt", "expiresAt", "updatedAt",
] as const;
const PUBLIC = FIELDS.join(", ");

export type PostOwner =
  | { kind: "legacy"; authorKey: string }
  | { kind: "account"; userId: string }
  | { kind: "password"; passwordHash: string };
export interface Viewer { userId?: string; authorKey?: string }
export interface StoredOwner {
  authorId: string | null;
  passwordHash: string | null;
  authorKey: string;
}

export interface Community {
  list(q: { board: Board; topic?: Topic; now?: Date }, viewer?: Viewer): Post[];
  get(id: string, viewer?: Viewer, now?: Date): Post | null;
  owner(id: string): StoredOwner | null;
  create(draft: PostDraft, owner: PostOwner | string, now?: Date): Post;
  update(id: string, draft: PostDraft, legacyAuthorKey?: string): Post | null;
  remove(id: string, legacyAuthorKey?: string): boolean;
  report(id: string): number;
  listComments(postId: string, viewerId?: string, now?: Date): Comment[] | null;
  createComment(postId: string, body: string, actor: { userId: string; nickname: string }, now?: Date): Comment | null;
  removeComment(postId: string, commentId: string, userId: string): "removed" | "forbidden" | "not_found";
  reportComment(postId: string, commentId: string): number;
  close(): void;
}

type Row = Record<string, unknown>;
function ownerKind(row: Row): Post["access"] {
  if (row.authorId) return "account";
  if (row.passwordHash) return "password";
  return "legacy";
}
function publicPost(row: Row, viewer: Viewer = {}): Post {
  const access = ownerKind(row);
  const canManage =
    (access === "account" && row.authorId === viewer.userId) ||
    (access === "legacy" && Boolean(viewer.authorKey) && row.authorKey === viewer.authorKey);
  const post = Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as unknown as Post;
  return { ...post, access, canManage };
}

export function openCommunity(file = process.env.PARK_COMMUNITY_DB || "var/community.db"): Community {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  migrateCommunity(db);

  const insert = db.prepare(`INSERT INTO post (${PUBLIC}, authorKey, authorId, passwordHash)
    VALUES (${FIELDS.map(() => "?").join(", ")}, ?, ?, ?)`);
  const sweep = db.prepare("DELETE FROM post WHERE expiresAt IS NOT NULL AND expiresAt <= ?");
  const select = db.prepare(`SELECT ${PUBLIC}, authorKey, authorId, passwordHash FROM post
    WHERE board = ? AND (? IS NULL OR topic = ?) AND reports < ?
    ORDER BY createdAt DESC, rowid DESC`);
  const selectOne = db.prepare(`SELECT ${PUBLIC}, authorKey, authorId, passwordHash FROM post
    WHERE id = ? AND reports < ? AND (expiresAt IS NULL OR expiresAt > ?)`);
  const selectOwner = db.prepare("SELECT authorId, passwordHash, authorKey FROM post WHERE id = ?");
  const mutable = FIELDS.filter((field) => !["id", "reports", "createdAt", "updatedAt"].includes(field));
  const updateAny = db.prepare(`UPDATE post SET ${mutable.map((field) => `${field} = ?`).join(", ")}, updatedAt = ?
    WHERE id = ? RETURNING ${PUBLIC}, authorKey, authorId, passwordHash`);
  const updateLegacy = db.prepare(`UPDATE post SET ${mutable.map((field) => `${field} = ?`).join(", ")}, updatedAt = ?
    WHERE id = ? AND authorKey = ? RETURNING ${PUBLIC}, authorKey, authorId, passwordHash`);
  const delAny = db.prepare("DELETE FROM post WHERE id = ?");
  const delLegacy = db.prepare("DELETE FROM post WHERE id = ? AND authorKey = ?");
  const flag = db.prepare("UPDATE post SET reports = reports + 1 WHERE id = ?");
  const counted = db.prepare("SELECT reports FROM post WHERE id = ?");
  const activePost = db.prepare(`SELECT 1 FROM post WHERE id = ? AND reports < ?
    AND (expiresAt IS NULL OR expiresAt > ?)`);
  const insertComment = db.prepare(`INSERT INTO comment
    (id, postId, authorId, nickname, body, reports, createdAt) VALUES (?, ?, ?, ?, ?, 0, ?)`);
  const selectComments = db.prepare(`SELECT id, postId, authorId, nickname, body, reports, createdAt
    FROM comment WHERE postId = ? AND reports < ? ORDER BY createdAt ASC, rowid ASC LIMIT 100`);
  const commentOwner = db.prepare("SELECT authorId FROM comment WHERE id = ? AND postId = ?");
  const delComment = db.prepare("DELETE FROM comment WHERE id = ? AND postId = ?");
  const flagComment = db.prepare("UPDATE comment SET reports = reports + 1 WHERE id = ? AND postId = ?");
  const countComment = db.prepare("SELECT reports FROM comment WHERE id = ? AND postId = ?");

  return {
    list({ board, topic, now = new Date() }, viewer = {}) {
      sweep.run(now.toISOString());
      return (select.all(board, topic ?? null, topic ?? null, REPORTS_HIDDEN) as Row[])
        .map((row) => publicPost(row, viewer));
    },
    get(id, viewer = {}, now = new Date()) {
      const row = selectOne.get(id, REPORTS_HIDDEN, now.toISOString()) as Row | undefined;
      return row ? publicPost(row, viewer) : null;
    },
    owner(id) {
      return (selectOwner.get(id) as unknown as StoredOwner | undefined) ?? null;
    },
    create(draft, inputOwner, now = new Date()) {
      const owner: PostOwner = typeof inputOwner === "string"
        ? { kind: "legacy", authorKey: inputOwner }
        : inputOwner;
      const post: Post = {
        ...draft, id: randomUUID(), reports: 0, createdAt: now.toISOString(),
        updatedAt: null, access: owner.kind, canManage: owner.kind !== "password",
      };
      insert.run(
        ...FIELDS.map((field) => post[field] ?? null),
        owner.kind === "legacy" ? owner.authorKey : "",
        owner.kind === "account" ? owner.userId : null,
        owner.kind === "password" ? owner.passwordHash : null,
      );
      return post;
    },
    update(id, draft, legacyAuthorKey) {
      const at = new Date().toISOString();
      const values = mutable.map((field) => draft[field as keyof PostDraft] ?? null);
      const row = legacyAuthorKey
        ? updateLegacy.get(...values, at, id, legacyAuthorKey)
        : updateAny.get(...values, at, id);
      return row ? publicPost(row as Row, { authorKey: legacyAuthorKey }) : null;
    },
    remove(id, legacyAuthorKey) {
      return (legacyAuthorKey ? delLegacy.run(id, legacyAuthorKey) : delAny.run(id)).changes > 0;
    },
    report(id) {
      if (flag.run(id).changes === 0) return 0;
      return (counted.get(id) as { reports: number }).reports;
    },
    listComments(postId, viewerId, now = new Date()) {
      if (!activePost.get(postId, REPORTS_HIDDEN, now.toISOString())) return null;
      return (selectComments.all(postId, REPORTS_HIDDEN) as Row[]).map((row) => ({
        id: row.id as string, postId: row.postId as string,
        nickname: row.nickname as string, body: row.body as string,
        reports: row.reports as number, createdAt: row.createdAt as string,
        canDelete: Boolean(viewerId) && row.authorId === viewerId,
      }));
    },
    createComment(postId, body, actor, now = new Date()) {
      if (!activePost.get(postId, REPORTS_HIDDEN, now.toISOString())) return null;
      const comment: Comment = {
        id: randomUUID(), postId, nickname: actor.nickname, body, reports: 0,
        createdAt: now.toISOString(), canDelete: true,
      };
      insertComment.run(comment.id, postId, actor.userId, actor.nickname, body, comment.createdAt);
      return comment;
    },
    removeComment(postId, commentId, userId) {
      const found = commentOwner.get(commentId, postId) as { authorId: string } | undefined;
      if (!found) return "not_found";
      if (found.authorId !== userId) return "forbidden";
      delComment.run(commentId, postId);
      return "removed";
    },
    reportComment(postId, commentId) {
      if (flagComment.run(commentId, postId).changes === 0) return 0;
      return (countComment.get(commentId, postId) as { reports: number }).reports;
    },
    close() { db.close(); },
  };
}
