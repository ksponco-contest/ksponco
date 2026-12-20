import { ASSUMED_RUN, WALK_SPEED, runMinutes, showtimesOn } from "./egress.ts";
import type { EgressRoute } from "./egress.ts";

/**
 * 공연 하나가 지금 공원 어디에 사람을 두는지에 대한 추정.
 *
 * 관측값은 없다. 공식 공연 일정(시작 시각·길이)과 공연장 좌석 수, 미리 계산한
 * 공연장↔역 출구·주차장 보행 경로만으로 계산하므로 네트워크를 쓰지 않는다.
 * 아래 상수는 모두 검증하지 않은 어림값이라 이름을 붙여 드러내 둔다.
 */

export interface VenueInfo {
  name: string;
  /** 좌석 수(공식 시설 안내). 야외는 어림값. */
  seats: number;
  /** 야외면 공연 중에도 관객이 지도 위에 보인다. */
  outdoor: boolean;
}
export const VENUES: Record<string, VenueInfo> = {
  venue_kspodome: { name: "KSPO DOME", seats: 15000, outdoor: false },
  venue_handball: { name: "티켓링크 라이브 아레나", seats: 5003, outdoor: false },
  // 고정 2,432석 + 플로어 500~600석
  venue_hall: { name: "올림픽홀", seats: 2950, outdoor: false },
  venue_art: { name: "우리금융아트홀", seats: 1184, outdoor: false },
  // ponytail: 좌석이 없는 야외 무대라 어림값이다.
  venue_stage: { name: "88호수 수변무대", seats: 2000, outdoor: true },
  lawn_88잔디마당: { name: "88마당", seats: 10000, outdoor: true },
};

/** 좌석 대비 실제 관객 비율. */
export const OCCUPANCY = 0.85;
/** 공연 시작 몇 분 전부터 관객이 도착하는지. 도착은 이 구간에 고르게 퍼진다. */
export const ARRIVE_WINDOW = 120;
/** 입장 시작(시작 몇 분 전). 그전에 온 관객은 공연장 앞에서 기다린다. */
export const DOORS_OPEN = 60;
/** 공연이 끝나고 관객이 모두 건물을 빠져나오는 데 걸리는 분. */
export const EMPTYING = 20;
/** 퇴장 관객 중 지하철로 가는 몫. 나머지는 주차장으로 간다. */
export const TRANSIT_SHARE = 0.75;

export type Phase = "arrive" | "show" | "leave";
export interface Gathering {
  venue: string;
  name: string;
  title: string;
  phase: Phase;
  /** 서울 시각, 자정부터 분 */
  startsAt: number;
  endsAt: number;
  attendees: number;
  /** 건물 안. 지도에 그리지 않는다. */
  inside: number;
  /** 공연장 앞(대기 줄, 야외 공연 관람). */
  atVenue: number;
  /**
   * 걷는 사람이 있는 구간. 공연장에서 from~to m 사이에 1m당 perMeter명.
   * perMeter는 관객 전체 기준이고, 경로마다 routeShares의 몫을 곱한다.
   */
  walk: { from: number; to: number; perMeter: number } | null;
}

/** 한국은 일광절약시간이 없어 9시간을 더하면 서울 날짜와 시각이 된다. */
export function seoulClock(now: Date) {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return {
    date: k.toISOString().slice(0, 10),
    minutes: k.getUTCHours() * 60 + k.getUTCMinutes(),
  };
}

function phaseOf(
  t: number,
  start: number,
  run: number,
  attendees: number,
  outdoor: boolean,
): Omit<Gathering, "venue" | "name" | "title"> | null {
  const end = start + run;
  const base = { startsAt: start, endsAt: end, attendees };
  if (t >= start - ARRIVE_WINDOW && t < start) {
    const arrived = (t - (start - ARRIVE_WINDOW)) / ARRIVE_WINDOW;
    const entered = Math.min(arrived, Math.max(0, (t - (start - DOORS_OPEN)) / DOORS_OPEN));
    const waiting = attendees * (arrived - entered);
    const seated = attendees * entered;
    return {
      ...base,
      phase: "arrive",
      inside: outdoor ? 0 : seated,
      atVenue: waiting + (outdoor ? seated : 0),
      // 도착이 고르게 이어지므로 역에서 공연장까지 길 전체에 같은 밀도로 있다.
      walk: { from: 0, to: Infinity, perMeter: attendees / ARRIVE_WINDOW / WALK_SPEED },
    };
  }
  if (t >= start && t < end)
    return {
      ...base,
      phase: "show",
      inside: outdoor ? 0 : attendees,
      atVenue: outdoor ? attendees : 0,
      walk: null,
    };
  // 공연장에서 tau분 전부터 EMPTYING분 동안 고르게 나온 사람들이 WALK_SPEED로 걷는다.
  // 맨 앞은 tau분만큼, 맨 뒤는 (tau - EMPTYING)분만큼 걸어간 자리에 있다.
  // 경로 끝(역·주차장)에 닿은 사람은 공원을 떠난 것으로 본다.
  const tau = t - end;
  if (tau >= 0 && tau < EMPTYING + 40) {
    const still = Math.max(0, 1 - tau / EMPTYING) * attendees;
    return {
      ...base,
      phase: "leave",
      inside: outdoor ? 0 : still,
      atVenue: outdoor ? still : 0,
      walk: {
        from: Math.max(0, tau - EMPTYING) * WALK_SPEED,
        to: tau * WALK_SPEED,
        perMeter: attendees / EMPTYING / WALK_SPEED,
      },
    };
  }
  return null;
}

