import { useEffect, useMemo, useState } from "react";
import { useVisit } from "./client";
import {
  crowdScenario,
  scenarioKey,
  seoulClock,
} from "@/lib/park/crowd-scenario";
import type { EgressRoute } from "@/lib/park/egress";

/**
 * 히트맵 추정에 쓰는 재료. 새 API 호출은 하나도 없다.
 * - 공연 일정·날씨: 이미 1분마다 받아 오는 피드(useVisit)를 그대로 읽는다.
 * - 퇴장 경로: 빌드 때 만든 정적 파일(/data/egress.json)을 한 번만 받는다.
 * - 시각: 브라우저 시계로 1분마다 다시 계산한다.
 */
let egress: Promise<EgressRoute[] | null> | undefined;
export function loadEgressRoutes() {
  egress ??= fetch("/data/egress.json")
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => (Array.isArray(data?.routes) ? (data.routes as EgressRoute[]) : null))
    .catch(() => {
      egress = undefined;
      return null;
    });
  return egress;
}

export function useEgressRoutes(enabled = true) {
  const [routes, setRoutes] = useState<EgressRoute[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadEgressRoutes().then((r) => live && setRoutes(r));
    return () => {
      live = false;
    };
  }, [enabled]);
  return routes;
}

/** 1분마다 바뀌는 현재 시각. 화면이 숨어 있는 동안에는 깨우지 않는다. */
function useMinute(enabled: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    tick();
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [enabled]);
  return now;
}

export function useCrowdScenario(enabled = true) {
  const events = useVisit((s) => s.data.events),
    weather = useVisit((s) => s.data.weather);
  const now = useMinute(enabled);
  const routes = useEgressRoutes(enabled);
  const gatherings = useMemo(
    () => crowdScenario(events?.items ?? [], new Date(now)),
    [events, now],
  );
  // 단계나 인원이 의미 있게 달라질 때만 새 배열을 내보내 격자를 다시 계산한다.
  const key = scenarioKey(gatherings);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => gatherings, [key]);
  const wet = Boolean(weather?.items.some((i) => i.sky === "rain" || i.sky === "snow"));
  const { minutes } = seoulClock(new Date(now));
  const night = minutes < 6 * 60 || minutes >= 22 * 60;
  const mode = useMemo(() => ({ wet, night }), [wet, night]);
  return { gatherings: stable, routes, mode };
}
