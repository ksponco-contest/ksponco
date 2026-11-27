import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "./post.ts";

export { PASSWORD_MAX, PASSWORD_MIN };
const KEY_LENGTH = 32;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const ATTEMPT_MAX = 5;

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

/** 같은 글의 비밀번호를 계속 대입하지 못하게 실패만 짧게 기억한다. */
export function passwordAttempts() {
  const failures = new Map<string, number[]>();
  const recent = (key: string, now: number) =>
    (failures.get(key) ?? []).filter((at) => now - at < ATTEMPT_WINDOW_MS);
  return {
    blocked(key: string, now = Date.now()) {
      const kept = recent(key, now);
      failures.set(key, kept);
      return kept.length >= ATTEMPT_MAX;
    },
    fail(key: string, now = Date.now()) {
      failures.set(key, [...recent(key, now), now]);
    },
    clear(key: string) {
      failures.delete(key);
    },
  };
}
