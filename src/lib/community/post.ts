/**
 * 커뮤니티 글의 규칙. 저장소도 화면도 모르는 순수 함수만 둔다.
 * 서버는 이 파일을 거치지 않은 값을 저장하지 않는다.
 */
export const BOARDS = ["찾아요", "동행", "꿀팁"] as const;
export type Board = (typeof BOARDS)[number];

/** 찾아요 게시판의 하위 유형. 글 수명이 이것으로 갈린다. */
export const TOPICS = ["일행", "분실", "인연"] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * 유형별 글 수명(일). 일행은 그날 안에 끝나는 일이라 하루,
 * 인연은 당사자가 글을 보기까지 시간이 걸려 두 주를 준다.
 */
export const TOPIC_DAYS: Record<Topic, number> = { 일행: 1, 분실: 7, 인연: 14 };

export const LIMITS = { title: 60, body: 600, nickname: 12, contact: 120 };
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 64;

/** 한 사람이 글 사이에 두어야 하는 최소 간격. */
export const BURST_MS = 30000;
/** 한 사람이 하루에 올릴 수 있는 글 수. */
export const DAILY_LIMIT = 10;
/** 이만큼 신고되면 목록에서 감춘다. 글을 지우지는 않는다. */
export const REPORTS_HIDDEN = 3;
export const COMMENT_MAX = 300;

/** 작성 폼이 네이티브 툴팁 대신 같은 자리의 오류 문구를 보여주게 한다. */
export function postPasswordError(
  password: string,
  confirm: string,
  label = "게시글 비밀번호",
): string {
  if (password.length < PASSWORD_MIN)
    return `${label}는 ${PASSWORD_MIN}자 이상 입력해주세요.`;
  if (password.length > PASSWORD_MAX)
    return `${label}는 ${PASSWORD_MAX}자까지 쓸 수 있습니다.`;
  if (password !== confirm) return `${label} 확인이 일치하지 않습니다.`;
  return "";
}

/** 빈 작성 창은 바로 닫고, 사용자가 무엇이라도 적었을 때만 확인한다. */
export function hasDraftContent(values: Record<string, unknown>): boolean {
  return Object.values(values).some(
    (value) => typeof value === "string" && Boolean(value.trim()),
  );
}

export interface PostDraft {
  board: Board;
  topic?: Topic;
  title: string;
  body: string;
  nickname: string;
  contact?: string;
  eventId?: string;
  /** 공연 제목 스냅샷. 공연 피드에서 사라져도 글이 깨지지 않게 한다. */
  eventTitle?: string;
  facilityId?: string;
  happensOn?: string;
  expiresAt: string | null;
}

export interface Post extends PostDraft {
  id: string;
  createdAt: string;
  reports: number;
  updatedAt?: string | null;
  access?: "password" | "legacy";
  canManage?: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  nickname: string;
  body: string;
  reports: number;
  createdAt: string;
  canDelete: boolean;
}

/** 공원 데이터에 실제로 있는 id. 글이 가리킬 수 있는 대상을 여기로 제한한다. */
export interface Known {
  facilityIds: Iterable<string>;
  eventIds: Iterable<string>;
}

export type Checked =
  | { ok: true; value: PostDraft }
  | { ok: false; message: string };

/** 화면과 서버가 함께 쓰는 장소 경계. 이름 없는 지도 도형은 글에 붙이지 않는다. */
export function hasPlaceName(value: { name?: { ko?: unknown } }): boolean {
  return typeof value.name?.ko === "string" && Boolean(value.name.ko.trim());
}

