export interface SubwayPath {
  departAt: string;
  arriveAt: string;
  minutes: number;
  transfers: string[];
  legs: {
    from: string;
    to: string;
    line: string;
    direction: string;
    train: string;
    departAt: string;
    arriveAt: string;
  }[];
}

const clock = (value: string) => value.slice(0, 5);
const secondsOf = (value: string) => {
  const [hours, minutes, seconds = 0] = value.split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};
const queryClock = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");

export function parseSubwayPath(body: any): SubwayPath | null {
  // The operator fills an arrival time on only some stops, so requiring one
  // would throw away the stations a journey actually starts from. A stop with
  // a departure was ridden through; its arrival is the next stop's departure.
  const rides = (body?.paths ?? []).filter(
    (path: any) => path.trainno && path.trainDptreTm,
  );
  if (!rides.length) return null;
  const legs: SubwayPath["legs"] = [];
  rides.forEach((ride: any, index: number) => {
    const arrival =
      ride.trainArvlTm ?? rides[index + 1]?.trainDptreTm ?? ride.trainDptreTm;
    const previous = legs.at(-1);
    if (previous && previous.train === ride.trainno) {
      previous.to = ride.arvlStn.stnNm;
      previous.arriveAt = clock(arrival);
    } else {
      legs.push({
        from: ride.dptreStn.stnNm,
        to: ride.arvlStn.stnNm,
        line: ride.dptreStn.lineNm,
        direction: ride.upbdnbSe,
        train: ride.trainno,
        departAt: clock(ride.trainDptreTm),
        arriveAt: clock(arrival),
      });
    }
  });
  return {
    departAt: legs[0].departAt,
    arriveAt: legs.at(-1)!.arriveAt,
    minutes: Math.round((body.totalReqHr / 60) * 10) / 10,
    transfers: (body.trfstnNms ?? []).map((item: any) => item.stnNm),
    legs,
  };
}

async function pathAt(
  key: string,
  { from, to, date, time }: { from: string; to: string; date: string; time: string },
  fetcher: typeof fetch,
) {
  const values = [from, to, `${date} ${time}`, "duration", "", "", "Y"]
    .map(encodeURIComponent)
    .join("/");
  const response = await fetcher(
    `http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/getShtrmPath/1/200/${values}`,
    // Every other server module here bounds its upstream call, and this one
    // makes the most of them: without a limit one slow reply hangs the request.
    { signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw Error(`지하철 경로 API HTTP ${response.status}`);
  const data = await response.json();
  if (data.header?.resultCode !== "00")
    throw Error(`지하철 경로 API 오류: ${data.header?.resultCode ?? "응답 없음"}`);
  return parseSubwayPath(data.body);
}

/**
 * The journey a visitor standing on the platform at `time` actually gets: the
 * operator answers with the first one leaving at or after it, transfers and
 * all. One call. The API refuses 24:xx, so callers keep `time` before midnight.
 */
export function findSubwayPathAt(
  key: string,
  input: { from: string; to: string; date: string; time: string },
  fetcher: typeof fetch = fetch,
) {
  return pathAt(key, input, fetcher);
}

export async function findLatestSubwayPath(
  key: string,
  input: { from: string; to: string; date: string },
  fetcher: typeof fetch = fetch,
) {
  // Asking for a journey at T returns the earliest one departing at or after
  // it, so "is there still a way home at T" can only go from true to false as T
  // grows. That makes the boundary findable by halving the evening instead of
  // walking down it, which is the difference between four calls and sixteen —
  // and the upstream quota is counted per call.
  const SLOT = 15;
  const LATEST = 23 * 60 + 59;
  const slots = Math.floor((LATEST - 20 * 60) / SLOT);
  const tried = new Map<number, SubwayPath | null>();
  const at = async (slot: number) => {
    if (!tried.has(slot))
      tried.set(
        slot,
        await pathAt(
          key,
          { ...input, time: queryClock((LATEST - slot * SLOT) * 60) },
          fetcher,
        ),
      );
    return tried.get(slot)!;
  };
  let low = 0,
    high = slots;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (await at(middle)) high = middle;
    else low = middle + 1;
  }
  let route = await at(low);
  if (!route) return null;

  // shortcut: the API rejects 24:xx searches, so an after-midnight result is
  // already the last searchable service. Revisit if an arrival-time API opens.
  // Four steps is enough to cross one slot; more would be paying the quota to
  // rediscover what the search above already bounded.
  for (let attempts = 0; attempts < 4; attempts++) {
    const departure = secondsOf(route.departAt + ":00");
    if (departure < 4 * 3600) break;
    const later = await pathAt(
      key,
      { ...input, time: queryClock(departure + 11) },
      fetcher,
    );
    if (!later || secondsOf(later.departAt + ":00") <= departure) break;
    route = later;
  }
  return route;
}
