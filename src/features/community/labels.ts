import type { Board, Topic } from "@/lib/community/post";

export const BOARD_LABEL: Record<Board, string> = {
  동행: "같이 가요",
  꿀팁: "대기 꿀팁",
  찾아요: "찾아요",
};

export const TOPIC_LABEL: Record<Topic, string> = {
  일행: "일행 놓침",
  분실: "분실물",
  인연: "인연 찾기",
};

const relative = new Intl.RelativeTimeFormat("ko", { numeric: "auto" });

/** "3분 전"처럼 읽히는 시각. 글이 얼마나 신선한지가 중요한 게시판이다. */
export function ago(iso: string, now = Date.now()) {
  const minutes = Math.round((now - Date.parse(iso)) / 60000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 1440) return relative.format(-Math.round(minutes / 60), "hour");
  return relative.format(-Math.round(minutes / 1440), "day");
}

/** "2026-11-27T19:30" 같은 입력값을 사람이 읽는 꼴로. */
export function when(value?: string) {
  if (!value) return "";
  const [day, time] = value.split("T");
  const [, month, date] = day.split("-");
  return `${Number(month)}월 ${Number(date)}일` + (time ? ` ${time}` : "");
}
