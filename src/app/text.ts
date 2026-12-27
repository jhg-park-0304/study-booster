/** Small pieces of wording shared by the screens outside a lesson. */
import { tr } from "../lang.ts";
import type { Depth } from "../map/schema.ts";

const WEEKDAYS = tr(["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"], ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];

/** "2026-12-24" as "12월 24일", with the year when it is not this one. */
export function dayText(iso: string): string {
  const [y, m, d] = parts(iso);
  return tr(`${y === new Date().getFullYear() ? "" : `${y}년 `}${m}월 ${d}일`, `${MONTHS[m - 1]} ${d}${y === new Date().getFullYear() ? "" : `, ${y}`}`);
}
export function weekdayText(iso: string): string {
  const [y, m, d] = parts(iso);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()]!;
}
/** How far a day is from another, in words: "내일", "3일 뒤". */
export function awayText(from: string, to: string): string {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return days <= 0 ? tr("오늘", "today") : days === 1 ? tr("내일", "tomorrow") : tr(`${days}일 뒤`, `in ${days} days`);
}

export const DEPTH: Record<Depth, string> = { deep: tr("깊게", "Deep"), skim: tr("가볍게", "Light"), skip: tr("건너뜀", "Skip"), read: tr("책으로", "From the book") };
export const DEPTH_HINT: Record<Depth, string> = {
  deep: tr("원리와 trade-off까지. 0~8단계 전부", "Principles and trade-offs. All of stages 0 to 8"),
  skim: tr("무엇인지와 언제 쓰는지. 짧은 수업", "What it is and when to use it. A short lesson"),
  skip: tr("지금은 공부하지 않음", "Not studying this for now"),
  read: tr("수업 대신 책으로 읽을 부분", "A part to read in the book instead of a lesson"),
};
export const STAGE_NAMES = [tr("예측 질문", "Prediction"), "Big Picture", "Core Concepts", "Technical Depth", tr("내 시스템에 대입", "In My System"), "Trade-offs", tr("오해 점검", "Misconceptions"), "Active Recall", tr("응용문제", "Application")];
