import { useEffect, useState } from "react";
import type { ParkingForecast, ParkingForecastDay } from "@/server/park/parking-forecast";
import { refresh, useVisit } from "./client";
import { seoulDate } from "./types";

/**
 * 공연일 주차장 예상 이용률(동2·남2·북2문 합계).
 * 페이지를 연 동안 한 번만 받는다. 서버는 3시간, CDN은 1시간 동안 같은 표를 낸다.
 * "지금" 이용률은 이미 받는 실시간 입차 대수 ÷ 주차 가능 대수라서 따로 묻지 않는다.
 */
let request: Promise<ParkingForecast | null> | undefined;
function loadParkingForecast() {
  request ??= fetch("/api/park/parking-forecast")
    .then((res) => (res.ok ? (res.json() as Promise<ParkingForecast>) : null))
    .catch(() => {
      request = undefined;
      return null;
    });
  return request;
}

export function useParkingForecast() {
  const [data, setData] = useState<ParkingForecast | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    loadParkingForecast().then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, []);
  return data;
}

/** 공단 화면 범례: 90% 이상 만차, 70% 이상 혼잡, 50% 이상 다소혼잡. */
export function rateLevel(rate: number) {
  return rate >= 90 ? "만차" : rate >= 70 ? "혼잡" : rate >= 50 ? "다소혼잡" : "여유";
}

/** 오늘 이후 가장 가까운 공연일. */
export function nextForecastDay(data: ParkingForecast | null | undefined) {
  const today = seoulDate();
  return data?.days.find((d) => d.date >= today);
}

/** 그날 가장 높은 예상 이용률과 그 시간대("17:00~19:30"). */
export function forecastPeak(day: ParkingForecastDay) {
  const rated = day.slots.filter((s) => s.rate !== null) as { time: string; rate: number }[];
  if (!rated.length) return null;
  const top = Math.max(...rated.map((s) => s.rate));
  const at = rated.filter((s) => s.rate === top).map((s) => s.time);
  return { rate: top, from: at[0], to: at[at.length - 1] };
}

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
export function dayLabel(date: string) {
  if (date === seoulDate()) return "오늘";
  const [, m, d] = date.split("-").map(Number);
  return `${m}/${d}(${WEEKDAY[new Date(date + "T00:00:00Z").getUTCDay()]})`;
}

/** 실시간 입차 대수와 주차 가능 대수로 본 지금 이용률. 주차 탭이 아니면 한 번 받아 온다. */
export function useParkingNow(capacity: number | null | undefined) {
  const feed = useVisit((s) => s.data["parking-summary"]);
  useEffect(() => {
    if (!feed) void refresh("parking-summary");
  }, [feed]);
  const count = feed?.state === "live" ? feed.items[0]?.reportedCount : undefined;
  return count !== undefined && capacity
    ? { count, capacity, rate: Math.min(100, Math.round((count / capacity) * 100)) }
    : count !== undefined
      ? { count, capacity: null, rate: null }
      : null;
}

const number = new Intl.NumberFormat("ko-KR");

/**
 * 주차장 장소 카드의 버튼 자리. 지금 이용률과 다음 공연일 30분 단위 예상 이용률.
 * 공단은 동2·남2·북2문 주차장만 예측한다.
 */
export function ParkingForecastPanel({ counted }: { counted: boolean }) {
  const data = useParkingForecast();
  const now = useParkingNow(data?.capacity);
  if (!counted)
    return (
      <p className="parkingForecast parkingForecastNone">
        예상 이용률은 동2·남2·북2문 주차장만 제공됩니다.
      </p>
    );
  const day = nextForecastDay(data);
  const peak = day && forecastPeak(day);
  return (
    <section className="parkingForecast" aria-label="주차장 예상 이용률">
      <p className="parkingForecastNow">
        <b>지금</b>
        {now?.rate != null ? (
          <>
            <span className="parkingForecastBar" data-level={rateLevel(now.rate)}>
              <i style={{ width: now.rate + "%" }} />
            </span>
            <strong>{now.rate}%</strong>
            <small>
              {rateLevel(now.rate)} · {number.format(now.count)}/{number.format(now.capacity!)}대
            </small>
          </>
        ) : (
          <small>{now ? `${number.format(now.count)}대 주차 중` : "입차 집계 조회 중…"}</small>
        )}
      </p>
      {data === undefined ? (
        <small className="parkingForecastNote">예상 이용률 불러오는 중…</small>
      ) : day && peak ? (
        <>
          <p className="parkingForecastDay">
            <b>{dayLabel(day.date)} 공연일 예상</b>
            <span data-level={rateLevel(peak.rate)}>
              {peak.from === peak.to ? peak.from : `${peak.from}~${peak.to}`} 최대 {peak.rate}% {rateLevel(peak.rate)}
            </span>
          </p>
          <ol className="parkingForecastSlots" aria-label="30분 단위 예상 이용률">
            {day.slots.map((s) => (
              <li
                key={s.time}
                data-level={s.rate === null ? undefined : rateLevel(s.rate)}
                title={`${s.time} ${s.rate === null ? "예측 없음" : s.rate + "%"}`}
              >
                <i style={{ height: (s.rate ?? 0) + "%" }} />
                <span>{s.time.endsWith(":00") ? s.time.slice(0, 2) : ""}</span>
              </li>
            ))}
          </ol>
          {day.events.length > 0 && (
            <small className="parkingForecastNote">
              {day.events.map((e) => `${e.place} ${e.time.split("~")[0].trim()}`).join(" · ")}
            </small>
          )}
        </>
      ) : (
        <small className="parkingForecastNote">예정된 공연일 예상 이용률이 없습니다.</small>
      )}
      <small className="parkingForecastNote">동2·남2·북2문 합계 · 한국체육산업개발 예측</small>
    </section>
  );
}
