import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { DoubleSide, MathUtils, Mesh, PerspectiveCamera } from "three";
import { interiors, LOOK_RESET } from "@/lib/park/interiors";
import { usePark } from "@/stores/parkStore";

// 앉은 사람의 시야에 가깝게 가로 화각을 고정하고, 세로 화면에서는 세로 화각을 넓힌다.
const HORIZONTAL_FOV = 70;
function verticalFov(aspect: number) {
  const v =
    2 * Math.atan(Math.tan(MathUtils.degToRad(HORIZONTAL_FOV / 2)) / aspect);
  return MathUtils.clamp(MathUtils.radToDeg(v), 38, 80);
}

const PITCH_LIMIT = 1.3; // 위·아래로 약 75°까지

// 공연장 실내(한국체육산업개발 실감형 콘텐츠). 공원 장면 대신 단독으로 그린다.
// 카메라는 고른 좌석의 눈높이에 고정되고 처음에는 무대(코트) 중앙을 바라본다.
// 좌석은 그대로 두고 드래그·방향키로 시선만 360° 돌릴 수 있다.
export function Interior({ id }: { id: string }) {
  const { url, focus, seats } = interiors[id];
  const seat = usePark((s) => s.seat);
  const { scene } = useGLTF(url);
  const get = useThree((s) => s.get);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const model = useMemo(() => {
    // SketchUp 원본이라 뒷면이 바깥을 향하는 면이 섞여 있다.
    scene.traverse((part) => {
      if (part instanceof Mesh) part.material.side = DoubleSide;
    });
    return scene;
  }, [scene]);
  useLayoutEffect(() => {
    const camera = get().camera;
    if (!(camera instanceof PerspectiveCamera)) return;
    const { near, far, fov } = camera;
    camera.near = 0.1;
    camera.far = 800;
    return () => {
      camera.near = near;
      camera.far = far;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    };
  }, [get]);
  const position = (seats[seat] ?? seats[0]).position;
  // yaw 0은 -Z(북쪽)을 보는 방향이다. 보행 시점과 같은 규칙을 쓴다.
  const look = useRef({ yaw: 0, pitch: 0 });
  useLayoutEffect(() => {
    const face = () => {
      const dx = focus[0] - position[0],
        dy = focus[1] - position[1],
        dz = focus[2] - position[2];
      look.current = {
        yaw: Math.atan2(dx, -dz),
        pitch: Math.atan2(dy, Math.hypot(dx, dz)),
      };
    };
    face();
    window.addEventListener(LOOK_RESET, face);
    return () => window.removeEventListener(LOOK_RESET, face);
  }, [position, focus]);
  useLayoutEffect(() => {
    const camera = get().camera;
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = verticalFov(aspect);
    camera.updateProjectionMatrix();
  }, [get, aspect]);
  useEffect(() => {
    const canvas = get().gl.domElement,
      stop = new AbortController(),
      opts = { signal: stop.signal };
    let pointer = -1,
      lx = 0,
      ly = 0;
    const turn = (yaw: number, pitch: number) => {
      const l = look.current;
      l.yaw += yaw;
      l.pitch = MathUtils.clamp(l.pitch + pitch, -PITCH_LIMIT, PITCH_LIMIT);
    };
    canvas.style.cursor = "grab";
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (pointer !== -1 || e.button !== 0) return;
        pointer = e.pointerId;
        lx = e.clientX;
        ly = e.clientY;
        canvas.setPointerCapture(pointer);
        canvas.style.cursor = "grabbing";
      },
      opts,
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== pointer) return;
        // 화면을 잡아 끄는 느낌: 오른쪽으로 끌면 시선은 왼쪽으로 돈다.
        turn(-(e.clientX - lx) * 0.0045, (e.clientY - ly) * 0.0045);
        lx = e.clientX;
        ly = e.clientY;
      },
      opts,
    );
    canvas.addEventListener(
      "lostpointercapture",
      () => {
        pointer = -1;
        canvas.style.cursor = "grab";
      },
      opts,
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (
          e.target instanceof HTMLElement &&
          e.target.closest("input, select, textarea")
        )
          return;
        const step = 0.12;
        const [yaw, pitch] =
          {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
          }[e.key] ?? [];
        if (yaw === undefined) return;
        e.preventDefault();
        turn(yaw, pitch);
      },
      opts,
    );
    return () => {
      stop.abort();
      canvas.style.cursor = "";
    };
  }, [get]);
  useFrame(({ camera }) => {
    camera.position.set(...position);
    camera.rotation.set(look.current.pitch, -look.current.yaw, 0, "YXZ");
  });
  return <primitive object={model} />;
}
