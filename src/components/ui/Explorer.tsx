"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  Compass,
  Home,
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
} from "lucide-react";
import { SideNavigation, SidePanel } from "@seed-design/react";
import { WalkPanel } from "./WalkPanel";
import { Input } from "./Input";
import { VisitPanel, type Mode } from "@/features/visit/Panel";
import { subscribeFeeds, useVisit } from "@/features/visit/client";
import { buildingPoi } from "@/lib/geo/facility";
import { usePark } from "@/stores/parkStore";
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
const destinations = [
  ["탐색", Home],
  ["공연", Ticket],
  ["주차", SquareParking],
  ["혼잡도", AudioLines],
  ["레이어", Layers3],
] as const;

function Atlas({ park, data }: { park: ParkData; data: FacilityData }) {
  const view = usePark((s) => s.view),
    interior = usePark((s) => s.interior),
    [mode, setMode] = useState<Mode>("탐색"),
    [query, setQuery] = useState(""),
    [sheet, setSheet] = useState(1),
    [collapsed, collapse] = useState(false);
  const y = useRef(0),
    input = useRef<HTMLInputElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    listScroll = useRef(0),
    openButton = useRef<HTMLButtonElement>(null),
    closeButton = useRef<HTMLButtonElement>(null);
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
            if (!old.selectedId && !old.eventId) {
              listScroll.current = scroll.current?.scrollTop ?? 0;
            }
            collapse(false);
            setSheet(1);
            input.current?.blur();
            scroll.current?.scrollTo(0, 0);
          } else {
            requestAnimationFrame(() =>
              scroll.current?.scrollTo(0, listScroll.current),
            );
          }
        }
      }),
    [],
  );
  function changeMode(m: Mode) {
    setMode(m);
    setQuery("");
    listScroll.current = 0;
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
        <aside className="context" aria-label="공원 방문 정보" data-seed>
          <button
            className="handle"
            type="button"
            aria-label="정보 패널 높이 변경"
            aria-expanded={sheet !== 0}
            aria-controls="visitor-sidebar"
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
            <span aria-hidden="true" />
          </button>
          <SideNavigation.Provider collapsed={false}>
            <SideNavigation.Root className="sidebarNav" aria-label="공원 메뉴">
              <SideNavigation.Header className="sidebarBrand">
                <button
                  type="button"
                  aria-label="올림픽공원 처음으로"
                  onClick={() => {
                    changeMode("탐색");
                    home();
                  }}
                >
                  <Image
                    src="/icons/olympic-park.avif"
                    width={34}
                    height={34}
                    alt=""
                    loading="eager"
                  />
                </button>
              </SideNavigation.Header>
              <SideNavigation.Content className="sidebarMenu">
                <SideNavigation.Group className="sidebarDestinations">
                  {destinations.map(([item, Icon]) => (
                    <SideNavigation.Item
                      key={item}
                      current={mode === item}
                      aria-current={mode === item ? "page" : undefined}
                      aria-controls="visitor-sidebar"
                      onClick={() => changeMode(item)}
                    >
                      <SideNavigation.ItemPrefixIcon svg={<Icon />} />
                      <SideNavigation.ItemLabel>{item}</SideNavigation.ItemLabel>
                    </SideNavigation.Item>
                  ))}
                </SideNavigation.Group>
              </SideNavigation.Content>
              {collapsed && (
                <SideNavigation.Footer className="sidebarOpen">
                  <button
                    ref={openButton}
                    className="sidebarToggle"
                    type="button"
                    title="정보 패널 열기"
                    aria-label="정보 패널 열기"
                    aria-controls="visitor-sidebar"
                    aria-expanded={false}
                    onClick={() => {
                      collapse(false);
                      requestAnimationFrame(() => closeButton.current?.focus());
                    }}
                  >
                    <PanelLeftOpen size={18} />
                  </button>
                </SideNavigation.Footer>
              )}
            </SideNavigation.Root>
          </SideNavigation.Provider>
          <SidePanel.Root direction="left" modal={false} open>
            <section
              id="visitor-sidebar"
              className="sidebarPanel"
              aria-labelledby="park-sidebar-title"
            >
              <SidePanel.Header className="sidebarHead">
                <SidePanel.Title asChild>
                  <h1 id="park-sidebar-title">올림픽공원</h1>
                </SidePanel.Title>
                <button
                  ref={closeButton}
                  className="sidebarToggle"
                  type="button"
                  title="정보 패널 접기"
                  aria-label="정보 패널 접기"
                  aria-controls="visitor-sidebar"
                  aria-expanded={true}
                  onClick={() => {
                    collapse(true);
                    requestAnimationFrame(() => openButton.current?.focus());
                  }}
                >
                  <PanelLeftClose size={18} />
                </button>
              </SidePanel.Header>
              {!interior && <div className="searchDock">{search}</div>}
              <SidePanel.Body ref={scroll} className="contextScroll">
                {interior ? (
                  <InteriorBar
                    id={interior}
                    name={pois.find((p) => p.id === interior)?.name.ko ?? "공연장"}
                  />
                ) : (
                  <VisitPanel
                    mode={mode}
                    changeMode={changeMode}
                    park={park}
                    facilities={data}
                    pois={pois}
                    query={query}
                    clear={() => changeMode("탐색")}
                  />
                )}
              </SidePanel.Body>
              {!interior && (
                <SidePanel.Footer className="sidebarActions">
                  <button
                    className="walkLaunch"
                    type="button"
                    onClick={() => {
                      const { selectedId, changeView } = usePark.getState();
                      const selected = pois.find((p) => p.id === selectedId);
                      changeView("walk", selected?.position);
                    }}
                  >
                    <Footprints size={17} />
                    보행 시점
                  </button>
                  <Controls home={home} />
                </SidePanel.Footer>
              )}
            </section>
          </SidePanel.Root>
        </aside>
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
