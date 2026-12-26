import { randomBytes } from "node:crypto";
import { SITE_URL } from "@/lib/site-config";
import { kst } from "../clock-sheet";
import { dowLabel, noticeKey, type Reservation, type VisitAnswer } from "../reservation";
import { canAskVisit, visitAnswer } from "../visit";
import { notifyOwner, type Env } from "./notify";
import type { ReservationResult } from "./reservations";
import type { ContractStore } from "./store";

const fail = (status: number, error: string): ReservationResult => ({ status, body: { ok: false, error } });

/** 예약에 방문 확인 토큰이 없으면 만들어 저장한다. */
export async function withVisitToken(store: ContractStore, r: Reservation): Promise<Reservation> {
  if (r.visitToken) return r;
  const rec = { ...r, visitToken: randomBytes(12).toString("base64url") };
  await store.updateReservation(rec);
  return rec;
}

export async function createVisitLink(store: ContractStore, id: string, now: Date = new Date()): Promise<ReservationResult> {
  const r = await store.getReservation(id);
  if (!r) return fail(404, "예약을 찾을 수 없습니다.");
  if (!canAskVisit(r, kst(now.toISOString()).date)) return fail(409, "날짜, 시간, 인원이 있는 다가오는 예약에만 만들 수 있습니다.");
  await withVisitToken(store, r);
  return { status: 200, body: { ok: true } };
}

export async function findByVisitToken(store: ContractStore, token: string): Promise<Reservation | null> {
  if (!/^[A-Za-z0-9_-]{16}$/.test(token)) return null;
  return (await store.listReservations()).find((r) => r.visitToken === token) ?? null;
}

/**
 * 손님의 답을 저장하고 사장님께 알린다. 예약 상태는 바꾸지 않는다(변경·취소는 사장님이 확인하고 처리한다).
 * "방문합니다"는 슬랙만, 변경·취소 요청은 켜져 있는 알림 모두로 보낸다. 같은 답을 다시 누르면 알리지 않는다.
 */
export async function replyVisit(store: ContractStore, token: string, answer: unknown, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  if (answer !== "coming" && answer !== "change") return fail(400, "답을 확인해 주세요.");
  const r = await findByVisitToken(store, token);
  if (!r) return fail(404, "예약을 찾을 수 없습니다.");
  if (!canAskVisit(r, kst(now.toISOString()).date)) return fail(410, "지났거나 취소된 예약입니다. 매장으로 전화해 주세요.");
  if (visitAnswer(r) === answer) return { status: 200, body: { ok: true } };
  const a: VisitAnswer = answer;
  await store.updateReservation({ ...r, visitReply: { answer: a, at: now.toISOString(), key: noticeKey(r) } });
  const when = `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8))} ${dowLabel(r.date)} ${r.time} · ${r.people}명`;
  const text = `[사색찬미] ${a === "coming" ? "손님이 '방문합니다'를 눌렀습니다." : "손님이 예약 변경·취소를 요청했습니다. 전화해 주세요."} (${when})\n${SITE_URL}/admin/reservations`;
  try {
    await notifyOwner(text, a === "coming" ? { SLACK_WEBHOOK_URL: env.SLACK_WEBHOOK_URL } : env, fetchFn);
  } catch {
    /* 알림이 실패해도 답은 저장됐다 */
  }
  return { status: 200, body: { ok: true } };
}
