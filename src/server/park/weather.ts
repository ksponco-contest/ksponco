import { PARK, isParkNight } from "@/lib/park/daylight";
import type { Entry, Feed } from "@/features/visit/types";

// Olympic Park (KSPO DOME) in the KMA 5 km forecast grid. Computed from the park
// origin with the KMA Lambert conformal conic conversion; Seoul City Hall gives
// the published (60, 127) with the same formula.
const GRID = { nx: 62, ny: 126 };
const KMA = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/";

type Sky = NonNullable<Entry["sky"]>;

/** KST wall-clock parts of `date` shifted back by `minutes`. */
function kst(date: Date, minutes: number) {
  const t = new Date(date.getTime() + 9 * 3600000 - minutes * 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    day: `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`,
    hour: pad(t.getUTCHours()),
  };
}

async function kmaItems(
  operation: string,
  base: { day: string; time: string },
  key: string,
) {
  const query = new URLSearchParams({
    pageNo: "1",
    numOfRows: "60",
    dataType: "JSON",
    base_date: base.day,
    base_time: base.time,
    nx: String(GRID.nx),
    ny: String(GRID.ny),
  });
  // serviceKey is already URL-encoded as issued by data.go.kr.
  const response = await fetch(
    `${KMA}${operation}?serviceKey=${key}&${query}`,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) throw Error("기상청 응답 오류");
  const body = await response.json();
  const items = body?.response?.body?.items?.item;
  if (!Array.isArray(items)) throw Error("기상청 자료 없음");
  return items as {
    category: string;
    obsrValue?: string;
    fcstValue?: string;
    fcstTime?: string;
  }[];
}

// 기상청 단기예보 조회서비스: 초단기실황(기온·습도·강수형태) + 초단기예보(하늘상태).
async function kmaWeather(key: string): Promise<Feed> {
  const now = new Date();
  // 실황은 매시 정각 자료가 40분쯤, 예보는 매시 30분 자료가 45분쯤 올라온다.
  const ncstBase = kst(now, 40),
    fcstBase = kst(now, 45);
  const [observed, forecast] = await Promise.all([
    kmaItems(
      "getUltraSrtNcst",
      { day: ncstBase.day, time: ncstBase.hour + "00" },
      key,
    ),
    kmaItems(
      "getUltraSrtFcst",
      { day: fcstBase.day, time: fcstBase.hour + "30" },
      key,
    ),
  ]);
  const value = (category: string) =>
    observed.find((i) => i.category === category)?.obsrValue;
  const nextSky = forecast
    .filter((i) => i.category === "SKY")
    .sort((a, b) => (a.fcstTime! < b.fcstTime! ? -1 : 1))[0]?.fcstValue;
  const rain = Number(value("PTY") ?? 0);
  const sky: Sky =
    rain === 3 || rain === 7
      ? "snow"
      : rain > 0
        ? "rain"
        : nextSky === "4"
          ? "overcast"
          : nextSky === "3"
            ? "cloudy"
            : "clear";
  return weatherFeed("기상청 초단기실황·예보", {
    sky,
    temperature: Number(value("T1H")),
    humidity: Number(value("REH")),
  });
}

// Fallback without a key: Open-Meteo current conditions (WMO weather codes).
async function openMeteoWeather(): Promise<Feed> {
  const query = new URLSearchParams({
    latitude: String(PARK.latitude),
    longitude: String(PARK.longitude),
    current: "temperature_2m,relative_humidity_2m,weather_code",
    timezone: "Asia/Seoul",
  });
  const response = await fetch(
    "https://api.open-meteo.com/v1/forecast?" + query,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) throw Error("Open-Meteo 응답 오류");
  const { current } = await response.json();
  const code = Number(current?.weather_code);
  const sky: Sky = [71, 73, 75, 77, 85, 86].includes(code)
    ? "snow"
    : code >= 51
      ? "rain"
      : code === 3 || code === 45 || code === 48
        ? "overcast"
        : code === 1 || code === 2
          ? "cloudy"
          : "clear";
  return weatherFeed("Open-Meteo", {
    sky,
    temperature: Number(current?.temperature_2m),
    humidity: Number(current?.relative_humidity_2m),
  });
}

const labels: Record<Sky, string> = {
  clear: "맑음",
  cloudy: "구름 많음",
  overcast: "흐림",
  rain: "비",
  snow: "눈",
};

function weatherFeed(
  source: string,
  {
    sky,
    temperature,
    humidity,
  }: { sky: Sky; temperature: number; humidity: number },
): Feed {
  if (!Number.isFinite(temperature)) throw Error("기온 자료 없음");
  return {
    items: [
      {
        id: "now",
        title: labels[sky],
        sky,
        temperature: Math.round(temperature * 10) / 10,
        humidity: Number.isFinite(humidity) ? Math.round(humidity) : undefined,
        // 해가 지평선 아래면 밤 아이콘을 쓴다(대기 굴절 보정 -0.833°).
        night: isParkNight(new Date()),
      },
    ],
    source,
    updatedAt: new Date().toISOString(),
    state: "live",
  };
}

export function weather(): Promise<Feed> {
  const key = process.env.PARK_KMA_SERVICE_KEY;
  return key ? kmaWeather(key) : openMeteoWeather();
}
