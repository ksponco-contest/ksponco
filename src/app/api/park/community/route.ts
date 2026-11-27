import park from "../../../../../public/data/park.json";
import { hasPlaceName } from "@/lib/community/post";
import { actorFromRequest } from "@/lib/auth";
import { readFeed } from "@/server/park/service";
import { community } from "@/server/community/handle";
import { communityRuntime } from "@/server/community/runtime";
export const dynamic = "force-dynamic";

const facilityIds = park.pois.filter(hasPlaceName).map((p) => p.id);

/** 글이 가리킬 수 있는 공연·시설. 공연 피드가 끊기면 시설만으로 받는다. */
async function known() {
  const events = await readFeed("events").catch(() => null);
  return { facilityIds, eventIds: (events?.items ?? []).map((e) => e.id) };
}

async function handle(request: Request) {
  const runtime = communityRuntime();
  return community(request, {
    db: runtime.db,
    limit: runtime.postLimit,
    passwordLimit: runtime.passwordLimit,
    known: await known(),
    actor: await actorFromRequest(request),
  });
}

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as DELETE,
  handle as PATCH,
};
