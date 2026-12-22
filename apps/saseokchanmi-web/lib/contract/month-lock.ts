import { isMonth, toKstLocal } from "./clock-sheet";

/**
 * 월 마감(순수 함수). 급여를 확정해 넘긴 달의 출퇴근 기록과 근무표가 나중에 바뀌지 않도록 잠근다.
 * 이미 끝난 달만 잠글 수 있고, 잠금과 해제는 모두 이력(사유 포함)으로 남는다.
 */

export const MAX_LOCK_HISTORY = 30;
export const MAX_LOCK_REASON = 100;

export interface MonthLockEntry {
  action: "lock" | "unlock";
  at: string;
  reason: string;
}

export interface MonthLock {
  month: string;
  locked: boolean;
  history: MonthLockEntry[];
  updatedAt: string;
}

export const emptyMonthLock = (month: string): MonthLock => ({ month, locked: false, history: [], updatedAt: "" });

/** 저장된 값을 안전한 형태로 맞춘다(없거나 깨진 값은 잠기지 않은 빈 기록). */
export function normalizeMonthLock(v: unknown, month: string): MonthLock {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  const history = (Array.isArray(o.history) ? o.history : [])
    .filter((h): h is Record<string, unknown> => typeof h === "object" && h !== null)
    .map((h) => ({ action: h.action === "unlock" ? ("unlock" as const) : ("lock" as const), at: typeof h.at === "string" ? h.at : "", reason: typeof h.reason === "string" ? h.reason.slice(0, MAX_LOCK_REASON) : "" }))
    .slice(-MAX_LOCK_HISTORY);
  return { month, locked: o.locked === true, history, updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "" };
}

const prevMonth = (m: string): string => {
  const y = Number(m.slice(0, 4));
  const mo = Number(m.slice(5));
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
};

/**
 * 이 기록(출근/퇴근, 한국 시각)이 건드리는 달들. 근무는 출근한 날의 달에 들어가므로 보통 그 기록의 달이다.
 * 다만 매달 1일에 찍힌 퇴근은 전달 말일에 출근한 근무의 퇴근일 수 있어 전달도 함께 건드린다.
 */
export function monthsTouched(iso: string, kind: "in" | "out"): string[] {
  const local = toKstLocal(iso); // "YYYY-MM-DDTHH:mm"
  const m = local.slice(0, 7);
  return kind === "out" && local.slice(8, 10) === "01" ? [prevMonth(m), m] : [m];
}

/** 날짜(YYYY-MM-DD)가 속한 달. */
export const monthOfDate = (ymd: string): string => ymd.slice(0, 7);

/** 마감할 수 있는 달인가: 형식이 맞고, 이미 끝난 달(이번 달 이전)이어야 한다. `today`는 한국 날짜 "YYYY-MM-DD". */
export function lockableMonth(month: unknown, today: string): month is string {
  return isMonth(month) && month < today.slice(0, 7);
}

export const lockedMessage = (month: string): string => `${Number(month.slice(5))}월은 마감되어 있어 바꿀 수 없습니다. 먼저 마감을 해제해 주세요.`;
