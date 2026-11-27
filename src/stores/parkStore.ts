import { create } from "zustand";
import type { Vec2 } from "@/types/park";
import type { Zone } from "@/lib/park/places";
export const layerNames = {
  buildings: "건물",
  roads: "도로·산책로",
  grass: "녹지",
  water: "수계",
  pois: "시설 라벨",
  events: "공연",
  parking: "주차",
  crowd: "혼잡도",
  route: "보행 경로",
} as const;
type Layer = keyof typeof layerNames;
type Command =
  | { kind: "route"; points: Vec2[] }
  | { kind: "home" | "in" | "out" | "north" }
  | { kind: "focus"; position: Vec2 };
export type ParkView = "map" | "pick" | "walk";
interface State {
  view: ParkView;
  departure: Vec2;
  exactDeparture: boolean;
  changeView: (view: ParkView, departure?: Vec2) => void;
  eventId: string | null;
  selectedId: string | null;
  hoveredId: string | null;
  /** 실내 모델로 들어가 있는 공연장 id */
  interior: string | null;
  /** 실내에서 보고 있는 좌석 프리셋 번호 */
  seat: number;
  sit: (seat: number) => void;
  enter: (id: string) => void;
  exit: () => void;
  layers: Record<Layer, boolean>;
  cameraCommand: Command;
  orbit: boolean;
  /** 탐색 탭에서 고른 안내도 존. 그 존 장소만 지도 라벨로 보인다. */
  zone: Zone | null;
  setZone: (zone: Zone | null) => void;
  select: (id: string | null, position?: Vec2, eventId?: string) => void;
  hover: (id: string | null) => void;
  command: (c: Command) => void;
  toggle: (l: Layer) => void;
  spin: () => void;
}
export const usePark = create<State>((set) => ({
  view: "map",
  departure: [50, 112],
  exactDeparture: false,
  changeView: (view, departure = [50, 112]) =>
    set((state) => ({
      view,
      departure,
      exactDeparture: state.view === "pick" && view === "walk",
      selectedId: null,
      eventId: null,
      hoveredId: null,
      interior: null,
      orbit: false,
      cameraCommand: { kind: "home" },
    })),
  interior: null,
  seat: 0,
  sit: (seat) => set({ seat }),
  enter: (interior) =>
    set({ interior, seat: 0, orbit: false, hoveredId: null }),
  exit: () => set({ interior: null }),
  selectedId: null,
  eventId: null,
  hoveredId: null,
  layers: {
    buildings: true,
    roads: true,
    grass: true,
    water: true,
    pois: true,
    events: false,
    parking: false,
    crowd: false,
    route: true,
  },
  cameraCommand: { kind: "home" },
  orbit: false,
  zone: null,
  setZone: (zone) => set({ zone }),
  select: (selectedId, position, eventId) =>
    set((s) => ({
      // 같은 공연장의 공연·시설 정보를 오가는 동안은 실내에 머문다.
      interior: s.interior === selectedId ? s.interior : null,
      selectedId,
      eventId: eventId ?? null,
      orbit: false,
      hoveredId: null,
      ...(position
        ? { cameraCommand: { kind: "focus" as const, position } }
        : {}),
    })),
  hover: (hoveredId) => set({ hoveredId }),
  command: (cameraCommand) => set({ cameraCommand, orbit: false }),
  toggle: (l) => set((s) => ({ layers: { ...s.layers, [l]: !s.layers[l] } })),
  spin: () => set((s) => ({ orbit: !s.orbit })),
}));

export const walkKeys = new Set<string>();
