import { useState } from "react";
import { scrollX } from "@/lib/scrollX";
import { BorderBeam } from "border-beam";
import { ArrowUpRight, CalendarDays, Footprints, SquareParking } from "lucide-react";
import { showtimesOn } from "@/lib/park/egress";
import {
  countedGates,
  gateAreas,
  parkingDestinations,
  parkingGuideUrl,
  parkingLots,
  type ParkingLot,
} from "@/lib/park/parking-guide";
import { places, zoneColors } from "@/lib/park/places";
import { usePark } from "@/stores/parkStore";
import type { Poi } from "@/types/park";
import { useVisit } from "./client";
import {
  dayLabel,
  forecastPeak,
  nextForecastDay,
  rateLevel,
  useParkingForecast,
} from "./parkingForecast";
import { seoulDate, type Entry } from "./types";

const number = new Intl.NumberFormat("ko-KR");

/** 오늘 실제 공연이 있는 공연장 → 그 관객이 쓰는 주차장 POI id와 공연장 이름. */
export function todaysLots(events: Entry[]) {
  const today = seoulDate();
  const out = new Map<string, string>();
  for (const e of events) {
    if (!e.facilityId || !e.start || !e.end || e.start > today || e.end < today) continue;
    if (!showtimesOn(e, today).length) continue;
    const key = e.facilityId === "facility_muse_live" ? "venue_hall" : e.facilityId;
    const dest = parkingDestinations[key];
    for (const lot of dest?.lots ?? []) if (lot.id && !out.has(lot.id)) out.set(lot.id, dest.name);
  }
  return out;
}

/** 지금 이용률 단계에 맞춘 한 줄 판단. */
function nowAdvice(rate: number) {
  return rate >= 90
    ? "거의 찼어요. 지하철을 권장해요"
    : rate >= 70
      ? "들어갈 수 있지만 붐벼요"
      : "여유 있게 들어갈 수 있어요";
}

/**
 * 맨 앞 카드: "지금 들어갈 수 있나"에 바로 답한다.
 * 남은 자리 = 주차 가능 대수(공단 화면) − 실시간 입차 대수. 둘 다 이미 받는 값이라 호출이 늘지 않는다.
 */
export function ParkingStatus() {
  const summary = useVisit((s) => s.data["parking-summary"]);
  const live = summary?.state === "live" ? summary.items[0]?.reportedCount : undefined;
  const forecast = useParkingForecast();
  const capacity = forecast?.capacity;
  const rate =
    live !== undefined && capacity ? Math.min(100, Math.round((live / capacity) * 100)) : undefined;
  const left = live !== undefined && capacity ? Math.max(0, capacity - live) : undefined;
  const day = nextForecastDay(forecast),
    peak = day && forecastPeak(day);
  // 예보에서 처음 혼잡(70%) 이상이 되는 시각. 그 전에 오면 된다.
  const busyFrom = day?.slots.find((s) => s.rate !== null && s.rate >= 70)?.time;
  const gates = countedGates.map((g) => g.replace("문", "")).join("·") + "문";
  return (
    <div className="parkingStatus" role="status" data-level={rate !== undefined ? rateLevel(rate) : undefined}>
      <small>{gates} 지금</small>
      {left !== undefined && rate !== undefined ? (
        <>
          <p className="parkingStatusLeft">
            <strong>약 {number.format(Math.round(left / 10) * 10)}대</strong> 남음
          </p>
          <span className="parkingForecastBar" data-level={rateLevel(rate)}>
            <i style={{ width: rate + "%" }} />
          </span>
          <p className="parkingStatusAdvice">
            {rate}% {rateLevel(rate)} · {nowAdvice(rate)}
          </p>
        </>
      ) : (
        <p className="parkingStatusAdvice">
          {live !== undefined
            ? `${number.format(live)}대 주차 중`
            : summary
              ? "실시간 입차 집계 미제공"
              : "입차 집계 조회 중…"}
        </p>
      )}
      {day && peak && (
        <p className="parkingStatusForecast" data-level={rateLevel(peak.rate)}>
          <CalendarDays size={13} aria-hidden="true" />
          <span>
            <b>
              {dayLabel(day.date)} {peak.from === peak.to ? peak.from : `${peak.from}~${peak.to}`}{" "}
              {rateLevel(peak.rate)} 예상
            </b>
            {busyFrom && <small>{busyFrom} 전 도착 또는 지하철 권장</small>}
          </span>
        </p>
      )}
      <a href={parkingGuideUrl} target="_blank" rel="noreferrer">
        공식 주차 안내 <ArrowUpRight size={12} aria-hidden="true" />
      </a>
    </div>
  );
}

