import { useEffect, useState } from "react";
import {
  Cloud,
  CloudMoon,
  CloudRain,
  CloudSun,
  Moon,
  Snowflake,
  Sun,
} from "lucide-react";
import { useVisit } from "@/features/visit/client";
import { EventRows, Metadata } from "@/features/visit/Panel";
import { seoulDate, type Entry } from "@/features/visit/types";
import { usePark } from "@/stores/parkStore";
import type { Poi } from "@/types/park";

const skyIcons = {
  clear: [Sun, Moon],
  cloudy: [CloudSun, CloudMoon],
  overcast: [Cloud, Cloud],
  rain: [CloudRain, CloudRain],
  snow: [Snowflake, Snowflake],
};

/** 분이 바뀌는 순간마다 다시 그린다. 이 버튼만 갱신되도록 상태를 여기 둔다. */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 60000 - (Date.now() % 60000));
    };
    timer = setTimeout(tick, 60000 - (Date.now() % 60000));
    return () => clearTimeout(timer);
  }, []);
  return now;
}

/** 우상단: 오늘 날짜·현재 시각·날씨. 누르면 오늘 열리는 공연·행사만 보여 준다. */
export function ParkStatus({
  open,
  toggle,
  pois,
}: {
  open: boolean;
  toggle: () => void;
  pois: Poi[];
}) {
  const now = useMinute();
  const events = useVisit((s) => s.data.events);
  const weather = useVisit((s) => s.data.weather);
  const today = seoulDate(now);
  const todays = (events?.items ?? []).filter(
    (e) => e.start! <= today && e.end! >= today,
  );
  const current = weather?.state === "live" ? weather.items[0] : undefined;
  const Icon = current?.sky
    ? skyIcons[current.sky][current.night ? 1 : 0]
    : null;
  const date = now.toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
  const short = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  })
    .formatToParts(now)
    .reduce(
      (text, part) =>
        text +
        (part.type === "month"
          ? part.value + "."
          : part.type === "day" || part.type === "weekday"
            ? part.value + (part.type === "day" ? " " : "")
            : ""),
      "",
    );
  const time = now.toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const choose = (e: Entry) => {
    const q = pois.find((p) => p.id === e.facilityId);
    usePark.getState().select(q?.id ?? null, q?.position, e.id);
  };
  return (
    <div className="atlasStatus popupAnchor">
      <button
        className="glass"
        data-popup="status"
        aria-expanded={open}
        aria-label={
          `${date} ${time}` +
          (current ? `, ${current.title} ${current.temperature}도` : "") +
          ", 오늘의 공연·행사 보기"
        }
        title={weather?.source ? "날씨: " + weather.source : undefined}
        onClick={toggle}
      >
        <span className="statusDate">{date}</span>
        <span className="statusDateShort" aria-hidden="true">
          {short}
        </span>
        <time className="statusTime" dateTime={now.toISOString()}>
          {time}
        </time>
        {current && Icon && (
          <span
            className="statusWeather"
            data-night={current.night || undefined}
          >
            <Icon size={17} aria-hidden="true" />
            <b>{Math.round(current.temperature!)}°</b>
            <span className="statusSky">{current.title}</span>
          </span>
        )}
      </button>
      {open && (
        <section className="surface statusPop">
          <h2>오늘의 공연·행사</h2>
          {!events ? (
            <p role="status">불러오는 중…</p>
          ) : todays.length ? (
            <EventRows items={todays} choose={choose} />
          ) : (
            <p>오늘 열리는 공연·행사가 없습니다.</p>
          )}
          {events && <Metadata feed={events} name="events" />}
        </section>
      )}
    </div>
  );
}
