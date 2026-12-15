import {
  lastTrainFor,
  leaveBy,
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
    terminal,
    departure,
    destinationStation,
    day,
    endsAt,
    closes,
  } = input;
  const subwayMode = mode === "지하철";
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
            return due
              ? [
                  {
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
                    ...leaveBy({
                      deadline: due.minutes,
                      homeMinutes: ride?.minutes ?? 0,
                      route,
                      endsAt,
                      closes,
                      // Only a terminal needs crossing; a subway deadline is the
                      // train leaving the platform they are already standing on.
                      terminalBuffer: terminal ? TERMINAL_BUFFER : 0,
                    }),
                  },
                ]
              : [];
          })
          .map((plan) => ({ ...plan, status: statusOf(plan.slack) }))
          // The exit you can leave latest for is the one with time to spare.
          .sort((a, b) => b.leaveAt - a.leaveAt);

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
    unconfirmed: plans.length ? null : unconfirmedOf(input, snapshotCovers),
  };
}

/**
 * When no deadline can be confirmed, what is still known: how soon each
 * station can be reached on foot after the curtain. Returns null while there
 * is nothing to say yet (no exits, no destination, the lookup still running),
 * so "cannot confirm" is never shown in place of "still checking".
 */
function unconfirmedOf(input: PlanInput, snapshotCovers: boolean) {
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
      return { route, walk, reachExitAt: end + EGRESS_DELAY + walk };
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