/**
 * 주차 탭의 카드 줄. 공연 탭·탐색 탭과 같은 자리, 같은 유리 카드다.
 * 맨 앞은 지금 상황 카드, 그 뒤로 목적지 이름이 먼저 보이는 주차장 카드.
 * 카드를 누르면 지도에서 그 주차장을 골라 왼쪽에 장소 카드(PlaceCard)가 뜬다.
 */
export function ParkingStrip({ hidden, pois }: { hidden: boolean; pois: Poi[] }) {
  const events = useVisit((s) => s.data.events);
  const today = todaysLots(events?.items ?? []);
  const lots = Object.entries(parkingLots)
    .map(([id, lot]) => ({ id, lot, poi: pois.find((p) => p.id === id) }))
    .filter((x): x is { id: string; lot: ParkingLot; poi: Poi } => Boolean(x.poi))
    // 오늘 공연장 손님이 쓰는 주차장을 앞에 둔다. 나머지는 출입문 순서 그대로.
    .sort((a, b) => Number(today.has(b.id)) - Number(today.has(a.id)));
  return (
    <section className="eventStrip parkingStrip" hidden={hidden}>
      <div className="stripHead">
        <h2>어디에 주차할까요</h2>
      </div>
      <div className="eventTrack" ref={scrollX}>
        <div className="eventCards">
          <ParkingStatus />
          {lots.map(({ id, lot, poi }) => (
            <ParkingCard key={id} id={id} lot={lot} poi={poi} show={today.has(id)} />
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * 주차장 카드. 처음 온 사람은 P5 같은 번호를 모르니 가려는 곳 이름을 크게 쓰고,
 * 번호와 진입 출입문은 그 아래에 둔다. 고정 면수는 남은 자리로 오해받아 상세 카드에만 둔다.
 */
export function ParkingCard({
  id,
  lot,
  poi,
  show,
}: {
  id: string;
  lot: ParkingLot;
  poi: Poi;
  show: boolean;
}) {
  const [lit, setLit] = useState(false);
  const zone = places[id]?.zone;
  const dest = lot.near[0]?.name ?? gateAreas[lot.gate]?.facilities[0] ?? lot.gate;
  const detail = lot.near[0] ? `주차 후 도보 ${lot.near[0].walk}` : lot.official;
  return (
    <BorderBeam
      className="eventBeam parkingBeam"
      size="pulse-inner"
      colorVariant="mono"
      active={lit}
    >
      <button
        className="zoneCard parkingCard"
        aria-label={`${dest} 주차장 ${lot.short}, ${lot.gate} 진입${detail ? ", " + detail : ""}`}
        style={(zone ? { "--zone": zoneColors[zone] } : {}) as React.CSSProperties}
        onClick={() => usePark.getState().select(id, poi.position)}
        onPointerEnter={() => setLit(true)}
        onPointerLeave={() => setLit(false)}
        onFocus={() => setLit(true)}
        onBlur={() => setLit(false)}
      >
        <span className="parkingCardTop">
          {show ? <b className="parkingCardToday">오늘 공연</b> : <i aria-hidden="true" />}
        </span>
        <strong className="parkingCardDest">{dest}</strong>
        <span className="parkingCardLot">
          <SquareParking size={15} aria-hidden="true" />
          {/* 남3문 주차장처럼 이름이 곧 출입문이면 한 번만 쓴다. */}
          <b>{lot.short}</b>
          {lot.short === lot.gate ? " 진입" : ` · ${lot.gate} 진입`}
        </span>
        {detail && (
          <small className="parkingCardWhere">
            {lot.near[0] && <Footprints size={12} aria-hidden="true" />}
            {detail}
          </small>
        )}
      </button>
    </BorderBeam>
  );
}
