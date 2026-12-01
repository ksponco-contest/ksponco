"use client";
import { useEffect, useState } from "react";
import { brandIcon, brandKind, type BrandKind } from "@/lib/brand";

/** 탭을 오래 열어 두어도 자정을 넘기면 아이콘이 바뀌도록 가끔 다시 본다. */
const RECHECK_MS = 10 * 60 * 1000;

export function useBrandKind(): BrandKind {
  const [kind, setKind] = useState<BrandKind>(() => brandKind());
  useEffect(() => {
    const timer = setInterval(() => setKind(brandKind()), RECHECK_MS);
    return () => clearInterval(timer);
  }, []);
  return kind;
}

/**
 * 서버가 내보내는 기본 파비콘은 평일 아이콘이다. 브라우저에서 서울 기준 요일을 보고
 * 주말이면 파비콘과 홈 화면 아이콘을 주말 아이콘으로 바꾼다.
 */
export function BrandFavicon() {
  const [kind, setKind] = useState<BrandKind | null>(null);
  useEffect(() => {
    const check = () => setKind(brandKind());
    check();
    const timer = setInterval(check, RECHECK_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!kind) return;
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="icon"]')
      .forEach((link) => (link.href = brandIcon(kind, 48)));
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-icon"]')
      .forEach((link) => (link.href = brandIcon(kind, 180)));
  }, [kind]);
  return null;
}
