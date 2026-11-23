// Node 24+, run from the repository root.
import { existsSync } from "node:fs";
import { writeFile, rename } from "node:fs/promises";
const cache = "data/park/osm_raw.json";
const bbox = "37.511,127.108,37.529,127.133";
const filters = [
  "building",
  "highway",
  "water",
  "waterway",
  "natural",
  "landuse",
  "leisure",
  "amenity",
  "information",
  "entrance",
  "barrier=gate",
  "place=square",
  "railway",
  "public_transport",
  "historic",
];
const query =
  "[out:json][timeout:100];(" +
  filters.map((f) => "nwr[" + f + "](" + bbox + ");").join("") +
  ");out geom;";
if (!existsSync(cache) || process.argv.includes("--refresh")) {
  const mirrors = [
    "overpass-api.de",
    "overpass.private.coffee",
    "overpass.kumi.systems",
  ];
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const response = await fetch(
        "https://" +
          mirrors[attempt % 3] +
          "/api/interpreter?data=" +
          encodeURIComponent(query),
        {
          headers: { "User-Agent": "ParkAtlas/1.0" },
          signal: AbortSignal.timeout(135000),
        },
      );
      if (!response.ok) throw Error("HTTP " + response.status);
      const raw = await response.json();
      if (!raw.elements?.length || raw.remark)
        throw Error(raw.remark || "Empty response");
      await writeFile(cache + ".tmp", JSON.stringify(raw));
      await rename(cache + ".tmp", cache);
      break;
    } catch (e) {
      console.error(mirrors[attempt % 3], e.message);
      if (attempt === 5) throw e;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}
const { readFileSync } = await import("node:fs");
const elements = JSON.parse(readFileSync(cache)).elements;
for (const key of filters)
  console.log(
    key,
    elements.filter((e) =>
      key.includes("=")
        ? e.tags?.[key.split("=")[0]] === key.split("=")[1]
        : e.tags?.[key],
    ).length,
  );
