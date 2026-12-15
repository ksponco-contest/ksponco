import {
  lastTrainFor,
  leaveBy,
  resolveDeadline,
  withoutBacktracks,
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

export interface PlanInput {
  mode: Mode;
  /** 이 공연장에서 걸어갈 수 있는 역 출구 경로. */
  candidates: EgressRoute[];
  transit: TransitTable | null;
  trains: LastTrainTable | null;
  /** 지하철 모드에서 그 날짜로 조회한 공식 경로. 아직 없거나 실패면 null. */
  subwayRoutes: OfficialSubwayRoute[] | null;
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
    candidates,
    transit,
    trains,
    subwayRoutes,
    terminal,
    departure,
    destinationStation,
    day,
    endsAt,
    closes,
  } = input;
  const subwayMode = mode === "지하철";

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
              subwayMode && trains && route.station && journey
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
  return { plans, alternatives };
}

export type Plan = ReturnType<typeof planLastRun>["plans"][number];
