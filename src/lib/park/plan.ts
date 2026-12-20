import {
  lastTrainFor,
  leaveBy,
  minutesOf,
  resolveDeadline,
  serviceMinutesOf,
  timetableCovers,
  walkMinutes,
  withoutBacktracks,
  EGRESS_DELAY,
  TERMINAL_BUFFER,
  type EgressRoute,
  type LastTrainTable,
  type ServiceDay,
} from "./egress.ts";
import {
  EMPTYING,
  OCCUPANCY,
  VENUES,
  routeShares,
  type Showing,
} from "./crowd-scenario.ts";

/**
 * 막차런의 판단 전부. 화면(모바일 탭과 3D 창)은 이 함수의 결과를 그리기만 한다.
 * 같은 입력이면 어느 화면이든 같은 답이 나오도록 판단을 컴포넌트 밖에 둔다.
 * 네트워크도 시계도 쓰지 않는다. 필요한 값은 모두 인자로 받는다.
 */

export type Mode = "기차" | "고속버스" | "지하철";

export interface Leg {
  from: string;
  to: string;
  line: string;
  direction: string;
  train: string;
  departAt: string;
  arriveAt: string;
}

/** Rides to the city's departure points, measured by scripts/park/transit.mjs. */
export interface TransitTable {
  source: string;
  checkedAt: string;
  terminals: {
    id: string;
    station: string;
    label: string;
    note?: string;
    kind: "train" | "bus";
  }[];
  rides: {
    station: string;
    terminal: string;
    minutes: number;
    transfers: number;
    transferStations?: string[];
    via?: "api" | "estimate";
    legs?: Leg[];
  }[];
  stations: string[];
  journeys: {
    station: string;
    destination: string;
    minutes: number;
    transfers: 0;
    line: number;
    direction: string;
  }[];
}
export type Terminal = TransitTable["terminals"][number];

/** 서울교통공사 최단경로(OA-22724)로 그 날짜에 찾은 가장 늦은 경로. */
export interface OfficialSubwayRoute {
  from: string;
  path: {
    departAt: string;
    arriveAt: string;
    minutes: number;
    transfers: string[];
    legs: Leg[];
  };
}

/** "올림픽공원역 3번 출구" is a way into 올림픽공원, the station transit names. */
export const parkStationName = (exitName: string) => exitName.split("역")[0];

/**
 * Slack below which the advice is "leave as soon as it ends". A curtain call or
 * encore eats the first minutes after the listed end, so a few minutes of slack
 * on paper is none in the hall.
 * ponytail: a chosen policy, not a measured one — tune it against real exits.
 */
export const TIGHT_SLACK = 15;

/**
 * ok: time to spare · tight: leave as it ends · early: leave before it ends.
 * unknown: the timetable for that night cannot be confirmed.
 */
export type Status = "ok" | "tight" | "early" | "unknown";

export type Binding = "deadline" | "lastSubway";
/**
 * Whether the subway to a train or coach terminal was confirmed for the night.
 * n/a: subway mode, where the subway is the deadline itself · ok: confirmed ·
 * pending: still asking · failed: the lookup failed · none: the operator found
 * no evening path from this station · late / midnight: see below.
 */

/** 공원 역 하나에서 정해진 시각에 탔을 때의 공식 경로 조회 결과. */
export type Boarding =
  | { at: string; path: OfficialSubwayRoute["path"] | null }
  | "pending"
  | "failed";
export type SubwayCheck =
  | "n/a"
  | "ok"
  | "pending"
  | "failed"
  | "none"
  /** 표 기준 시각에 타면 터미널에 늦게 닿는다. */
  | "late"
  /** 탑승이 자정을 넘어 공식 조회(24시 이후 미지원)로 확인할 수 없다. */
  | "midnight";

export const statusOf = (slack: number): Exclude<Status, "unknown"> =>
  slack < 0 ? "early" : slack < TIGHT_SLACK ? "tight" : "ok";

