"use client";
import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { DirectionalLight, Object3D } from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { usePathname } from "next/navigation";
import { PerformanceMonitor } from "@react-three/drei";
import { VisitLayers } from "./VisitLayers";
import { EgressWalker } from "./EgressWalker";
import { Walker } from "./Walker";
import { WalkPickSurface, type PickDeparture } from "./WalkPickSurface";
import { Fixtures } from "./Fixtures";
import { Environment } from "@react-three/drei";
import { Terrain } from "./Terrain";
import { Bridges } from "./Bridges";
import { Surroundings } from "./Surroundings";
import { SubwayLines } from "./SubwayLines";
import { Trees } from "./Trees";
import { LoneTree, LONE_TREE } from "./LoneTree";
import { Buildings } from "./Buildings";
import { ImmersiveLandmarks } from "./ImmersiveLandmarks";
import { Camera, Labels } from "./Camera";
import { Interior } from "./Interior";
import { usePark } from "@/stores/parkStore";
import { isSoftwareRenderer } from "@/lib/softwareRenderer";
import type { ParkData } from "@/types/park";
import { PcSkeletonMap } from "@/components/PcSkeleton";

/**
 * 3D 장면을 처음 그리는 순간 알린다. 하늘빛(HDR) 같은 자원을 받는 동안에는
 * 장면 전체가 멈춰 있어 이 부품도 뜨지 않으므로, 이게 불리면 진짜로 지도가 보이는 것이다.
 * 뼈대를 보여 주려고 더 기다리지 않는다: 첫 프레임에서 바로 알린다.
 */
