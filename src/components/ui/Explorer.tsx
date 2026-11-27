"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  Compass,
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
} from "lucide-react";
import { MapLayers } from "./MapLayers";
import { WalkPanel } from "./WalkPanel";
import type { PickDeparture } from "../scene/WalkPickSurface";
import { Input } from "./Input";
import {
  VisitPanel,
  EventDetail,
  Metadata,
  type Mode,
} from "@/features/visit/Panel";
import { subscribeFeeds, useVisit } from "@/features/visit/client";
import { buildingPoi } from "@/lib/geo/facility";
import { usePark } from "@/stores/parkStore";
import { InteriorBar } from "./InteriorControls";
import { ParkStatus } from "./ParkStatus";
import type { ParkData, FacilityData } from "@/types/park";
const Scene = memo(
  dynamic(() => import("../scene/ParkCanvas"), {
    ssr: false,
    loading: () => <p className="status">지도 준비 중…</p>,
  }),
);
function RunningPerson({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {/* Pictogrammers Material Design Icons: exit-run (Apache-2.0). */}
      <path d="M13.34,8.17C12.41,8.17 11.65,7.4 11.65,6.47A1.69,1.69 0 0,1 13.34,4.78C14.28,4.78 15.04,5.54 15.04,6.47C15.04,7.4 14.28,8.17 13.34,8.17M10.3,19.93L4.37,18.75L4.71,17.05L8.86,17.9L10.21,11.04L8.69,11.64V14.5H7V10.54L11.4,8.67L12.07,8.59C12.67,8.59 13.17,8.93 13.5,9.44L14.36,10.79C15.04,12 16.39,12.82 18,12.82V14.5C16.14,14.5 14.44,13.67 13.34,12.4L12.84,14.94L14.61,16.63V23H12.92V17.9L11.14,16.21L10.3,19.93M21,23H19V3H6V16.11L4,15.69V1H21V23M6,23H4V19.78L6,20.2V23Z" />
    </svg>
  );
}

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
] as const;
type Popup = "status" | "layers" | "facilities" | null;

function Atlas({ park, data }: { park: ParkData; data: FacilityData }) {
  const [mode, setMode] = useState<Mode>("탐색");
  const [popup, setPopup] = useState<Popup>(null);
  const [query, setQuery] = useState("");
  const view = usePark((s) => s.view);
  const selected = usePark((s) => s.selectedId);
  const event = usePark((s) => s.eventId);
  const interior = usePark((s) => s.interior);
  const feeds = useVisit((s) => s.data);
  const pois = useMemo(
    () => [
      ...park.pois,
      ...park.buildings
        .filter((b) => !park.pois.some((p) => p.id === b.id))
        .map(buildingPoi),
    ],
    [park],
  );
  const place = pois.find((p) => p.id === selected);
  const shownEvent = feeds.events?.items.find((e) => e.id === event);
  const detail = Boolean(selected || event || interior);
  const parking = feeds["parking-summary"];
  const count =
    parking?.state === "live" ? parking.items[0]?.reportedCount : undefined;
  const search = useRef<HTMLInputElement>(null);
  const pickDeparture = useRef<PickDeparture | null>(null);
  const walkButton = useRef<HTMLButtonElement>(null);
  useEffect(subscribeFeeds, []);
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
    for (const [key, label] of [
      ["events", "공연"],
      ["parking", "주차"],
      ["crowd", "혼잡도"],
    ] as const)
      if (state.layers[key] !== (next === label)) state.toggle(key);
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
    <main className={"atlas view-" + view}>
      <Scene park={park} pickDeparture={pickDeparture} />
      {view !== "map" ? (
        <WalkPanel park={park} view={view} pickDeparture={pickDeparture} />
      ) : (
        <>
          <button className="atlasBrand glass" onClick={home}>
            <Image
              src="/icons/olympic-park.avif"
              width={34}
              height={34}
              alt=""
            />
            올림픽공원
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
          {mode === "주차" && !detail && (
            <>
              <div className="modeSummary surface">
                <strong>동2·남2·북2문 주차 집계</strong>
                <b>
                  {count === undefined
                    ? parking
                      ? "현재 집계 미제공"
                      : "조회 중…"
                    : count.toLocaleString() + "대"}
                </b>
                <small>실시간 잔여 면수 미제공</small>
              </div>
              <div className="feedCredit">
                <Metadata name="parking-summary" feed={parking} />
              </div>
            </>
          )}
          {mode === "혼잡도" && !detail && (
            <div className="legend surface">
              <strong>구역 혼잡도</strong>
              <span>
                {feeds.crowd?.items.length
                  ? "지도 라벨 · 구역별 관측 또는 예측"
                  : feeds.crowd
                    ? "현재 구역별 관측값 미제공"
                    : "관측 정보 조회 중…"}
              </span>
            </div>
          )}
          {shownEvent && !interior ? (
            <EventDetail
              key={shownEvent.id}
              event={shownEvent}
              park={park}
              pois={pois}
              feed={feeds.events}
            />
          ) : detail ? (
            <section
              className="inspector contextScroll surface"
              key={interior || event || selected}
            >
              {interior ? (
                <InteriorBar id={interior} name={place?.name.ko ?? "공연장"} />
              ) : (
                panel()
              )}
            </section>
          ) : null}
          {mode === "공연" && (
            <section className="eventStrip" hidden={detail || Boolean(query)}>
              {panel("", true)}
            </section>
          )}
          {mode === "막차런" && !detail && !query && (
            <section className="inspector contextScroll surface">
              {panel()}
            </section>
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
                transform: "translateX(" + modes.findIndex(([label]) => label === mode) * 100 + "%)",
              }}
            />
            {modes.map(([m, Icon]) => (
              <button
                key={m}
                aria-current={m === mode ? "page" : undefined}
                data-popup={m === "탐색" ? "facilities" : undefined}
                className={m === "탐색" ? "popupAnchor" : ""}
                onClick={() => {
                  if (m === "탐색" && mode === m && !detail)
                    toggle("facilities");
                  else changeMode(m);
                }}
              >
                <Icon size={18} />
                <span>{m}</span>
              </button>
            ))}
          </nav>
          {popup === "facilities" && (
            <section className="inspector surface popupAnchor">
              {panel()}
            </section>
          )}
          <div className="atlasTools">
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
        setState({ park, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);
  return state ? (
    <Atlas {...state} />
  ) : (
    <main className="loading">
      <Map />
      <h1>올림픽공원 3D</h1>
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
