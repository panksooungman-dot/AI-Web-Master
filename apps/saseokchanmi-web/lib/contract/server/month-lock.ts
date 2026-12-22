import { buildSummary } from "../clock-summary";
import { kst } from "../clock-sheet";
import { emptyMonthLock, lockableMonth, MAX_LOCK_HISTORY, MAX_LOCK_REASON, type MonthLock } from "../month-lock";
import { summaryData, type ClockResult } from "./clock";
import type { ContractStore } from "./store";

/** 월 마감 조회: 그 달의 잠금 상태와 이력, 지금 마감할 수 있는 달인지. */
export async function monthLockView(store: ContractStore, monthInput: unknown, now: Date = new Date()): Promise<ClockResult> {
  if (typeof monthInput !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthInput)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  const lock = await store.getMonthLock(monthInput);
  return { status: 200, body: { ok: true, month: monthInput, locked: lock.locked, history: lock.history, lockable: lockableMonth(monthInput, kst(now.toISOString()).date) } };
}

/**
 * 월 마감을 잠그거나 푼다. 이미 끝난 달만 잠글 수 있고, 퇴근이 빠진 근무나 출근이 빠진 퇴근이 남아 있으면 잠글 수 없다
 * (잠근 뒤에는 고칠 수 없으므로). 해제할 때는 사유가 필요하며 잠금·해제 모두 이력으로 남는다.
 */
export async function setMonthLock(store: ContractStore, input: unknown, now: Date = new Date()): Promise<ClockResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const month = b.month;
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  if (typeof b.locked !== "boolean") return { status: 400, body: { ok: false, error: "마감할지 해제할지 알려 주세요." } };
  const reason = typeof b.reason === "string" ? b.reason.trim().slice(0, MAX_LOCK_REASON) : "";
  const cur = await store.getMonthLock(month);

  if (b.locked) {
    if (cur.locked) return { status: 409, body: { ok: false, error: "이미 마감된 달입니다. 화면을 새로 고쳐 주세요." } };
    if (!lockableMonth(month, kst(now.toISOString()).date)) return { status: 400, body: { ok: false, error: "이미 끝난 달만 마감할 수 있습니다." } };
    const data = await summaryData(store, month);
    if (data.status !== 200) return data;
    const t = buildSummary({ month, employees: data.body.employees as never, deductBreak: true }).totals;
    if (t.openCount > 0 || t.strayCount > 0) {
      return { status: 409, body: { ok: false, code: "unresolved", error: `퇴근 기록이 빠진 근무 ${t.openCount}건, 출근 기록이 빠진 퇴근 ${t.strayCount}건이 있습니다. 마감하면 고칠 수 없으니 먼저 기록을 고쳐 주세요.` } };
    }
  } else {
    if (!cur.locked) return { status: 409, body: { ok: false, error: "마감되지 않은 달입니다. 화면을 새로 고쳐 주세요." } };
    if (!reason) return { status: 400, body: { ok: false, error: "마감을 해제하는 사유를 입력해 주세요." } };
  }

  const at = now.toISOString();
  const next: MonthLock = {
    ...(cur.history.length || cur.updatedAt ? cur : emptyMonthLock(month)),
    month,
    locked: b.locked,
    history: [...cur.history, { action: b.locked ? ("lock" as const) : ("unlock" as const), at, reason }].slice(-MAX_LOCK_HISTORY),
    updatedAt: at,
  };
  await store.putMonthLock(next);
  return monthLockView(store, month, now);
}
