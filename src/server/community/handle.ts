import {
  BOARDS,
  TOPICS,
  validatePost,
  rateLimiter,
} from "../../lib/community/post.ts";
import type { Board, Known, Topic } from "../../lib/community/post.ts";
import { hashAuthor } from "./db.ts";
import type { Community } from "./db.ts";

/** 브라우저가 들고 있는 글쓴이 토큰이 실려 오는 헤더. */
export const AUTHOR_HEADER = "x-park-author";

export interface Deps {
  db: Community;
  known: Known;
  limit: ReturnType<typeof rateLimiter>;
  now?: () => Date;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ message }, status);

/**
 * 커뮤니티 글의 유일한 입구. 라우트 파일은 요청을 이 함수에 넘기기만 한다.
 * 글쓴이가 보낸 값은 전부 validatePost를 거쳐야 저장소에 닿는다.
 */
export async function community(
  request: Request,
  { db, known, limit, now = () => new Date() }: Deps,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const author = request.headers.get(AUTHOR_HEADER);
  const id = query.get("id");

  if (request.method === "GET") {
    const board = query.get("board") as Board;
    if (!BOARDS.includes(board)) return fail("게시판을 확인해주세요.", 400);
    const topic = (query.get("topic") as Topic) || undefined;
    if (topic && !TOPICS.includes(topic))
      return fail("무엇을 찾는 글인지 확인해주세요.", 400);
    return json({ items: db.list({ board, topic, now: now() }) });
  }

  if (request.method === "POST") {
    if (!author) return fail("글쓴이를 확인할 수 없습니다.", 400);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return fail("보낸 내용을 읽지 못했습니다.", 400);
    }
    // 검증을 먼저 본다. 오타로 막힌 글이 도배 할당량을 깎으면
    // 고쳐 쓰려는 사람이 30초를 기다리게 된다. 할당량은 실제로 저장되는 글만 쓴다.
    const checked = validatePost(body, known, now());
    if (!checked.ok) return fail(checked.message, 400);
    const allowed = limit.check(hashAuthor(author), now().getTime());
    if (!allowed.ok) return fail(allowed.message, 429);
    return json(
      { post: db.create(checked.value, hashAuthor(author), now()) },
      201,
    );
  }

  if (request.method === "PUT") {
    if (!id || !author) return fail("수정할 글을 확인할 수 없습니다.", 400);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return fail("보낸 내용을 읽지 못했습니다.", 400);
    }
    const checked = validatePost(body, known, now());
    if (!checked.ok) return fail(checked.message, 400);
    const post = db.update(id, checked.value, hashAuthor(author));
    return post
      ? json({ post })
      : fail("내가 쓴 글만 수정할 수 있습니다.", 403);
  }

  if (request.method === "DELETE") {
    if (!id || !author) return fail("지울 글을 확인할 수 없습니다.", 400);
    return db.remove(id, hashAuthor(author))
      ? new Response(null, { status: 204 })
      : fail("내가 쓴 글만 지울 수 있습니다.", 403);
  }

  if (request.method === "PATCH") {
    if (!id) return fail("신고할 글을 확인할 수 없습니다.", 400);
    return json({ reports: db.report(id) });
  }

  return fail("다룰 수 없는 요청입니다.", 405);
}
