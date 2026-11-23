import { create } from "zustand";
import type { Vec2 } from "@/types/park";
export const layerNames = {
  buildings: "건물",
  roads: "도로·산책로",
  grass: "녹지",
  water: "수계",
  pois: "시설 라벨",
} as const;
type Layer = keyof typeof layerNames;
type Command =
  { kind: "home" | "in" | "out" | "north" } | { kind: "focus"; position: Vec2 };
interface State {
  selectedId: string | null;
  hoveredId: string | null;
  layers: Record<Layer, boolean>;
  cameraCommand: Command;
  orbit: boolean;
  select: (id: string | null, position?: Vec2) => void;
  hover: (id: string | null) => void;
  command: (c: Command) => void;
  toggle: (l: Layer) => void;
  spin: () => void;
}
export const usePark = create<State>((set) => ({
  selectedId: null,
  hoveredId: null,
  layers: {
    buildings: true,
    roads: true,
    grass: true,
    water: true,
    pois: true,
  },
  cameraCommand: { kind: "home" },
  orbit: false,
  select: (selectedId, position) =>
    set({
      selectedId,
      orbit: false,
      hoveredId: null,
      ...(position
        ? { cameraCommand: { kind: "focus" as const, position } }
        : {}),
    }),
  hover: (hoveredId) => set({ hoveredId }),
  command: (cameraCommand) => set({ cameraCommand, orbit: false }),
  toggle: (l) => set((s) => ({ layers: { ...s.layers, [l]: !s.layers[l] } })),
  spin: () => set((s) => ({ orbit: !s.orbit })),
}));
