/** Small pieces of wording shared by the screens outside a lesson. */
import type { Depth } from "../map/schema.ts";

const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];

/** "2026-12-24" as "12월 24일", with the year when it is not this one. */
export function dayText(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${y === new Date().getFullYear() ? "" : `${y}년 `}${m}월 ${d}일`;
}
export function weekdayText(iso: string): string {
  const [y, m, d] = parts(iso);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()]!;
}
/** How far a day is from another, in words: "내일", "3일 뒤". */
export function awayText(from: string, to: string): string {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return days <= 0 ? "오늘" : days === 1 ? "내일" : `${days}일 뒤`;
}

export const DEPTH: Record<Depth, string> = { deep: "깊게", skim: "가볍게", skip: "건너뜀", read: "책으로" };
export const DEPTH_HINT: Record<Depth, string> = {
  deep: "원리와 trade-off까지. 0~8단계 전부",
  skim: "무엇인지와 언제 쓰는지. 짧은 수업",
  skip: "지금은 공부하지 않음",
  read: "수업 대신 책으로 읽을 부분",
};
export const STAGE_NAMES = ["예측 질문", "Big Picture", "Core Concepts", "Technical Depth", "내 시스템에 대입", "Trade-offs", "오해 점검", "Active Recall", "응용문제"];
