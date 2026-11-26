import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import type { PerspectiveCamera as ThreeCamera } from "three";
import { surfaceHeight } from "@/lib/geo/bridges";
import { walkingArea } from "@/lib/geo/walking";
import { walkKeys, usePark } from "@/stores/parkStore";
import type { ParkData } from "@/types/park";

export function Walker({ park }: { park: ParkData }) {
  const departure = usePark((s) => s.departure);
  const exactDeparture = usePark((s) => s.exactDeparture);
  const ref = useRef<ThreeCamera>(null);
  const { gl } = useThree(),
    area = useMemo(() => walkingArea(park), [park]);
  const pose = useRef({ x: 0, z: 0, yaw: 0, pitch: 0.05 });
  useLayoutEffect(() => {
    const {
      position: [x, z],
      yaw,
    } = area.start(departure, exactDeparture);
    pose.current = { x, z, yaw, pitch: 0.06 };
  }, [area, departure, exactDeparture]);
  useEffect(() => {
    const canvas = gl.domElement,
      stop = new AbortController(),
      opts = { signal: stop.signal };
    let pointer = -1,
      lx = 0,
      ly = 0;
    const clear = () => {
      pointer = -1;
      walkKeys.clear();
    };
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (pointer !== -1 || e.button !== 0) return;
        pointer = e.pointerId;
        lx = e.clientX;
        ly = e.clientY;
        canvas.setPointerCapture(pointer);
      },
      opts,
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== pointer) return;
        const p = pose.current;
        p.yaw += (e.clientX - lx) * 0.004;
        p.pitch = Math.max(
          -1.15,
          Math.min(1.2, p.pitch - (e.clientY - ly) * 0.004),
        );
        lx = e.clientX;
        ly = e.clientY;
      },
      opts,
    );
    canvas.addEventListener(
      "lostpointercapture",
      () => {
        pointer = -1;
      },
      opts,
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "Escape") {
          usePark.getState().changeView("map");
          return;
        }
        if (
          [
            "KeyW",
            "KeyA",
            "KeyS",
            "KeyD",
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
          ].includes(e.code)
        ) {
          e.preventDefault();
          walkKeys.add(e.code);
        }
      },
      opts,
    );
    window.addEventListener("keyup", (e) => walkKeys.delete(e.code), opts);
    window.addEventListener("blur", clear, opts);
    document.addEventListener("visibilitychange", clear, opts);
    return () => {
      stop.abort();
      clear();
    };
  }, [gl]);
  useFrame((_, dt) => {
    const p = pose.current;
    const pressed = (a: string, b: string) =>
      Number(walkKeys.has(a) || walkKeys.has(b));
    const forward = pressed("KeyW", "ArrowUp") - pressed("KeyS", "ArrowDown"),
      right = pressed("KeyD", "ArrowRight") - pressed("KeyA", "ArrowLeft");
    const step = (Math.min(0.1, dt) * 3.2) / (Math.hypot(forward, right) || 1);
    const sin = Math.sin(p.yaw),
      cos = Math.cos(p.yaw);
    if (forward || right) {
      const x = p.x + (sin * forward + cos * right) * step,
        z = p.z + (-cos * forward + sin * right) * step;
      if (area.allowed(x, p.z)) p.x = x;
      if (area.allowed(p.x, z)) p.z = z;
    }
    const camera = ref.current;
    if (!camera) return;
    camera.position.set(p.x, surfaceHeight(park, p.x, p.z) + 1.78, p.z);
    camera.rotation.set(p.pitch, -p.yaw, 0, "YXZ");
    const marker = document.getElementById("walk-position");
    marker?.setAttribute(
      "transform",
      `translate(${p.x.toFixed(2)} ${p.z.toFixed(2)}) rotate(${(p.yaw * 180) / Math.PI})`,
    );
  });
  return (
    <PerspectiveCamera ref={ref} makeDefault near={0.08} far={12000} fov={68} />
  );
}
