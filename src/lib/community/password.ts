import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "./post.ts";

export { PASSWORD_MAX, PASSWORD_MIN };
const KEY_LENGTH = 32;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
/** 한 신원이 같은 대상에 틀릴 수 있는 횟수. 신원은 요청자가 바꿔 보낼 수 있다. */
export const ATTEMPT_MAX = 5;
/**
 * 대상(글·댓글) 하나에 쌓일 수 있는 전체 실패 횟수.
 * 신원을 바꿔가며 두드려도 여기에 걸린다. 주인이 몇 번 헷갈릴 여지는 남긴다.
 */
export const TARGET_ATTEMPT_MAX = 15;

export function validatePassword(value: unknown, label = "게시글 비밀번호") {
  if (typeof value !== "string" || value.length < PASSWORD_MIN)
    return { ok: false as const, message: `${label}는 ${PASSWORD_MIN}자 이상 입력해주세요.` };
  if (value.length > PASSWORD_MAX)
    return { ok: false as const, message: `${label}는 ${PASSWORD_MAX}자까지 쓸 수 있습니다.` };
  return { ok: true as const, value };
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(
  password: unknown,
  encoded: string,
): Promise<boolean> {
  if (typeof password !== "string") return false;
  const [scheme, saltText, keyText, extra] = encoded.split("$");
  if (scheme !== "scrypt" || !saltText || !keyText || extra) return false;
  try {
    const expected = Buffer.from(keyText, "base64url");
    if (expected.length !== KEY_LENGTH) return false;
    const actual = await derive(password, Buffer.from(saltText, "base64url"));
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * 같은 대상의 비밀번호를 계속 대입하지 못하게 실패만 짧게 기억한다.
 * 키는 요청자가 고를 수 있으므로 기록이 무한히 쌓이지 않도록 상한을 둔다.
 */
export function passwordAttempts({
  windowMs = ATTEMPT_WINDOW_MS,
  maxKeys = 5000,
} = {}) {
  const failures = new Map<string, number[]>();
  const recent = (key: string, now: number) =>
    (failures.get(key) ?? []).filter((at) => now - at < windowMs);
  let sweptAt = 0;
  /** 창이 지난 키를 버리고, 그래도 넘치면 오래 전에 들어온 것부터 버린다. */
  const sweep = (now: number) => {
    if (now - sweptAt < 60000 && failures.size <= maxKeys) return;
    sweptAt = now;
    for (const [key, times] of failures)
      if (!times.some((at) => now - at < windowMs)) failures.delete(key);
    // Map은 넣은 차례를 지키므로 맨 앞이 가장 오래된 키다.
    while (failures.size > maxKeys)
      failures.delete(failures.keys().next().value!);
  };
  return {
    blocked(key: string, now = Date.now(), max = ATTEMPT_MAX) {
      const kept = recent(key, now);
      // 실패가 없는 키는 들고 있을 이유가 없다.
      if (kept.length) failures.set(key, kept);
      else failures.delete(key);
      return kept.length >= max;
    },
    fail(key: string, now = Date.now()) {
      failures.set(key, [...recent(key, now), now]);
      sweep(now);
    },
    clear(key: string) {
      failures.delete(key);
    },
    size() {
      return failures.size;
    },
  };
}