function FirstFrames({ onReady }: { onReady: () => void }) {
  const told = useRef(false);
  useFrame(() => {
    if (told.current) return;
    told.current = true;
    onReady();
  });
  return null;
}
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="status">
        3D 지도를 열 수 없습니다. WebGL 2를 지원하는 브라우저에서 다시 열어
        주세요.
      </p>
    ) : (
      this.props.children
    );
  }
}
function Stats({ report }: { report: (s: string) => void }) {
  const frames = useRef(0),
    time = useRef(0);
  useFrame(({ gl }, dt) => {
    time.current += dt;
    frames.current++;
    if (time.current >= 1) {
      report(
        Math.round(frames.current / time.current) +
          " FPS · " +
          gl.info.render.calls +
          " calls · " +
          gl.info.render.triangles +
          " triangles",
      );
      time.current = 0;
      frames.current = 0;
    }
  });
  return null;
}
function WalkSun({ shadows, night }: { shadows: boolean; night: boolean }) {
  const light = useRef<DirectionalLight>(null);
  const [target] = useState(() => new Object3D());
  useFrame(({ camera }) => {
    if (!light.current) return;
    target.position.copy(camera.position);
    light.current.position.set(
      camera.position.x + 80,
      camera.position.y + 115,
      camera.position.z - 64,
    );
  });
  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={light}
        target={target}
        color={night ? "#accaff" : "#ffffff"}
        intensity={night ? 0.48 : 1.75}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-85}
        shadow-camera-right={85}
        shadow-camera-top={85}
        shadow-camera-bottom={-85}
        shadow-camera-far={390}
        shadow-normalBias={0.045}
        shadow-bias={-0.0001}
      />
    </>
  );
}
function Quality() {
  const setDpr = useThree((s) => s.setDpr);
  return <PerformanceMonitor onDecline={() => setDpr(1)} />;
}
export default function ParkCanvas({
  park,
  pickDeparture,
  night,
}: {
  night: boolean;
  park: ParkData;
  pickDeparture: RefObject<PickDeparture | null>;
}) {
  const debug = new URLSearchParams(location.search).has("debug"),
    [stats, setStats] = useState("");
  const [desktop, setDesktop] = useState(
    () => matchMedia("(min-width:1024px)").matches,
  );
  // GPU 가속 없이(CPU로) 그리는 환경이면 지도가 느릴 수 있다고 알려 준다. 렌더링 방식은 그대로다.
  const [notice, setNotice] = useState(isSoftwareRenderer);
  // 첫 장면을 그리기 전까지 지도 자리를 뼈대 화면으로 덮어 둔다.
  const [drawn, setDrawn] = useState(false);
  const view = usePark((s) => s.view);
  // 커뮤니티 글 페이지가 지도를 덮고 있는 동안(/community/…)은 장면을 그리지 않는다.
  // 지도는 그대로 남아 있어 돌아오면 다시 불러오지 않고 바로 이어 그린다.
  const covered = usePathname().startsWith("/community/");
  const hovered = usePark((s) => s.hoveredId);
  const interior = usePark((s) => s.interior);
  const outdoorsAtNight = night && !interior;
  const poiIds = useMemo(() => new Set(park.pois.map((p) => p.id)), [park]);
  // 나홀로나무 자리에 겹친 장식용 수목은 빼고 랜드마크 모델만 그린다.
  const treePoints = useMemo(() => {
    const lone = park.pois.find((p) => p.id === LONE_TREE.id)?.position;
    const points = park.decorativeTrees.points;
    return lone
      ? points.filter(
          ([x, z]) =>
            Math.hypot(x - lone[0], z - lone[1]) > LONE_TREE.clearance,
        )
      : points;
  }, [park]);
  useEffect(() => {
    const m = matchMedia("(min-width:1024px)");
    const update = () => setDesktop(m.matches);
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, []);
  return (
    <div
      className="mapcanvas"
      style={{
        cursor:
          view === "pick"
            ? "crosshair"
            : interior
              ? "default"
              : hovered
                ? "pointer"
                : "grab",
      }}
    >
      <Boundary>
        <Canvas
          frameloop={covered ? "never" : "always"}
          dpr={[1, 2]}
          shadows={desktop}
          camera={{ fov: 48, near: 5, far: 16000, position: [0, 1800, 1600] }}
          onPointerMissed={() => {
            if (!usePark.getState().interior) usePark.getState().select(null);
          }}
        >
          <color
            attach="background"
            args={[interior ? "#1d2127" : outdoorsAtNight ? "#101e35" : "#d7e0da"]}
          />
          <Environment
            files="/materials/park/daylight.hdr"
            background={view === "walk" && !outdoorsAtNight}
            environmentIntensity={outdoorsAtNight ? 0.07 : 0.65}
            backgroundIntensity={0.85}
          />
          {view === "walk" && (
            <fog attach="fog" args={[outdoorsAtNight ? "#101e35" : "#cddfdc", 220, 1600]} />
          )}
          <hemisphereLight args={outdoorsAtNight ? ["#8aa7d4", "#354456", 0.4] : ["#fff8e8", "#b1bdad", 1.45]} />
          {view === "walk" ? (
            <WalkSun night={outdoorsAtNight} shadows={desktop} />
          ) : (
            <directionalLight
              position={outdoorsAtNight ? [-950, 800, 500] : [500, 1500, -600]}
              color={outdoorsAtNight ? "#aecaff" : "#ffffff"}
              intensity={outdoorsAtNight ? 0.48 : 2.25}
              castShadow={desktop}
              shadow-mapSize={[1024, 1024]}
              shadow-camera-left={-1600}
              shadow-camera-right={1600}
              shadow-camera-top={1400}
              shadow-camera-bottom={-1400}
              shadow-camera-far={4500}
              shadow-bias={-0.0002}
            />
          )}
          {/* 실내에 있는 동안 공원은 숨기기만 해서 나올 때 다시 만들지 않는다. */}
          <group visible={!interior}>
            <Surroundings night={outdoorsAtNight} />
            <Terrain night={outdoorsAtNight} park={park} />
            <Bridges park={park} />
            <Trees points={treePoints} />
            <Suspense fallback={null}>
              <LoneTree park={park} />
            </Suspense>
            <Buildings night={outdoorsAtNight} buildings={park.buildings} labeled={poiIds} />
            <ImmersiveLandmarks park={park} />
            <Fixtures night={outdoorsAtNight && view === "walk"} park={park} />
          </group>
          {interior ? (
            <Suspense fallback={null}>
              <Interior id={interior} />
            </Suspense>
          ) : view === "walk" ? (
            <Walker park={park} />
          ) : (
            <Camera park={park} />
          )}
          {view === "map" && !interior && (
            <>
              <SubwayLines night={outdoorsAtNight} origin={park.origin} />
              <Labels park={park} />
              <VisitLayers park={park} />
              <EgressWalker park={park} />
            </>
          )}
          {view === "pick" && <WalkPickSurface park={park} resolveRef={pickDeparture} />}
          <Quality />
          {!drawn && <FirstFrames onReady={() => setDrawn(true)} />}
          {debug && <Stats report={setStats} />}
        </Canvas>
      </Boundary>
      <PcSkeletonMap done={drawn} />
      {debug && <output className="debug">{stats}</output>}
      {notice && (
        <p className="gpuNotice" role="status">
          <span>
            그래픽카드(GPU)를 쓸 수 없는 환경이라 지도가 느리게 움직일 수 있어요. 크롬 설정 › 시스템에서
            <b> ‘가능한 경우 그래픽 가속 사용’</b>을 켜고 브라우저를 다시 열어 주세요.
          </span>
          <button type="button" aria-label="안내 닫기" onClick={() => setNotice(false)}>
            ×
          </button>
        </p>
      )}
    </div>
  );
}
