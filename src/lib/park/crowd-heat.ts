import type { ParkData, Vec2 } from "@/types/park";
import type { EgressRoute } from "./egress.ts";
import { routeShares, VENUES } from "./crowd-scenario.ts";
import type { Gathering } from "./crowd-scenario.ts";

/**
 * 공원 전체 인원(서울시 실시간 도시데이터)을 지도 격자에 나눠 담은 추정 분포.
 *
 * 총인원만 실측이고, 어디에 몰렸는지는 관측값이 없다. 그래서 둘로 나눈다.
 * - 공연 관객: 공연 시각에 따라 도착 동선·대기 줄·퇴장 동선에 놓는다(crowd-scenario).
 *   공연 중 실내 관객은 지도에 그리지 않는다.
 * - 나머지 방문객: 산책로, 광장·잔디마당, 출입문에 가중치를 두고 퍼뜨린다.
 * 둘의 합(실내 관객 포함)이 실측 인원이 되도록 맞춘다. 화면에는 "분포는 추정"으로 표시한다.
 *
 * 계산은 모두 브라우저에서 한다. 네트워크를 쓰지 않는다.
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

type HeatPark = Pick<ParkData, "bounds" | "boundary" | "lines" | "pois" | "layers" | "buildings">;

const CELL = 8;
// 가중치는 상대값이다. 산책로 8m 구간 하나가 1이다.
const WEIGHT = {
  footway: 1,
  /** 역과 공연장을 잇는 주 동선 위의 산책로. */
  mainFootway: 3,
  plaza: 110,
  lawn: 80,
  exit: 45,
  gate: 25,
  venue: 50,
} as const;
/** 비·눈이 오거나 밤이면 잔디마당과 광장에 머무는 사람이 준다. */
const WET = { lawn: 0.3, plaza: 0.6 };
const NIGHT = { lawn: 0.3, plaza: 0.7 };
/** 공연 관객 추정이 실측 인원을 넘지 않게 남겨 두는 일반 방문객 몫. */
const BASE_FLOOR = 0.15;
/** 실내 관객이 일반 방문객 몫에서 뺄 수 있는 실측 인원 비율의 상한. */
const INDOOR_CAP = 0.5;

export interface CrowdMode {
  wet: boolean;
  night: boolean;
}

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

/** 공원마다 한 번만 만드는 격자 틀: 사람이 설 수 있는 칸과 산책로 꼭짓점. */
interface Field {
  park: HeatPark;
  cols: number;
  rows: number;
  /** 1이면 사람이 설 수 있는 칸(공원 안, 물·건물 지붕 아님). */
  open: Uint8Array;
  /** 공원 안 산책로 꼭짓점. 경계 밖에 찍힌 출구·출입문을 끌어올 자리. */
  anchors: Vec2[];
  base: Map<string, Float32Array>;
}
const fields = new WeakMap<object, Field>();

function fieldOf(park: HeatPark): Field {
  const cached = fields.get(park);
  if (cached) return cached;
  const { minX, minZ, maxX, maxZ } = park.bounds;
  const cols = Math.ceil((maxX - minX) / CELL),
    rows = Math.ceil((maxZ - minZ) / CELL);
  const open = new Uint8Array(cols * rows);
  const center = (c: number, r: number): Vec2 => [minX + (c + 0.5) * CELL, minZ + (r + 0.5) * CELL];
  // 공원 경계 밖은 다른 인구 집계 구역이다.
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (inside(center(c, r), park.boundary)) open[r * cols + c] = 1;
  // 물 위와 건물 지붕에는 사람이 서 있지 않다.
  const close = (ring: Vec2[]) => {
    let ax = Infinity, az = Infinity, bx = -Infinity, bz = -Infinity;
    for (const [x, z] of ring) {
      ax = Math.min(ax, x); az = Math.min(az, z);
      bx = Math.max(bx, x); bz = Math.max(bz, z);
    }
    const c0 = Math.max(0, Math.floor((ax - minX) / CELL)),
      c1 = Math.min(cols - 1, Math.floor((bx - minX) / CELL)),
      r0 = Math.max(0, Math.floor((az - minZ) / CELL)),
      r1 = Math.min(rows - 1, Math.floor((bz - minZ) / CELL));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++)
        if (inside(center(c, r), ring)) open[r * cols + c] = 0;
  };
  for (const layer of park.layers)
    if (layer.kind === "water") layer.polygons.forEach(close);
  for (const b of park.buildings) close(b.footprint[0]);

  const anchors: Vec2[] = [];
  for (const line of park.lines)
    if (line.kind === "footway")
      for (const p of line.points) if (inside(p as Vec2, park.boundary)) anchors.push(p as Vec2);

  const field = { park, cols, rows, open, anchors, base: new Map() };
  fields.set(park, field);
  return field;
}