export interface PlanInput {
  mode: Mode;
  /** 공연 날짜(YYYY-MM-DD). 시간표가 그날을 보증하는지 판단한다. */
  date: string;
  /** 이 공연장에서 걸어갈 수 있는 역 출구 경로. */
  candidates: EgressRoute[];
  transit: TransitTable | null;
  trains: LastTrainTable | null;
  /** 지하철 모드에서 그 날짜로 조회한 공식 경로. 아직 없거나 실패면 null. */
  subwayRoutes: OfficialSubwayRoute[] | null;
  /** 공식 경로 조회가 진행 중이다. 끝나기 전에는 확인 불가로 단정하지 않는다. */
  subwayPending?: boolean;
  /** 공식 경로 조회가 실패했다. */
  subwayFailed?: boolean;
  /** 기차·버스 모드에서 boardingQueries가 고른 역별 탑승 시각 조회 결과. */
  boardings?: Record<string, Boarding>;
  /** 기차·고속버스 모드에서 고른 터미널. */
  terminal?: Terminal;
  /** 방문객이 넣은 기차·버스 출발 시각("23:10"). */
  departure: string;
  destinationStation?: string;
  day: ServiceDay;
  /** 공연이 끝나는 시각, 자정부터 분. */
  endsAt: number;
  /** 공원 도보 이용 종료 시각("22:00"). */
  closes: string;
  /**
   * 그날 회차 목록과 공원 전체 퇴장 경로. 일정 피드를 믿을 수 없으면 null이고,
   * 그때는 기본 퇴장 시간으로 계산하고 "혼잡 미반영"으로 알린다.
   */
  crowd?: { routes: EgressRoute[]; showings: Showing[] } | null;
}

/** A show letting out on the same night, and how many of its audience share this station. */
export interface CrowdSource {
  name: string;
  title: string;
  endsAt: number;
  people: number;
}

/**
 * Minutes from seat to park path for a visitor heading to `station`.
 *
 * Built only from the crowd model the heatmap already uses: a full hall takes
 * EMPTYING minutes to empty at an even rate, so the middle of the audience is
 * out after EMPTYING / 2 — the planner's own EGRESS_DELAY. Other shows letting
 * out towards the same station push this visitor back through that crowd; when
 * they bring as many people as this show does, the visitor leaves like the last
 * of the audience, EMPTYING minutes on. Two shows overlap fully when they end
 * together and not at all EMPTYING minutes apart.
 *
 * This show's own crowd is already in the base, so only other shows add to it,
 * and the result is max(base, crowded) rather than a sum, so the same crowd is
 * never counted twice. Every number here is an untested estimate.
 */
export function crowdEgress(
  crowd: NonNullable<PlanInput["crowd"]>,
  venue: string,
  station: string,
  endsAt: number,
) {
  const shareTo = (of: string) =>
    routeShares(crowd.routes, of)
      .filter(({ route }) => route.kind === "exit" && parkStationName(route.targetName) === station)
      .reduce((sum, { share }) => sum + share, 0);
  const seats = VENUES[venue]?.seats;
  const own = seats ? seats * OCCUPANCY * shareTo(venue) : 0;
  if (!own) return null;
  const end = serviceMinutesOf(endsAt);
  const sources: CrowdSource[] = crowd.showings.flatMap((show) => {
    if (show.venue === venue) return [];
    const overlap = Math.max(0, EMPTYING - Math.abs(serviceMinutesOf(show.endsAt) - end)) / EMPTYING;
    const people = Math.round(show.attendees * shareTo(show.venue) * overlap);
    return people > 0
      ? [{ name: show.name, title: show.title, endsAt: show.endsAt, people }]
      : [];
  });
  const others = sources.reduce((sum, s) => sum + s.people, 0);
  const crowded = EMPTYING / 2 + (EMPTYING / 2) * Math.min(1, others / own);
  return {
    minutes: Math.max(EGRESS_DELAY, Math.round(crowded)),
    sources: sources.sort((a, b) => b.people - a.people),
  };
}

