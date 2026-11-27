import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import type { Actor } from "../server/community/handle.ts";

type Env = Record<string, string | undefined>;
export function authConfigured(env: Env = process.env): boolean {
  return Boolean(
    env.BETTER_AUTH_SECRET &&
      env.BETTER_AUTH_SECRET.length >= 32 &&
      env.KAKAO_CLIENT_ID &&
      env.KAKAO_CLIENT_SECRET,
  );
}

export function sessionActor(
  session: { user: { id: string; name?: string | null } } | null,
): Actor | null {
  if (!session) return null;
  return {
    userId: session.user.id,
    nickname: session.user.name?.trim() || "올공러",
  };
}

function createAuth() {
  const file = process.env.PARK_COMMUNITY_DB || "var/community.db";
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const database = new DatabaseSync(file);
  database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  return betterAuth({
    database,
    secret: process.env.BETTER_AUTH_SECRET!,
    baseURL: process.env.BETTER_AUTH_URL,
    socialProviders: {
      kakao: {
        clientId: process.env.KAKAO_CLIENT_ID!,
        clientSecret: process.env.KAKAO_CLIENT_SECRET!,
        disableDefaultScope: true,
        scope: ["profile_nickname", "profile_image"],
        mapProfileToUser(profile) {
          const kakao = profile.kakao_account;
          return {
            name: kakao.profile?.nickname?.trim() || "올공러",
            image: kakao.profile?.profile_image_url,
            // Better Auth의 core user에는 email 열이 필요하다. 실제 이메일은 요청하지 않는다.
            email: kakao.email || `kakao-${profile.id}@users.invalid`,
            emailVerified: Boolean(kakao.is_email_verified),
          };
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
const shared = globalThis as typeof globalThis & { parkAuth?: Promise<Auth> };

export function getAuth(): Promise<Auth | null> {
  if (!authConfigured()) return Promise.resolve(null);
  if (!shared.parkAuth) {
    shared.parkAuth = (async () => {
      const auth = createAuth();
      const { runMigrations } = await getMigrations(auth.options);
      await runMigrations();
      return auth;
    })();
  }
  return shared.parkAuth;
}

export async function actorFromRequest(request: Request): Promise<Actor | null> {
  const auth = await getAuth();
  if (!auth) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  return sessionActor(session);
}
