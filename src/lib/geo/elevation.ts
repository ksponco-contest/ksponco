// The attribute lets build scripts import this module in plain node too.
import grid from "./park-heights.json" with { type: "json" };

// Both the baked surface and this sampler split each square from NW to SE.
export function getElevation(x: number, z: number) {
  const u = Math.max(0, Math.min(grid.cols - 1, (x - grid.x0) / grid.step));
  const v = Math.max(0, Math.min(grid.rows - 1, (z - grid.z0) / grid.step));
  const col = Math.min(Math.floor(u), grid.cols - 2),
    row = Math.min(Math.floor(v), grid.rows - 2);
  const i = row * grid.cols + col,
    a = u - col,
    b = v - row;
  const h = grid.heights;
  return b < a
    ? (1 - a) * h[i] + (a - b) * h[i + 1] + b * h[i + grid.cols + 1]
    : (1 - b) * h[i] + (b - a) * h[i + grid.cols] + a * h[i + grid.cols + 1];
}

// All terrain layers share the same slope at their boundaries.
export function getElevationNormal(x: number, z: number) {
  const step = grid.step;
  const dx = getElevation(x - step, z) - getElevation(x + step, z);
  const dz = getElevation(x, z - step) - getElevation(x, z + step);
  const dy = 2 * step;
  const length = Math.hypot(dx, dy, dz);
  return [dx / length, dy / length, dz / length];
}

export const slabBottom = Math.min(...grid.heights) - 34;
