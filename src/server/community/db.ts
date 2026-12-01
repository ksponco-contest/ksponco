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
  "eventId", "eventTitle", "facilityId", "placeName", "happensOn", "reports",
  "createdAt", "expiresAt", "updatedAt",
] as const;
const PUBLIC = FIELDS.join(", ");

export type PostOwner =
  | { kind: "legacy"; authorKey: string }
  | { kind: "password"; passwordHash: string };
export interface Viewer { authorKey?: string }
export interface StoredOwner {
  passwordHash: string | null;
  authorKey: string;
}

export type MaybePromise<T> = T | Promise<T>;

export interface Community {
  list(q: { board: Board; topic?: Topic; now?: Date }, viewer?: Viewer): MaybePromise<Post[]>;
  get(id: string, viewer?: Viewer, now?: Date): MaybePromise<Post | null>;
  owner(id: string): MaybePromise<StoredOwner | null>;
  create(draft: PostDraft, owner: PostOwner | string, now?: Date): MaybePromise<Post>;
  update(id: string, draft: PostDraft, legacyAuthorKey?: string): MaybePromise<Post | null>;
  remove(id: string, legacyAuthorKey?: string): MaybePromise<boolean>;
  report(id: string): MaybePromise<number>;
  listComments(postId: string, now?: Date): MaybePromise<Comment[] | null>;
  createComment(postId: string, body: string, nickname: string, passwordHash: string, now?: Date): MaybePromise<Comment | null>;
  commentPassword(postId: string, commentId: string): MaybePromise<string | null | undefined>;
  updateComment(postId: string, commentId: string, body: string): MaybePromise<Comment | null>;
  removeComment(postId: string, commentId: string): MaybePromise<boolean>;
  reportComment(postId: string, commentId: string): MaybePromise<number>;
  close(): MaybePromise<void>;
}

export interface LocalCommunity extends Community {
  list(q: { board: Board; topic?: Topic; now?: Date }, viewer?: Viewer): Post[];
  create(draft: PostDraft, owner: PostOwner | string, now?: Date): Post;
}

type Row = Record<string, unknown>;
function ownerKind(row: Row): Post["access"] {
  if (row.passwordHash) return "password";
  return "legacy";
}
function publicPost(row: Row, viewer: Viewer = {}): Post {
  const access = ownerKind(row);
  const canManage =
    access === "legacy" && Boolean(viewer.authorKey) && row.authorKey === viewer.authorKey;
  const post = Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as unknown as Post;
  return { ...post, access, canManage };
}