export function planLastRun(input: PlanInput) {
  const {
    mode,
    date,
    candidates,
    transit,
    trains,
    subwayRoutes,
    subwayPending = false,
    subwayFailed = false,
    boardings = {},
    terminal,
    departure,
    destinationStation,
    day,
    endsAt,
    closes,
  } = input;
  const subwayMode = mode === "지하철";
  // How long getting out takes, per station, given who else lets out tonight.
  const venue = candidates[0]?.venue;
  const egressCache = new Map<string, ReturnType<typeof crowdEgress>>();
  const egressAt = (station: string) => {
    if (!input.crowd || !venue) return null;
    if (!egressCache.has(station))
      egressCache.set(station, crowdEgress(input.crowd, venue, station, endsAt));
    return egressCache.get(station)!;
  };
  // A stored last train stands for this date only inside its validity window.
  const snapshotCovers = Boolean(trains && timetableCovers(trains.checkedAt, date));

  // A route with no deadline to work back from is dropped rather than carried
  // along half-filled, so everything below has a departure time to show.
  const plans =
    subwayMode && !destinationStation
      ? []
      : candidates
          .flatMap((route) => {
            const station = parkStationName(route.targetName);
            const subway =
              subwayMode && route.station
                ? subwayRoutes?.find((item) => item.from === station)
                : undefined;
            const journey =
              subwayMode && route.station && !subway
                ? transit?.journeys.find(
                    (item) =>
                      item.station === station &&
                      item.destination === destinationStation,
                  )
                : undefined;
            if (subwayMode && !subway && !journey) return [];
            const lastTrain =
              subwayMode && trains && snapshotCovers && route.station && journey
                ? lastTrainFor(trains, {
                    station: route.station,
                    day,
                    line: journey.line,
                    direction: journey.direction,
                    destination: journey.destination,
                  })
                : null;
            // Train and coach deadlines are at their terminal. A subway deadline
            // is already the departure time at this park station.
            const ride =
              terminal && route.station
                ? transit?.rides.find(
                    (r) => r.terminal === terminal.id && station === r.station,
                  )
                : undefined;
            if (terminal && !ride) return [];
            const due = resolveDeadline({
              time: subwayMode ? undefined : departure || undefined,
              lastTrain: subway?.path.departAt ?? lastTrain,
            });
            if (!due) return [];
            const crowd = egressAt(station);
            const egressDelay = crowd?.minutes ?? EGRESS_DELAY;
            const plan = {
              route,
              due,
              ride,
              journey,
              subway,
              /** official: 그 날짜 공식 경로 · snapshot: 유효기간 안 막차표 · ticket: 방문객이 넣은 표 */
              basis: subway
                ? ("official" as const)
                : journey
                  ? ("snapshot" as const)
                  : ("ticket" as const),
              /** 무엇이 나올 시각을 정했나: 표·막차 시각, 또는 터미널행 지하철 막차. */
              binding: "deadline" as Binding,
              /** 기차·버스 모드에서 그날 이 역에서 터미널까지 이어지는 가장 늦은 공식 경로. */
              lastSubway: undefined as OfficialSubwayRoute | undefined,
              subwayCheck: "n/a" as SubwayCheck,
              /** 표 기준 탑승 시각에 조회한 공식 경로. */
              boarded: undefined as
                | { at: string; path: OfficialSubwayRoute["path"] | null }
                | undefined,
              /** 객석에서 공원 길까지 분. 혼잡 미반영이면 기본값. */
              egress: egressDelay,
              /** null이면 혼잡 미반영(일정 피드 불확실 또는 좌석 수 모름). */
              crowd,
              ...leaveBy({
                deadline: due.minutes,
                homeMinutes: ride?.minutes ?? 0,
                route,
                endsAt,
                closes,
                egressDelay,
                // Only a terminal needs crossing; a subway deadline is the
                // train leaving the platform they are already standing on.
                terminalBuffer: terminal ? TERMINAL_BUFFER : 0,
              }),
            };
            if (!terminal || !ride) return [plan];
            const check = terminalCheck(input, station, ride, due.minutes);
            if (check.subwayCheck !== "ok" || !check.lastSubway)
              return [{ ...plan, ...check }];
            // Standing on the platform by the last connection that still makes
            // the ticket is enough: an earlier arrival waits for that train.
            if (check.binding === "lastSubway")
              return [
                {
                  ...plan,
                  ...check,
                  ...leaveBy({
                    deadline: minutesOf(check.lastSubway.path.departAt),
                    homeMinutes: 0,
                    route,
                    endsAt,
                    closes,
                    egressDelay,
                  }),
                },
              ];
            return [{ ...plan, ...check }];
          })
          .map((plan) => ({
            ...plan,
            status:
              plan.subwayCheck === "n/a" || plan.subwayCheck === "ok"
                ? statusOf(plan.slack)
                : ("unknown" as const),
          }))
          // Confirmed answers first; among them the exit you can leave latest
          // for is the one with time to spare.
          .sort(
            (a, b) =>
              Number(a.status === "unknown") - Number(b.status === "unknown") ||
              b.leaveAt - a.leaveAt,
          );

  // Two exits of the same station are the same journey with a different door,
  // not a choice. One per station makes each suggestion a real alternative,
  // and a station the journey only rides back through is no alternative at all.
  const perStation = plans.filter(
    (plan, index) =>
      plans.findIndex(
        (other) =>
          parkStationName(other.route.targetName) ===
          parkStationName(plan.route.targetName),
      ) === index,
  );
  const alternatives = withoutBacktracks(perStation, (plan) => ({
    station: parkStationName(plan.route.targetName),
    stops: (plan.subway?.path.legs ?? plan.ride?.legs ?? []).flatMap((leg) => [
      leg.from,
      leg.to,
    ]),
  }));
  return {
    plans,
    alternatives,
    unconfirmed: plans.length
      ? null
      : unconfirmedOf(input, snapshotCovers, (station) => egressAt(station)?.minutes ?? EGRESS_DELAY),
  };
}

