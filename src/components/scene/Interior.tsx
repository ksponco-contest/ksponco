import { useLayoutEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { DoubleSide, MathUtils, Mesh, PerspectiveCamera } from "three";
import { interiors } from "@/lib/park/interiors";
import { usePark } from "@/stores/parkStore";

// 앉은 사람의 시야에 가깝게 가로 화각을 고정하고, 세로 화면에서는 세로 화각을 넓힌다.
const HORIZONTAL_FOV = 70;
function verticalFov(aspect: number) {
  const v =
    2 * Math.atan(Math.tan(MathUtils.degToRad(HORIZONTAL_FOV / 2)) / aspect);
  return MathUtils.clamp(MathUtils.radToDeg(v), 38, 80);
}

// 공연장 실내(한국체육산업개발 실감형 콘텐츠). 공원 장면 대신 단독으로 그린다.
// 카메라는 고른 좌석의 눈높이에 고정되고 무대(코트) 중앙을 바라본다.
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
  useLayoutEffect(() => {
    const camera = get().camera;
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = verticalFov(aspect);
    camera.position.set(...(seats[seat] ?? seats[0]).position);
    camera.lookAt(...focus);
    camera.updateProjectionMatrix();
  }, [get, aspect, seats, seat, focus]);
  return <primitive object={model} />;
}
