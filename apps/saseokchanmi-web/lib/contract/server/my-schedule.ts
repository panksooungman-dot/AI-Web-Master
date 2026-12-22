import { kst, scheduleTextOn } from "../clock-sheet";
import { addDays, mondayOf, overridesOf, weekDates } from "../weekly";
import { sheetConfigOf } from "./clock";
import type { PayslipViewResult } from "./payslip-view";
import { verifyEmployeePin } from "./payslip-view";
import type { ContractStore } from "./store";

/**
 * 직원 본인의 근무표 조회(읽기 전용). 급여명세서·출퇴근 기록과 같이 직원 링크 + 출퇴근 PIN 4자리로 본인 확인을 하고(같은 잠금)
 * 이번 주부터 3주치의 본인 근무만 준다. 계약서의 요일별 근무표를 바탕으로 사장님이 주간 근무표에서 정한 날(휴무·휴가 승인 포함)을 덮어쓴 결과이며,
 * 시급·계약 내용 같은 다른 정보는 내려 주지 않는다.
 */

export const SCHEDULE_WEEKS = 3;

export type ScheduleDayKind = "work" | "off" | "none";
export interface ScheduleDay {
  date: string;
  /** 0=월 … 6=일 */
  dow: number;
  kind: ScheduleDayKind;
  /** 근무 시간 "09:00~18:00". 근무가 아니면 빈 문자열 */
  time: string;
  /** 휴게 시간 "14:00~15:00". 없으면 빈 문자열 */
  rest: string;
}
export interface ScheduleWeek {
  monday: string;
  days: ScheduleDay[];
}

const TIME = /(\d{2}:\d{2}~\d{2}:\d{2})(?:\s*\(휴게\s*(\d{2}:\d{2}~\d{2}:\d{2})\))?/;

/** 근무 문구("09:00~18:00 (휴게 14:00~15:00)", "휴무", "주휴일", "-")를 화면용 값으로 나눈다. */
export function parseScheduleText(text: string): Pick<ScheduleDay, "kind" | "time" | "rest"> {
  const m = TIME.exec(text);
  if (m) return { kind: "work", time: m[1], rest: m[2] ?? "" };
  if (text === "휴무" || text === "주휴일") return { kind: "off", time: "", rest: "" };
  return { kind: "none", time: "", rest: "" };
}

export async function employeeSchedule(store: ContractStore, input: unknown, now: Date = new Date()): Promise<PayslipViewResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const v = await verifyEmployeePin(store, b, now);
  if (!v.ok) return v.res;
  const { sub } = v;

  const today = kst(now.toISOString()).date;
  const first = mondayOf(today);
  const mondays = Array.from({ length: SCHEDULE_WEEKS }, (_, i) => addDays(first, i * 7));
  const records = await Promise.all(mondays.map((m) => store.getWeek(m)));
  const cfg = sheetConfigOf(sub.configSnapshot, overridesOf(records, sub.id));
  const weeks: ScheduleWeek[] = mondays.map((monday) => ({
    monday,
    days: weekDates(monday).map((date, dow) => ({ date, dow, ...parseScheduleText(scheduleTextOn(cfg, date)) })),
  }));
  return { status: 200, body: { ok: true, name: sub.name, today, weeks } };
}