/**
 * Whether the subway to a train or coach terminal gets there by the ticket.
 * `need` is when the terminal must be reached. The night's last connection
 * that arrives by then is a sound deadline on its own; when even it arrives
 * too late, the train boarded at the measured ride's time is asked about.
 */
function terminalCheck(
  input: PlanInput,
  station: string,
  ride: TransitTable["rides"][number],
  due: number,
): {
  subwayCheck: SubwayCheck;
  binding: Binding;
  lastSubway?: OfficialSubwayRoute;
  boarded?: { at: string; path: OfficialSubwayRoute["path"] | null };
} {
  const { subwayRoutes, subwayPending, subwayFailed, boardings = {} } = input;
  const binding = "deadline" as const;
  const lastSubway = subwayRoutes?.find((item) => item.from === station);
  if (!lastSubway)
    return {
      binding,
      subwayCheck: subwayPending
        ? "pending"
        : subwayFailed || !subwayRoutes
          ? "failed"
          : "none",
    };
  const need = serviceMinutesOf(due) - TERMINAL_BUFFER;
  const svc = (clock: string) => serviceMinutesOf(minutesOf(clock));
  if (svc(lastSubway.path.arriveAt) <= need)
    return { binding: "lastSubway", subwayCheck: "ok", lastSubway };
  const query = boardingQuery(station, ride, due);
  if (query.midnight) return { binding, subwayCheck: "midnight", lastSubway };
  // Boarding after the night's last connection leaves no train at all.
  if (query.minutes > svc(lastSubway.path.departAt))
    return { binding, subwayCheck: "late", lastSubway };
  const boarded = boardings[station];
  if (!boarded || boarded === "pending" || boarded.at !== query.at)
    return { binding, subwayCheck: "pending", lastSubway };
  if (boarded === "failed") return { binding, subwayCheck: "failed", lastSubway };
  return {
    binding,
    lastSubway,
    boarded,
    subwayCheck:
      boarded.path && svc(boarded.path.arriveAt) <= need ? "ok" : "late",
  };
}

