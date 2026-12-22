import { lockedMessage } from "../month-lock";
import type { ContractStore } from "./store";

/** 출퇴근 정정·근무표 변경이 건드리는 달 중 마감된 달이 있으면 거부 응답을 돌려준다(없으면 null). */
export async function lockedResponse(store: ContractStore, months: string[]): Promise<{ status: number; body: Record<string, unknown> } | null> {
  for (const m of [...new Set(months)].sort()) {
    if ((await store.getMonthLock(m)).locked) return { status: 409, body: { ok: false, code: "locked", month: m, error: lockedMessage(m) } };
  }
  return null;
}
