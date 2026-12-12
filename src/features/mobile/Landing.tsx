import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Image from "next/image";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Footprints,
  Link2,
  Monitor,
  Moon,
  Share,
} from "lucide-react";
import { brandIcon } from "@/lib/brand";
import { useBrandKind } from "@/components/ui/Brand";
import { showtimesOn } from "@/lib/park/egress";
import { useVisit } from "@/features/visit/client";
import { crowdReading } from "@/features/visit/CrowdSummary";
import { useParkingForecast } from "@/features/visit/parkingForecast";
import { seoulDate } from "@/features/visit/types";
import { FEATURES, FEATURE_ORDER, type Feature } from "./features";
import { TabBar } from "./TabBar";

/** 3D 화면을 따라가는 이야기. 사진은 PC 화면(1440×900)을 그대로 찍은 것이다. */
const STORIES: {
  shot: string;
  /** 화면이 바뀐 뒤 천천히 다가갈 곳: 가로 %, 세로 %, 배율 */
  focus: [number, number, number];
  alt: string;
  feature?: Feature;
  icon?: React.ComponentType<{ size?: number }>;
  eyebrow: string;
  title: string;
  body: string;
}[] = [
  {
    shot: "/landing/events.webp",
    focus: [50, 80, 1.7],
    alt: "3D 지도 위에 다가오는 공연 포스터 카드가 줄지어 떠 있는 PC 화면",
    feature: "공연",
    eyebrow: "공연",
    title: "오늘 무슨 공연이\n어디서 열리는지",
    body: "공단 공연 정보를 불러와 공연장마다 포스터 카드로 띄웁니다. 지금 진행 중인 공연은 지도 위 라벨이 따로 빛나요.",
  },
  {
    shot: "/landing/lastrun-plan.webp",
    focus: [56, 45, 1.6],
    alt: "막차런 창에 객석에서 나설 시각 22:55와 추천 출구가 보이는 PC 화면",
    feature: "막차런",
    eyebrow: "막차런",
    title: "공연이 끝나면\n몇 시에, 어느 문으로",
    body: "공연장에서 출입문, 역 출구까지 공원 안 길을 직접 잰 거리와 오르막으로, 공식 막차 시간표에서 거꾸로 계산합니다.",
  },
  {
    shot: "/landing/lastrun-nav.webp",
    focus: [49, 82, 1.75],
    alt: "3D 지도에서 역 출구까지 걸어갈 길을 따라가는 길 안내 화면",
    feature: "막차런",
    eyebrow: "막차런 길 안내",
    title: "걸어갈 길을\n미리 따라가 보세요",
    body: "추천 출구까지의 길을 3D 지도 위에서 재생합니다. 남은 거리와 예상 도착 시각이 함께 움직여요.",
  },
  {
    shot: "/landing/parking.webp",
    focus: [16, 80, 1.6],
    alt: "주차장마다 가까운 공연장과 남은 자리를 보여 주는 3D 지도 화면",
    feature: "주차",
    eyebrow: "주차",
    title: "어디에 대야\n공연장이 가까울까",
    body: "실시간 입차 대수로 남은 자리를 계산하고, 공연일엔 30분 단위 예상 이용률로 붐비기 전 도착 시각을 알려 드려요.",
  },
  {
    shot: "/landing/crowd.webp",
    focus: [50, 18, 1.7],
    alt: "공원 안 인파 분포를 색으로 칠한 3D 지도와 혼잡도 요약",
    feature: "혼잡도",
    eyebrow: "혼잡도",
    title: "지금 공원이\n얼마나 붐비는지",
    body: "서울시 실시간 도시데이터에 공연 시각과 퇴장 동선을 더해, 공원 안 어디에 사람이 몰리는지 추정합니다.",
  },
  {
    shot: "/landing/community.webp",
    focus: [50, 45, 1.25],
    alt: "동행·꿀팁·찾아요 게시판이 있는 커뮤니티 창",
    feature: "커뮤니티",
    eyebrow: "커뮤니티",
    title: "같이 갈 사람,\n줄 서기 꿀팁",
    body: "공연 동행을 구하고, 대기 줄과 자리 잡기 요령을 나누고, 잃어버린 물건을 함께 찾아요. 글마다 공원 속 장소가 붙습니다.",
  },
  {
    shot: "/landing/walk.webp",
    focus: [50, 50, 1.08],
    alt: "사람 눈높이에서 KSPO DOME을 바라보는 보행 시점 화면",
    icon: Footprints,
    eyebrow: "보행 시점",
    title: "공연장 앞에\n서 본 것처럼",
    body: "사람 눈높이로 공원을 걸어 보며 출입문과 길을 미리 익혀 두세요. 처음 가는 공연장도 낯설지 않게.",
  },
  {
    shot: "/landing/night.webp",
    focus: [30, 75, 1.4],
    alt: "어두운 색으로 바뀐 3D 지도와 주차장 카드",
    icon: Moon,
    eyebrow: "다크 모드",
    title: "밤 공연 끝난 뒤에도\n눈부시지 않게",
    body: "지도와 모든 카드가 함께 어두워집니다. 공연장을 나서는 밤에도 편하게 보세요.",
  },
];

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 첫 화면을 내려갈수록 노트북이 세워지며 커진다. 다시 그리지 않고 CSS 변수만 바꾼다. */
function useScrub(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const span = Math.max(1, box.height - innerHeight);
      const p = Math.min(1, Math.max(0, -box.top / span));
      el.style.setProperty("--p", p.toFixed(4));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, [ref]);
}

