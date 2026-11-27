import { hashPassword, passwordAttempts, validatePassword, verifyPassword } from "../../lib/community/password.ts";
import type { CommunityAuth } from "./auth.ts";

export const SESSION_COOKIE = "park-session";
const COOKIE_AGE = 7 * 86400;
const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const fail = (message: string, status: number) => json({ message }, status);
export const sessionToken = (request: Request) =>
  request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1) ?? null;
const sessionCookie = (token: string, maxAge = COOKIE_AGE) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

export async function localAuth(
  request: Request,
  { store, loginLimit, now = () => new Date() }: {
    store: CommunityAuth;
    loginLimit?: ReturnType<typeof passwordAttempts>;
    now?: () => Date;
  },
) {
  if (request.method === "GET") {
    const user = store.actor(sessionToken(request), now());
    return user ? json({ user }) : fail("로그인이 필요합니다.", 401);
  }
  if (request.method === "DELETE") {
    store.logout(sessionToken(request));
    return new Response(null, { status: 204, headers: { "Set-Cookie": sessionCookie("", 0) } });
  }
  if (request.method !== "POST") return fail("다룰 수 없는 요청입니다.", 405);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return fail("보낸 내용을 읽지 못했습니다.", 400); }
  const nickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
  if (!nickname || nickname.length > 12) return fail("닉네임은 1~12자로 입력해주세요.", 400);
  const password = validatePassword(body.password, "비밀번호");
  if (!password.ok) return fail(password.message, 400);

  let user;
  let status;
  if (body.action === "register") {
    user = store.createUser(nickname, await hashPassword(password.value), now());
    if (!user) return fail("이미 사용 중인 닉네임입니다.", 409);
    status = 201;
  } else if (body.action === "login") {
    const remote = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const attemptKey = `${remote}:${nickname.toLocaleLowerCase("ko-KR")}`;
    if (loginLimit?.blocked(attemptKey, now().getTime()))
      return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    const found = store.credentials(nickname);
    if (!found || !(await verifyPassword(password.value, found.passwordHash))) {
      loginLimit?.fail(attemptKey, now().getTime());
      return fail("닉네임 또는 비밀번호가 맞지 않습니다.", 401);
    }
    loginLimit?.clear(attemptKey);
    user = { userId: found.userId, nickname: found.nickname };
    status = 200;
  } else return fail("로그인 요청을 확인해주세요.", 400);

  const token = store.createSession(user.userId, now());
  return json({ user }, status, { "Set-Cookie": sessionCookie(token) });
}
