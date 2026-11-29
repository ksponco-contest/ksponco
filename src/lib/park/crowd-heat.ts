import type { ParkData, Vec2 } from "@/types/park";

/**
 * 공원 전체 인원(서울시 실시간 도시데이터)을 지도 격자에 나눠 담은 추정 분포.
 *
 * 총인원만 실측이고, 어디에 몰렸는지는 관측값이 없다. 그래서 사람이 모이는
 * 자리(산책로, 광장·잔디마당, 역 출구·출입문, 오늘 공연이 있는 공연장)에
 * 가중치를 두고 가우시안으로 퍼뜨린 뒤, 합이 실측 인원이 되도록 맞춘다.
 * 화면에는 반드시 "분포는 추정"으로 표시한다.
 */
export interface CrowdHeat {
  /** 격자 왼쪽 위 모서리(월드 x, z) */
  x0: number;
  z0: number;
  cols: number;
  rows: number;
  /** 격자 한 칸의 변 길이(m) */
  cell: number;
  /** 칸마다 추정 인원. 행 우선(row * cols + col). */
  people: Float32Array;
}

const CELL = 8;
// 가중치는 상대값이다. 산책로 8m 구간 하나가 1이다.
const WEIGHT = {
  footway: 1,
  plaza: 110,
  lawn: 80,
  exit: 45,
  gate: 25,
  venue: 50,
  // 오늘 공연이 있는 공연장은 관람객이 입·퇴장 동선에 몰린다.
  venueShow: 1100,
} as const;

function inside([x, z]: Vec2, ring: Vec2[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i],
      [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
      hit = !hit;
  }
  return hit;
}

export function crowdHeat(
  park: Pick<ParkData, "bounds" | "boundary" | "lines" | "pois" | "layers" | "buildings">,
  population: number,
  showVenues: ReadonlySet<string>,
): CrowdHeat {
  const { minX, minZ, maxX, maxZ } = park.bounds;
  const cols = Math.ceil((maxX - minX) / CELL),
    rows = Math.ceil((maxZ - minZ) / CELL);
  const weight = new Float32Array(cols * rows);

  function splat([x, z]: Vec2, amount: number, sigma: number) {
    const cx = (x - minX) / CELL - 0.5,
      cz = (z - minZ) / CELL - 0.5,
      reach = Math.ceil((sigma * 3) / CELL),
      k = (CELL * CELL) / (2 * sigma * sigma);
    let total = 0;
    const c0 = Math.max(0, Math.floor(cx) - reach),
      c1 = Math.min(cols - 1, Math.ceil(cx) + reach),
      r0 = Math.max(0, Math.floor(cz) - reach),
      r1 = Math.min(rows - 1, Math.ceil(cz) + reach);
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++)
        total += Math.exp(-((c - cx) ** 2 + (r - cz) ** 2) * k);
    if (!total) return;
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++)
        weight[r * cols + c] +=
          (amount * Math.exp(-((c - cx) ** 2 + (r - cz) ** 2) * k)) / total;
  }

  for (const line of park.lines) {
    if (line.kind !== "footway") continue;
    for (let i = 1; i < line.points.length; i++) {
      const [ax, az] = line.points[i - 1],
        [bx, bz] = line.points[i],
        steps = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / CELL));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        splat([ax + (bx - ax) * t, az + (bz - az) * t], WEIGHT.footway, 10);
      }
    }
  }
  for (const p of park.pois) {
    if (p.kind === "venue")
      splat(
        p.position,
        showVenues.has(p.id) ? WEIGHT.venueShow : WEIGHT.venue,
        showVenues.has(p.id) ? 55 : 35,
      );
    else if (p.kind === "plaza") splat(p.position, WEIGHT.plaza, 40);
    else if (p.kind === "lawn") splat(p.position, WEIGHT.lawn, 35);
    else if (p.id.startsWith("exit_")) splat(p.position, WEIGHT.exit, 18);
    else if (p.kind === "gate") splat(p.position, WEIGHT.gate, 18);
  }

  // 물 위와 건물 지붕에는 사람이 서 있지 않다. 건물 안 관람객은 건물을 둘러싼
  // 띠로 보이는 편이 지도에서 읽기 쉽다.
  function clear(ring: Vec2[]) {
    let ax = Infinity,
      az = Infinity,
      bx = -Infinity,
      bz = -Infinity;
    for (const [x, z] of ring) {
      ax = Math.min(ax, x);
      az = Math.min(az, z);
      bx = Math.max(bx, x);
      bz = Math.max(bz, z);
    }
    const c0 = Math.max(0, Math.floor((ax - minX) / CELL)),
      c1 = Math.min(cols - 1, Math.floor((bx - minX) / CELL)),
      r0 = Math.max(0, Math.floor((az - minZ) / CELL)),
      r1 = Math.min(rows - 1, Math.floor((bz - minZ) / CELL));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++)
        if (inside([minX + (c + 0.5) * CELL, minZ + (r + 0.5) * CELL], ring))
          weight[r * cols + c] = 0;
  }
  for (const layer of park.layers)
    if (layer.kind === "water") layer.polygons.forEach(clear);
  for (const b of park.buildings) clear(b.footprint[0]);

  // 공원 경계 밖은 다른 인구 집계 구역이므로 지운다.
  let sum = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (
        weight[i] &&
        !inside([minX + (c + 0.5) * CELL, minZ + (r + 0.5) * CELL], park.boundary)
      )
        weight[i] = 0;
      sum += weight[i];
    }
  const people = weight;
  if (sum > 0) for (let i = 0; i < people.length; i++) people[i] *= population / sum;
  return { x0: minX, z0: minZ, cols, rows, cell: CELL, people };
}

// 색 단계를 정하는 밀도(명/㎡). 로그 척도로 0~1에 놓는다.
// 공원 평균은 약 0.002명/㎡(1만 명/145만㎡)이고, 공연 직전 공연장 앞은 0.1명/㎡를 넘는다.
const QUIET = 0.0015,
  PACKED = 0.12;

/** 칸 인원을 0~255 세기 값으로 바꾼다. 0은 아무도 없음. */
export function heatIntensity(heat: CrowdHeat) {
  const out = new Uint8Array(heat.people.length),
    area = heat.cell * heat.cell,
    span = Math.log(PACKED / QUIET);
  for (let i = 0; i < out.length; i++) {
    const density = heat.people[i] / area;
    if (density <= QUIET * 0.5) continue;
    const t = Math.log(density / QUIET) / span;
    out[i] = Math.round(255 * Math.min(1, Math.max(0.02, t)));
  }
  return out;
}
