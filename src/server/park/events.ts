import snapshot from "./schedule-snapshot.json";
import { seoulDate, type Entry, type Feed } from "@/features/visit/types";
const officialSite = "https://www.ksponco.or.kr/olympicpark";
const places = [
  ["체조경기장", "venue_kspodome"],
  ["KSPO DOME", "venue_kspodome"],
  ["뮤즈라이브", "facility_muse_live"],
  ["올림픽홀", "venue_hall"],
  ["핸드볼", "venue_handball"],
  ["라이브 아레나", "venue_handball"],
  ["우리금융", "venue_art"],
  ["수변무대", "venue_stage"],
  ["88잔디", "lawn_88잔디마당"],
];

function descriptionText(value: unknown) {
  if (typeof value !== "string") return undefined;
  // The description is displayed as text. Preserve its paragraph breaks.
  return value
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\b[^>]*>|<\/(?:p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (entity) =>
      ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'" })[entity]!,
    )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n") || undefined;
}

function httpsLink(value: unknown) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    return undefined;
  }
}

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
      const fileName = typeof r.fileNm === "string" ? r.fileNm.trim() : "";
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
        imageUrl: /^[\w-]+\.(?:gif|jpe?g|png|webp|avif)$/i.test(fileName)
          ? officialSite + "/attachFiles/eventInfo/" + fileName
          : undefined,
        description: descriptionText(r.content),
        organizer: str("spns") || undefined,
        contact: str("nqry") || undefined,
        detailsUrl: r.evtLinkYn === "Y" ? httpsLink(r.evtLink) : undefined,
        url:
          officialSite + "/eventInfo/eventInfoView.es?mid=a20301010100&evtSeq=" +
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
/** 공식 일정 한 달치(YYYYMM). */
async function month(ym: string) {
  const res = await fetch(officialSite + "/eventInfo/eventInfoListTextAjax.es", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nowYM: ym, plcCd: "" }),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!res.ok) throw Error("공식 일정 응답 오류");
  const data = await res.json();
  if (!Array.isArray(data[0])) throw Error("공식 일정 형식 오류");
  return normalize(data[0]);
}

/** 오늘 기준 몇 달 전 달의 YYYYMM. */
function monthsAgo(today: string, n: number) {
  const d = new Date(today.slice(0, 7) + "-15T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7).replace("-", "");
}

/** 끝난 공연을 되돌아볼 기간(달). 인연 글은 이 안의 공연을 고른다. */
export const PAST_MONTHS = 3;

/**
 * 지난 3개월 안에 끝난 공연. 최근에 끝난 것부터.
 * 지난 일정은 바뀌지 않아 12시간 동안 다시 묻지 않는다. 실패하면 마지막 목록을 그대로 쓴다.
 */
let past: { until: number; items: Entry[] } | undefined;
let pastFlight: Promise<Entry[]> | undefined;
export async function pastEvents(): Promise<Entry[]> {
  if (past && past.until > Date.now()) return past.items;
  pastFlight ??= (async () => {
    const today = seoulDate();
    const from = (() => {
      const d = new Date(today + "T12:00:00Z");
      d.setUTCMonth(d.getUTCMonth() - PAST_MONTHS);
      return d.toISOString().slice(0, 10);
    })();
    const batches = await Promise.all(
      Array.from({ length: PAST_MONTHS + 1 }, (_, i) => month(monthsAgo(today, i))),
    );
    const items = [...new Map(batches.flat().map((item) => [item.id, item])).values()]
      .filter((e) => e.end! < today && e.end! >= from)
      .sort((a, b) => b.end!.localeCompare(a.end!));
    past = { until: Date.now() + 12 * 3600_000, items };
    return items;
  })()
    .catch(() => {
      past = { until: Date.now() + 10 * 60_000, items: past?.items ?? [] };
      return past.items;
    })
    .finally(() => {
      pastFlight = undefined;
    });
  return pastFlight;
}

export async function events(): Promise<Feed> {
  const today = seoulDate(),
    next = new Date(today.slice(0, 7) + "-15T12:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + 1);
  const batches = await Promise.all(
    [today, seoulDate(next)].map(async (d) => {
      const res = await fetch(
        officialSite + "/eventInfo/eventInfoListTextAjax.es",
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