/** When a visitor heading for `due` has to stand on this station's platform. */
function boardingQuery(station: string, ride: { minutes: number }, due: number) {
  const minutes = Math.floor(serviceMinutesOf(due) - TERMINAL_BUFFER - ride.minutes);
  const clock = `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return { from: station, at: clock, minutes, midnight: minutes >= 1440 };
}

/**
 * The boarding-time lookups planLastRun needs before it can confirm a train or
 * coach plan: one per park station, and only where the night's last connection
 * does not already settle it. The screen fetches these and hands the answers
 * back as `boardings`, so what is asked and how it is judged cannot drift.
 */
export function boardingQueries(input: PlanInput) {
  const { mode, terminal, transit, subwayRoutes, departure } = input;
  if (mode === "지하철" || !terminal || !subwayRoutes || !departure) return [];
  const due = minutesOf(departure);
  const need = serviceMinutesOf(due) - TERMINAL_BUFFER;
  const svc = (clock: string) => serviceMinutesOf(minutesOf(clock));
  return subwayRoutes.flatMap((last) => {
    const ride = transit?.rides.find(
      (r) => r.terminal === terminal.id && r.station === last.from,
    );
    if (!ride || svc(last.path.arriveAt) <= need) return [];
    const query = boardingQuery(last.from, ride, due);
    return query.midnight || query.minutes > svc(last.path.departAt)
      ? []
      : [{ from: query.from, at: query.at }];
  });
}

/**
 * When no deadline can be confirmed, what is still known: how soon each
 * station can be reached on foot after the curtain. Returns null while there
 * is nothing to say yet (no exits, no destination, the lookup still running),
 * so "cannot confirm" is never shown in place of "still checking".
 */
function unconfirmedOf(
  input: PlanInput,
  snapshotCovers: boolean,
  egressFor: (station: string) => number,
) {
  const { mode, candidates, trains, subwayFailed, subwayPending, destinationStation, endsAt } = input;
  if (mode !== "지하철" || !destinationStation || subwayPending || !candidates.length)
    return null;
  const checked = trains?.checkedAt.slice(0, 10);
  const reason = !subwayFailed
    ? "공식 시간표에서 이 날짜에 목적역까지 이어지는 심야 경로를 찾지 못했습니다."
    : !trains
      ? "공식 경로 조회에 실패했고, 저장된 막차 시간표도 없습니다."
      : !snapshotCovers
        ? `공식 경로 조회에 실패했고, 저장된 막차 시간표(${checked} 확인)는 이 날짜를 보증하지 못합니다.`
        : "공식 경로 조회에 실패했고, 저장된 막차 시간표에 이 목적역행 직통 열차가 없습니다.";
  const end = serviceMinutesOf(endsAt);
  const exits = candidates
    .map((route) => {
      const walk = walkMinutes(route);
      const egress = egressFor(parkStationName(route.targetName));
      return { route, walk, egress, reachExitAt: end + egress + walk };
    })
    .sort((a, b) => a.reachExitAt - b.reachExitAt)
    .filter(
      (exit, index, all) =>
        all.findIndex(
          (other) =>
            parkStationName(other.route.targetName) ===
            parkStationName(exit.route.targetName),
        ) === index,
    );
  return { status: "unknown" as const, reason, exits };
}

export type Plan = ReturnType<typeof planLastRun>["plans"][number];
