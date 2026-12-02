"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  Compass,
  Moon,
  Sun,
  Footprints,
  Layers3,
  LocateFixed,
  Map,
  Minus,
  Plus,
  Search,
  Ticket,
  SquareParking,
  AudioLines,
  MessagesSquare,
} from "lucide-react";
import { CommunityBoard } from "@/features/community/Board";
import { communityPlaces } from "@/lib/community/places";
import { MapLayers } from "./MapLayers";
import { RunningPerson } from "./RunningPerson";
import { EgressPlanner } from "@/features/visit/Egress";
import { ParkingStrip } from "@/features/visit/ParkingStrip";
import { seoulDate } from "@/features/visit/types";
import { useCrowdScenario } from "@/features/visit/crowdScenario";
import { describeGathering } from "@/lib/park/crowd-scenario";
import { WalkPanel } from "./WalkPanel";
import type { PickDeparture } from "../scene/WalkPickSurface";
import { Input } from "./Input";
import {
  VisitPanel,
  EventDetail,
  Metadata,
  type Mode,
} from "@/features/visit/Panel";
import { subscribeFeeds, subscribeParkingSummary, useVisit } from "@/features/visit/client";
import { buildingPoi, hasBuildingName } from "@/lib/geo/facility";
import { nearbySubwayStations } from "@/lib/geo/subway-stations";
import { usePark } from "@/stores/parkStore";
import { InteriorBar } from "./InteriorControls";
import { ParkStatus } from "./ParkStatus";
import { PlaceCard } from "./PlaceCard";
import { places } from "@/lib/park/places";
import { ZoneStrip } from "./ZoneStrip";
import { useBrandKind } from "./Brand";
import { brandIcon } from "@/lib/brand";
import type { ParkData, FacilityData } from "@/types/park";
const Scene = memo(
  dynamic(() => import("../scene/ParkCanvas"), {
    ssr: false,
    loading: () => <p className="status">지도 준비 중…</p>,
  }),
);

function Controls({ home }: { home: () => void }) {
  return (
    <div className="controls" role="group" aria-label="지도 조작">
      <button
        aria-label="북쪽 정렬"
        onClick={() => usePark.getState().command({ kind: "north" })}
      >
        <Compass />
      </button>
      <button
        aria-label="확대"
        onClick={() => usePark.getState().command({ kind: "in" })}
      >
        <Plus />
      </button>
      <button
        aria-label="축소"
        onClick={() => usePark.getState().command({ kind: "out" })}
      >
        <Minus />
      </button>
      <button aria-label="카메라 초기화" onClick={home}>
        <LocateFixed />
      </button>
    </div>
  );
}
const modes = [
  ["탐색", Compass],
  ["공연", Ticket],
  ["막차런", RunningPerson],
  ["주차", SquareParking],
  ["혼잡도", AudioLines],
  ["커뮤니티", MessagesSquare],
] as const;
const crowdLevels: Record<string, { position: number; color: string }> = {
  여유: { position: 12, color: "var(--crowd-teal)" },
  보통: { position: 38, color: "var(--crowd-yellow)" },
  "약간 붐빔": { position: 62, color: "var(--crowd-orange)" },
  붐빔: { position: 88, color: "var(--crowd-red)" },
};
type Popup = "status" | "layers" | null;

/**
 * 탭 ↔ 주소의 ?mode= 값. 탭마다 페이지를 나누면 3D 지도와 공원 데이터를 다시 불러오므로
 * 한 화면에서 주소만 맞춘다. 새로고침·공유한 주소로 같은 탭이 열린다.
 * community는 글 상세의 "커뮤니티로 돌아가기" 링크가 이미 쓰는 값이라 그대로 둔다.
 */
const modeSlugs: Record<Mode, string | null> = {
  탐색: null,
  공연: "events",
  막차런: "lastrun",
  주차: "parking",
  혼잡도: "crowd",
  커뮤니티: "community",
};
function modeFromUrl(): Mode {
  const slug = new URLSearchParams(location.search).get("mode");
  return (Object.keys(modeSlugs) as Mode[]).find((m) => modeSlugs[m] === slug) ?? "탐색";
}
/** 방문 기록은 쌓지 않는다. 뒤로 가기는 탭이 아니라 사이트를 떠나는 동작으로 남긴다. */
function writeModeToUrl(mode: Mode) {
  const url = new URL(location.href);
  const slug = modeSlugs[mode];
  if (slug) url.searchParams.set("mode", slug);
  else url.searchParams.delete("mode");
  if (url.href !== location.href) history.replaceState(null, "", url);
}
/** 탭마다 켜 두는 지도 레이어. */
const modeLayers = [
  ["events", "공연"],
  ["parking", "주차"],
  ["crowd", "혼잡도"],
] as const;
function syncLayers(mode: Mode) {
  const state = usePark.getState();
  for (const [key, label] of modeLayers)
    if (state.layers[key] !== (mode === label)) state.toggle(key);
}

