import type { Vec2 } from "@/types/park";
interface Network {
  x: number;
  z: number;
  cols: number;
  rows: number;
  step: number;
  bits: string;
}
export function pedestrianGraph({ x, z, cols, rows, step, bits }: Network) {
  const mask = Uint8Array.from(atob(bits), (c) => c.charCodeAt(0));
  const count = cols * rows,
    labels = new Int32Array(count),
    queue = new Int32Array(count);
  const valid = (i: number) =>
    i >= 0 && i < count && !!(mask[i >> 3] & (1 << (i % 8)));
  const world = (i: number): Vec2 => [
    x + (i % cols) * step,
    z + Math.floor(i / cols) * step,
  ];
  function neighbors(i: number) {
    const nodes: number[] = [],
      col = i % cols;
    for (const dx of [-1, 0, 1])
      for (const dz of [-1, 0, 1]) {
        if ((!dx && !dz) || col + dx < 0 || col + dx >= cols) continue;
        const j = i + dx + dz * cols;
        if (valid(j) && (!dx || !dz || (valid(i + dx) && valid(i + dz * cols))))
          nodes.push(j);
      }
    return nodes;
  }
  let group = 0;
  for (let i = 0; i < count; i++) {
    if (labels[i] || !valid(i)) continue;
    labels[i] = ++group;
    queue[0] = i;
    let tail = 1;
    for (let head = 0; head < tail; head++)
      for (const j of neighbors(queue[head]))
        if (!labels[j]) {
          labels[j] = group;
          queue[tail++] = j;
        }
  }
  function candidates(p: Vec2, radius: number) {
    const found = new Map<number, { id: number; distance: number }>();
    const cx = Math.round((p[0] - x) / step),
      cz = Math.round((p[1] - z) / step),
      r = Math.ceil(radius / step);
    for (let iz = Math.max(0, cz - r); iz <= Math.min(rows - 1, cz + r); iz++)
      for (
        let ix = Math.max(0, cx - r);
        ix <= Math.min(cols - 1, cx + r);
        ix++
      ) {
        const id = iz * cols + ix,
          component = labels[id];
        if (!component) continue;
        const d = Math.hypot(x + ix * step - p[0], z + iz * step - p[1]);
        if (d <= radius && d < (found.get(component)?.distance ?? Infinity))
          found.set(component, { id, distance: d });
      }
    return found;
  }
  function visible(a: number, b: number) {
    const ax = a % cols,
      az = Math.floor(a / cols),
      dx = (b % cols) - ax,
      dz = Math.floor(b / cols) - az,
      steps = Math.max(Math.abs(dx), Math.abs(dz)) * 2;
    let prev = a;
    for (let k = 1; k <= steps; k++) {
      const ix = Math.round(ax + (dx * k) / steps),
        iz = Math.round(az + (dz * k) / steps),
        i = iz * cols + ix;
      if (
        !valid(i) ||
        !valid(iz * cols + (prev % cols)) ||
        !valid(Math.floor(prev / cols) * cols + ix)
      )
        return false;
      prev = i;
    }
    return true;
  }
  return (from: Vec2, to: Vec2): Vec2[] => {
    const starts = candidates(from, 90),
      ends = candidates(to, 120);
    let start = -1,
      end = -1,
      best = Infinity;
    for (const [key, s] of starts) {
      const e = ends.get(key);
      if (e && s.distance + e.distance < best) {
        best = s.distance + e.distance;
        start = s.id;
        end = e.id;
      }
    }
    if (start < 0 || start === end) return [];
    const parent = new Int32Array(count).fill(-1);
    queue[0] = start;
    parent[start] = start;
    let tail = 1;
    for (let head = 0; head < tail && parent[end] < 0; head++)
      for (const j of neighbors(queue[head]))
        if (parent[j] < 0) {
          parent[j] = queue[head];
          queue[tail++] = j;
        }
    const path = [end];
    while (path.at(-1) !== start) path.push(parent[path.at(-1)!]);
    path.reverse();
    const result = [world(start)];
    let i = 0;
    while (i < path.length - 1) {
      let j = i + 1;
      while (j + 1 < path.length && j - i < 12 && visible(path[i], path[j + 1]))
        j++;
      result.push(world(path[j]));
      i = j;
    }
    return result;
  };
}
