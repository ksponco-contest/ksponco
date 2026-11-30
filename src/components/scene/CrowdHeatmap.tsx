import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  DataTexture,
  LinearFilter,
  PlaneGeometry,
  RedFormat,
  type ShaderMaterial,
} from "three";
import { getElevation } from "@/lib/geo/elevation";
import { crowdHeat, heatIntensity, type CrowdMode } from "@/lib/park/crowd-heat";
import type { Gathering } from "@/lib/park/crowd-scenario";
import type { EgressRoute } from "@/lib/park/egress";
import type { ParkData } from "@/types/park";

// 범례(.heatLegend)와 같은 색 단계. 한산 → 붐빔.
const vertexShader = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vXZ = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const fragmentShader = /* glsl */ `
  uniform sampler2D heat;
  uniform vec2 origin;
  uniform vec2 size;
  uniform float time;
  uniform float fade;
  varying vec2 vXZ;
  vec3 ramp(float t) {
    vec3 c = mix(vec3(0.25, 0.71, 0.66), vec3(0.95, 0.79, 0.30), smoothstep(0.15, 0.45, t));
    c = mix(c, vec3(0.95, 0.56, 0.24), smoothstep(0.45, 0.7, t));
    return mix(c, vec3(0.88, 0.25, 0.28), smoothstep(0.7, 0.95, t));
  }
  void main() {
    float t = texture2D(heat, (vXZ - origin) / size).r;
    if (t < 0.01) discard;
    // 붐비는 곳만 천천히 숨 쉬듯 진해졌다 옅어진다.
    float pulse = 1.0 + 0.12 * smoothstep(0.6, 1.0, t) * sin(time * 1.6 - t * 5.0);
    float alpha = smoothstep(0.01, 0.3, t) * (0.38 + 0.4 * t) * pulse;
    gl_FragColor = vec4(ramp(t), alpha * fade);
  }
`;

export function CrowdHeatmap({
  park,
  population,
  gatherings,
  routes,
  mode,
}: {
  park: ParkData;
  population: number;
  gatherings: Gathering[];
  routes: EgressRoute[] | null;
  mode: CrowdMode;
}) {
  const heat = useMemo(
    () => crowdHeat(park, population, gatherings, routes, mode),
    [park, population, gatherings, routes, mode],
  );
  const texture = useMemo(() => {
    const t = new DataTexture(
      heatIntensity(heat),
      heat.cols,
      heat.rows,
      RedFormat,
    );
    t.magFilter = t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  }, [heat]);
  useEffect(() => () => texture.dispose(), [texture]);

  // 지형 높낮이(몽촌토성 등)를 따라 덮도록 격자 꼭짓점을 지면에 붙인다.
  const geometry = useMemo(() => {
    const { minX, maxX, minZ, maxZ } = park.bounds;
    const g = new PlaneGeometry(
      maxX - minX,
      maxZ - minZ,
      Math.ceil((maxX - minX) / 12),
      Math.ceil((maxZ - minZ) / 12),
    )
      .rotateX(-Math.PI / 2)
      .translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++)
      p.setY(i, getElevation(p.getX(i), p.getZ(i)) + 2);
    g.computeBoundingSphere();
    return g;
  }, [park]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // 텍스처가 바뀌면 key로 재질을 새로 만든다(유니폼 객체는 프로그램 생성 때 고정된다).
  const uniforms = useMemo(
    () => ({
      heat: { value: texture },
      origin: { value: [heat.x0, heat.z0] },
      size: { value: [heat.cols * heat.cell, heat.rows * heat.cell] },
      time: { value: 0 },
      fade: { value: 1 },
    }),
    [texture, heat],
  );
  const material = useRef<ShaderMaterial>(null);
  useFrame(({ clock, camera }) => {
    if (!material.current) return;
    const u = material.current.uniforms;
    u.time.value = clock.elapsedTime;
    // 가까이 들어가면 건물·나무를 가리지 않도록 옅게 깐다.
    u.fade.value = Math.min(1, Math.max(0.5, (camera.position.y - 100) / 700));
  });

  return (
    <mesh geometry={geometry} renderOrder={4} raycast={() => null}>
      <shaderMaterial
        key={texture.uuid}
        ref={material}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        // 수목 수관 아래에 깔리면 공원 대부분이 가려지므로 지도 위에 얹는다.
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
}