function Atlas({ park, data, initialMode }: { park: ParkData; data: FacilityData; initialMode: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [night, setNight] = useState(false);
  const brand = useBrandKind();
  // 주소로 바로 연 탭도 그 탭의 지도 레이어를 켜고, 알 수 없는 ?mode= 값은 주소에서 지운다.
  useEffect(() => {
    syncLayers(initialMode);
    writeModeToUrl(initialMode);
  }, [initialMode]);
  const [popup, setPopup] = useState<Popup>(null);
  const [query, setQuery] = useState("");
  // 탐색 탭을 누르면 뜨는 존 버튼 줄. 공연 줄처럼 바깥을 눌러도 닫히지 않는다.
  const [zoneStrip, setZoneStrip] = useState(false);
  const view = usePark((s) => s.view);
  const selected = usePark((s) => s.selectedId);
  const event = usePark((s) => s.eventId);
  const interior = usePark((s) => s.interior);
  const feeds = useVisit((s) => s.data);
  const pois = useMemo(
    () => [
      ...park.pois,
      ...park.buildings
        .filter(hasBuildingName)
        .filter((b) => !park.pois.some((p) => p.id === b.id))
        .map(buildingPoi),
    ],
    [park],
  );
  const place = pois.find((p) => p.id === selected);
  const shownEvent = feeds.events?.items.find((e) => e.id === event);
  const detail = Boolean(selected || event || interior);
  const crowd = feeds.crowd;
  const population = crowd?.state === "live" ? crowd.items[0] : undefined;
  const crowdLevel = crowdLevels[population?.value ?? ""];
  const { populationMin, populationMax } = population ?? {};
  const populationRange =
    populationMin !== undefined && populationMax !== undefined
      ? `${populationMin.toLocaleString("ko-KR")}~${populationMax.toLocaleString("ko-KR")}명`
      : null;
  const visitors =
    populationRange && population?.visitorShare !== undefined
      ? Math.round((((populationMin! + populationMax!) / 2) * population.visitorShare) / 100) * 100
      : null;
  const peak = crowd?.items.find((i) => i.id === "ksponco_prediction");
  // 범례에 붙이는 추정 근거. 혼잡도 탭을 볼 때만 계산한다(네트워크 없음).
  const heatBasis = useCrowdScenario(mode === "혼잡도" && Boolean(populationRange));
  const search = useRef<HTMLInputElement>(null);
  const pickDeparture = useRef<PickDeparture | null>(null);
  const walkButton = useRef<HTMLButtonElement>(null);
  useEffect(subscribeFeeds, []);
  useEffect(() => {
    if (mode === "주차" && view === "map") return subscribeParkingSummary();
  }, [mode, view]);
  useEffect(
    () =>
      usePark.subscribe((s, old) => {
        if (old.view === "pick" && s.view === "map")
          requestAnimationFrame(() => walkButton.current?.focus());
        if (
          (s.selectedId || s.eventId) &&
          (s.selectedId !== old.selectedId || s.eventId !== old.eventId)
        ) {
          setQuery("");
          setPopup(null);
          search.current?.blur();
        }
      }),
    [],
  );
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target instanceof Element)) return;
      if (!e.target.closest(".popupAnchor")) setPopup(null);
      if (!e.target.closest(".atlasSearch")) setQuery("");
    };
    const escape = (e: KeyboardEvent) => {
      if (view !== "map" || e.key !== "Escape") return;
      if (query) {
        setQuery("");
        search.current?.focus();
      } else if (popup) {
        document
          .querySelector<HTMLButtonElement>('[data-popup="' + popup + '"]')
          ?.focus();
        setPopup(null);
      } else if (interior) usePark.getState().exit();
      else usePark.getState().select(null);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [view, query, popup, interior]);
  function changeMode(next: Mode) {
    const state = usePark.getState();
    state.select(null);
    setQuery("");
    setPopup(null);
    setZoneStrip(false);
    state.setZone(null);
    syncLayers(next);
    writeModeToUrl(next);
    setMode(next);
  }
  function toggle(next: Popup) {
    setQuery("");
    usePark.getState().select(null);
    setPopup(popup === next ? null : next);
  }
  function home() {
    changeMode("탐색");
    usePark.getState().command({ kind: "home" });
  }
  const panel = (q = "", listOnly = false) => (
    <VisitPanel
      listOnly={listOnly}
      mode={mode}
      park={park}
      facilities={data}
      pois={pois}
      query={q}
    />
  );
  return (
    <main className={"atlas view-" + view} data-night={night || undefined}>
      <Scene night={night} park={park} pickDeparture={pickDeparture} />
      {view !== "map" ? (
        <WalkPanel park={park} view={view} pickDeparture={pickDeparture} />
      ) : (
        <>
          <button className="atlasBrand" onClick={home}>
            <Image
              src={brandIcon(brand, 180)}
              width={52}
              height={52}
              alt=""
              unoptimized
            />
            올팍
          </button>
          <div className="atlasSearch">
            <label className="glass searchField">
              <Search size={18} />
              <Input
                ref={search}
                aria-label="통합 검색"
                placeholder="공연, 시설, 주차장 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPopup(null);
                  usePark.getState().select(null);
                }}
              />
            </label>
            {query.trim() && panel(query)}
          </div>
          <ParkStatus
            open={popup === "status"}
            toggle={() => toggle("status")}
            pois={pois}
          />
          {mode === "주차" && (
            <ParkingStrip hidden={detail || Boolean(query)} pois={pois} />
          )}
          {mode === "혼잡도" && !detail && (
            <>
              <section
                className="modeSummary crowdSummary surface"
                aria-label="올림픽공원 실시간 인파"
              >
                <strong>올림픽공원 인파 혼잡도</strong>
                <b style={populationRange && crowdLevel ? {
                  color: `color-mix(in srgb, ${crowdLevel.color} 45%, #18251f)`,
                } : undefined}>
                  {populationRange
                    ? population?.value
                    : crowd ? "현재 정보 미제공" : "조회 중…"}
                </b>
                {populationRange && (
                  <small>
                    구역 인구 {populationRange}
                    {visitors !== null && ` · 방문객 약 ${visitors.toLocaleString("ko-KR")}명`}
                  </small>
                )}
                {populationRange && (
                  <div className="heatLegend">
                    <div
                      className="heatScale"
                      role="img"
                      aria-label={"지도 색: 한산에서 붐빔까지, 현재 " + population?.value}
                    >
                      <i
                        style={{ left: (crowdLevel?.position ?? 50) + "%" }}
                      />
                    </div>
                    <span>한산</span>
                    <span>붐빔</span>
                    <p>
                      단계는 공원 전체 밀도 기준 · 지도 분포는 공연 시각·동선 기반 추정
                    </p>
                    {peak?.peakHour !== undefined && (
                      <p className="heatPeak">
                        공단 예측 · 오늘 남은 시간 중 가장 붐빌 때 {peak.peakHour}시
                        {peak.peakVisitors !== undefined &&
                          ` (약 ${(Math.round(peak.peakVisitors / 100) * 100).toLocaleString("ko-KR")}명)`}
                      </p>
                    )}
                    {heatBasis.gatherings.length > 0 && (
                      <ul className="heatBasis">
                        {heatBasis.gatherings.map((g) => (
                          <li key={g.venue + g.startsAt}>
                            {describeGathering(g, heatBasis.routes)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>
              <div className="feedCredit">
                <Metadata name="crowd" feed={crowd} timeLabel="조회" />
              </div>
            </>
          )}
          {shownEvent && !interior ? (
            <EventDetail
              key={shownEvent.id}
              event={shownEvent}
              park={park}
              pois={pois}
              feed={feeds.events}
            />
          ) : place && places[place.id] && !interior ? (
            <PlaceCard
              key={place.id}
              p={place}
              park={park}
              info={places[place.id]}
            />
          ) : interior ? (
            // 장소 카드가 없는 곳은 예전 좌하단 시설 카드를 띄우지 않는다(새 카드로 교체 예정).
            // 실내 좌석 시야 패널만 이 자리를 쓴다.
            <section className="inspector contextScroll surface" key={interior}>
              <InteriorBar id={interior} name={place?.name.ko ?? "공연장"} />
            </section>
          ) : null}
          {mode === "공연" && (
            <section className="eventStrip" hidden={detail || Boolean(query)}>
              {panel("", true)}
            </section>
          )}
          {mode === "막차런" && (
            <EgressPlanner
              hidden={detail || Boolean(query)}
              venues={pois.filter((q) => q.kind === "venue")}
              places={pois}
              upcoming={(feeds.events?.items ?? []).filter(
                (e) => e.end! >= seoulDate(),
              )}
              choose={(e) => {
                const q = pois.find((p) => p.id === e.facilityId);
                usePark.getState().select(q?.id ?? null, q?.position, e.id);
              }}
              close={() => changeMode("탐색")}
            />
          )}
          {mode === "커뮤니티" && (
            <CommunityBoard
              hidden={detail || Boolean(query)}
              places={communityPlaces(park)}
              events={feeds.events?.items ?? []}
              close={() => changeMode("탐색")}
            />
          )}
          <button
            ref={walkButton}
            className="atlasWalk glass"
            aria-label="보행 시점"
            onClick={() => usePark.getState().changeView("pick")}
          >
            <Footprints size={18} />
            <span>보행 시점</span>
          </button>
          <nav className="atlasNav glass" aria-label="공원 메뉴">
            <i
              aria-hidden="true"
              style={{
                width: "calc((100% - 8px) / " + modes.length + ")",
                transform: "translateX(" + modes.findIndex(([label]) => label === mode) * 100 + "%)",
              }}
            />
            {modes.map(([m, Icon]) => (
              <button
                key={m}
                aria-current={m === mode ? "page" : undefined}
                aria-expanded={m === "탐색" ? zoneStrip : undefined}
                onClick={() => {
                  // 열린 탭을 한 번 더 누르면 탐색 탭처럼 닫고 기본 화면으로 돌아간다.
                  // 상세 카드가 떠 있을 때는 먼저 그 탭의 목록 화면으로 돌아간다.
                  if (m !== "탐색")
                    return changeMode(mode === m && !detail ? "탐색" : m);
                  if (mode === m && !detail && zoneStrip) {
                    setZoneStrip(false);
                    usePark.getState().setZone(null);
                    return;
                  }
                  changeMode(m);
                  setZoneStrip(true);
                }}
              >
                <Icon size={18} />
                <span>{m}</span>
              </button>
            ))}
          </nav>
          {mode === "탐색" && zoneStrip && (
            <ZoneStrip hidden={detail || Boolean(query)} pois={pois} />
          )}
          <div className="atlasTools">
            <button
              type="button"
              className="glass layerTrigger"
              aria-label="다크 모드"
              aria-pressed={night}
              title={night ? "다크 모드 끄기" : "다크 모드 켜기"}
              onClick={() => setNight((enabled) => !enabled)}
            >
              {night ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
            </button>
            <Controls home={home} />
            <div className="popupAnchor">
              <button
                className="glass layerTrigger"
                data-popup="layers"
                aria-expanded={popup === "layers"}
                aria-label="레이어"
                onClick={() => toggle("layers")}
              >
                <Layers3 size={18} />
              </button>
              {popup === "layers" && (
                <section className="layerPop surface">
                  <MapLayers />
                </section>
              )}
            </div>
          </div>
        </>
      )}
      <footer>
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>{" "}
        · 한국체육산업개발 ·{" "}
        <a href="https://data.seoul.go.kr/dataList/OA-22241/F/1/datasetView.do">
          서울특별시 지형 데이터
        </a>
      </footer>
    </main>
  );
}
export default function Explorer() {
  const [state, setState] = useState<{
      park: ParkData;
      data: FacilityData;
    } | null>(null),
    [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      ["park", "facilities"].map(async (key) => {
        const res = await fetch("/data/" + key + ".json", {
          signal: controller.signal,
        });
        if (!res.ok) throw Error(key);
        return res.json();
      }),
    )
      .then(([park, data]) => {
        if (controller.signal.aborted) return;
        if (new URLSearchParams(location.search).get("view") === "walk")
          usePark.getState().changeView("walk");
        setState({
          park: { ...park, pois: [...park.pois, ...nearbySubwayStations(park.origin)] },
          data,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);
  return state ? (
    <Atlas
      {...state}
      initialMode={modeFromUrl()}
    />
  ) : (
    <main className="loading">
      <Map />
      <h1>올팍</h1>
      <p role="status">
        {error
          ? "지도 데이터를 불러오지 못했습니다."
          : "공원 지도를 불러오는 중…"}
      </p>
      {error ? (
        <button onClick={() => location.reload()}>다시 시도</button>
      ) : (
        <progress />
      )}
    </main>
  );
}
