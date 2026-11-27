"use client";
import { useEffect, useSyncExternalStore } from "react";

export interface AuthUser { userId: string; nickname: string }
let user: AuthUser | null = null;
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

async function request(method: string, body?: unknown) {
  const response = await fetch("/api/auth", {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.message || "로그인 요청을 처리하지 못했습니다.");
  return data;
}

export async function refreshAuth() {
  if (loaded) return;
  loaded = true;
  try { user = (await request("GET")).user; } catch { user = null; }
  emit();
}
export async function authenticate(action: "login" | "register", nickname: string, password: string) {
  user = (await request("POST", { action, nickname, password })).user;
  loaded = true;
  emit();
}
export async function logout() {
  await request("DELETE");
  user = null;
  loaded = true;
  emit();
}
export function useAuthSession() {
  const snapshot = useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => user,
    () => null,
  );
  useEffect(() => { if (!loaded) void refreshAuth(); }, []);
  return snapshot;
}
