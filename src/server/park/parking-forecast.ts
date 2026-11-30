/**
 * 올림픽공원 주차장 예상 이용률(한국체육산업개발 온라인 서비스 화면).
 * https://www.ksponco.or.kr/online/main/parking.do
 *
 * 공연이 있는 날만 30분 단위 예상 이용률(동2·남2·북2문 합계)과 그날 공연을 낸다.
 * 공단이 공연 일정에 맞춰 가끔 고치는 표라서 자주 받을 이유가 없다.
 * - 서버: 3시간에 한 번만 받고, 실패하면 마지막으로 받은 표를 그대로 낸다.
 * - 라우트: CDN이 1시간 동안 대신 답한다(route.ts).
 */
const page = "https://www.ksponco.or.kr/online/main/parking.do";

export interface ParkingForecastDay {
  date: string;
  events: { title: string; time: string; place: string }[];
  /** 30분 단위. rate가 null이면 그 시각 예측이 비어 있다. */
  slots: { time: string; rate: number | null }[];
}
export interface ParkingForecast {
  source: string;
  checkedAt: string;
  /** 동2·남2·북2문 주차 가능 대수(화면 표기). */
  capacity: number | null;
  days: ParkingForecastDay[];
}

const text = (html: string) =>
  html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** 날짜 선택지. 첫 화면의 select에 공연이 있는 날만 나온다. */
export function parseDates(html: string): string[] {
  return [...html.matchAll(/<option value="(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]);
}

export function parseCapacity(html: string): number | null {
  const m = /주차 중\s*\/\s*([\d,]+)\s*대\s*가능/.exec(text(html));
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

/** 한 날짜 화면에서 그날 공연과 30분 단위 예상 이용률을 읽는다. */
export function parseDay(html: string, date: string): ParkingForecastDay {
  // 주석으로 막아 둔 예시 행(산타와 빈양말 등)은 읽지 않는다.
  const live = html.replace(/<!--[\s\S]*?-->/g, "");
  const events: ParkingForecastDay["events"] = [];
  const info = live.split('class="parking_prediction"')[0];
  for (const row of info.matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>/g))
    events.push({ title: text(row[1]), time: text(row[2]), place: text(row[3]) });
  const table = live.split('class="parking_prediction"')[1] ?? "";
  const slots: ParkingForecastDay["slots"] = [];
  for (const row of table.matchAll(/<th>\s*(\d{4}-\d{2}-\d{2})[^<]*?(\d{2}:\d{2}):\d{2}\s*<\/th>\s*(?:<td[^>]*>\s*(\d+)\s*%\s*<\/td>)?/g))
    if (row[1] === date) slots.push({ time: row[2], rate: row[3] ? Number(row[3]) : null });
  return { date, events, slots };
}

async function get(body?: URLSearchParams) {
  const res = await fetch(page, {
    method: body ? "POST" : "GET",
    body,
    headers: { "User-Agent": "Mozilla/5.0", Accept: "text/html" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Error("주차 예상 이용률 응답 오류");
  return res.text();
}

const TTL = 3 * 3600_000,
  RETRY = 10 * 60_000;
let saved: { until: number; data: ParkingForecast | null } | undefined;
let flight: Promise<ParkingForecast | null> | undefined;

async function load(): Promise<ParkingForecast | null> {
  const first = await get();
  const dates = parseDates(first).slice(0, 7);
  const days = await Promise.all(
    dates.map(async (date, i) =>
      parseDay(i === 0 && first.includes(`value="${date}" selected`) ? first : await get(new URLSearchParams({ selectdate: date })), date),
    ),
  );
  return {
    source: "한국체육산업개발 주차장 예상 이용률",
    checkedAt: new Date().toISOString(),
    capacity: parseCapacity(first),
    days: days.filter((d) => d.slots.length),
  };
}

export async function parkingForecast(): Promise<ParkingForecast | null> {
  if (saved && saved.until > Date.now()) return saved.data;
  flight ??= load()
    .then((data) => {
      saved = { until: Date.now() + TTL, data };
      return data;
    })
    .catch(() => {
      // 공단 화면이 안 열리면 마지막 표를 계속 쓰고 10분 뒤에 다시 시도한다.
      saved = { until: Date.now() + RETRY, data: saved?.data ?? null };
      return saved.data;
    })
    .finally(() => {
      flight = undefined;
    });
  return flight;
}
