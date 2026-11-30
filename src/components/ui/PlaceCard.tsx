import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  CarFront,
  Footprints,
  SquareParking,
  TrainFront,
  X,
} from "lucide-react";
import { RoutePlanner } from "@/features/visit/Panel";
import { ParkingForecastPanel } from "@/features/visit/parkingForecast";
import { InteriorButton } from "./InteriorControls";
import {
  countedGates,
  parkingDestinations,
  parkingEntryHours,
  parkingFees,
  parkingLots,
  smallParkingFee,
} from "@/lib/park/parking-guide";
import {
  PARK_RULES,
  PHOTO_CREDIT,
  typeLabels,
  zoneColors,
  type PlaceInfo,
  type Row,
} from "@/lib/park/places";
import { subwayLineColors } from "@/lib/park/icons";
import { usePark } from "@/stores/parkStore";
import type { ParkData, Poi, Vec2 } from "@/types/park";

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const nearest = (list: Poi[], to: Vec2) =>
  list.reduce<Poi | undefined>(
    (best, q) =>
      !best || dist(q.position, to) < dist(best.position, to) ? q : best,
    undefined,
  );
const meters = (m: number) => `${Math.round(m / 10) * 10}m`;

/**
 * 공식 보행망 경로 길이(m)와 실제 출발지 id. 경로를 못 찾으면 meters가 null.
 * from이 "auto"면 서버가 경로가 이어지는 가장 가까운 출입문을 고른다.
 */