/**
 * 가우시안 한 점을 격자에 더한다. 사람이 설 수 있는 칸에만 나누므로
 * 건물 옆에 찍어도 양이 줄지 않는다. 주변에 설 칸이 하나도 없으면(공원 밖) 버린다.
 */
function splat(field: Field, grid: Float32Array, [x, z]: Vec2, amount: number, sigma: number) {
  const { minX, minZ } = field.park.bounds,
    { cols, rows, open } = field;
  const cx = (x - minX) / CELL - 0.5,
    cz = (z - minZ) / CELL - 0.5,
    reach = Math.ceil((sigma * 3) / CELL),
    k = (CELL * CELL) / (2 * sigma * sigma);
  const c0 = Math.max(0, Math.floor(cx) - reach),
    c1 = Math.min(cols - 1, Math.ceil(cx) + reach),
    r0 = Math.max(0, Math.floor(cz) - reach),
    r1 = Math.min(rows - 1, Math.ceil(cz) + reach);
  let total = 0;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++)
      if (open[r * cols + c]) total += Math.exp(-((c - cx) ** 2 + (r - cz) ** 2) * k);
  if (!total) return 0;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++)
      if (open[r * cols + c])
        grid[r * cols + c] += (amount * Math.exp(-((c - cx) ** 2 + (r - cz) ** 2) * k)) / total;
  return amount;
}

/** 경로를 따라 from~to m 구간에 1m당 perMeter명을 놓는다. 놓인 인원 수를 돌려준다. */
function splatAlong(
  field: Field,
  grid: Float32Array,
  points: Vec2[],
  from: number,
  to: number,
  perMeter: number,
  sigma = 10,
) {
  let walked = 0,
    placed = 0;
  for (let i = 1; i < points.length && walked < to; i++) {
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i],
      length = Math.hypot(bx - ax, bz - az),
      steps = Math.max(1, Math.round(length / CELL));
    for (let s = 0; s < steps; s++) {
      const at = walked + ((s + 0.5) / steps) * length;
      if (at < from || at >= to) continue;
      const t = (s + 0.5) / steps;
      placed += splat(field, grid, [ax + (bx - ax) * t, az + (bz - az) * t], (perMeter * length) / steps, sigma);
    }
    walked += length;
  }
  return placed;
}

function nearestAnchor(field: Field, [x, z]: Vec2, within = 200): Vec2 | null {
  let best: Vec2 | null = null,
    distance = within;
  for (const a of field.anchors) {
    const d = Math.hypot(a[0] - x, a[1] - z);
    if (d < distance) [best, distance] = [a, d];
  }
  return best;
}

