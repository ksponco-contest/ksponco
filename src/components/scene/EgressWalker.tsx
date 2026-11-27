import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, Line, type CameraControlsImpl } from "@react-three/drei";
import { Shape, Vector3, type Group } from "three";
import { surfaceHeight } from "@/lib/geo/bridges";
import { useEgressNav } from "@/features/visit/egressNav";
import { usePark } from "@/stores/parkStore";
import type { ParkData } from "@/types/park";

/** 실제 도보 시간을 이만큼 압축해 재생한다(초). */
const MIN_SECONDS = 10,
  MAX_SECONDS = 24,
  METERS_PER_SECOND = 90;
/** 카메라가 보행자 뒤에서 따라가는 거리와 높이(m). */
const BEHIND = 120,
  ABOVE = 105;

const arrow = (() => {
  const s = new Shape();
  // rotation-x -90°로 눕히면 도형의 -y가 +z(그룹의 진행 방향)가 된다.
  s.moveTo(0, -9);
  s.lineTo(5.5, 4);
  s.lineTo(0, 1);
  s.lineTo(-5.5, 4);
  s.closePath();
  return s;
})();

/**
 * 막차런 길 안내: 공연장에서 역 출구까지 사람이 걸어가듯 경로를 따라
 * 움직이고, 재생 중에는 카메라가 뒤에서 따라간다.
 */
export function EgressWalker({ park }: { park: ParkData }) {
  const points = useEgressNav((s) => s.points),
    playing = useEgressNav((s) => s.playing),
    run = useEgressNav((s) => s.run),
    from = useEgressNav((s) => s.from),
    to = useEgressNav((s) => s.to);
  const controls = useThree((s) => s.controls) as CameraControlsImpl | null;
  const path = useMemo(
    () =>
      points.map(
        ([x, z]) => new Vector3(x, surfaceHeight(park, x, z) + 0.9, z),
      ),
    [points, park],
  );
  const lengths = useMemo(() => {
    const out = [0];
    for (let i = 1; i < path.length; i++)
      out.push(out[i - 1] + path[i].distanceTo(path[i - 1]));
    return out;
  }, [path]);
  const total = lengths.at(-1) ?? 0;
  const seconds = Math.min(
    MAX_SECONDS,
    Math.max(MIN_SECONDS, total / METERS_PER_SECOND),
  );

  const marker = useRef<Group>(null),
    heading = useRef(0),
    progress = useRef(0),
    since = useRef(0),
    finished = useRef(false);
  const dash = useRef<{ material: { dashOffset: number } } | null>(null);
  const [trail, setTrail] = useState<Vector3[]>([]);

  useEffect(() => {
    progress.current = useEgressNav.getState().progress;
    finished.current = false;
    if (path.length > 1) {
      const d = path[1].clone().sub(path[0]);
      heading.current = Math.atan2(d.x, d.z);
    }
    // 다음 프레임에 바로 지나온 길을 다시 그린다.
    since.current = 1;
  }, [run, path]);

  /** 경로 위 진행률 t 지점의 위치와 그 구간 방향. */
  const at = (t: number) => {
    const goal = t * total;
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < goal) i++;
    const a = path[i - 1],
      b = path[i],
      span = lengths[i] - lengths[i - 1] || 1;
    const pos = a.clone().lerp(b, Math.min(1, (goal - lengths[i - 1]) / span));
    return { pos, dir: b.clone().sub(a), index: i };
  };

  useFrame((_, dt) => {
    if (dash.current) dash.current.material.dashOffset -= dt * 10;
    if (path.length < 2 || !marker.current) return;
    if (playing)
      progress.current = Math.min(1, progress.current + dt / seconds);
    const { pos, dir, index } = at(progress.current);
    marker.current.position.copy(pos);
    // 방향은 부드럽게 돌려, 꺾이는 길에서 화면이 휙 돌지 않게 한다.
    const goal = Math.atan2(dir.x, dir.z);
    let turn = goal - heading.current;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    heading.current += turn * Math.min(1, dt * 3);
    marker.current.rotation.y = heading.current;

    if (playing && controls) {
      const back = new Vector3(
        -Math.sin(heading.current),
        0,
        -Math.cos(heading.current),
      );
      controls.setLookAt(
        pos.x + back.x * BEHIND,
        pos.y + ABOVE,
        pos.z + back.z * BEHIND,
        pos.x,
        pos.y,
        pos.z,
        true,
      );
    }

    since.current += dt;
    if (since.current > 0.08 || progress.current >= 1) {
      since.current = 0;
      const nav = useEgressNav.getState();
      if (playing && nav.progress !== progress.current)
        nav.setProgress(progress.current);
      // 도착하면 지나온 길을 지워 전체 경로가 파랗게 보이게 한다.
      setTrail(progress.current >= 1 ? [] : [...path.slice(0, index), pos]);
      if (progress.current >= 1 && !finished.current) {
        finished.current = true;
        usePark.getState().command({ kind: "route", points });
      }
    }
  });

  if (path.length < 2) return null;
  const start = path[0],
    end = path.at(-1)!;
  return (
    <>
      <Line
        ref={dash as never}
        points={path}
        color="#ffffff"
        lineWidth={2}
        dashed
        dashSize={5}
        gapSize={7}
        position={[0, 0.15, 0]}
      />
      {trail.length > 1 && (
        <Line
          points={trail}
          color="#8a97a3"
          lineWidth={6}
          position={[0, 0.25, 0]}
        />
      )}
      <Html center position={[start.x, start.y + 4, start.z]} zIndexRange={[9, 9]}>
        <span className="navPin navPinFrom">{from}</span>
      </Html>
      <Html center position={[end.x, end.y + 4, end.z]} zIndexRange={[9, 9]}>
        <span className="navPin navPinTo">{to}</span>
      </Html>
      <group ref={marker}>
        <mesh rotation-x={-Math.PI / 2} position-y={0.3}>
          <circleGeometry args={[14, 32]} />
          <meshBasicMaterial color="#3182f6" transparent opacity={0.16} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={0.5}>
          <shapeGeometry args={[arrow]} />
          <meshBasicMaterial color="#1b64da" />
        </mesh>
        <Html center position={[0, 9, 0]} zIndexRange={[10, 10]}>
          <span className="navWalker" data-playing={playing || undefined}>
            <span className="navWalkerPulse" />
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <circle cx="13" cy="4" r="2.2" fill="currentColor" />
              <path
                className="navLegA"
                d="M12 8 L10.5 14 L8 20"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
              <path
                className="navLegB"
                d="M12 8 L10.5 14 L14 20"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M7 11 L10 8.5 L13 8 L15.5 11.5 L18 12.5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
          </span>
        </Html>
      </group>
    </>
  );
}