export function openCommunity(file = process.env.PARK_COMMUNITY_DB || "var/community.db"): LocalCommunity {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  migrateCommunity(db);

  const insert = db.prepare(`INSERT INTO post (${PUBLIC}, authorKey, passwordHash)
    VALUES (${FIELDS.map(() => "?").join(", ")}, ?, ?)`);
  const sweep = db.prepare("DELETE FROM post WHERE expiresAt IS NOT NULL AND expiresAt <= ?");
  const select = db.prepare(`SELECT ${PUBLIC}, authorKey, passwordHash FROM post
    WHERE board = ? AND (? IS NULL OR topic = ?) AND reports < ?
      AND (expiresAt IS NULL OR expiresAt > ?)
    ORDER BY createdAt DESC, rowid DESC`);
  const selectOne = db.prepare(`SELECT ${PUBLIC}, authorKey, passwordHash FROM post
    WHERE id = ? AND reports < ? AND (expiresAt IS NULL OR expiresAt > ?)`);
  const selectOwner = db.prepare("SELECT passwordHash, authorKey FROM post WHERE id = ?");
  const mutable = FIELDS.filter((field) => !["id", "reports", "createdAt", "updatedAt"].includes(field));
  const updateAny = db.prepare(`UPDATE post SET ${mutable.map((field) => `${field} = ?`).join(", ")}, updatedAt = ?
    WHERE id = ? RETURNING ${PUBLIC}, authorKey, passwordHash`);
  const updateLegacy = db.prepare(`UPDATE post SET ${mutable.map((field) => `${field} = ?`).join(", ")}, updatedAt = ?
    WHERE id = ? AND authorKey = ? RETURNING ${PUBLIC}, authorKey, passwordHash`);
  const delAny = db.prepare("DELETE FROM post WHERE id = ?");
  const delLegacy = db.prepare("DELETE FROM post WHERE id = ? AND authorKey = ?");
  const flag = db.prepare("UPDATE post SET reports = reports + 1 WHERE id = ?");
  const counted = db.prepare("SELECT reports FROM post WHERE id = ?");
  const activePost = db.prepare(`SELECT 1 FROM post WHERE id = ? AND reports < ?
    AND (expiresAt IS NULL OR expiresAt > ?)`);
  const insertComment = db.prepare(`INSERT INTO comment
    (id, postId, nickname, body, passwordHash, reports, createdAt) VALUES (?, ?, ?, ?, ?, 0, ?)`);
  const selectComments = db.prepare(`SELECT id, postId, nickname, body, reports, createdAt
    FROM comment WHERE postId = ? AND reports < ? ORDER BY createdAt ASC, rowid ASC LIMIT 100`);
  const commentOwner = db.prepare("SELECT passwordHash FROM comment WHERE id = ? AND postId = ?");
  const updateComment = db.prepare(`UPDATE comment SET body = ? WHERE id = ? AND postId = ?
    RETURNING id, postId, nickname, body, reports, createdAt`);
  const delComment = db.prepare("DELETE FROM comment WHERE id = ? AND postId = ?");
  const flagComment = db.prepare("UPDATE comment SET reports = reports + 1 WHERE id = ? AND postId = ?");
  const countComment = db.prepare("SELECT reports FROM comment WHERE id = ? AND postId = ?");

  return {
    // 만료된 글은 조건으로 걸러낸다. 실제로 지우는 일은 글을 쓸 때(create) 한다.
    list({ board, topic, now = new Date() }, viewer = {}) {
      return (select.all(board, topic ?? null, topic ?? null, REPORTS_HIDDEN, now.toISOString()) as Row[])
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
      sweep.run(post.createdAt);
      insert.run(
        ...FIELDS.map((field) => post[field] ?? null),
        owner.kind === "legacy" ? owner.authorKey : "",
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
    listComments(postId, now = new Date()) {
      if (!activePost.get(postId, REPORTS_HIDDEN, now.toISOString())) return null;
      return (selectComments.all(postId, REPORTS_HIDDEN) as Row[]).map((row) => ({
        id: row.id as string, postId: row.postId as string,
        nickname: row.nickname as string, body: row.body as string,
        reports: row.reports as number, createdAt: row.createdAt as string,
        canDelete: true,
      }));
    },
    createComment(postId, body, nickname, passwordHash, now = new Date()) {
      if (!activePost.get(postId, REPORTS_HIDDEN, now.toISOString())) return null;
      const comment: Comment = {
        id: randomUUID(), postId, nickname, body, reports: 0,
        createdAt: now.toISOString(), canDelete: true,
      };
      insertComment.run(comment.id, postId, nickname, body, passwordHash, comment.createdAt);
      return comment;
    },
    commentPassword(postId, commentId) {
      const found = commentOwner.get(commentId, postId) as { passwordHash: string | null } | undefined;
      return found?.passwordHash;
    },
    updateComment(postId, commentId, body) {
      const row = updateComment.get(body, commentId, postId) as Row | undefined;
      return row ? {
        id: row.id as string, postId: row.postId as string,
        nickname: row.nickname as string, body: row.body as string,
        reports: row.reports as number, createdAt: row.createdAt as string,
        canDelete: true,
      } : null;
    },
    removeComment(postId, commentId) {
      return delComment.run(commentId, postId).changes > 0;
    },
    reportComment(postId, commentId) {
      if (flagComment.run(commentId, postId).changes === 0) return 0;
      return (countComment.get(commentId, postId) as { reports: number }).reports;
    },
    close() { db.close(); },
  };
}
