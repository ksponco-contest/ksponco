import { rateLimiter } from "../../lib/community/post.ts";
import { passwordAttempts } from "../../lib/community/password.ts";
import type { Community } from "./db.ts";
import { openCommunity } from "./db.ts";
import { seedIfEmpty } from "./seed.ts";
import { openTursoCommunity, resolveTursoConfig } from "./turso.ts";

interface Runtime {
  db: Community;
  postLimit: ReturnType<typeof rateLimiter>;
  commentLimit: ReturnType<typeof rateLimiter>;
  /** 신원을 바꿔가며 들어오는 요청까지 막는 서버 전체 상한. */
  globalPostLimit: ReturnType<typeof rateLimiter>;
  globalCommentLimit: ReturnType<typeof rateLimiter>;
  passwordLimit: ReturnType<typeof passwordAttempts>;
  commentPasswordLimit: ReturnType<typeof passwordAttempts>;
}
const shared = globalThis as typeof globalThis & { parkCommunityV5?: Runtime };

function openLocalCommunity() {
  const db = openCommunity();
  seedIfEmpty(db);
  return db;
}

export function communityRuntime(): Runtime {
  if (!shared.parkCommunityV5) {
    const turso = resolveTursoConfig();
    const db = turso ? openTursoCommunity(turso) : openLocalCommunity();
    shared.parkCommunityV5 = {
      db,
      postLimit: rateLimiter(),
      commentLimit: rateLimiter({ burstMs: 5000, dailyLimit: 50 }),
      // 한 공원 게시판에 하루 이만큼이면 충분하다. 넘으면 사람이 아니다.
      globalPostLimit: rateLimiter({ burstMs: 0, dailyLimit: 300 }),
      globalCommentLimit: rateLimiter({ burstMs: 0, dailyLimit: 1000 }),
      passwordLimit: passwordAttempts(),
      commentPasswordLimit: passwordAttempts(),
    };
  }
  return shared.parkCommunityV5;
}
