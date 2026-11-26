import { useEffect, useMemo, type RefObject } from "react";
import {
  Map,
  MousePointer2,
  Footprints,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  MapPin,
  Minus,
  Plus,
} from "lucide-react";
import { usePark, walkKeys } from "@/stores/parkStore";
import type { ParkData, Vec2 } from "@/types/park";
import type { PickDeparture } from "../scene/WalkPickSurface";
import { WalkPicker } from "./WalkPicker";
const path = (r: Vec2[]) => "M" + r.map((p) => p.join(" ")).join("L");
function Locator({ park }: { park: ParkData }) {
  const { minX, minZ, maxX, maxZ } = park.bounds;
  const drawing = useMemo(
    () => ({
      perimeter: path(park.boundary) + "Z",
      water: park.layers
        .filter((l) => l.kind === "water")
        .flatMap((l) => l.polygons.map((r) => path(r) + "Z"))
        .join(""),
      trails: park.lines.map((l) => path(l.points)).join(""),
      venues: park.buildings.map((b) => path(b.footprint[0]) + "Z").join(""),
    }),
    [park],
  );
  return (
    <svg
      className="locator"
      aria-label="공원 내 현재 위치와 바라보는 방향"
      viewBox={[
        minX - 80,
        minZ - 80,
        maxX - minX + 160,
        maxZ - minZ + 160,
      ].join(" ")}
    >
      <path d={drawing.perimeter} fill="#c4d5af" />
      <path d={drawing.water} fill="#86b5c2" />
      <path d={drawing.trails} fill="none" stroke="#fbf7e7" strokeWidth="8" />
      <path d={drawing.venues} fill="#89998c" />
      <g id="walk-position">
        <circle r="60" fill="#fff" opacity=".8" />
        <path d="M0 -60L37 34L0 21L-37 34Z" fill="#195744" />
      </g>
    </svg>
  );
}
const directions = [
  ["KeyW", "앞으로", ArrowUp],
  ["KeyA", "왼쪽으로", ArrowLeft],
  ["KeyS", "뒤로", ArrowDown],
  ["KeyD", "오른쪽으로", ArrowRight],
] as const;
export function WalkPanel({
  park,
  view,
  pickDeparture,
}: {
  park: ParkData;
  view: "walk" | "pick";
  pickDeparture: RefObject<PickDeparture | null>;
}) {
  const change = usePark((s) => s.changeView);
  useEffect(() => {
    if (view !== "pick") return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape") change("map");
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [change, view]);
  return (
    <>
      <div className="walkBar">
        <strong>
          <Footprints size={19} />
          {view === "walk" ? "올림픽공원 산책" : "출발 위치 선택"}
        </strong>
        {view === "walk" && (
          <button onClick={() => change("pick")}>
            <MapPin size={16} />
            위치 변경
          </button>
        )}
        <button onClick={() => change("map")}>
          <Map size={16} />
          전체 지도
        </button>
      </div>
      {view === "pick" && (
        <div
          className="walkPickZoom glass"
          role="group"
          aria-label="출발 위치 확대·축소"
        >
          <button
            aria-label="확대"
            onClick={() => usePark.getState().command({ kind: "in" })}
          >
            <Plus size={18} />
          </button>
          <button
            aria-label="축소"
            onClick={() => usePark.getState().command({ kind: "out" })}
          >
            <Minus size={18} />
          </button>
        </div>
      )}
      {view === "walk" ? (
        <>
          <Locator park={park} />
          <div className="walkHint">
            <MousePointer2 size={15} />
            드래그로 둘러보기 <span>· WASD 또는 방향키로 이동</span>
          </div>
          <div className="walkPad" aria-label="보행 이동">
            {directions.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-label={label}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  walkKeys.add(key);
                }}
                onLostPointerCapture={() => walkKeys.delete(key)}
                onPointerUp={() => walkKeys.delete(key)}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    walkKeys.add(key);
                  }
                }}
                onKeyUp={() => walkKeys.delete(key)}
                onBlur={() => walkKeys.delete(key)}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </>
      ) : (
        <WalkPicker resolve={pickDeparture} />
      )}
    </>
  );
}