/** 화면에 들어온 [data-reveal] 요소에 data-in을 붙여 한 번 떠오르게 한다. */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const items =
      root.current?.querySelectorAll<HTMLElement>("[data-reveal]") ?? [];
    if (reduced()) {
      items.forEach((el) => (el.dataset.in = ""));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          (e.target as HTMLElement).dataset.in = "";
          io.unobserve(e.target);
        }),
      { rootMargin: "0px 0px -12% 0px", threshold: 0.12 },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [root]);
}

/** 0에서 목표값까지 세어 올라가는 숫자. 보일 때 한 번만 센다. 매 프레임 다시 그리지 않고 글자만 바꾼다. */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const show = (n: number) => (el.textContent = n.toLocaleString("ko-KR"));
    if (started.current || reduced()) {
      show(value);
      return;
    }
    let frame = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      started.current = true;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / 1100);
        show(Math.round(value * (1 - Math.pow(1 - k, 3))));
        if (k < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);
  return <span ref={ref}>0</span>;
}

const noop = () => () => {};
/** 휴대폰 공유 시트를 쓸 수 있는지. 서버에서는 없다고 본다. */
const useCanShare = () =>
  useSyncExternalStore(
    noop,
    () => typeof navigator.share === "function",
    () => false,
  );

function Laptop({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={"lLaptop " + className}>
      <div className="lScreen">{children}</div>
      <div className="lBase" aria-hidden="true" />
    </div>
  );
}

