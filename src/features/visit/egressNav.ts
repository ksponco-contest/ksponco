import { create } from "zustand";
import type { Vec2 } from "@/types/park";

/**
 * 막차런 길 안내 재생 상태. 창(Egress.tsx)이 시작·정지를 정하고, 지도 위
 * 보행자(EgressWalker)가 진행률을 갱신한다.
 */
export const useEgressNav = create<{
  points: Vec2[];
  from: string;
  to: string;
  playing: boolean;
  /** 0(공연장) ~ 1(역 출구) */
  progress: number;
  /** 바뀔 때마다 보행자가 처음부터 다시 걷는다. */
  run: number;
  start: (points: Vec2[], from: string, to: string) => void;
  toggle: () => void;
  restart: () => void;
  pause: () => void;
  stop: () => void;
  setProgress: (progress: number) => void;
}>((set) => ({
  points: [],
  from: "",
  to: "",
  playing: false,
  progress: 0,
  run: 0,
  start: (points, from, to) =>
    set((s) => ({ points, from, to, playing: true, progress: 0, run: s.run + 1 })),
  toggle: () =>
    set((s) =>
      s.progress >= 1
        ? { playing: true, progress: 0, run: s.run + 1 }
        : { playing: !s.playing },
    ),
  restart: () => set((s) => ({ playing: true, progress: 0, run: s.run + 1 })),
  pause: () => set({ playing: false }),
  stop: () => set({ points: [], playing: false, progress: 0 }),
  setProgress: (progress) =>
    set(progress >= 1 ? { progress: 1, playing: false } : { progress }),
}));
