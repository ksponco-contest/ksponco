export const feeds = [
  "events",
  "operations",
  "parking",
  "parking-summary",
  "crowd",
  "weather",
] as const;
export type FeedName = (typeof feeds)[number];
export function isParkingFeed(name: FeedName) {
  return name === "parking" || name === "parking-summary";
}
export interface Entry {
  id: string;
  title: string;
  facilityId?: string;
  place?: string;
  start?: string;
  end?: string;
  time?: string;
  age?: string;
  duration?: string;
  price?: string;
  url?: string;
  imageUrl?: string;
  description?: string;
  organizer?: string;
  contact?: string;
  detailsUrl?: string;
  polygon?: [number, number][];
  available?: number;
  capacity?: number;
  reportedCount?: number;
  populationMin?: number;
  populationMax?: number;
  value?: string;
  observedAt?: string;
  method?: "measured" | "estimated";
  sky?: "clear" | "cloudy" | "overcast" | "rain" | "snow";
  temperature?: number;
  humidity?: number;
  night?: boolean;
}
export interface Feed {
  items: Entry[];
  source: string;
  updatedAt: string | null;
  state: "published" | "live" | "stale" | "unavailable" | "error";
  message?: string;
}
export const seoulDate = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
/** 진행 중인 여러 날 공연은 첫날이 아니라 오늘을 기본 방문일로 잡는다. */
export function eventVisitDay(
  event?: Pick<Entry, "start" | "end">,
  today = seoulDate(),
) {
  if (!event?.start) return "";
  return event.start <= today && today <= (event.end ?? event.start)
    ? today
    : event.start;
}
export function timestamp(value: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}
