import park from "../../../../../public/data/park.json";
import { hasPlaceName, rateLimiter } from "@/lib/community/post";
import { readFeed } from "@/server/park/service";
import { openCommunity } from "@/server/community/db";
import { seedIfEmpty } from "@/server/community/seed";
import { community, type Deps } from "@/server/community/handle";
export const dynamic = "force-dynamic";

// 개발 중 모듈이 다시 평가돼도 저장소와 도배 기록이 둘로 갈라지지 않게 붙들어 둔다.
const shared = globalThis as typeof globalThis & {
  parkCommunity?: Pick<Deps, "db" | "limit">;
};
if (!shared.parkCommunity) {
  const db = openCommunity();
  seedIfEmpty(db);
  shared.parkCommunity = { db, limit: rateLimiter() };
}

const facilityIds = park.pois.filter(hasPlaceName).map((p) => p.id);

/** 글이 가리킬 수 있는 공연·시설. 공연 피드가 끊기면 시설만으로 받는다. */
async function known() {
  const events = await readFeed("events").catch(() => null);
  return { facilityIds, eventIds: (events?.items ?? []).map((e) => e.id) };
}

async function handle(request: Request) {
  return community(request, { ...shared.parkCommunity!, known: await known() });
}

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as DELETE,
  handle as PATCH,
};
