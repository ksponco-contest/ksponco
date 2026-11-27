import { rateLimiter, validateComment } from "../../lib/community/post.ts";
import type { Community } from "./db.ts";
import type { Actor } from "./handle.ts";

interface Deps {
  db: Community;
  actor?: Actor | null;
  limit: ReturnType<typeof rateLimiter>;
  now?: () => Date;
}
interface Target { postId: string; commentId?: string }

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ message }, status);

export async function comments(
  request: Request,
  { db, actor, limit, now = () => new Date() }: Deps,
  { postId, commentId }: Target,
): Promise<Response> {
  if (request.method === "GET") {
    const items = db.listComments(postId, actor?.userId, now());
    return items ? json({ items }) : fail("글을 찾을 수 없습니다.", 404);
  }
  if (request.method === "POST") {
    if (!actor) return fail("댓글을 쓰려면 로그인해주세요.", 401);
    let body: unknown;
    try { body = await request.json(); } catch { return fail("보낸 내용을 읽지 못했습니다.", 400); }
    const checked = validateComment(body);
    if (!checked.ok) return fail(checked.message, 400);
    const allowed = limit.check(actor.userId, now().getTime());
    if (!allowed.ok) return fail(allowed.message, 429);
    const comment = db.createComment(postId, checked.value, actor, now());
    return comment ? json({ comment }, 201) : fail("글을 찾을 수 없습니다.", 404);
  }
  if (!commentId) return fail("댓글을 확인할 수 없습니다.", 400);
  if (request.method === "DELETE") {
    if (!actor) return fail("댓글을 지우려면 로그인해주세요.", 401);
    const result = db.removeComment(postId, commentId, actor.userId);
    if (result === "not_found") return fail("댓글을 찾을 수 없습니다.", 404);
    if (result === "forbidden") return fail("내 댓글만 지울 수 있습니다.", 403);
    return new Response(null, { status: 204 });
  }
  if (request.method === "PATCH") {
    const reports = db.reportComment(postId, commentId);
    return reports ? json({ reports }) : fail("댓글을 찾을 수 없습니다.", 404);
  }
  return fail("다룰 수 없는 요청입니다.", 405);
}
