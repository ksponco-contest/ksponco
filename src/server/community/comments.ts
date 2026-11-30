import { LIMITS, rateLimiter, validateComment } from "../../lib/community/post.ts";
import {
  TARGET_ATTEMPT_MAX,
  hashPassword,
  validatePassword,
  verifyPassword,
} from "../../lib/community/password.ts";
import type { passwordAttempts } from "../../lib/community/password.ts";
import { requesterKey } from "./requester.ts";
import type { Community } from "./db.ts";

interface Deps {
  db: Community;
  limit: ReturnType<typeof rateLimiter>;
  /** 신원을 바꿔가며 들어오는 댓글까지 막는 서버 전체 상한. */
  globalLimit?: ReturnType<typeof rateLimiter>;
  passwordLimit?: ReturnType<typeof passwordAttempts>;
  now?: () => Date;
}
interface Target { postId: string; commentId?: string }

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ message }, status);

export async function comments(
  request: Request,
  { db, limit, globalLimit, passwordLimit, now = () => new Date() }: Deps,
  { postId, commentId }: Target,
): Promise<Response> {
  const who = requesterKey(request, request.headers.get("x-park-author"));
  if (request.method === "GET") {
    const items = await db.listComments(postId, now());
    return items ? json({ items }) : fail("글을 찾을 수 없습니다.", 404);
  }
  if (request.method === "POST") {
    if (await db.listComments(postId, now()) === null)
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
    // 제한을 먼저 본다. scrypt는 일부러 느리므로 어차피 막힐 요청에 돌리지 않는다.
    const allowed = limit.check(who, now().getTime());
    if (!allowed.ok) return fail(allowed.message, 429);
    const room = globalLimit?.check("comment", now().getTime());
    if (room && !room.ok)
      return fail("지금은 댓글이 몰리고 있습니다. 잠시 뒤에 다시 남겨주세요.", 429);
    const comment = await db.createComment(
      postId, checked.value, nickname, await hashPassword(password.value), now(),
    );
    return comment ? json({ comment }, 201) : fail("글을 찾을 수 없습니다.", 404);
  }
  if (!commentId) return fail("댓글을 확인할 수 없습니다.", 400);
  if (request.method === "DELETE" || request.method === "PATCH") {
    let body: unknown;
    try { body = await request.json(); } catch { return fail("보낸 내용을 읽지 못했습니다.", 400); }
    const changed = request.method === "PATCH" ? validateComment(body) : null;
    if (changed && !changed.ok) return fail(changed.message, 400);
    const stored = await db.commentPassword(postId, commentId);
    if (stored === undefined) return fail("댓글을 찾을 수 없습니다.", 404);
    // 신원별 상한과 댓글별 상한을 함께 본다.
    // 신원은 요청자가 바꿔 보낼 수 있으므로, 대입을 실제로 멈추는 건 댓글별 상한이다.
    const target = `comment:${commentId}`;
    const mine = `comment:${commentId}:${who}`;
    const at = now().getTime();
    if (
      passwordLimit?.blocked(target, at, TARGET_ATTEMPT_MAX) ||
      passwordLimit?.blocked(mine, at)
    )
      return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    const matched = stored ? await verifyPassword((body as { password?: unknown }).password, stored) : false;
    if (!matched) {
      passwordLimit?.fail(target, at);
      passwordLimit?.fail(mine, at);
      return fail("댓글 비밀번호가 맞지 않습니다.", 403);
    }
    passwordLimit?.clear(target);
    passwordLimit?.clear(mine);
    if (changed) {
      const comment = await db.updateComment(postId, commentId, changed.value);
      return comment ? json({ comment }) : fail("댓글을 찾을 수 없습니다.", 404);
    }
    await db.removeComment(postId, commentId);
    return new Response(null, { status: 204 });
  }
  return fail("다룰 수 없는 요청입니다.", 405);
}
