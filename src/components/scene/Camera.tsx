import { useEffect, useMemo, useRef, useState } from "react";
import { CameraControls, CameraControlsImpl, Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import type { ParkData, Poi, Vec2 } from "@/types/park";
import { usePark } from "@/stores/parkStore";
import { useVisit } from "@/features/visit/client";
import { useMinute } from "@/features/visit/useMinute";
import { isShowInProgress } from "@/lib/park/egress";
import { seoulDate } from "@/features/visit/types";
import { getElevation } from "@/lib/geo/elevation";
import { poiIcon, subwayLineColors } from "@/lib/park/icons";
import { LONE_TREE } from "./LoneTree";
import { places, zoneColors } from "@/lib/park/places";
import { zoneIds } from "@/lib/park/zones";
import { buildingPoi, hasBuildingName } from "@/lib/geo/facility";
import Image from "next/image";

// Keep the subway exits just outside the park reachable from the map.
const OUTLINE_MARGIN = 160;
// 동시에 비추는 공연장 조명 자리 수. 넘치는 공연은 라벨 배지만 단다.
const SHOW_LIGHTS = 4;
// 맥(트랙패드 중심)인지. 지도 드래그 버튼 배치를 나누는 데만 쓴다.
const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

function nearestParkPoint([x, z]: Vec2, ring: Vec2[]): Vec2 {
  let inside = false,
    best = Infinity;
  let nearest: Vec2 = [x, z];
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1],
      [c, d] = ring[i];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
      inside = !inside;
    const dx = c - a,
      dz = d - b;
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
    );
    const q: Vec2 = [a + t * dx, b + t * dz],
      distance = Math.hypot(x - q[0], z - q[1]);
    if (distance < best) {
      best = distance;
      nearest = q;
    }
  }
  return inside ? [x, z] : nearest;
}

function limitMapTarget(x: number, z: number, ring: Vec2[]): Vec2 {
  const [edgeX, edgeZ] = nearestParkPoint([x, z], ring);
  const distance = Math.hypot(x - edgeX, z - edgeZ);
  if (distance <= OUTLINE_MARGIN) return [x, z];
  const scale = OUTLINE_MARGIN / distance;
  return [edgeX + (x - edgeX) * scale, edgeZ + (z - edgeZ) * scale];
}

/** 장소 카드가 뜨는 focus 카메라의 대상까지 거리(setLookAt 오프셋 130, 235, 240의 길이). */
const FOCUS_DISTANCE = Math.hypot(130, 235, 240);
const FOV = 48;
/**
 * 장소 카드가 화면 왼쪽을 차지하므로 대상 장소를 화면 중앙에서 오른쪽으로 200px 밀어 보인다.
 * 초점 오프셋은 카메라 자체를 옮기므로, 이후 회전도 이 화면 위치를 축으로 돌아 장소가 제자리에 있다.
 */
const CARD_SHIFT = 200;
function cardOffset(width: number, height: number): [number, number] {
  if (!places[usePark.getState().selectedId ?? ""]) return [0, 0];
  const perPixel =
    (2 * FOCUS_DISTANCE * Math.tan((FOV * Math.PI) / 360)) / height;
  if (width < 768) {
    // 하단 시트(높이 58dvh) 위쪽에 남는 지도 영역 가운데로 올린다.
    const visibleCenter = (120 + height * 0.42 - 78) / 2;
    return [0, (height / 2 - visibleCenter) * perPixel];
  }
  return [-CARD_SHIFT * perPixel, 0];
}

