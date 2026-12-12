/**
 * PC·태블릿에서 3D 지도가 뜨기 전까지 보여 주는 뼈대 화면.
 * 진짜 화면의 로고·검색창·날짜 날씨·보행 시점·메뉴·지도 단추와 같은 자리에
 * 회색 칸을 그리고, 지도 자리에는 공원 잔디와 공연장 자리만 옅게 그려 빛이 지나가게 한다.
 * 훅이 없어 서버에서도 그대로 그려진다.
 */
export function PcSkeleton() {
  return (
    <div className="pcSkel" role="status" aria-label="3D 지도를 불러오는 중">
      <ParkSketch />
      <LoadingNote />
      <span className="pcSkelBrand" aria-hidden="true">
        <i className="pcSkelBox pcSkelLogo" />
        <i className="pcSkelBox pcSkelWord" />
      </span>
      <i className="pcSkelBox pcSkelGlass pcSkelSearch" aria-hidden="true" />
      <i className="pcSkelBox pcSkelGlass pcSkelStatus" aria-hidden="true" />
      <i className="pcSkelBox pcSkelGlass pcSkelWalk" aria-hidden="true" />
      <span className="pcSkelGlass pcSkelNav" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} className="pcSkelTab">
            <i className="pcSkelBox" />
            <i className="pcSkelBox" />
          </i>
        ))}
      </span>
      <span className="pcSkelTools" aria-hidden="true">
        <i className="pcSkelBox pcSkelGlass pcSkelRound" />
        <i className="pcSkelBox pcSkelGlass pcSkelControls" />
        <i className="pcSkelBox pcSkelGlass pcSkelRound" />
      </span>
    </div>
  );
}

/**
 * 화면 단추는 이미 떠 있고 3D 장면만 준비 중일 때 지도 자리를 덮는 뼈대.
 * done이 되면(첫 장면을 그리고 나면) 부드럽게 사라진다.
 */
export function PcSkeletonMap({ done = false }: { done?: boolean }) {
  return (
    <div
      className="pcSkelMap"
      data-done={done || undefined}
      role={done ? undefined : "status"}
      aria-label={done ? undefined : "3D 지도를 불러오는 중"}
      aria-hidden={done || undefined}
    >
      <ParkSketch />
      <LoadingNote />
    </div>
  );
}

/** 지도 한가운데 뜨는 로딩 표시. 오래 걸리면 기다려 달라는 말이 나타난다. */
function LoadingNote() {
  return (
    <span className="pcSkelNote" aria-hidden="true">
      <span className="pcSkelNoteCard">
        <i className="pcSkelSpinner" />
        <b>3D 지도를 불러오는 중</b>
      </span>
      <small>컴퓨터 사양에 따라 10초쯤 걸릴 수 있어요</small>
    </span>
  );
}

/* 처음 보이는 3D 지도의 공원 윤곽과 호수·공연장 자리(1440×900 화면 기준 좌표) */
const PARK =
  "M535 322 600 312 680 318 740 340 785 385 800 430 812 500 850 560 868 610 855 650 815 710 770 775 735 808 700 790 640 740 540 690 430 620 350 540 360 505 420 455 470 400 505 350Z";
const LAKE =
  "M490 370 520 380 505 420 500 470 510 520 490 548 462 540 455 480 458 420 470 385Z";

function ParkSketch() {
  return (
    <svg
      className="pcSkelSketch"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="pcSkelParkClip">
          <path d={PARK} />
        </clipPath>
        <linearGradient id="pcSkelShineFill" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.6" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="pcSkelParkShape" d={PARK} />
      <g clipPath="url(#pcSkelParkClip)">
        <path className="pcSkelWater" d={LAKE} />
        <ellipse className="pcSkelWater" cx="722" cy="436" rx="20" ry="14" />
        <g className="pcSkelVenues">
          <ellipse cx="752" cy="476" rx="22" ry="14" />
          <circle cx="765" cy="535" r="30" />
          <ellipse cx="625" cy="600" rx="32" ry="26" />
          <rect
            x="640"
            y="630"
            width="110"
            height="36"
            rx="8"
            transform="rotate(28 695 648)"
          />
          <circle cx="785" cy="680" r="22" />
        </g>
        <rect
          className="pcSkelShine"
          x="0"
          y="250"
          width="260"
          height="620"
          fill="url(#pcSkelShineFill)"
        />
      </g>
    </svg>
  );
}
