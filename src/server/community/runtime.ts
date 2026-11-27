import { rateLimiter } from "../../lib/community/post.ts";
import { passwordAttempts } from "../../lib/community/password.ts";
import { openCommunityAuth } from "./auth.ts";
import { sessionToken } from "./auth-handle.ts";
import { openCommunity } from "./db.ts";
import { seedIfEmpty } from "./seed.ts";

interface Runtime {
  db: ReturnType<typeof openCommunity>;
  postLimit: ReturnType<typeof rateLimiter>;
  commentLimit: ReturnType<typeof rateLimiter>;
  passwordLimit: ReturnType<typeof passwordAttempts>;
  loginLimit: ReturnType<typeof passwordAttempts>;
  auth: ReturnType<typeof openCommunityAuth>;
}
const shared = globalThis as typeof globalThis & { parkCommunityV3?: Runtime };

export function communityRuntime(): Runtime {
  if (!shared.parkCommunityV3) {
    const db = openCommunity();
    seedIfEmpty(db);
    shared.parkCommunityV3 = {
      db,
      postLimit: rateLimiter(),
      commentLimit: rateLimiter({ burstMs: 5000, dailyLimit: 50 }),
      passwordLimit: passwordAttempts(),
      loginLimit: passwordAttempts(),
      auth: openCommunityAuth(),
    };
  }
  return shared.parkCommunityV3;
}

export function actorFromRequest(request: Request) {
  return communityRuntime().auth.actor(sessionToken(request), new Date());
}