export function Camera({ park }: { park: ParkData }) {
  const ref = useRef<CameraControls>(null);
  const command = usePark((s) => s.cameraCommand),
    orbit = usePark((s) => s.orbit);
  const size = useThree((s) => s.size);
  const initial = useRef(true);
  const stations = useMemo(
    () => park.pois.filter((p) => p.subwayLines && !p.stationId).map((p) => p.position),
    [park.pois],
  );
  const MapControls = useMemo(() => {
    const outline = park.boundary;
    return class extends CameraControlsImpl {
      override moveTo(x: number, _y: number, z: number, transition = false) {
        const [targetX, targetZ] = limitMapTarget(x, z, outline);
        return super.moveTo(targetX, getElevation(targetX, targetZ), targetZ, transition);
      }

      override setLookAt(
        x: number, y: number, z: number,
        tx: number, ty: number, tz: number,
        transition = false,
      ) {
        const [targetX, targetZ] = stations.some(([x, z]) => x === tx && z === tz)
          ? [tx, tz]
          : limitMapTarget(tx, tz, outline);
        // Programmatic camera moves also have to respect the zoom limits.
        const offset = new Vector3(x - tx, y - ty, z - tz)
          .clampLength(this.minDistance, this.maxDistance);
        const done = super.setLookAt(
          targetX + offset.x, ty + offset.y, targetZ + offset.z,
          targetX, ty, targetZ, transition,
        );
        // 사용자가 돌린 방위각은 바퀴 수만큼 누적되는데(예: 10바퀴 = 20π) 새 목표는 -π~π라,
        // 그대로 두면 이동하면서 돌린 바퀴 수를 거꾸로 전부 풀어 버린다. 가까운 쪽으로 돌게 맞춘다.
        this.normalizeRotations();
        return done;
      }
    };
  }, [park.boundary, stations]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !size.width || !size.height) return;
    const overview = [...park.boundary, ...stations];
    const xs = overview.map(([x]) => x);
    const zs = overview.map(([, z]) => z);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2,
      z = (Math.min(...zs) + Math.max(...zs)) / 2;
    const aspect = size.width / size.height;
    const direction = (
      aspect < 0.9
        ? new Vector3(0.06, 0.89, 0.46)
        : new Vector3(0.08, 0.87, 0.49)
    ).normalize();
    const right = new Vector3(direction.z, 0, -direction.x).normalize();
    const up = new Vector3().crossVectors(direction, right);
    const tan = Math.tan((24 * Math.PI) / 180);
    // Leave room for station labels and screen controls around the map.
    const fitWidth = Math.min(0.87, Math.max(0.5, 1 - 100 / size.width));
    const distance = Math.max(...overview.map(([bx, bz]) => {
      const v = new Vector3(bx - x, getElevation(bx, bz), bz - z);
      return v.dot(direction) + Math.max(
        Math.abs(v.dot(right)) / (tan * aspect * fitWidth),
        Math.abs(v.dot(up)) / (tan * 0.8),
      );
    }));
    c.maxDistance = distance;
    if (command.kind !== "focus") c.setFocalOffset(0, 0, 0, true);
    // 마우스 데스크톱은 지도 표준대로 왼쪽 드래그 = 이동, 오른쪽 드래그 = 회전.
    // 브라우저는 맥 트랙패드의 누른 채 끌기와 마우스 왼쪽 드래그를 구분하지 못해서,
    // 맥에서는 트랙패드에 익숙한 기존 배치(한 손가락 = 회전, 두 손가락 누름 = 이동)를 유지한다.
    if (MAC) {
      c.mouseButtons.left = CameraControlsImpl.ACTION.ROTATE;
      c.mouseButtons.right = CameraControlsImpl.ACTION.SCREEN_PAN;
    } else {
      c.mouseButtons.left = CameraControlsImpl.ACTION.SCREEN_PAN;
      c.mouseButtons.right = CameraControlsImpl.ACTION.ROTATE;
    }
    c.touches.three = 0;
    c.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    if (command.kind === "home") {
      c.setLookAt(
        x + direction.x * distance,
        direction.y * distance,
        z + direction.z * distance,
        x,
        0,
        z,
        !initial.current,
      );
    } else if (command.kind === "route") {
      const xs = command.points.map((p) => p[0]),
        zs = command.points.map((p) => p[1]);
      const west = Math.min(...xs),
        east = Math.max(...xs),
        north = Math.min(...zs),
        south = Math.max(...zs);
      const cx = (west + east) / 2,
        cz = (north + south) / 2;
      const range = Math.max(100, (east - west) / aspect, south - north) * 1.75;
      c.setLookAt(
        cx,
        getElevation(cx, cz) + range,
        cz + range * 0.35,
        cx,
        getElevation(cx, cz),
        cz,
        true,
      );
    } else if (command.kind === "focus") {
      const station = park.pois.find(p => p.subwayLines && p.position[0] === command.position[0] && p.position[1] === command.position[1]);
      const [a, b] = station ? station.position : nearestParkPoint(command.position, park.boundary);
      const y = getElevation(a, b);
      c.setLookAt(a + 130, y + 235, b + 240, a, y, b, true);
      c.setFocalOffset(...cardOffset(size.width, size.height), 0, true);
    } else if (command.kind === "north") {
      c.dollyTo(c.distance, true);
      // 누적된 바퀴 수를 먼저 지워야 북쪽까지 반 바퀴 안쪽으로만 돈다.
      c.normalizeRotations().rotateTo(0, c.polarAngle, true);
    }
    else c.dolly(c.distance * (command.kind === "in" ? 0.3 : -0.42), true);
    initial.current = false;
  }, [command, park, size, stations]);
  // 장소 카드를 닫으면 카드 자리만큼 밀어 두었던 화면을 되돌린다.
  const carded = usePark((s) => Boolean(s.selectedId && places[s.selectedId]));
  useEffect(() => {
    if (!carded) ref.current?.setFocalOffset(0, 0, 0, true);
  }, [carded]);
  useFrame((_, dt) => {
    if (orbit) ref.current?.rotate(dt * 0.2, 0, false);
  });
  return (
    <CameraControls
      ref={ref}
      impl={MapControls}
      makeDefault
      smoothTime={0.34}
      minDistance={65}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 3}
    />
  );
}
export function Labels({ park }: { park: ParkData }) {
  const enabled = usePark((s) => s.layers.pois),
    selected = usePark((s) => s.selectedId),
    // 공연장처럼 POI가 있는 건물은 hover 라벨도 여기서 그린다(Buildings와 중복 방지).
    hovered = usePark((s) => s.hoveredId);
  const buildings = usePark((s) => s.layers.buildings);
  // 탐색 탭에서 존을 고르면 그 존 장소만 라벨로 남긴다. 라벨이 없던 건물도 이때는 라벨을 단다.
  const zone = usePark((s) => s.zone);
  const zoneSet = useMemo(() => (zone ? new Set(zoneIds(zone)) : null), [zone]);
  const candidates = useMemo(
    () => [
      ...park.pois,
      ...park.buildings
        .filter(hasBuildingName)
        .filter(
          (b) => zoneSet?.has(b.id) && !park.pois.some((p) => p.id === b.id),
        )
        .map(buildingPoi),
    ],
    [park, zoneSet],
  );
  const layers = usePark((s) => s.layers),
    data = useVisit((s) => s.data);
  const now = useMinute();
  const activeShows = useMemo(() => {
    const shows = new Map<string, { title: string; event: string }>();
    const feed = data.events;
    if (feed?.state === "published" || feed?.state === "live") {
      for (const entry of feed.items) {
        if (entry.facilityId && !shows.has(entry.facilityId) && isShowInProgress(entry, now))
          shows.set(entry.facilityId, { title: entry.title, event: entry.id });
      }
    }
    return shows;
  }, [data.events, now]);
  const showPois = useMemo(
    () => park.pois.filter((p) => activeShows.has(p.id)).slice(0, SHOW_LIGHTS),
    [park.pois, activeShows],
  );
  const marks = useMemo(() => {
    const result = new Map<string, { title: string; event?: string }>();
    if (layers.events)
      for (const e of data.events?.items ?? []) {
        if (e.facilityId && e.end! >= seoulDate() && !result.has(e.facilityId))
          result.set(e.facilityId, { title: e.title, event: e.id });
      }
    if (layers.parking) {
      for (const gate of ["gate_동2문", "gate_남2문", "gate_북2문"]) {
        const entrance = park.pois.find(p => p.id === gate);
        if (entrance) result.set(gate, { title: entrance.name.ko + " · 주차 집계 출입문" });
      }
      for (const p of park.pois.filter((p) => p.kind === "parking")) {
        const reading = data.parking?.items.find(item => item.facilityId === p.id);
        const value = reading?.available !== undefined
          ? "잔여 " + reading.available + "면"
          : reading?.value;
        result.set(p.id, { title: value ? p.name.ko + " · " + value : p.name.ko });
      }
    }
    if (layers.crowd)
      for (const e of data.crowd?.items ?? [])
        if (e.facilityId)
          result.set(e.facilityId, {
            title:
              e.title +
              " · " +
              (data.crowd?.state === "stale" ? "이전 " : "") +
              (e.method === "estimated" ? "예측 " : "관측 ") +
              e.value,
          });
    for (const [id, show] of activeShows) result.set(id, show);
    return result;
  }, [layers, data, park, activeShows]);
  const [labels, setLabels] = useState<{ poi: Poi; offsetY: number }[]>([]);
  const last = useRef(""),
    elapsed = useRef(0);
  const heights = new Map(
    park.buildings
      .filter((b) => b.venueId || zoneSet?.has(b.id))
      .map((b) => [b.id, b.height]),
  );
  // 라벨만 나홀로나무 꼭대기 위로 올린다(선택 고리는 지면에 둔다).
  const labelHeight = (id: string) =>
    heights.get(id) ?? (id === LONE_TREE.id ? LONE_TREE.height : 0);
  useFrame(({ camera, size }, dt) => {
    elapsed.current += dt;
    if (elapsed.current < 0.14) return;
    elapsed.current = 0;
    const boxes: { x: number; y: number; w: number }[] = [];
    const list: typeof labels = [];
    const order = [...candidates].sort(
      (a, b) =>
        Number(b.id === selected) - Number(a.id === selected) ||
        Number(b.id === hovered) - Number(a.id === hovered) ||
        Number(activeShows.has(b.id)) - Number(activeShows.has(a.id)) ||
        Number(marks.has(b.id)) - Number(marks.has(a.id)) ||
        Number(Boolean(b.subwayLines && !b.stationId)) - Number(Boolean(a.subwayLines && !a.stationId)) ||
        Number(b.id === "venue_kspodome") - Number(a.id === "venue_kspodome") ||
        Number(b.kind === "venue") - Number(a.kind === "venue"),
    );
    for (const p of order) {
      if (zoneSet) {
        if (!zoneSet.has(p.id) && p.id !== selected && p.id !== hovered)
          continue;
      } else if (
        (!enabled && !marks.has(p.id) && p.id !== hovered) ||
        (p.kind === "venue" && !buildings) ||
        (camera.position.y > 650 &&
          !marks.has(p.id) &&
          p.id !== hovered &&
          p.kind !== "venue" && !(p.subwayLines && !p.stationId) &&
          !["landmark_fort", "landmark_moat", "landmark_lake"].includes(p.id) &&
          p.id !== selected)
      )
        continue;
      const v = new Vector3(
        p.position[0],
        getElevation(...p.position) + labelHeight(p.id) + 8,
        p.position[1],
      ).project(camera);
      if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.95 || Math.abs(v.z) > 1)
        continue;
      const active = activeShows.has(p.id);
      const compactStation = p.subwayLines && !p.stationId && size.width < 600;
      const x = (v.x * size.width) / 2,
        y = (-v.y * size.height) / 2,
        w =
          (active ? 40 : 0) + (compactStation ? 6 : 18) + (p.subwayLines?.length ?? 0) * 9 +
          (poiIcon(p) && !marks.has(p.id) ? 20 : 0) +
          Math.min(
            19,
            (marks.get(p.id)?.title ?? p.name.ko).length,
          ) * 5.5;
      // 존 라벨은 모두 보여야 하므로 겹치면 위아래로 비켜 놓는다.
      const offsets = compactStation || active
        ? [0, 32, -32]
        : zoneSet
          ? [0, 34, -34, 68]
          : [0];
      // 존 모드는 라벨 실제 폭(반폭 합)으로 겹침을 판단해 촘촘히 놓는다.
      const apart = (b: { x: number; w: number }) =>
        Math.abs(b.x - x) < (zoneSet ? (w + b.w) / 2 + 8 : w + b.w);
      const offsetY = offsets.find((offset) =>
        Math.abs(y + offset) < size.height / 2 - 16 &&
        !boxes.some((b) => apart(b) && Math.abs(b.y - y - offset) < 32),
      );
      if (offsetY === undefined) continue;
      boxes.push({ x, y: y + offsetY, w });
      list.push({ poi: p, offsetY });
      if (list.length >= (zoneSet ? 30 : camera.position.y > 650 ? 11 : 14))
        break;
    }
    const key = list.map(({ poi, offsetY }) => `${poi.id}:${offsetY}`).join("|");
    if (key !== last.current) {
      last.current = key;
      setLabels(list);
    }
  });
  const focus = park.pois.find((p) => p.id === selected);
  return (
    <>
      {/* 조명 수가 바뀌면 three.js가 조명을 받는 모든 재질의 셰이더를 다시 컴파일해 화면이 잠깐 멈춘다.
          공연 일정이 늦게 도착하거나 공연이 시작·끝날 때마다 그러지 않게 자리는 늘 고정해 두고 밝기만 바꾼다. */}
      {Array.from({ length: SHOW_LIGHTS }, (_, i) => {
        const p = buildings ? showPois[i] : undefined;
        return (
          <pointLight
            key={i}
            color="#ff80af"
            intensity={p ? 22000 : 0}
            distance={165}
            position={
              p
                ? [
                    p.position[0],
                    getElevation(...p.position) + labelHeight(p.id) + 22,
                    p.position[1],
                  ]
                : [0, -1000, 0]
            }
          />
        );
      })}
      {focus && (
        <mesh
          position={[
            focus.position[0],
            getElevation(...focus.position) +
              (heights.get(focus.id) ?? 0) +
              0.5,
            focus.position[1],
          ]}
          rotation-x={-Math.PI / 2}
        >
          <ringGeometry args={[10, 13, 36]} />
          <meshBasicMaterial color="#b15e2f" />
        </mesh>
      )}
      {labels.map(({ poi: p, offsetY }) => (
        <Html
          key={p.id}
          center
          zIndexRange={[8, 1]}
          position={[
            p.position[0],
            getElevation(...p.position) + labelHeight(p.id) + 8,
            p.position[1],
          ]}
        >
          <button
            className={
              "maplabel " +
              (activeShows.has(p.id) ? "showInProgress " : "") +
              (marks.has(p.id) ? "overlayLabel " : "") +
              (p.kind === "venue" ? "venue " : "") +
              (zone && zoneSet?.has(p.id) ? "zoneLabel" : "")
            }
            style={
              {
                ...(offsetY ? { translate: `0 ${offsetY}px` } : {}),
                ...(zone ? { "--zone": zoneColors[zone] } : {}),
              } as React.CSSProperties
            }
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              usePark
                .getState()
                .select(p.id, p.position, marks.get(p.id)?.event);
            }}
          >
            {activeShows.has(p.id) && (
              <span className="showBadge" title="공식 일정 기준">공연 중</span>
            )}
            {p.subwayLines?.map((line) => (
              <span
                key={line}
                className={`lineBadge line${line}`}
                style={{ backgroundColor: subwayLineColors[line] }}
                aria-label={`${line}호선`}
              >
                {line}
              </span>
            ))}
            {poiIcon(p) && !marks.has(p.id) && (
              <Image src={poiIcon(p)!} width={16} height={16} alt="" />
            )}
            {marks.get(p.id)?.title ?? p.name.ko}
          </button>
        </Html>
      ))}
    </>
  );
}