/**
 * 지금 진행 중인 공연 단계들. 일정 문장에서 그날 시작 시각을 읽지 못한 공연은
 * 추정하지 않는다. 기간만 걸쳐 있고 공연이 없는 요일을 붐비게 그리지 않기 위해서다.
 */
type ScheduledEvent = {
  id?: string;
  title?: string;
  facilityId?: string;
  start?: string;
  end?: string;
  time?: string;
  duration?: string;
};

/** 한 날짜에 열리는 회차. 시작 시각을 읽은 회차만 있다. */
export interface Showing {
  venue: string;
  name: string;
  title: string;
  /** 서울 시각, 자정부터 분 */
  startsAt: number;
  endsAt: number;
  attendees: number;
  outdoor: boolean;
}

/**
 * 그날의 회차 전부. 히트맵과 막차런이 같은 목록을 보도록 한 곳에서 만든다.
 * 일정 문장에서 그날 시작 시각을 읽지 못한 공연은 넣지 않는다.
 */
export function showingsOn(events: ScheduledEvent[], date: string): Showing[] {
  const out: Showing[] = [];
  for (const event of events) {
    const venue = event.facilityId && VENUES[event.facilityId];
    if (!venue || !event.start || !event.end) continue;
    if (event.start > date || event.end < date) continue;
    const run = runMinutes(event) ?? ASSUMED_RUN;
    const attendees = Math.round(venue.seats * OCCUPANCY);
    for (const start of showtimesOn(event, date))
      out.push({
        venue: event.facilityId!,
        name: venue.name,
        title: event.title ?? "",
        startsAt: start,
        endsAt: start + run,
        attendees,
        outdoor: venue.outdoor,
      });
  }
  return out;
}

export function crowdScenario(events: ScheduledEvent[], now: Date): Gathering[] {
  const { date, minutes } = seoulClock(now);
  return showingsOn(events, date).flatMap((show) => {
    const phase = phaseOf(
      minutes,
      show.startsAt,
      show.endsAt - show.startsAt,
      show.attendees,
      show.outdoor,
    );
    return phase
      ? [{ venue: show.venue, name: show.name, title: show.title, ...phase }]
      : [];
  });
}

/**
 * 공연장에서 나가는 관객이 각 경로를 고르는 몫. 지하철·주차 몫을 나눈 뒤,
 * 같은 종류 안에서는 가까운 곳일수록 많이 간다(거리 제곱에 반비례).
 */
export function routeShares(routes: EgressRoute[], venue: string) {
  const mine = routes.filter((r) => r.venue === venue && r.points.length > 1);
  const pull = (r: EgressRoute) => 1 / Math.max(100, r.meters) ** 2;
  const total = { exit: 0, parking: 0 };
  for (const r of mine) total[r.kind] += pull(r);
  const hasParking = total.parking > 0,
    hasExit = total.exit > 0;
  return mine.map((route) => {
    const kindShare =
      route.kind === "exit"
        ? hasParking ? TRANSIT_SHARE : 1
        : hasExit ? 1 - TRANSIT_SHARE : 1;
    return { route, share: (kindShare * pull(route)) / total[route.kind] };
  });
}

/** 퇴장 관객이 가장 많이 향하는 역 이름("올림픽공원역"). */
export function mainStation(routes: EgressRoute[], venue: string) {
  const byStation = new Map<string, number>();
  for (const { route, share } of routeShares(routes, venue)) {
    if (route.kind !== "exit") continue;
    const name = route.targetName.replace(/\s*\d+번\s*출구$/, "");
    byStation.set(name, (byStation.get(name) ?? 0) + share);
  }
  return [...byStation].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const clock = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const people = (n: number) =>
  n >= 10000 ? `약 ${(n / 10000).toFixed(1)}만 명` : `약 ${Math.round(n / 100) * 100}명`;

/** 지도 범례에 붙이는 추정 근거 한 줄. */
export function describeGathering(g: Gathering, routes: EgressRoute[] | null) {
  if (g.phase === "arrive")
    return `${g.name} ${clock(g.startsAt)} 공연 · 입장 대기와 도착 동선`;
  if (g.phase === "show")
    return VENUES[g.venue]?.outdoor
      ? `${g.name} 공연 중 · 관객 ${people(g.attendees)} 야외`
      : `${g.name} 공연 중 · 관객 ${people(g.attendees)} 실내(지도 제외)`;
  const station = routes && mainStation(routes, g.venue);
  return `${g.name} ${clock(g.endsAt)} 종료 · ${station ? station + " 방향 " : ""}퇴장 동선`;
}

/** 단계가 바뀌거나 인원이 의미 있게 달라질 때만 바뀌는 값. 다시 그릴지 정하는 데 쓴다. */
export function scenarioKey(gatherings: Gathering[]) {
  return gatherings
    .map((g) =>
      [
        g.venue,
        g.phase,
        Math.round(g.inside / 50),
        Math.round(g.atVenue / 50),
        g.walk ? Math.round(g.walk.from / 40) + "-" + Math.round(Math.min(g.walk.to, 1e5) / 40) : "",
      ].join(":"),
    )
    .join("|");
}
