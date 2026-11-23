"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AudioLines,
  Building2,
  ChevronRight,
  ChevronUp,
  Compass,
  DoorOpen,
  Focus,
  Layers3,
  LocateFixed,
  Map,
  MapPin,
  Minus,
  Music2,
  Plus,
  RotateCw,
  Search,
  SquareParking,
  TrainFront,
  TreeDeciduous,
  X,
} from "lucide-react";
import {Input} from "./Input";
import * as Toggle from "@radix-ui/react-toggle";
import { usePark, layerNames } from "@/stores/parkStore";
import type { ParkData, FacilityData, Poi } from "@/types/park";
import { buildingPoi } from "@/lib/geo/facility";
import { unproject } from "@/lib/geo/projection";
const Scene = dynamic(() => import("../scene/ParkCanvas"), {
  ssr: false,
  loading: () => <p className="status">3D 장면 준비 중…</p>,
});
const kinds = {
  venue: "공연장",
  gate: "출입문",
  parking: "주차장",
  station: "지하철역",
  lawn: "잔디마당",
  plaza: "랜드마크",
  amenity: "편의시설",
};
const icons = {
  venue: Music2,
  gate: DoorOpen,
  parking: SquareParking,
  station: TrainFront,
  lawn: TreeDeciduous,
  plaza: MapPin,
  amenity: Building2,
};
const sources = {
  osm: "OpenStreetMap",
  "guide-map": "올림픽공원 종합안내도",
  "kspo-csv": "한국체육산업개발 CSV",
  manual: "직접 입력",
};
const confidence = {
  measured: "원본 좌표",
  aligned: "안내도 정렬",
  estimated: "위치 추정",
};
const normalize = (s: string) => s.toLowerCase().replace(/\s/g, "");
function Info({
  p,
  park,
  data,
}: {
  p: Poi;
  park: ParkData;
  data: FacilityData;
}) {
  const b = park.buildings.find((b) => b.id === p.id),
    d = data.details[p.id],
    coords = unproject(p.position, park.origin),
    spin = usePark((s) => s.orbit);
  return (
    <>
      <div className="panelTop">
        <span className="eyebrow">FACILITY DETAILS</span>
        <button
          aria-label="선택 해제"
          onClick={() => usePark.getState().select(null)}
        >
          <X size={17} />
        </button>
      </div>
      <h2>{p.name.ko}</h2>
      <p className="secondary">{p.name.en || p.name.aliases?.join(" · ")}</p>
      <dl>
        <dt>분류</dt>
        <dd>
          {b
            ? {
                concert: "공연장",
                sports: "체육시설",
                facility: "시설 건물",
                other: "일반 건물",
              }[b.category]
            : kinds[p.kind]}
        </dd>
        <dt>위치</dt>
        <dd>
          {coords.lat.toFixed(5)}, {coords.lon.toFixed(5)}
        </dd>
        <dt>좌표 출처</dt>
        <dd>
          {sources[p.source]} · {confidence[p.confidence]}
        </dd>
        {b && (
          <>
            <dt>건물 높이</dt>
            <dd>
              {b.height} m ·{" "}
              {b.confidence === "estimated" ? "높이 추정" : "OSM 기록"}
              {b.heightSource === "levels"
                ? " (층수 기준)"
                : b.heightSource === "default"
                  ? " (용도 기준)"
                  : ""}
            </dd>
          </>
        )}
        {Object.entries(d?.info ?? {}).map(([k, v]) => (
          <div className="dlrow" key={k}>
            <dt>{k}</dt>
            <dd>
              {v.startsWith("https://") ? (
                <a href={v} target="_blank" rel="noreferrer">
                  기관 페이지 ↗
                </a>
              ) : (
                v
              )}
            </dd>
          </div>
        ))}
      </dl>
      {d && <small>시설 정보 · 한국체육산업개발 CSV</small>}
      {d?.faq.map((f) => (
        <details key={f.question}>
          <summary>{f.question}</summary>
          <p>{f.answer}</p>
          <small>FAQ 제목 일치 · {f.keyword}</small>
        </details>
      ))}
      {(p.kind === "venue" || p.id === "lawn_88잔디마당") && (
        <p className="coming">공연 정보 연결 예정 · 내부 보기 준비 중</p>
      )}
      <button
        className="orbit"
        aria-pressed={spin}
        onClick={usePark.getState().spin}
      >
        <RotateCw size={15} /> {spin ? "회전 멈추기" : "시설 주변 회전"}
      </button>
    </>
  );
}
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
function Atlas({ park, data }: { park: ParkData; data: FacilityData }) {
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState<Poi["kind"]>("venue"),
    [settings, setSettings] = useState(false),
    [expanded, setExpanded] = useState(false);
  const startY = useRef(0),
    input = useRef<HTMLInputElement>(null);
  const buildings = useMemo(
    () => park.buildings.filter((b) => !b.venueId).map(buildingPoi),
    [park],
  );
  const id = usePark((s) => s.selectedId),
    layers = usePark((s) => s.layers),
    selected =
      park.pois.find((p) => p.id === id) ?? buildings.find((b) => b.id === id);
  const term = normalize(query);
  const results = [
    ...park.pois,
    ...buildings.filter((b) => b.name.ko !== "이름 미확인 건물"),
  ]
    .filter((p) =>
      term
        ? [p.name.ko, p.name.en, ...(p.name.aliases ?? [])].some(
            (n) => n && normalize(n).includes(term),
          )
        : p.kind === category || (category === "venue" && p.id === "lawn_88잔디마당"),
    )
    .sort(
      (a, b) =>
        Number(b.id === "venue_kspodome") - Number(a.id === "venue_kspodome"),
    );
  function home() {
    usePark.getState().select(null);
    usePark.getState().command({ kind: "home" });
    setExpanded(false);
  }
  function choose(p: Poi) {
    usePark.getState().select(p.id, p.position);
    input.current?.blur();
    setExpanded(false);
  }
  const list = (
    <>
      <div className="eyebrow">FACILITY DIRECTORY</div>
      <h2>시설 탐색</h2>
      <div className="chips">
        {(Object.keys(kinds) as Poi["kind"][]).map((k) => (
          <button
            key={k}
            aria-pressed={!term && category === k}
            onClick={() => {
              setQuery("");
              setCategory(k);
            }}
          >
            {kinds[k]}
          </button>
        ))}
      </div>
      <div className="listTitle">
        {term ? "검색 결과" : kinds[category]} <b>{results.length}</b>
      </div>
      <div className="results">
        {results.map((p) => {
          const Icon = icons[p.kind];
          return (
            <button
              className="result"
              key={p.id}
              aria-pressed={id === p.id}
              onClick={() => choose(p)}
            >
              <span className={"glyph " + p.kind}>
                <Icon size={17} />
              </span>
              <span>
                <strong>{p.name.ko}</strong>
                <small>
                  {p.name.aliases?.find((n) => n !== p.name.ko) ||
                    p.name.en ||
                    kinds[p.kind]}
                </small>
              </span>
              <ChevronRight size={15} />
            </button>
          );
        })}
        {!results.length && <p>일치하는 시설이 없습니다.</p>}
      </div>
    </>
  );
  const info = selected && <Info p={selected} park={park} data={data} />;
  return (
    <main>
      <Scene park={park} />
      <header>
        <div className="brand">
          <span>
            <Map size={25} />
          </span>
          <div>
            Olympic Park <em>3D</em>
            <small>서울 올림픽공원</small>
          </div>
        </div>
        <label className="search">
          <Search size={17} />
          <Input
            aria-label="시설명 또는 주차구역 검색"
            ref={input}
            placeholder="시설명 또는 주차구역 검색"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setExpanded(true);
              usePark.getState().select(null);
            }}
          />
        </label>
        <button className="overview" onClick={home}>
          <Focus size={17} />
          전체 보기
        </button>
        <button
          aria-expanded={settings}
          className="layerButton"
          onClick={() => setSettings(!settings)}
          aria-label="지도 레이어"
        >
          <Layers3 size={17} />
          <span>레이어</span>
        </button>
      </header>
      {settings && (
        <aside className="settings panel">
          <div className="panelTop">
            <h3>지도 레이어</h3>
            <button aria-label="레이어 닫기" onClick={() => setSettings(false)}>
              <X size={16} />
            </button>
          </div>
          {(Object.keys(layerNames) as (keyof typeof layerNames)[]).map((k) => (
            <Toggle.Root
              className="toggle"
              key={k}
              pressed={layers[k]}
              onPressedChange={() => usePark.getState().toggle(k)}
            >
              {layerNames[k]}
              <i />
            </Toggle.Root>
          ))}
          {["혼잡도", "이동 경로"].map((k) => (
            <button disabled className="toggle" key={k}>
              {k}
              <small>준비 중</small>
            </button>
          ))}
        </aside>
      )}
      <aside className="directory panel">{list}</aside>
      {selected && <aside className="info panel">{info}</aside>}
      <div className={"sheet panel " + (expanded || selected ? "open" : "")}>
        <button
          className="handle"
          aria-label="시설 시트 열기 또는 접기"
          onPointerDown={(e) => {
            startY.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            const dy = e.clientY - startY.current;
            if (dy > 25 || (!dy && (expanded || selected))) {
              setExpanded(false);
              usePark.getState().select(null);
            } else setExpanded(true);
          }}
          onClick={(e) => {
            if (e.detail === 0) {
              setExpanded(!expanded);
              usePark.getState().select(null);
            }
          }}
        >
          <i />
          <span>
            <AudioLines size={16} /> 시설 탐색
          </span>
          <ChevronUp size={16} />
        </button>
        {(expanded || selected) && (
          <div className="sheetBody">{info || list}</div>
        )}
      </div>
      <Controls home={home} />
      <footer>
        <span>
          <i /> 올림픽공원 3D 지도
        </span>
        <div>
          <a href="https://www.openstreetmap.org/copyright">
            © OpenStreetMap contributors · ODbL
          </a>{" "}
          · 올림픽공원 종합안내도: 한국체육산업개발
        </div>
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
      .then(([park, data]) => setState({ park, data }))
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
