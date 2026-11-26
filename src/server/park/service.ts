import { operations, savedHours } from "./operations";
import { events, savedEvents } from "./events";
import { conditions } from "./conditions";
import { parkingSummary } from "./parking-summary";
import { isParkingFeed, type Feed, type FeedName } from "@/features/visit/types";
const cache = new Map<FeedName, { until: number; data: Feed }>(),
  pending = new Map<FeedName, Promise<Feed>>();
export async function readFeed(key: FeedName): Promise<Feed> {
  const previous = cache.get(key);
  if (previous && previous.until > Date.now()) return previous.data;
  const flight = pending.get(key);
  if (flight) return flight;
  const load = async () => {
    let data: Feed;
    try {
      data =
        key === "events"
          ? await events()
          : key === "operations"
            ? await operations()
            : key === "parking-summary"
              ? await parkingSummary()
              : await conditions(key);
    } catch {
      const last = isParkingFeed(key)
        ? null
        : previous?.data.items.length
          ? previous.data
          : key === "events"
            ? savedEvents()
            : key === "operations"
              ? savedHours()
              : null;
      data = last
        ? { ...last, state: "stale", message: "갱신 실패 · 마지막 확인본" }
        : {
            state: "error",
            source: "공원 정보",
            updatedAt: null,
            items: [],
            message: "제공기관에 연결하지 못했습니다.",
          };
    }
    cache.set(key, {
      data,
      until:
        Date.now() +
        (key === "events" && data.state === "published" ? 300000 : 30000),
    });
    return data;
  };
  const request = load();
  pending.set(key, request);
  try {
    return await request;
  } finally {
    pending.delete(key);
  }
}
