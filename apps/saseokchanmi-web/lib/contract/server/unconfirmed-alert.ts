import { SITE_URL } from "@/lib/site-config";
import { kst } from "../clock-sheet";
import { isOtherCall } from "../reservation-calendar";
import { syncAppReservations } from "./app-reservations";
import { notifyOwner, type Env } from "./notify";
import type { ContractStore } from "./store";

/**
 * 내일 방문인데 아직 "확인 대기"인 예약을 아침에 사장님께 알린다. 전날 안내는 확정된 예약에만 가기 때문이다.
 * 글에는 시간·인원만 넣는다(손님 이름·번호는 문자에 남기지 않는다).
 */
export async function runUnconfirmedAlert(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()) {
  // 앱에서 들어온 예약도 최신 상태로 맞춘다. 앱을 못 읽어도 저장된 것으로 알린다.
  try {
    await syncAppReservations(store, env, fetchFn, now);
  } catch {
    /* 아래에서 저장된 목록으로 계속한다 */
  }
  const tomorrow = new Date(Date.parse(`${kst(now.toISOString()).date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const waiting = (await store.listReservations({ status: "pending" }))
    .filter((r) => r.date === tomorrow && !isOtherCall(r))
    .sort((a, b) => a.time.localeCompare(b.time));
  if (!waiting.length) return { date: tomorrow, count: 0, sent: [] };
  const lines = waiting.slice(0, 5).map((r) => `- ${r.time || "시간 미확인"} ${r.people ? `${r.people}명` : "인원 미확인"}`);
  if (waiting.length > 5) lines.push(`외 ${waiting.length - 5}건`);
  const text = [`[사색찬미] 내일 예약 ${waiting.length}건이 아직 확정 전입니다.`, ...lines, "오후 5시 전에 확정해야 전날 안내가 갑니다.", `${SITE_URL}/admin/reservations`].join("\n");
  return { date: tomorrow, count: waiting.length, sent: await notifyOwner(text, env, fetchFn) };
}
