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
  X,
  PanelLeftClose,
  PanelLeftOpen,
  AudioLines,
  SquareParking,
  Ticket,
  ChevronDown,
} from "lucide-react";
import * as Toggle from "@radix-ui/react-toggle";
import { WalkPanel } from "./WalkPanel";
import { Input } from "./Input";
import { VisitPanel, type Mode } from "@/features/visit/Panel";
import { subscribeFeeds, useVisit } from "@/features/visit/client";
import { buildingPoi } from "@/lib/geo/facility";
import { usePark, layerNames } from "@/stores/parkStore";
import { InteriorBar } from "./InteriorControls";
import type { ParkData, FacilityData } from "@/types/park";
const Scene = memo(
  dynamic(() => import("../scene/ParkCanvas"), {
    ssr: false,
    loading: () => <p className="status">지도 준비 중…</p>,
  }),
);
function Controls({ home }: { home: () => void }) {
  return (
    <div className="controls">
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
function LayerBar() {
  const [open, setOpen] = useState(false),
    ref = useRef<HTMLDivElement>(null),
    layers = usePark((s) => s.layers),
    crowd = useVisit((s) => s.data.crowd);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="layerBar" ref={ref}>
      <div className="layerTools">
        {(
          [
            ["events", Ticket],
            ["parking", SquareParking],
            ["crowd", AudioLines],
          ] as const
        ).map(([k, Icon]) => (
          <Toggle.Root
            key={k}
            pressed={layers[k]}
            aria-label={layerNames[k] + " 레이어"}
            onPressedChange={() => usePark.getState().toggle(k)}
          >
            <Icon size={16} />
            {layerNames[k]}
          </Toggle.Root>
        ))}
        <button
          className="layerButton"
          aria-label="지도 레이어"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Layers3 size={17} />
          <ChevronDown size={12} />
        </button>
      </div>
      {open && (
        <div className="layerMenu">
          <div className="sectionHead">
            <h3>지도 레이어</h3>
            <button aria-label="레이어 닫기" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
          {(Object.keys(layerNames) as (keyof typeof layerNames)[]).map((k) => (
            <Toggle.Root
              key={k}
              className="toggle"
              pressed={layers[k]}
              onPressedChange={() => usePark.getState().toggle(k)}
            >
              {layerNames[k]}
              <i />
            </Toggle.Root>
          ))}
        </div>
      )}
      {!open && layers.crowd && !crowd?.items.length && (
        <div className="layerNote" role="status">
          {crowd?.message ?? "구역별 정보 확인 중…"}
        </div>
      )}
    </div>
  );
}
function Atlas({ park, data }: { park: ParkData; data: FacilityData }) {
  const view = usePark((s) => s.view),
    interior = usePark((s) => s.interior),
    [mode, setMode] = useState<Mode>("탐색"),
    [query, setQuery] = useState(""),
    [sheet, setSheet] = useState(1),
    [collapsed, collapse] = useState(false);
  const y = useRef(0),
    input = useRef<HTMLInputElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const pois = useMemo(
    () => [
      ...park.pois,
      ...park.buildings
        .filter((b) => !park.pois.some((p) => p.id === b.id))
        .map(buildingPoi),
    ],
    [park],
  );
  useEffect(subscribeFeeds, []);
  useEffect(
    () =>
      useVisit.subscribe((s, old) => {
        if (s.route !== old.route && s.route.length > 1) setSheet(1);
      }),
    [],
  );
  useEffect(
    () =>
      usePark.subscribe((s, old) => {
        if (s.selectedId !== old.selectedId || s.eventId !== old.eventId) {
          if (s.selectedId || s.eventId) {
            collapse(false);
            setSheet(1);
            input.current?.blur();
          }
          scroll.current?.scrollTo(0, 0);
        }
      }),
    [],
  );
  function changeMode(m: Mode) {
    setMode(m);
    setQuery("");
    usePark.getState().select(null);
    collapse(false);
    setSheet((v) => Math.max(1, v));
    scroll.current?.scrollTo(0, 0);
  }
  function home() {
    usePark.getState().select(null);
    usePark.getState().command({ kind: "home" });
  }
  const search = (
    <label className="search">
      <Search size={18} />
      <Input
        aria-label="공연, 시설, 주차장 검색"
        placeholder="공연, 시설, 주차장 검색"
        ref={input}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          usePark.getState().select(null);
          setSheet(2);
          collapse(false);
        }}
      />
      {query && (
        <button aria-label="검색 지우기" onClick={() => setQuery("")}>
          <X size={15} />
        </button>
      )}
    </label>
  );
  return (
    <main
      className={
        "view-" +
        view +
        (interior ? " inside" : "") +
        (collapsed ? " collapsed" : "") +
        " sheet-" +
        sheet
      }
    >
      <Scene park={park} />
      {view !== "map" ? (
        <WalkPanel park={park} view={view} />
      ) : (
        <>
          <header className="global">
            <button
              className="brand"
              onClick={() => {
                changeMode("탐색");
                home();
              }}
            >
              <Image
                className="brandIcon"
                src="/icons/olympic-park.avif"
                width={40}
                height={40}
                alt=""
                loading="eager"
              />
              올림픽공원
            </button>
            <nav aria-label="탐색 모드">
              {(["탐색", "공연", "혼잡도"] as const).map((m) => (
                <button
                  key={m}
                  aria-current={mode === m ? "page" : undefined}
                  onClick={() => changeMode(m)}
                >
                  {m}
                </button>
              ))}
            </nav>
            <button
              className="walkLaunch"
              onClick={() => {
                const p = pois.find(
                  (q) => q.id === usePark.getState().selectedId,
                );
                usePark.getState().changeView("walk", p?.position);
              }}
            >
              <Footprints size={16} />
              보행 시점
            </button>
          </header>
          <aside id="visitor-sidebar" className="context" aria-label="공원 방문 정보">
            <button
              className="handle"
              aria-label="정보 패널 높이 변경"
              onPointerDown={(e) => {
                y.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                const delta = e.clientY - y.current;
                setSheet((s) =>
                  Math.abs(delta) < 15
                    ? (s + 1) % 3
                    : Math.max(0, Math.min(2, s + (delta < 0 ? 1 : -1))),
                );
              }}
              onClick={(e) => {
                if (e.detail === 0) setSheet((s) => (s + 1) % 3);
              }}
            >
              <i />
            </button>
            <div className="searchDock">{search}</div>
            <div ref={scroll} className="contextScroll">
              <VisitPanel
                mode={mode}
                changeMode={changeMode}
                park={park}
                facilities={data}
                pois={pois}
                query={query}
                clear={() => changeMode("탐색")}
              />
            </div>
          </aside>
          <button
            className="sidebarToggle"
            title={collapsed ? "사이드바 열기" : "사이드바 닫기"}
            aria-controls="visitor-sidebar"
            aria-expanded={!collapsed}
            aria-label={collapsed ? "정보 패널 열기" : "정보 패널 접기"}
            onClick={() => collapse(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
          {interior ? (
            <InteriorBar
              id={interior}
              name={pois.find((p) => p.id === interior)?.name.ko ?? "공연장"}
            />
          ) : (
            <>
              <LayerBar />
              <Controls home={home} />
            </>
          )}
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
