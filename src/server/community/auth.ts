import { createHash, randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { migrateCommunity } from "./migrate.ts";
import type { Actor } from "./handle.ts";

const SESSION_DAYS = 7;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export interface CommunityAuth {
  createUser(nickname: string, passwordHash: string, now: Date): Actor | null;
  credentials(nickname: string): (Actor & { passwordHash: string }) | null;
  createSession(userId: string, now: Date): string;
  actor(token: string | null, now: Date): Actor | null;
  logout(token: string | null): void;
  close(): void;
}

export function openCommunityAuth(file = process.env.PARK_COMMUNITY_DB || "var/community.db"): CommunityAuth {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  migrateCommunity(db);
  const insertUser = db.prepare("INSERT INTO community_user (id, nickname, passwordHash, createdAt) VALUES (?, ?, ?, ?)");
  const findUser = db.prepare("SELECT id AS userId, nickname, passwordHash FROM community_user WHERE nickname = ? COLLATE NOCASE");
  const insertSession = db.prepare("INSERT INTO community_session (tokenHash, userId, createdAt, expiresAt) VALUES (?, ?, ?, ?)");
  const findSession = db.prepare(`SELECT u.id AS userId, u.nickname FROM community_session s
    JOIN community_user u ON u.id = s.userId WHERE s.tokenHash = ? AND s.expiresAt > ?`);
  const deleteSession = db.prepare("DELETE FROM community_session WHERE tokenHash = ?");
  const sweep = db.prepare("DELETE FROM community_session WHERE expiresAt <= ?");
  return {
    createUser(nickname, passwordHash, now) {
      const user = { userId: randomUUID(), nickname };
      try {
        insertUser.run(user.userId, nickname, passwordHash, now.toISOString());
        return user;
      } catch (error) {
        if ((error as { errcode?: number }).errcode === 2067) return null;
        throw error;
      }
    },
    credentials(nickname) {
      return (findUser.get(nickname) as (Actor & { passwordHash: string }) | undefined) ?? null;
    },
    createSession(userId, now) {
      const token = randomBytes(32).toString("base64url");
      insertSession.run(
        tokenHash(token), userId, now.toISOString(),
        new Date(now.getTime() + SESSION_DAYS * 86400000).toISOString(),
      );
      return token;
    },
    actor(token, now) {
      sweep.run(now.toISOString());
      if (!token) return null;
      return (findSession.get(tokenHash(token), now.toISOString()) as Actor | undefined) ?? null;
    },
    logout(token) {
      if (token) deleteSession.run(tokenHash(token));
    },
    close() { db.close(); },
  };
}
