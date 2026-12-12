import { ArrowUpRight } from "lucide-react";
import {
  countedGates,
  parkingEntryHours,
  parkingFeeRows,
  parkingGuideUrl,
  parkingLots,
  parkingRules,
  type ParkingLot,
} from "@/lib/park/parking-guide";
import { useVisit } from "@/features/visit/client";
import { Metadata } from "@/features/visit/Panel";
import {
  ParkingCard,
  ParkingStatus,
  todaysLots,
} from "@/features/visit/ParkingStrip";
import { ParkingForecastPanel } from "@/features/visit/parkingForecast";
import type { Poi } from "@/types/park";

/**
 * 주차 탭. 맨 위는 "지금 들어갈 수 있나"(남은 자리), 그 아래 공연일 예상 이용률,
 * 오늘 공연장 손님이 쓰는 주차장, 나머지 주차장, 요금 순서.
 * 카드를 누르면 3D 화면과 같은 주차장 상세가 아래에서 올라온다.
 */
export function MobileParking({ places }: { places: Poi[] }) {
  const events = useVisit((s) => s.data.events);
  const summary = useVisit((s) => s.data["parking-summary"]);
  const today = todaysLots(events?.items ?? []);
  const lots = Object.entries(parkingLots)
    .map(([id, lot]) => ({ id, lot, poi: places.find((p) => p.id === id) }))
    .filter((x): x is { id: string; lot: ParkingLot; poi: Poi } =>
      Boolean(x.poi),
    );
  const tonight = lots.filter((x) => today.has(x.id));
  const rest = lots.filter((x) => !today.has(x.id));
  const card = ({ id, lot, poi }: (typeof lots)[number]) => (
    <ParkingCard key={id} id={id} lot={lot} poi={poi} show={today.has(id)} />
  );
  return (
    <>
      <section className="mSection mParkingNow" aria-label="지금 주차 상황">
        <ParkingStatus />
        <ParkingForecastPanel counted />
        <Metadata name="parking-summary" feed={summary} />
      </section>
      {tonight.length > 0 && (
        <section className="mSection" aria-labelledby="m-lots-today">
          <h2 id="m-lots-today" className="mHeading">
            오늘 공연장 가까운 주차장
          </h2>
          <div className="mLots">{tonight.map(card)}</div>
        </section>
      )}
      <section className="mSection" aria-labelledby="m-lots">
        <h2 id="m-lots" className="mHeading">
          {tonight.length ? "다른 주차장" : "어디에 주차할까요"}
        </h2>
        <div className="mLots">{rest.map(card)}</div>
        <p className="mNote">
          남은 자리는 {countedGates.join("·")} 주차장 입차 집계 기준입니다. 입차{" "}
          {parkingEntryHours}.
        </p>
      </section>
      <section className="mSection mFees" aria-labelledby="m-fees">
        <h2 id="m-fees" className="mHeading">
          요금과 유의사항
        </h2>
        <dl className="mRows">
          {parkingFeeRows.map(([k, v]) => (
            <div key={k + v}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <ul className="mRules">
          {parkingRules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <a
          className="mLink"
          href={parkingGuideUrl}
          target="_blank"
          rel="noreferrer"
        >
          공식 주차 안내 <ArrowUpRight size={14} />
        </a>
      </section>
    </>
  );
}
