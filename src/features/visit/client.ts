import { create } from "zustand";
import { feeds, isParkingFeed, type FeedName, type Feed } from "./types";
import type { Vec2 } from "@/types/park";
export const useVisit = create<{
  data: Partial<Record<FeedName, Feed>>;
  route: Vec2[];
  setRoute: (r: Vec2[]) => void;
}>((set) => ({ data: {}, route: [], setRoute: (route) => set({ route }) }));
const flights = new Map<FeedName, Promise<void>>();
const parkingSummaryInterval = 60000;
let lastParkingSummaryRequest = -Infinity;
export function refresh(key: FeedName) {
  const existing = flights.get(key);
  if (existing) return existing;
  if (key === "parking-summary") lastParkingSummaryRequest = Date.now();
  const promise = (async () => {
    let value: Feed;
    try {
      // cache: "no-store"는 요청에 no-cache 헤더를 붙여 CDN 캐시까지 건너뛸 수 있다.
      // 응답이 max-age=0이라 브라우저는 매번 새로 묻고, CDN은 s-maxage 동안 대신 답한다.
      const res = await fetch("/api/park/" + key);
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
    if (!document.hidden)
      feeds.filter((key) => key !== "parking-summary").forEach(refresh);
  };
  load();
  const timer = setInterval(load, 60000);
  document.addEventListener("visibilitychange", load);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", load);
  };
}

export function subscribeParkingSummary() {
  const load = () => {
    if (!document.hidden && Date.now() - lastParkingSummaryRequest >= parkingSummaryInterval)
      void refresh("parking-summary");
  };
  load();
  const timer = setInterval(load, parkingSummaryInterval);
  document.addEventListener("visibilitychange", load);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", load);
  };
}
