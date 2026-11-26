import { create } from "zustand";
import { feeds, isParkingFeed, type FeedName, type Feed } from "./types";
import type { Vec2 } from "@/types/park";
export const useVisit = create<{
  data: Partial<Record<FeedName, Feed>>;
  route: Vec2[];
  setRoute: (r: Vec2[]) => void;
}>((set) => ({ data: {}, route: [], setRoute: (route) => set({ route }) }));
const flights = new Map<FeedName, Promise<void>>();
export function refresh(key: FeedName) {
  const existing = flights.get(key);
  if (existing) return existing;
  const promise = (async () => {
    let value: Feed;
    try {
      const res = await fetch("/api/park/" + key, { cache: "no-store" });
      value = await res.json();
      if (!Array.isArray(value.items)) throw Error();
    } catch {
      const old = useVisit.getState().data[key];
      value = !isParkingFeed(key) && old?.items.length
        ? { ...old, state: "stale", message: "연결 지연 · 이전 정보" }
        : {
            state: "error",
            source: "",
            items: [],
            updatedAt: null,
            message: "정보를 불러오지 못했습니다.",
          };
    }
    useVisit.setState((s) => ({ data: { ...s.data, [key]: value } }));
  })().finally(() => flights.delete(key));
  flights.set(key, promise);
  return promise;
}
export function subscribeFeeds() {
  const load = () => {
    if (!document.hidden) feeds.forEach(refresh);
  };
  load();
  const timer = setInterval(load, 60000);
  document.addEventListener("visibilitychange", load);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", load);
  };
}
