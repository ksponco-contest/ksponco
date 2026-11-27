import { rateLimiter } from "../../lib/community/post.ts";
import { passwordAttempts } from "../../lib/community/password.ts";
import { openCommunity } from "./db.ts";
import { seedIfEmpty } from "./seed.ts";

interface Runtime {
  db: ReturnType<typeof openCommunity>;
  postLimit: ReturnType<typeof rateLimiter>;
  commentLimit: ReturnType<typeof rateLimiter>;
  passwordLimit: ReturnType<typeof passwordAttempts>;
}
const shared = globalThis as typeof globalThis & { parkCommunityV2?: Runtime };

export function communityRuntime(): Runtime {
  if (!shared.parkCommunityV2) {
    const db = openCommunity();
    seedIfEmpty(db);
    shared.parkCommunityV2 = {
      db,
      postLimit: rateLimiter(),
      commentLimit: rateLimiter({ burstMs: 5000, dailyLimit: 50 }),
      passwordLimit: passwordAttempts(),
    };
  }
  return shared.parkCommunityV2;
}
