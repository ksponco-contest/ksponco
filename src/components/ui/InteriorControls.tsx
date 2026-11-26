import { Armchair, DoorOpen, LogOut } from "lucide-react";
import { useProgress } from "@react-three/drei";
import { interiors, LOOK_RESET } from "@/lib/park/interiors";
import { usePark } from "@/stores/parkStore";
import type { Poi } from "@/types/park";

/** 실내 모델이 있는 공연장에서만 보이는 진입·퇴장 버튼 */
export function InteriorButton({ p }: { p: Poi }) {
  const inside = usePark((s) => s.interior === p.id);
  if (!interiors[p.id]) return null;
  return inside ? (
    <button
      className="action secondaryAction interiorAction"
      onClick={usePark.getState().exit}
    >
      <LogOut size={16} /> 공원 지도로 나가기
    </button>
  ) : (
    <button
      className="action interiorAction"
      onClick={() => usePark.getState().enter(p.id)}
    >
      <DoorOpen size={16} /> 좌석 시야 보기
    </button>
  );
}

/** 실내에 있는 동안 사이드바에서 좌석을 선택한다. */
export function InteriorBar({ id, name }: { id: string; name: string }) {
  const { active, progress } = useProgress();
  const seat = usePark((s) => s.seat);
  const { seats } = interiors[id];
  return (
    <div className="interiorBar">
      <div className="interiorHead">
        <div>
          <strong>{name} 좌석 시야</strong>
          <span role="status">
            {active
              ? `실내 모델 불러오는 중 ${Math.round(progress)}%`
              : `${seats[seat]?.name ?? ""}에서 본 시야`}
          </span>
        </div>
        <button onClick={usePark.getState().exit}>
          <LogOut size={15} /> 나가기
        </button>
      </div>
      <div className="seatList" role="radiogroup" aria-label="좌석 선택">
        {seats.map((s, i) => (
          <button
            key={s.name}
            role="radio"
            aria-checked={i === seat}
            onClick={() => {
              // 같은 좌석을 다시 누르면 둘러보던 시선을 무대 쪽으로 되돌린다.
              if (i === seat) window.dispatchEvent(new Event(LOOK_RESET));
              else usePark.getState().sit(i);
            }}
          >
            <Armchair size={14} /> {s.name}
          </button>
        ))}
      </div>
      <p className="lookHint">
        화면을 드래그하거나 방향키로 주변을 둘러보세요. 선택한 좌석을 다시
        누르면 정면을 봅니다.
      </p>
      <small>
        3D 모델 · 한국체육산업개발(주) 실감형 콘텐츠 · 좌석 위치는 모델 기준
        근사치
      </small>
    </div>
  );
}
