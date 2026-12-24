import { SITE_URL } from "@/lib/site-config";
import { kst } from "../clock-sheet";
import { isOtherCall } from "../reservation-calendar";
import { fullTimes } from "../seats";
import { notifyOwner, type Env } from "./notify";
import type { ContractStore } from "./store";

/**
 * 오늘 예약을 아침에 사장님께 알린다: 시간별 팀 수와 인원, 만석 시간, 자리 미정 팀. 예약이 없으면 보내지 않는다.
 * 글에는 시간·수만 넣는다(손님 이름·번호는 문자에 남기지 않는다).
 */
export async function runTodaySummary(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()) {
  const date = kst(now.toISOString()).date;
  const items = (await store.listReservations()).filter((r) => r.date === date && r.status !== "cancelled" && !isOtherCall(r));
  if (!items.length) return { date, count: 0, sent: [] };
  const times = [...new Set(items.map((r) => r.time))].sort();
  const lines = times.map((time) => {
    const teams = items.filter((r) => r.time === time);
    const unseated = teams.filter((r) => !r.seats).length;
    const pending = teams.filter((r) => r.status === "pending").length;
    const notes = [unseated ? `자리 미정 ${unseated}` : "", pending ? `확정 전 ${pending}` : ""].filter(Boolean).join(", ");
    return `- ${time || "시간 미확인"} ${teams.length}팀 ${teams.reduce((n, r) => n + r.people, 0)}명${notes ? ` (${notes})` : ""}`;
  });
  const full = fullTimes(items).map((f) => f.time);
  const text = [
    `[사색찬미] 오늘 예약 ${items.length}팀 ${items.reduce((n, r) => n + r.people, 0)}명`,
    ...lines,
    ...(full.length ? [`만석: ${full.join(", ")} (일반 손님 받기 어려움)`] : []),
    `${SITE_URL}/admin/reservations`,
  ].join("\n");
  return { date, count: items.length, sent: await notifyOwner(text, env, fetchFn) };
}
