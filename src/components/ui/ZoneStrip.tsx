import { useState } from "react";
import { scrollX } from "@/lib/scrollX";
import { BorderBeam } from "border-beam";
import { zoneColors, type Zone } from "@/lib/park/places";
import { zoneIds, zones } from "@/lib/park/zones";
import { usePark } from "@/stores/parkStore";
import type { Poi } from "@/types/park";

/**
 * 탐색 탭의 존 버튼 줄. 공연 탭의 카드 줄과 같은 자리, 같은 유리 카드 모양이다.
 * 존을 고르면 그 존 장소만 지도 라벨로 남기고 카메라를 그 장소들에 맞춘다.
 */
export function ZoneStrip({ hidden, pois }: { hidden: boolean; pois: Poi[] }) {
  return (
    <section className="eventStrip zoneStrip" hidden={hidden}>
      <div className="stripHead">
        <h2>구역별 장소</h2>
      </div>
      <div className="eventTrack" ref={scrollX}>
        <div className="eventCards">
          {zones.map(({ zone, en, places }) => (
            <ZoneCard
              key={zone}
              zone={zone}
              en={en}
              count={places.filter((p) => p.id !== undefined).length}
              pois={pois}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/** 공연 카드처럼 가리키거나 포커스한 카드에만 border-beam 빛이 돈다. */
function ZoneCard({
  zone,
  en,
  count,
  pois,
}: {
  zone: Zone;
  en: string;
  count: number;
  pois: Poi[];
}) {
  const on = usePark((s) => s.zone === zone);
  const [lit, setLit] = useState(false);
  const ids = zoneIds(zone);
  function choose() {
    const state = usePark.getState();
    state.select(null);
    if (on) {
      state.setZone(null);
      state.command({ kind: "home" });
      return;
    }
    state.setZone(zone);
    const points = pois.filter((p) => ids.includes(p.id)).map((p) => p.position);
    if (!points.length) return;
    // 화면 아래쪽은 이 카드 줄이 가리므로, 남쪽에 빈 점을 하나 더해
    // 장소들이 카드 줄 위쪽에 모이게 한다.
    const zs = points.map(([, z]) => z);
    const south = Math.max(...zs),
      span = Math.max(150, south - Math.min(...zs));
    const x = points.reduce((sum, [px]) => sum + px, 0) / points.length;
    state.command({
      kind: "route",
      points: [...points, [x, south + span * 0.3]],
    });
  }
  return (
    <BorderBeam
      className="eventBeam zoneBeam"
      size="pulse-inner"
      colorVariant="mono"
      active={lit}
    >
      <button
        className="zoneCard"
        aria-pressed={on}
        style={{ "--zone": zoneColors[zone] } as React.CSSProperties}
        onClick={choose}
        onPointerEnter={() => setLit(true)}
        onPointerLeave={() => setLit(false)}
        onFocus={() => setLit(true)}
        onBlur={() => setLit(false)}
      >
        <span className="zoneCardHead">
          <i aria-hidden="true" />
          <strong>{zone}</strong>
          <small lang="en">{en}</small>
        </span>
        <span className="zoneCardCount">
          <b>{count}</b>곳
        </span>
      </button>
    </BorderBeam>
  );
}
