import { BOARDS, expiresAt } from "../../lib/community/post.ts";
import type { Board, PostDraft, Topic } from "../../lib/community/post.ts";
import type { Community, LocalCommunity } from "./db.ts";

/**
 * 처음 띄운 공원에 글이 하나도 없으면 게시판이 무엇을 하는 곳인지 알 수 없다.
 * 날짜는 여는 시점을 기준으로 계산해, 언제 띄워도 살아 있는 글로 보인다.
 */
interface Example {
  board: Board;
  topic?: Topic;
  title: string;
  body: string;
  nickname: string;
  contact?: string;
  facilityId?: string;
  eventTitle?: string;
  /** 글이 가리키는 날이 오늘로부터 며칠 뒤(음수면 며칠 전)인지. */
  inDays?: number;
  /** 글을 쓴 지 몇 분 지났는지. 목록 차례를 자연스럽게 만든다. */
  agoMinutes: number;
}

const EXAMPLES: Example[] = [
  {
    board: "꿀팁",
    title: "KSPO DOME 스탠딩 A구역은 2번 게이트",
    body: "입장 줄이 1번 게이트에 몰려요. 같은 A구역이어도 2번으로 가면 훨씬 빨리 들어갑니다. 번호표는 공연 두 시간 전쯤부터 부르니, 그전에 와서 근처에 있다가 와도 됩니다.",
    nickname: "스탠딩러",
    facilityId: "venue_kspodome",
    agoMinutes: 220,
  },
  {
    board: "꿀팁",
    title: "올림픽홀 대기는 지하 통로가 따뜻합니다",
    body: "겨울에 밖에서 기다리면 손이 얼어요. 지하 통로에 앉을 자리가 꽤 있고 화장실도 가까워서 대기하기 좋습니다. 입장 안내 방송도 들려요.",
    nickname: "겨울공연",
    facilityId: "venue_hall",
    agoMinutes: 1500,
  },
  {
    board: "동행",
    title: "이번 주말 공연 같이 보실 분 구해요",
    body: "혼자 예매했는데 끝나고 같이 저녁 먹을 분 있으면 좋겠어요. 공연 끝나고 올림픽공원역 쪽으로 걸어가면서 이야기해요.",
    nickname: "혼공탈출",
    contact: "https://open.kakao.com/o/example1",
    eventTitle: "주말 야외 공연",
    inDays: 9,
    agoMinutes: 90,
  },
  {
    board: "찾아요",
    topic: "일행",
    title: "평화의 광장에서 일행을 놓쳤어요",
    body: "검정 패딩에 흰 목도리 한 친구를 찾습니다. 휴대폰 배터리가 나가서 연락이 안 돼요. 분수대 앞에서 기다리고 있습니다.",
    nickname: "길잃음",
    contact: "https://open.kakao.com/o/example2",
    facilityId: "landmark_peace",
    inDays: 0,
    agoMinutes: 25,
  },
  {
    board: "찾아요",
    topic: "분실",
    title: "KSPO DOME 좌석에 에어팟을 두고 왔습니다",
    body: "흰색 에어팟이고 케이스에 파란 스티커가 붙어 있어요. 공연 끝나고 자리에서 일어나다 흘린 것 같습니다. 보신 분 연락 부탁드려요.",
    nickname: "덜렁이",
    contact: "https://open.kakao.com/o/example3",
    facilityId: "venue_kspodome",
    inDays: -1,
    agoMinutes: 700,
  },
  {
    board: "찾아요",
    topic: "인연",
    title: "B구역 3열에서 같이 떼창하신 분",
    body: "앙코르 때 같이 목 터져라 부르다가 눈 마주치고 웃었던 분이요. 끝나고 인사하려 했는데 인파에 휩쓸려 놓쳤어요. 혹시 이 글 보시면 반가울 것 같아 남겨요.",
    nickname: "앙코르",
    contact: "https://open.kakao.com/o/example4",
    eventTitle: "지난달 그 콘서트",
    inDays: -12,
    agoMinutes: 180,
  },
];

const dayOf = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

/** 글이 하나도 없을 때만 보기글을 넣는다. 넣었으면 true. */
export function seedIfEmpty(
  db: LocalCommunity,
  now = new Date(),
): boolean {
  if (BOARDS.some((board) => db.list({ board, now }).length)) return false;
  for (const { inDays, agoMinutes, ...example } of EXAMPLES) {
    const day =
      inDays === undefined
        ? undefined
        : dayOf(new Date(now.getTime() + inDays * 86400000));
    // 동행은 공연 날짜만, 찾아요는 그날 저녁 시각까지 적는다.
    const draft = {
      ...example,
      happensOn: day && (example.board === "동행" ? day : day + "T19:30"),
    };
    db.create(
      { ...draft, expiresAt: expiresAt(draft, now) } as PostDraft,
      "seed",
      new Date(now.getTime() - agoMinutes * 60000),
    );
  }
  return true;
}

/** 원격 DB 초기화 명령에서만 예시 글을 넣는다. 요청 처리 중에는 실행하지 않는다. */
export async function seedRemoteIfEmpty(db: Community, now = new Date()): Promise<boolean> {
  for (const board of BOARDS) {
    if ((await db.list({ board, now })).length) return false;
  }
  for (const { inDays, agoMinutes, ...example } of EXAMPLES) {
    const day = inDays === undefined
      ? undefined
      : dayOf(new Date(now.getTime() + inDays * 86400000));
    const draft = {
      ...example,
      happensOn: day && (example.board === "동행" ? day : day + "T19:30"),
    };
    await db.create(
      { ...draft, expiresAt: expiresAt(draft, now) } as PostDraft,
      "seed",
      new Date(now.getTime() - agoMinutes * 60000),
    );
  }
  return true;
}
