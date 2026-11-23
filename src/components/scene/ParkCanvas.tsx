"use client";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Terrain, CrowdDensityLayer, NavigationRouteLayer } from "./Terrain";
import { Trees } from "./Trees";
import { Buildings } from "./Buildings";
import { Camera, Labels } from "./Camera";
import { usePark } from "@/stores/parkStore";
import type { ParkData } from "@/types/park";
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
function Quality() {
  const setDpr = useThree((s) => s.setDpr);
  return <PerformanceMonitor onDecline={() => setDpr(1)} />;
}
export default function ParkCanvas({ park }: { park: ParkData }) {
  const debug = new URLSearchParams(location.search).has("debug"),
    [stats, setStats] = useState("");
  const [desktop, setDesktop] = useState(
    () => matchMedia("(min-width:1024px)").matches,
  );
  const hovered = usePark((s) => s.hoveredId);
  useEffect(() => {
    const m = matchMedia("(min-width:1024px)");
    const update = () => setDesktop(m.matches);
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, []);
  return (
    <div className="mapcanvas" style={{ cursor: hovered ? "pointer" : "grab" }}>
      <Boundary>
        <Canvas
          dpr={[1, 2]}
          shadows={desktop}
          camera={{ fov: 48, near: 5, far: 16000, position: [0, 1800, 1600] }}
          onPointerMissed={() => usePark.getState().select(null)}
        >
          <color attach="background" args={["#e9ede4"]} />
          <hemisphereLight args={["#fff8e8", "#b4c9bc", 1.8]} />
          <directionalLight
            position={[500, 1500, -600]}
            intensity={2}
            castShadow={desktop}
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-1600}
            shadow-camera-right={1600}
            shadow-camera-top={1400}
            shadow-camera-bottom={-1400}
            shadow-camera-far={4500}
            shadow-bias={-0.0002}
          />
          <gridHelper
            args={[12000, 150, "#c6d0c4", "#d8dfd5"]}
            position-y={-0.6}
          />
          <Terrain park={park} />
          <Trees points={park.decorativeTrees.points} />
          <Buildings buildings={park.buildings} />
          <CrowdDensityLayer />
          <NavigationRouteLayer />
          <Camera park={park} />
          <Labels park={park} />
          <Quality />
          {debug && <Stats report={setStats} />}
        </Canvas>
      </Boundary>
      {debug && <output className="debug">{stats}</output>}
    </div>
  );
}
