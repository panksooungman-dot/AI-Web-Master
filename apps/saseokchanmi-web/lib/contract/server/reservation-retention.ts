import { kst } from "../clock-sheet";
import type { ContractStore } from "./store";

/** 개인정보처리방침의 예약·통화 기록 보유 기간 */
export const RETENTION_YEARS = 1;

/** 이 날짜보다 앞선 기록이 지울 대상이다(한국 날짜). */
export function retentionCutoff(now: Date): string {
  const d = new Date(`${kst(now.toISOString()).date}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - RETENTION_YEARS);
  return d.toISOString().slice(0, 10);
}

/**
 * 방문일(없으면 접수·통화한 날)이 1년 넘게 지난 예약·통화 기록을 지운다. 되돌릴 수 없다.
 * 날짜를 알 수 없는 기록은 지우지 않는다. 앱 서버(Firebase)와 솔라피의 기록은 여기서 지우지 않는다.
 */
export async function purgeOldReservations(store: ContractStore, now: Date = new Date()): Promise<{ removed: number }> {
  const cutoff = retentionCutoff(now);
  let removed = 0;
  for (const r of await store.listReservations()) {
    const day = r.date || (Number.isFinite(Date.parse(r.createdAt)) ? kst(r.createdAt).date : "");
    if (day && day < cutoff && (await store.deleteReservation(r.id))) removed++;
  }
  return { removed };
}
