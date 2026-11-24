import snapshot from "./schedule-snapshot.json";
import { seoulDate, type Entry, type Feed } from "@/features/visit/types";
const places = [
  ["체조경기장", "venue_kspodome"],
  ["KSPO DOME", "venue_kspodome"],
  ["올림픽홀", "venue_hall"],
  ["핸드볼", "venue_handball"],
  ["라이브 아레나", "venue_handball"],
  ["우리금융", "venue_art"],
  ["수변무대", "venue_stage"],
  ["88잔디", "lawn_88잔디마당"],
];
function normalize(rows: unknown[]): Entry[] {
  return rows
    .map((row) => {
      if (!row || typeof row !== "object") throw Error("공연 형식 오류");
      const r = row as Record<string, unknown>;
      const str = (key: string) =>
        typeof r[key] === "string"
          ? String(r[key])
              .replace(/<[^>]*>/g, " ")
              .trim()
          : "";
      if (
        !r.evtSeq ||
        !str("title") ||
        !/^\d{4}-\d{2}-\d{2}$/.test(str("beginDt")) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(str("endDt"))
      )
        throw Error("공연 필드 누락");
      const place = str("plc").replace(/^올림픽공원\s*/, "");
      return {
        id: "event_" + r.evtSeq,
        title: str("title"),
        place,
        facilityId: places.find(([label]) => place.includes(label))?.[1],
        start: str("beginDt"),
        end: str("endDt"),
        time: str("tm"),
        age: str("seeAge"),
        duration: str("ndTm"),
        price: str("tktPrc"),
        url:
          "https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoView.es?mid=a20301010100&evtSeq=" +
          encodeURIComponent(String(r.evtSeq)),
      };
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}
const source = "올림픽공원 공식 공연 일정";
export function savedEvents(): Feed {
  return {
    items: normalize(snapshot.rows),
    state: "stale",
    source,
    updatedAt: snapshot.checkedAt,
    message: "공식 일정 연결 지연 · 마지막 확인본",
  };
}
export async function events(): Promise<Feed> {
  const today = seoulDate(),
    next = new Date(today.slice(0, 7) + "-15T12:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + 1);
  const batches = await Promise.all(
    [today, seoulDate(next)].map(async (d) => {
      const res = await fetch(
        "https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListTextAjax.es",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nowYM: d.slice(0, 7).replace("-", ""),
            plcCd: "",
          }),
          signal: AbortSignal.timeout(6000),
          cache: "no-store",
        },
      );
      if (!res.ok) throw Error("공식 일정 응답 오류");
      const data = await res.json();
      if (!Array.isArray(data[0])) throw Error("공식 일정 형식 오류");
      return normalize(data[0]);
    }),
  );
  return {
    items: [
      ...new Map(batches.flat().map((item) => [item.id, item])).values(),
    ].sort((a, b) => a.start!.localeCompare(b.start!)),
    state: "published",
    updatedAt: new Date().toISOString(),
    source,
  };
}