/** 공연과 상관없는 방문객의 상대 분포. 공원·날씨·밤낮마다 한 번만 만든다. */
function baseWeights(field: Field, mode: CrowdMode, routes: EgressRoute[] | null) {
  const key = `${+mode.wet}${+mode.night}${routes ? 1 : 0}`;
  const cached = field.base.get(key);
  if (cached) return cached;
  const { park, cols, rows } = field,
    { minX, minZ } = park.bounds;
  const grid = new Float32Array(cols * rows);

  // 역·주차장과 공연장을 잇는 길은 평소에도 사람이 많이 다닌다.
  const main = new Set<number>();
  for (const route of routes ?? [])
    for (const [x, z] of route.points)
      main.add(Math.floor((z - minZ) / CELL) * cols + Math.floor((x - minX) / CELL));

  for (const line of park.lines) {
    if (line.kind !== "footway") continue;
    for (let i = 1; i < line.points.length; i++) {
      const [ax, az] = line.points[i - 1],
        [bx, bz] = line.points[i],
        steps = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / CELL));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps,
          p: Vec2 = [ax + (bx - ax) * t, az + (bz - az) * t],
          cell = Math.floor((p[1] - minZ) / CELL) * cols + Math.floor((p[0] - minX) / CELL);
        splat(field, grid, p, main.has(cell) ? WEIGHT.mainFootway : WEIGHT.footway, 10);
      }
    }
  }
  const lawn = (mode.wet ? WET.lawn : 1) * (mode.night ? NIGHT.lawn : 1),
    plaza = (mode.wet ? WET.plaza : 1) * (mode.night ? NIGHT.plaza : 1);
  for (const p of park.pois) {
    if (p.kind === "venue") splat(field, grid, p.position, WEIGHT.venue, 35);
    else if (p.kind === "plaza") splat(field, grid, p.position, WEIGHT.plaza * plaza, 40);
    else if (p.kind === "lawn") splat(field, grid, p.position, WEIGHT.lawn * lawn, 35);
    else if (p.id.startsWith("exit_") || p.kind === "gate") {
      // 역 출구와 출입문 대부분은 공원 경계선 위나 밖에 찍혀 있다. 지우면 사람이
      // 가장 몰리는 입구가 오히려 옅어지므로, 가장 가까운 공원 안 산책로로 옮긴다.
      const at = inside(p.position, park.boundary) ? p.position : nearestAnchor(field, p.position);
      if (at) splat(field, grid, at, p.kind === "gate" ? WEIGHT.gate : WEIGHT.exit, 18);
    }
  }
  let sum = 0;
  for (const w of grid) sum += w;
  if (sum > 0) for (let i = 0; i < grid.length; i++) grid[i] /= sum;
  field.base.set(key, grid);
  return grid;
}

/** 공연 관객을 격자에 놓는다. 공원 밖(역 출구 앞 등)에 닿은 인원은 버린다. */
function eventLayer(field: Field, gatherings: Gathering[], routes: EgressRoute[] | null) {
  const grid = new Float32Array(field.cols * field.rows);
  let drawn = 0,
    indoor = 0;
  for (const g of gatherings) {
    const poi = field.park.pois.find((p) => p.id === g.venue);
    if (!poi) continue;
    indoor += g.inside;
    // 실내 공연장은 대기 줄이 건물을 둘러싸고, 야외는 무대 앞에 모인다.
    if (g.atVenue)
      drawn += splat(field, grid, poi.position, g.atVenue, VENUES[g.venue]?.outdoor ? 45 : 70);
    if (!g.walk) continue;
    const shares = routes ? routeShares(routes, g.venue) : [];
    if (!shares.length) {
      // 경로가 없는 곳(88잔디마당)은 걷는 사람을 주변에 넓게 둔다.
      const span = Math.min(g.walk.to, 900) - g.walk.from;
      if (span > 0) drawn += splat(field, grid, poi.position, g.walk.perMeter * span, 140);
      continue;
    }
    for (const { route, share } of shares)
      drawn += splatAlong(
        field,
        grid,
        route.points,
        g.walk.from,
        Math.min(g.walk.to, route.meters),
        g.walk.perMeter * share,
      );
  }
  return { grid, drawn, indoor };
}

export function crowdHeat(
  park: HeatPark,
  population: number,
  gatherings: Gathering[] = [],
  routes: EgressRoute[] | null = null,
  mode: CrowdMode = { wet: false, night: false },
): CrowdHeat {
  const field = fieldOf(park);
  const base = baseWeights(field, mode, routes);
  const event = eventLayer(field, gatherings, routes);
  // 공연 관객 추정이 실측 인원을 넘으면(좌석이 덜 찼거나 아직 덜 왔을 때) 줄인다.
  // 실내 관객은 실측 집계가 늦거나 건물 안을 덜 잡을 수 있어, 실측의 절반까지만
  // 일반 방문객 몫에서 뺀다. 그러지 않으면 공연 중 지도가 텅 빈다.
  const claimed = event.drawn + Math.min(event.indoor, population * INDOOR_CAP),
    limit = population * (1 - BASE_FLOOR),
    scale = claimed > limit ? limit / claimed : 1,
    rest = population - claimed * scale;
  const people = new Float32Array(base.length);
  for (let i = 0; i < people.length; i++) people[i] = base[i] * rest + event.grid[i] * scale;
  const { minX, minZ } = park.bounds;
  return { x0: minX, z0: minZ, cols: field.cols, rows: field.rows, cell: CELL, people };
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
