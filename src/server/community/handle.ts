import { BOARDS, TOPICS, validatePost, rateLimiter } from "../../lib/community/post.ts";
import type { Board, Known, Topic } from "../../lib/community/post.ts";
import {
  TARGET_ATTEMPT_MAX,
  hashPassword,
  validatePassword,
  verifyPassword,
} from "../../lib/community/password.ts";
import type { passwordAttempts } from "../../lib/community/password.ts";
import { hashAuthor } from "./db.ts";
import { requesterKey } from "./requester.ts";
import type { Community, StoredOwner, Viewer } from "./db.ts";

export const AUTHOR_HEADER = "x-park-author";
export interface Deps {
  db: Community;
  /**
   * 글이 가리킬 수 있는 공연·시설. 글을 쓰거나 고칠 때만 필요하므로, 함수로 주면
   * 그때만 불러온다. 조회 요청이 공연 피드 응답을 기다리지 않게 하기 위해서다.
   */
  known: Known | (() => Promise<Known>);
  limit: ReturnType<typeof rateLimiter>;
  /** 신원을 바꿔가며 들어오는 글까지 막는 서버 전체 상한. */
  globalLimit?: ReturnType<typeof rateLimiter>;
  passwordLimit?: ReturnType<typeof passwordAttempts>;
  now?: () => Date;
}

const resolveKnown = async (known: Deps["known"]) =>
  typeof known === "function" ? await known() : known;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ message }, status);
async function bodyOf(request: Request, optional = false) {
  if (optional && !request.headers.get("content-length") && !request.headers.get("content-type"))
    return {};
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}
function viewer(author: string | null): Viewer {
  return { authorKey: author ? hashAuthor(author) : undefined };
}
async function owns(
  owner: StoredOwner,
  author: string | null,
  password: unknown,
  attempts?: ReturnType<typeof passwordAttempts>,
  keys?: { target: string; who: string },
  now = Date.now(),
) {
  if (owner.passwordHash) {
    // 신원별 상한과 글별 상한을 함께 본다.
    // 신원은 요청자가 바꿔 보낼 수 있으므로, 실제로 대입을 멈추는 건 글별 상한이다.
    if (
      attempts &&
      keys &&
      (attempts.blocked(keys.target, now, TARGET_ATTEMPT_MAX) ||
        attempts.blocked(keys.who, now))
    )
      return "blocked" as const;
    const matched = await verifyPassword(password, owner.passwordHash);
    if (attempts && keys) {
      if (matched) {
        attempts.clear(keys.target);
        attempts.clear(keys.who);
      } else {
        attempts.fail(keys.target, now);
        attempts.fail(keys.who, now);
      }
    }
    return matched;
  }
  return Boolean(author) && owner.authorKey === hashAuthor(author!);
}

function attemptKeys(request: Request, id: string, author?: string | null) {
  return {
    target: `post:${id}`,
    who: `post:${id}:${requesterKey(request, author)}`,
  };
}

export async function community(
  request: Request,
  { db, known, limit, globalLimit, passwordLimit, now = () => new Date() }: Deps,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const author = request.headers.get(AUTHOR_HEADER);
  const id = query.get("id");

  if (request.method === "GET") {
    if (id) {
      const post = await db.get(id, viewer(author), now());
      return post ? json({ post }) : fail("글을 찾을 수 없습니다.", 404);
    }
    const board = query.get("board") as Board;
    if (!BOARDS.includes(board)) return fail("게시판을 확인해주세요.", 400);
    const topic = (query.get("topic") as Topic) || undefined;
    if (topic && !TOPICS.includes(topic)) return fail("무엇을 찾는 글인지 확인해주세요.", 400);
    return json({ items: await db.list({ board, topic, now: now() }, viewer(author)) });
  }

  if (request.method === "POST") {
    const body = await bodyOf(request);
    if (!body) return fail("보낸 내용을 읽지 못했습니다.", 400);
    const checked = validatePost(body, await resolveKnown(known), now());
    if (!checked.ok) return fail(checked.message, 400);
    const password = validatePassword(body.password);
    if (!password.ok) return fail(password.message, 400);
    if (body.password !== body.passwordConfirm)
      return fail("게시글 비밀번호 확인이 일치하지 않습니다.", 400);
    // 제한을 먼저 본다. scrypt는 일부러 느리므로 어차피 막힐 요청에 돌리지 않는다.
    const allowed = limit.check(requesterKey(request, author), now().getTime());
    if (!allowed.ok) return fail(allowed.message, 429);
    const room = globalLimit?.check("post", now().getTime());
    if (room && !room.ok)
      return fail("지금은 글이 몰리고 있습니다. 잠시 뒤에 다시 올려주세요.", 429);
    const owner = { kind: "password" as const, passwordHash: await hashPassword(password.value) };
    return json({ post: await db.create(checked.value, owner, now()) }, 201);
  }

  if (request.method === "PUT") {
    if (!id) return fail("수정할 글을 확인할 수 없습니다.", 400);
    const body = await bodyOf(request);
    if (!body) return fail("보낸 내용을 읽지 못했습니다.", 400);
    const checked = validatePost(body, await resolveKnown(known), now());
    if (!checked.ok) return fail(checked.message, 400);
    const owner = await db.owner(id);
    if (!owner) return fail("글을 찾을 수 없습니다.", 404);
    const authorized = await owns(
      owner, author, body.password, passwordLimit,
      attemptKeys(request, id, author), now().getTime(),
    );
    if (authorized === "blocked") return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    if (!authorized)
      return fail("글을 수정할 권한을 확인하지 못했습니다.", 403);
    const post = await db.update(id, checked.value);
    return post ? json({ post }) : fail("글을 찾을 수 없습니다.", 404);
  }

  if (request.method === "DELETE") {
    if (!id) return fail("지울 글을 확인할 수 없습니다.", 400);
    const owner = await db.owner(id);
    if (!owner) return fail("글을 찾을 수 없습니다.", 404);
    const body = await bodyOf(request, true);
    if (body === null) return fail("보낸 내용을 읽지 못했습니다.", 400);
    const authorized = await owns(
      owner, author, body.password, passwordLimit,
      attemptKeys(request, id, author), now().getTime(),
    );
    if (authorized === "blocked") return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    if (!authorized)
      return fail("글을 지울 권한을 확인하지 못했습니다.", 403);
    return await db.remove(id)
      ? new Response(null, { status: 204 })
      : fail("글을 찾을 수 없습니다.", 404);
  }

  return fail("다룰 수 없는 요청입니다.", 405);
}