function useWalk(from: string | undefined, to: string) {
  const [walk, setWalk] = useState<{
    meters: number | null | undefined;
    from?: string;
  }>({ meters: undefined });
  useEffect(() => {
    if (!from) return;
    const ctrl = new AbortController();
    fetch("/api/park/walk?" + new URLSearchParams({ from, to }), {
      signal: ctrl.signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(({ points, from }: { points: Vec2[]; from: string | null }) =>
        setWalk({
          meters:
            points.length > 1
              ? points.reduce(
                  (sum, pt, i) => (i ? sum + dist(pt, points[i - 1]) : 0),
                  0,
                )
              : null,
          from: from ?? undefined,
        }),
      )
      .catch(() => !ctrl.signal.aborted && setWalk({ meters: null }));
    return () => ctrl.abort();
  }, [from, to]);
  return walk;
}

/** 오는 길 오른쪽 칸: 도보 시간을 크게, 거리를 작게. */
function WalkValue({ m }: { m: number | null | undefined }) {
  if (m === undefined) return <em className="muted">확인 중</em>;
  if (m === null) return <em className="muted">경로 없음</em>;
  return (
    <em>
      도보 {Math.max(1, Math.ceil(m / 70))}분<small>{meters(m)}</small>
    </em>
  );
}

interface Status {
  tone: "live" | "next" | "open" | "closed" | "idle";
  label: string;
  text: string;
}

/** 한국 시간 기준 지금. weekday 0 일요일 ~ 6 토요일. */
function seoulNow() {
  const part = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Seoul",
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  const month = Number(part.month),
    day = Number(part.day);
  return {
    month,
    mmdd: String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0"),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
      part.weekday,
    ),
    minutes: Number(part.hour) * 60 + Number(part.minute),
  };
}
type Now = ReturnType<typeof seoulNow>;
const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const clock = (t: string) => (t === "24:00" ? "자정" : t);
const monthDay = (mmdd: string) => {
  const [m, d] = mmdd.split("-").map(Number);
  return `${m}월 ${d}일`;
};

/** 개방 시간 기준 지금 열려 있는지. */
function hoursStatus(info: PlaceInfo, now: Now): Status | undefined {
  const hours = info.hoursOn
    ? info.hoursOn(now.weekday, now.month)
    : info.hours;
  const museum = info.type === "museum",
    parking = info.type === "parking";
  if (hours === null)
    return { tone: "closed", label: "오늘 휴관", text: "정기 휴관일입니다" };
  if (!hours) return undefined;
  const [from, to] = hours;
  if (now.minutes < toMinutes(from))
    return {
      tone: "closed",
      label: parking ? "입차 전" : "개방 전",
      text: `오늘 ${from}${parking ? "부터 입차" : "에 엽니다"}`,
    };
  if (now.minutes >= toMinutes(to))
    return {
      tone: "closed",
      label: museum ? "관람 종료" : parking ? "입차 마감" : "개방 시간 끝",
      text: parking ? `출차는 가능, 내일 ${from}부터 입차` : `내일 ${from}에 엽니다`,
    };
  return {
    tone: "open",
    label: museum ? "관람 가능" : parking ? "입차 가능" : "지금 개방",
    text: `${clock(to)}까지${parking ? " 입차" : ""}`,
  };
}

/** 이용시간 칸 맨 위 '지금' 줄. 장소 종류에 맞춰 기준을 고른다. */
function placeStatus(info: PlaceInfo): Status | undefined {
  const now = seoulNow();
  if (info.season && (now.mmdd < info.season[0] || now.mmdd > info.season[1]))
    return {
      tone: "closed",
      label: "출입 통제",
      text: `잔디 보호 기간, ${monthDay(info.season[0])}부터 개방`,
    };
  if (info.fountain) {
    const [from, to] = info.fountain.hours;
    if (!info.fountain.months.includes(now.month))
      return { tone: "idle", label: "가동 안 함", text: "5월부터 다시 가동" };
    if (now.minutes < toMinutes(from))
      return { tone: "next", label: "오늘 가동", text: `${from}부터` };
    if (now.minutes >= toMinutes(to))
      return { tone: "idle", label: "가동 끝", text: `내일 ${from}부터` };
    return { tone: "live", label: "가동 중", text: `${to}까지` };
  }
  if (info.bloom)
    return info.bloom.months.includes(now.month)
      ? { tone: "live", label: "꽃 피는 시기", text: `만개는 ${info.bloom.peak}` }
      : { tone: "idle", label: "꽃 없는 시기", text: `만개는 ${info.bloom.peak}` };
  return hoursStatus(info, now);
}

function Hero({ info, name }: { info: PlaceInfo; name: string }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const photos = info.photos.filter((p) => !failed.has(p.src));
  const photo = photos[Math.min(index, photos.length - 1)];
  return (
    <figure className="placeHero">
      {photo ? (
        <Image
          key={photo.src}
          src={photo.src}
          alt={photo.alt}
          fill
          sizes="360px"
          unoptimized
          referrerPolicy="no-referrer"
          className={photo.rounded ? "rounded" : undefined}
          onError={() => setFailed((s) => new Set(s).add(photo.src))}
        />
      ) : (
        <span className="placeHeroEmpty">사진 준비 중</span>
      )}
      <button
        className="placeClose"
        aria-label={name + " 카드 닫기"}
        onClick={() => usePark.getState().select(null)}
      >
        <X size={17} />
      </button>
      {photos.length > 1 && (
        <div className="placeDots" role="group" aria-label="사진 넘기기">
          {photos.map((p, i) => (
            <button
              key={p.src}
              aria-label={`사진 ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}
      {photo && (photo.credit ?? PHOTO_CREDIT) && (
        <figcaption>{photo.credit ?? PHOTO_CREDIT}</figcaption>
      )}
    </figure>
  );
}

const count = new Intl.NumberFormat("ko-KR");

/** 주차장은 사진이 없다. 사진 자리에 면수·진입 출입문·실시간 집계를 크게 보인다. */
function ParkingHero({ id, name }: { id: string; name: string }) {
  const lot = parkingLots[id];
  return (
    <figure className="placeHero parkingHero">
      <span className="parkingHeroMark" aria-hidden="true">
        <SquareParking size={20} />
        {lot?.short}
      </span>
      <p className="parkingHeroSpaces">
        {lot?.spaces ? (
          <>
            <strong>{count.format(lot.spaces)}</strong>대
            {lot.spacesNote && <small>{lot.spacesNote}</small>}
          </>
        ) : (
          <small>주차대수 공식 안내 없음</small>
        )}
      </p>
      <p className="parkingHeroGate">
        <CarFront size={14} aria-hidden="true" />
        {lot?.gate}으로 진입 · 입차 {parkingEntryHours}
      </p>
      <button
        className="placeClose"
        aria-label={name + " 카드 닫기"}
        onClick={() => usePark.getState().select(null)}
      >
        <X size={17} />
      </button>
    </figure>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="placeSection">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <dl className="placeRows">
      {rows.map(([k, v]) => (
        <div key={k + v}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 지도에서 고른 장소 옆에 뜨는 카드. 카드는 고정이고 카메라가 장소를 카드 옆으로 옮긴다. */
export function PlaceCard({
  p,
  park,
  info,
}: {
  p: Poi;
  park: ParkData;
  info: PlaceInfo;
}) {
  const status = placeStatus(info);
  const isParking = info.type === "parking",
    lot = parkingLots[p.id];
  const exit =
    park.pois.find((q) => q.id === info.exit) ??
    nearest(
      park.pois.filter((q) => q.id.startsWith("exit_")),
      p.position,
    );
  const lines =
    park.pois.find((q) => q.id === exit?.stationId)?.subwayLines ??
    park.pois.find((q) => q.subwayLines && exit?.name.ko.startsWith(q.name.ko))
      ?.subwayLines;
  const parkingGuide = parkingDestinations[p.id === "facility_muse_live" ? "venue_hall" : p.id];
  const parking =
    park.pois.find((q) => q.id === parkingGuide?.lots[0].id) ??
    nearest(
        park.pois.filter((q) => q.kind === "parking"),
        p.position,
      );
  const restroom = info.outdoor
    ? nearest(
        park.pois.filter((q) => q.name.ko === "화장실"),
        p.position,
      )
    : undefined;
  // 주차장 카드는 걸어서 오는 길을 보이지 않으므로 경로를 묻지 않는다.
  const gateWalk = useWalk(isParking ? undefined : (info.gate ?? "auto"), p.id);
  const exitWalk = useWalk(isParking ? undefined : exit?.id, p.id);
  const gate = park.pois.find((q) => q.id === (info.gate ?? gateWalk.from));
  const times: Row[] = [
    ...(info.hours && !info.hoursOn
      ? [[isParking ? "입차" : "개방", `${info.hours[0]} ~ ${info.hours[1]}`] as Row]
      : []),
    ...(info.times ?? []),
  ];
  return (
    <aside
      className="placeCard"
      aria-labelledby="place-title"
      style={{ "--zone": zoneColors[info.zone] } as React.CSSProperties}
    >
      {/* 공연 카드처럼 대표 사진 색이 유리 뒤로 은은하게 비친다. */}
      <span className="placeTint" aria-hidden="true">
        {info.photos[0] && (
          <Image
            src={info.photos[0].src}
            fill
            sizes="360px"
            alt=""
            unoptimized
            referrerPolicy="no-referrer"
          />
        )}
      </span>
      <div className="placeScroll">
        {isParking ? (
          <ParkingHero id={p.id} name={p.name.ko} />
        ) : (
          <Hero info={info} name={p.name.ko} />
        )}
        <header className="placeHead">
          <p className="placeTags">
            <span className="zoneTag">{info.zone}</span>
            <span>{typeLabels[info.type]}</span>
          </p>
          <h2 id="place-title">{p.name.ko}</h2>
          {info.en && info.en !== p.name.ko && (
            <p className="placeEn" lang="en">
              {info.en}
            </p>
          )}
          <p className="placeIntro">{info.intro}</p>
          {/* 주차장은 걸어서 찾아갈 곳이 아니라 차로 오는 곳이라, 도보 경로·보행 시점 대신
              동2·남2·북2문 예상 이용률을 둔다. */}
          {isParking ? (
            <ParkingForecastPanel counted={Boolean(lot && countedGates.includes(lot.gate))} />
          ) : (
            <div className="placeActions">
              <RoutePlanner key={p.id} park={park} p={p} />
              <InteriorButton p={p} />
            </div>
          )}
        </header>

        <Section title="장소 정보">
          {info.story && <p className="placeStory">{info.story}</p>}
          <Rows rows={info.facts} />
          {info.page && (
            <a
              className="placePage"
              href={info.page}
              target="_blank"
              rel="noreferrer"
            >
              기관 안내 페이지 <ArrowUpRight size={13} />
            </a>
          )}
        </Section>

        <Section title={isParking ? "차로 오는 길" : "오는 길"}>
          <ul className="placeWays">
            {isParking && lot && (
              <>
                <li>
                  <CarFront size={17} aria-hidden="true" />
                  <span>
                    <strong>{lot.gate}</strong>
                    <small>차량 진입 출입문</small>
                  </span>
                </li>
                {lot.near.map((n) => (
                  <li key={n.name}>
                    <Footprints size={17} aria-hidden="true" />
                    <span>
                      <strong>{n.name}</strong>
                      <small>주차 후 걸어서</small>
                    </span>
                    <em>도보 {n.walk}</em>
                  </li>
                ))}
              </>
            )}
            {!isParking && exit && (
              <li>
                <TrainFront size={17} aria-hidden="true" />
                <span>
                  <strong>
                    {lines?.map((l) => (
                      <i
                        key={l}
                        className="placeLine"
                        style={{ background: subwayLineColors[l] }}
                        aria-label={l + "호선"}
                      >
                        {l}
                      </i>
                    ))}
                    {exit.name.ko}
                  </strong>
                </span>
                <WalkValue m={exitWalk.meters} />
              </li>
            )}
            {!isParking && gate && (
              <li>
                <Footprints size={17} aria-hidden="true" />
                <span>
                  <strong>{gate.name.ko}</strong>
                  <small>가장 가까운 공원 출입문</small>
                </span>
                <WalkValue m={gateWalk.meters} />
              </li>
            )}
            {!isParking && parking && (
              <li>
                <SquareParking size={17} aria-hidden="true" />
                <span>
                  <strong>{parkingGuide?.lots.map((lot) => lot.name).join(" · ") ?? parking.name.ko}</strong>
                  {parkingGuide && (
                    <small>
                      안내 기준 {parkingGuide.lots.length > 1 && "합계 "}{parkingGuide.spaces}대 · 입차 {parkingEntryHours}
                    </small>
                  )}
                  <small>{smallParkingFee} · {parkingFees.freeMinutes}분 이내 출차 무료</small>
                </span>
                {!parkingGuide && (
                  <em>
                    {meters(dist(parking.position, p.position))}
                    <small>직선거리</small>
                  </em>
                )}
              </li>
            )}
            {restroom && (
              <li>
                <Image
                  src="/icons/restroom.avif"
                  width={17}
                  height={17}
                  alt=""
                />
                <span>
                  <strong>가까운 화장실</strong>
                </span>
                <em>
                  {meters(dist(restroom.position, p.position))}
                  <small>직선거리</small>
                </em>
              </li>
            )}
          </ul>
        </Section>

        <Section title={isParking ? "이용시간·요금" : "이용시간"}>
          {status && (
            <p className="placeNow" data-tone={status.tone}>
              <b>{status.label}</b>
              <span>{status.text}</span>
            </p>
          )}
          <Rows rows={times} />
        </Section>

        <Section title="주의사항">
          <ul className="placeRules">
            {[...(info.rules ?? []), ...(isParking ? [] : PARK_RULES)].map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Section>
      </div>
    </aside>
  );
}
