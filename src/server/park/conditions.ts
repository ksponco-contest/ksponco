import park from "../../../public/data/park.json";
import type { Feed, Entry } from "@/features/visit/types";
const ids = new Map(park.pois.map((p) => [p.id, p]));
function unavailable(kind: "parking" | "crowd", source?: string): Feed {
  return {
    source: source ?? (kind === "parking" ? "구역별 주차" : "구역별 혼잡도"),
    state: "unavailable",
    updatedAt: null,
    items: [],
    message: kind === "parking"
      ? "현재 제공되는 구역별 실시간 주차 정보가 없습니다."
      : "현재 제공되는 구역별 관측 정보가 없습니다.",
  };
}
export async function conditions(kind: "parking" | "crowd"): Promise<Feed> {
  const env = "PARK_" + kind.toUpperCase(),
    url = process.env[env + "_URL"];
  if (!url) return unavailable(kind);
  const token = process.env[env + "_TOKEN"];
  const res = await fetch(url, {
    headers: token ? { Authorization: "Bearer " + token } : {},
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (!res.ok) throw Error("관측 제공기관 응답 오류");
  const data = await res.json();
  if (!Array.isArray(data.items) || typeof data.source !== "string")
    throw Error("관측 형식 오류");
  const now = Date.now();
  const items: Entry[] = data.items.map((r: Entry) => {
    const p = ids.get(r.facilityId ?? "");
    const t = Date.parse(r.observedAt ?? "");
    if (
      !p ||
      (kind === "parking" && p.kind !== "parking") ||
      !/(Z|[+-]\d{2}:\d{2})$/i.test(r.observedAt ?? "") ||
      !Number.isFinite(t) ||
      t > now + 60000 ||
      !["원활", "보통", "혼잡", "매우 혼잡"].includes(r.value ?? "") ||
      !["measured", "estimated"].includes(r.method ?? "")
    )
      throw Error("관측 필드 오류");
    for (const n of [r.available, r.capacity])
      if (n !== undefined && (!Number.isInteger(n) || n < 0))
        throw Error("주차 대수 오류");
    if (
      r.capacity !== undefined &&
      r.available !== undefined &&
      r.available > r.capacity
    )
      throw Error("주차 용량 오류");
    if (
      r.polygon !== undefined &&
      (!Array.isArray(r.polygon) ||
        r.polygon.length < 3 ||
        r.polygon.length > 1000 ||
        !r.polygon.every(
          (pt) =>
            Array.isArray(pt) &&
            pt.length === 2 &&
            pt.every(Number.isFinite) &&
            pt[0] >= park.bounds.minX &&
            pt[0] <= park.bounds.maxX &&
            pt[1] >= park.bounds.minZ &&
            pt[1] <= park.bounds.maxZ,
        ))
    )
      throw Error("구역 좌표 오류");
    return {
      polygon: r.polygon,
      available: r.available,
      capacity: r.capacity,
      id: p.id,
      title: p.name.ko,
      facilityId: p.id,
      value: r.value,
      method: r.method,
      observedAt: new Date(t).toISOString(),
    };
  });
  if (new Set(items.map((i) => i.id)).size !== items.length)
    throw Error("구역 중복");
  const readings = kind === "parking"
    ? items.filter((i) => i.method === "measured" && now - Date.parse(i.observedAt!) <= 900000)
    : items;
  if (kind === "parking" && !readings.length) return unavailable(kind, data.source);
  const updatedAt =
    readings
      .map((i) => i.observedAt!)
      .sort()
      .at(-1) ?? null;
  return {
    source: data.source,
    items: readings,
    updatedAt,
    state: !readings.length
      ? "published"
      : readings.some((i) => now - Date.parse(i.observedAt!) > 900000)
        ? "stale"
        : readings.some((i) => i.method === "estimated")
          ? "published"
          : "live",
  };
}
