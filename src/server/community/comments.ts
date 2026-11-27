import { LIMITS, rateLimiter, validateComment } from "../../lib/community/post.ts";
import { hashPassword, validatePassword, verifyPassword } from "../../lib/community/password.ts";
import type { passwordAttempts } from "../../lib/community/password.ts";
import type { Community } from "./db.ts";

interface Deps {
  db: Community;
  limit: ReturnType<typeof rateLimiter>;
  passwordLimit?: ReturnType<typeof passwordAttempts>;
  now?: () => Date;
}
interface Target { postId: string; commentId?: string }

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ message }, status);

export async function comments(
  request: Request,
  { db, limit, passwordLimit, now = () => new Date() }: Deps,
  { postId, commentId }: Target,
): Promise<Response> {
  if (request.method === "GET") {
    const items = db.listComments(postId, now());
    return items ? json({ items }) : fail("글을 찾을 수 없습니다.", 404);
  }
  if (request.method === "POST") {
    if (db.listComments(postId, now()) === null)
      return fail("글을 찾을 수 없습니다.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return fail("보낸 내용을 읽지 못했습니다.", 400); }
    const checked = validateComment(body);
    if (!checked.ok) return fail(checked.message, 400);
    const input = body as Record<string, unknown>;
    const nickname = typeof input.nickname === "string" ? input.nickname.trim() : "";
    if (!nickname) return fail("닉네임 칸을 채워주세요.", 400);
    if (nickname.length > LIMITS.nickname)
      return fail(`닉네임은 ${LIMITS.nickname}자까지 쓸 수 있습니다.`, 400);
    const password = validatePassword(input.password, "댓글 비밀번호");
    if (!password.ok) return fail(password.message, 400);
    if (input.password !== input.passwordConfirm)
      return fail("댓글 비밀번호 확인이 일치하지 않습니다.", 400);
    const remote = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      ?? request.headers.get("x-park-author") ?? "anonymous";
    const allowed = limit.check(remote, now().getTime());
    if (!allowed.ok) return fail(allowed.message, 429);
    const comment = db.createComment(
      postId, checked.value, nickname, await hashPassword(password.value), now(),
    );
    return comment ? json({ comment }, 201) : fail("글을 찾을 수 없습니다.", 404);
  }
  if (!commentId) return fail("댓글을 확인할 수 없습니다.", 400);
  if (request.method === "DELETE") {
    let body: unknown;
    try { body = await request.json(); } catch { return fail("보낸 내용을 읽지 못했습니다.", 400); }
    const stored = db.commentPassword(postId, commentId);
    if (stored === undefined) return fail("댓글을 찾을 수 없습니다.", 404);
    const remote = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      ?? request.headers.get("x-park-author") ?? "anonymous";
    const attemptKey = `${commentId}:${remote}`;
    if (passwordLimit?.blocked(attemptKey, now().getTime()))
      return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    const matched = stored ? await verifyPassword((body as { password?: unknown }).password, stored) : false;
    if (!matched) {
      passwordLimit?.fail(attemptKey, now().getTime());
      return fail("댓글 비밀번호가 맞지 않습니다.", 403);
    }
    passwordLimit?.clear(attemptKey);
    db.removeComment(postId, commentId);
    return new Response(null, { status: 204 });
  }
  if (request.method === "PATCH") {
    const reports = db.reportComment(postId, commentId);
    return reports ? json({ reports }) : fail("댓글을 찾을 수 없습니다.", 404);
  }
  return fail("다룰 수 없는 요청입니다.", 405);
}