export function Landing({
  open,
  restoreY = null,
}: {
  open: (f: Feature) => void;
  /** 기능 화면에서 돌아왔을 때 다시 보일 스크롤 위치. 처음 열 때는 null. */
  restoreY?: number | null;
}) {
  const kind = useBrandKind();
  const page = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  // 화면에 그리기 전에 보던 자리로 옮겨, 맨 위에서 내려가는 모습 없이 그 자리에서 바로 보이게 한다.
  useLayoutEffect(() => {
    if (restoreY !== null)
      window.scrollTo({ top: restoreY, behavior: "instant" });
  }, [restoreY]);
  const [pastHero, setPastHero] = useState(false);
  useScrub(hero);
  useReveal(page);

  useEffect(() => {
    const sentinel = document.getElementById("l-after-hero");
    if (!sentinel) return;
    const io = new IntersectionObserver(([e]) =>
      setPastHero(e.boundingClientRect.top < innerHeight * 0.9),
    );
    io.observe(sentinel);
    const onScroll = () =>
      setPastHero(sentinel.getBoundingClientRect().top < innerHeight * 0.9);
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div
      className="lPage"
      ref={page}
      // 이미 본 화면으로 돌아온 것이니 떠오르는 등장 효과를 다시 보이지 않는다.
      data-return={restoreY !== null || undefined}
    >
      <section className="lHero" ref={hero} id="top" aria-labelledby="l-title">
        <div className="lHeroStick">
          <div className="lHeroCopy">
            <Image
              className="lMascot"
              src={brandIcon(kind, 180)}
              width={72}
              height={72}
              alt="올팍 마스코트"
              priority
            />
            <p className="lEyebrow">올림픽공원 3D 안내</p>
            <h1 id="l-title">올림픽공원의 모든것을 담다</h1>
            <p className="lLead">
              집에서는 3D 지도로 미리 걸어 보고,
              <br />
              현장에서는 막차·주차·혼잡도를 휴대폰으로 확인하세요.
            </p>
          </div>
          <div className="lHeroDevice">
            <Laptop>
              <Image
                src="/landing/overview.webp"
                width={1600}
                height={1000}
                sizes="(max-width: 600px) 100vw, 600px"
                alt="올림픽공원 전체가 3D로 펼쳐진 올팍 PC 첫 화면"
                priority
              />
            </Laptop>
          </div>
          <div className="lHeroCtas">
            <a className="lButton" href="#features">
              기능 바로 쓰기
            </a>
            <a className="lText" href="#big-screen">
              PC에서 3D로 보기 <ChevronRight size={16} />
            </a>
          </div>
        </div>
      </section>
      <span id="l-after-hero" aria-hidden="true" />

      <LiveNow open={open} />

      <section className="lStory" aria-labelledby="l-story">
        <header className="lSectionHead lStoryHead" data-reveal>
          <h2 id="l-story">
            지도 한 장에 담은
            <br />
            공연 날의 올림픽공원
          </h2>
          <p className="lLead">PC와 태블릿에서 보는 3D 화면이에요.</p>
        </header>
        <StoryStage />
        <div className="lSteps">
          {STORIES.map((s, i) => {
            const Icon = s.feature ? FEATURES[s.feature].icon : s.icon!;
            return (
              <article key={s.shot} className="lStep" data-step={i} data-reveal>
                <p className="lChip">
                  <Icon size={14} />
                  {s.eyebrow}
                </p>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
                {s.feature ? (
                  <button className="lText" onClick={() => open(s.feature!)}>
                    휴대폰에서 {s.feature} 바로 쓰기 <ArrowRight size={15} />
                  </button>
                ) : (
                  <span className="lOnly">
                    <Monitor size={13} /> PC·태블릿 3D 지도에서
                  </span>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="lFeatures" id="features" aria-labelledby="l-features">
        <header className="lSectionHead" data-reveal>
          <h2 id="l-features">모바일에서 바로 쓰는 다섯 가지 기능</h2>
          <p className="lLead">
            지도 없이 가볍게 열려서 객석이나 주차장에서도 금방 확인할 수 있어요.
          </p>
        </header>
        <div className="lCards">
          {FEATURE_ORDER.map((f, i) => {
            const { icon: Icon, pitch, slug } = FEATURES[f];
            return (
              <button
                key={f}
                className="lCard"
                data-feature={slug}
                data-reveal
                style={{ "--i": i } as React.CSSProperties}
                onClick={() => open(f)}
              >
                <span className="lCardIcon">
                  <Icon size={22} />
                </span>
                <strong>{f}</strong>
                <small>{pitch}</small>
                <ChevronRight className="lCardGo" size={18} />
              </button>
            );
          })}
        </div>
      </section>

      <BigScreen />

      <Footer />
      <TabBar current={null} open={open} shown={pastHero} />
    </div>
  );
}

/** 글을 내리는 동안 위에 붙어 있는 노트북. 보고 있는 이야기의 화면으로 바뀐다. */
function StoryStage() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const steps = document.querySelectorAll<HTMLElement>(".lStep");
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting)
            setActive(Number((e.target as HTMLElement).dataset.step));
        }),
      { rootMargin: "-58% 0px -38% 0px" },
    );
    steps.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    document
      .querySelectorAll<HTMLElement>(".lStep")
      .forEach((s, i) => s.toggleAttribute("data-current", i === active));
  }, [active]);
  return (
    <div className="lStage">
      <Laptop className="lStageDevice">
        <div className="lView">
          {STORIES.map((s, i) => (
            <Image
              key={s.shot}
              src={s.shot}
              width={1600}
              height={1000}
              sizes="(max-width: 600px) 100vw, 600px"
              alt={i === active ? s.alt : ""}
              aria-hidden={i !== active}
              data-active={i === active || undefined}
              style={
                {
                  "--o": `${s.focus[0]}% ${s.focus[1]}%`,
                  "--z": s.focus[2],
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      </Laptop>
      <ol className="lDots" aria-hidden="true">
        {STORIES.map((s, i) => (
          <li key={s.shot} data-active={i === active || undefined} />
        ))}
      </ol>
    </div>
  );
}

/** 지금 공원의 실제 값. 소개 화면에서도 서비스가 살아 있다는 것을 바로 보여 준다. */
function LiveNow({ open }: { open: (f: Feature) => void }) {
  const events = useVisit((s) => s.data.events);
  const crowd = useVisit((s) => s.data.crowd);
  const weather = useVisit((s) => s.data.weather);
  const summary = useVisit((s) => s.data["parking-summary"]);
  const forecast = useParkingForecast();
  const today = seoulDate();
  const upcoming = (events?.items ?? []).filter((e) => e.end! >= today);
  const tonight = upcoming.filter(
    (e) => e.start! <= today && showtimesOn(e, today).length,
  );
  const { population, range } = crowdReading(crowd);
  const parked =
    summary?.state === "live" ? summary.items[0]?.reportedCount : undefined;
  const left =
    parked !== undefined && forecast?.capacity
      ? Math.max(0, Math.round((forecast.capacity - parked) / 10) * 10)
      : undefined;
  const now = weather?.items[0];
  return (
    <section className="lLive" aria-labelledby="l-live">
      <header className="lSectionHead" data-reveal>
        <h2 id="l-live">지금 올림픽공원은?</h2>
        <p className="lLiveNote">
          <i className="lLiveDot" aria-hidden="true" /> 공단·서울시 실시간
          데이터
        </p>
      </header>
      <div className="lTiles">
        <button className="lTile" data-reveal onClick={() => open("공연")}>
          <small>{tonight.length ? "오늘 공연" : "다가오는 공연"}</small>
          <strong>
            {events ? (
              <CountUp value={tonight.length || upcoming.length} />
            ) : (
              "–"
            )}
            <em>개</em>
          </strong>
          <span>
            {tonight[0]?.place ?? upcoming[0]?.place ?? "공연 정보 확인 중"}
          </span>
        </button>
        <button className="lTile" data-reveal onClick={() => open("혼잡도")}>
          <small>공원 인파</small>
          <strong>{range ? population?.value : crowd ? "미제공" : "–"}</strong>
          <span>
            {range ? "구역 인구 " + range : "서울시 실시간 도시데이터"}
          </span>
        </button>
        <button className="lTile" data-reveal onClick={() => open("주차")}>
          <small>남은 주차 자리</small>
          <strong>
            {left !== undefined ? (
              <>
                <em>약</em>
                <CountUp value={left} />
                <em>대</em>
              </>
            ) : (
              "–"
            )}
          </strong>
          <span>북2·동2·남2문 입차 집계</span>
        </button>
        <div className="lTile" data-reveal>
          <small>날씨</small>
          <strong>
            {now?.temperature !== undefined ? (
              <>
                {Math.round(now.temperature)}
                <em>°</em>
              </>
            ) : (
              "–"
            )}
          </strong>
          <span>{now?.title ?? "날씨 확인 중"}</span>
        </div>
      </div>
    </section>
  );
}

/** 큰 화면으로 넘기기: 같은 주소를 PC·태블릿에서 열면 3D가 열린다. */
function BigScreen() {
  const [copied, setCopied] = useState(false);
  const canShare = useCanShare();
  const url = () => location.origin + "/";
  return (
    <section className="lBig" id="big-screen" aria-labelledby="l-big">
      <header className="lSectionHead" data-reveal>
        <h2 id="l-big">3D 지도는 큰 화면에서</h2>
        <p className="lLead">
          같은 주소를 PC, 태블릿, 펼친 폴드에서 열면 올림픽공원 전체가 3D로
          열립니다. 링크를 보내 두고 집에서 미리 걸어 보세요.
        </p>
      </header>
      <div className="lDuo" data-reveal>
        <Laptop className="lDuoLaptop">
          <Image
            src="/landing/detail.webp"
            width={1600}
            height={1000}
            sizes="80vw"
            alt="공연 상세 창이 열린 PC 화면"
          />
        </Laptop>
        <div className="lTablet" aria-hidden="true">
          <Image
            src="/landing/walk.webp"
            width={1600}
            height={1000}
            sizes="40vw"
            alt=""
          />
        </div>
      </div>
      <div className="lBigCtas" data-reveal>
        <button
          className="lButton"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url());
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              prompt("주소를 복사하세요", url());
            }
          }}
        >
          {copied ? <Check size={17} /> : <Link2 size={17} />}
          {copied ? "복사했어요" : "링크 복사"}
        </button>
        {canShare && (
          <button
            className="lButton lButtonGhost"
            onClick={() =>
              navigator
                .share({ title: "올팍 · 올림픽공원 3D 안내", url: url() })
                .catch(() => {})
            }
          >
            <Share size={17} /> 공유하기
          </button>
        )}
      </div>
      <button
        className="lText lSmall"
        // 화면 고르기(Home)는 처음 열 때 ?ui= 를 읽으므로 새로 불러와야 3D로 바뀐다.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        onClick={() => location.assign("/?ui=3d")}
      >
        이 휴대폰에서 3D 지도 열기 · 무거울 수 있어요 <ChevronRight size={14} />
      </button>
    </section>
  );
}

function Footer() {
  const data = useVisit((s) => s.data);
  const sources = [
    ...new Set(
      Object.values(data)
        .map((f) => f?.source)
        .filter(Boolean),
    ),
  ] as string[];
  return (
    <footer className="lFoot">
      <p>
        <b>올팍</b> · 올림픽공원 3D 안내
      </p>
      <p>데이터 {[...sources, "OpenStreetMap contributors"].join(" · ")}</p>
      <p>정보는 참고용입니다. 공연 당일 현장 안내를 우선해 주세요.</p>
    </footer>
  );
}
