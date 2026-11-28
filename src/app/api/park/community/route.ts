import park from "../../../../../public/data/park.json";
import { communityPlaces } from "@/lib/community/places";
import { readFeed } from "@/server/park/service";
import { community } from "@/server/community/handle";
import { communityRuntime } from "@/server/community/runtime";
export const dynamic = "force-dynamic";

// 화면이 고르게 해주는 바로 그 목록. 둘을 따로 만들면 고른 장소가 거부된다.
const facilityIds = communityPlaces(park).map((p) => p.id);

/** 글이 가리킬 수 있는 공연·시설. 공연 피드가 끊기면 시설만으로 받는다. */
async function known() {
  const events = await readFeed("events").catch(() => null);
  return {
    facilityIds,
    events: (events?.items ?? []).map((event) => ({
      id: event.id,
      start: event.start!,
      end: event.end!,
    })),
  };
}

async function handle(request: Request) {
  const runtime = communityRuntime();
  return community(request, {
    db: runtime.db,
    limit: runtime.postLimit,
    globalLimit: runtime.globalPostLimit,
    passwordLimit: runtime.passwordLimit,
    known: await known(),
  });
}

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as DELETE,
};