/** 글에 적힌 연락처 중 눌러서 열어줄 것. http·https 외에는 링크로 만들지 않는다. */
export function contactHref(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

// 하이픈·점·공백을 끼워 적은 휴대폰 번호까지 잡는다.
const PHONE = /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/;

/** 공개 게시판에 남으면 안 되는 휴대폰 번호가 섞였는지. */
export function hasPhoneNumber(value?: string): boolean {
  return PHONE.test(value ?? "");
}

/** 서울 기준 그날 다음 날 0시. 동행 글은 공연 다음 날 사라진다. */
function seoulMidnightAfter(day: string) {
  return new Date(Date.parse(day + "T00:00:00+09:00") + 86400000).toISOString();
}

/** 이 글이 언제까지 목록에 남는지. 꿀팁은 수명이 없다. */
export function expiresAt(
  value: { board: Board; topic?: Topic; happensOn?: string },
  now: Date,
): string | null {
  if (value.board === "찾아요")
    return new Date(
      now.getTime() + TOPIC_DAYS[value.topic!] * 86400000,
    ).toISOString();
  if (value.board === "동행") return seoulMidnightAfter(value.happensOn!);
  return null;
}

/** 글쓴이가 보낸 값을 그대로 믿지 않는다. 통과한 것만 저장소로 넘어간다. */
export function validatePost(
  raw: unknown,
  known: Known,
  now = new Date(),
): Checked {
  const r = (raw ?? {}) as Record<string, unknown>;
  const text = (key: string) =>
    typeof r[key] === "string" ? (r[key] as string).trim() : "";
  const fail = (message: string) => ({ ok: false as const, message });

  const board = r.board as Board;
  if (!BOARDS.includes(board)) return fail("게시판을 확인해주세요.");

  const title = text("title"),
    body = text("body"),
    nickname = text("nickname"),
    contact = text("contact") || undefined;
  for (const [label, value, max, required] of [
    ["제목", title, LIMITS.title, true],
    ["내용", body, LIMITS.body, true],
    ["닉네임", nickname, LIMITS.nickname, true],
    ["연락처", contact ?? "", LIMITS.contact, false],
  ] as const) {
    if (required && !value) return fail(label + " 칸을 채워주세요.");
    if (value.length > max)
      return fail(`${label}은 ${max}자까지 쓸 수 있습니다.`);
  }
  if ([title, body, contact].some(hasPhoneNumber))
    return fail(
      "전화번호는 공개 게시판에 남길 수 없습니다. 오픈채팅 링크를 사용해주세요.",
    );

  let topic: Topic | undefined;
  if (board === "찾아요") {
    topic = r.topic as Topic;
    if (!TOPICS.includes(topic)) return fail("무엇을 찾는지 골라주세요.");
  }

  const facilityId = text("facilityId") || undefined,
    eventId = text("eventId") || undefined,
    eventTitle = text("eventTitle") || undefined,
    happensOn = text("happensOn") || undefined;
  if (facilityId && ![...known.facilityIds].includes(facilityId))
    return fail("공원에 없는 장소입니다.");
  if (eventId && ![...known.eventIds].includes(eventId))
    return fail("확인되지 않은 공연입니다.");

  if (board === "동행") {
    if (!eventId) return fail("어느 공연인지 골라주세요.");
    if (!happensOn) return fail("공연 날짜를 확인해주세요.");
  } else if (board === "꿀팁") {
    if (!facilityId) return fail("어느 공연장 이야기인지 골라주세요.");
  } else if (topic === "인연") {
    // 지난달 공연은 피드에서 사라지므로 제목을 직접 적는 길을 열어둔다.
    if (!eventId && !eventTitle) return fail("어느 공연이었는지 적어주세요.");
  } else {
    if (!facilityId) return fail("어디에서 그랬는지 골라주세요.");
    if (!happensOn) return fail("언제였는지 적어주세요.");
  }
  const value = {
    board,
    topic,
    title,
    body,
    nickname,
    contact,
    eventId,
    eventTitle,
    facilityId,
    happensOn,
  };
  return { ok: true, value: { ...value, expiresAt: expiresAt(value, now) } };
}

export function validateComment(raw: unknown) {
  const body =
    typeof (raw as { body?: unknown } | null)?.body === "string"
      ? (raw as { body: string }).body.trim()
      : "";
  if (!body) return { ok: false as const, message: "댓글 내용을 입력해주세요." };
  if (body.length > COMMENT_MAX)
    return { ok: false as const, message: `댓글은 ${COMMENT_MAX}자까지 쓸 수 있습니다.` };
  if (hasPhoneNumber(body))
    return { ok: false as const, message: "댓글에 전화번호를 남길 수 없습니다." };
  return { ok: true as const, value: body };
}

/**
 * 한 사람이 몰아 쓰는 것을 막는다.
 * ponytail: 프로세스 메모리에만 남는다. 서버를 여러 대로 늘리면 공유 저장소로 옮겨야 한다.
 */
export function rateLimiter(
  { burstMs = BURST_MS, dailyLimit = DAILY_LIMIT } = {},
) {
  const log = new Map<string, number[]>();
  return {
    check(key: string, now = Date.now()) {
      const recent = (log.get(key) ?? []).filter((t) => now - t < 86400000);
      const last = recent.at(-1);
      if (last !== undefined && now - last < burstMs)
        return {
          ok: false as const,
          message: `${Math.ceil((burstMs - (now - last)) / 1000)}초 뒤에 다시 올려주세요.`,
        };
      if (recent.length >= dailyLimit)
        return {
          ok: false as const,
          message: "하루에 올릴 수 있는 글 수를 넘었습니다.",
        };
      log.set(key, [...recent, now]);
      return { ok: true as const };
    },
  };
}
