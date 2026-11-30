import park from "../../../../../public/data/park.json";
import network from "../../../../../public/data/walk-network.json";
import { pedestrianGraph } from "@/lib/geo/route";
import type { Vec2 } from "@/types/park";
const points = new Map([
  ...park.buildings.map((b) => [b.id, b.center] as const),
  ...park.pois.map((p) => [p.id, p.position] as const),
]);
let graph: ReturnType<typeof pedestrianGraph> | undefined;
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams,
    from = q.get("from"),
    to = q.get("to") ?? "",
    b = points.get(to);
  if (!b || !from || (from !== "auto" && !points.has(from)))
    return Response.json(
      { message: "출발지와 목적지를 확인하세요." },
      { status: 400 },
    );
  graph ??= pedestrianGraph(network);
  const distance = (p: number[]) => Math.hypot(p[0] - b[0], p[1] - b[1]);
  const choices =
    from === "auto"
      ? park.pois
          .filter((p) => p.kind === "gate" && p.id !== to)
          .sort((a, b) => distance(a.position) - distance(b.position))
          .map((p) => p.id)
      : [from];
  for (const id of choices) {
    const path = graph(points.get(id) as Vec2, b as Vec2);
    if (path.length > 1)
      return Response.json(
        { points: path, from: id },
        { headers: { "Cache-Control": "public, max-age=300, s-maxage=86400" } },
      );
  }
  return Response.json({ points: [], from: null });
}
