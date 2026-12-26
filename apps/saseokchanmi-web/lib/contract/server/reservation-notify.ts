import { kst } from "../clock-sheet";
import { noticeText, visitDate, type NoticeKind } from "../notice-text";
import { isMobile, noticeKey, type Reservation } from "../reservation";
import { mobileOf } from "./alimtalk";
import { notifyOwner, postSolapiMessages, type Env } from "./notify";
import type { ReservationResult } from "./reservations";
import type { ContractStore } from "./store";
import { withVisitToken } from "./visit";

/**
 * 통화·직접 입력 예약의 손님 알림(확정 안내, 방문 전날 안내). 앱 예약은 앱의 알림 서버가 보내므로 여기서 다루지 않는다.
 * 문구는 SOLAPI에서 승인받은 템플릿(앱과 같은 것)과 글자까지 같아야 한다. 알림톡이 닿지 않으면 같은 글을 문자로 보낸다.
 */

const TEMPLATE_ENV: Record<NoticeKind, string> = { confirm: "SOLAPI_TPL_RESERVATION_CONFIRM", remind: "SOLAPI_TPL_RESERVATION_REMIND", deposit: "SOLAPI_TPL_RESERVATION_DEPOSIT" };
/** 한 번의 자동 발송에서 보내는 최대 건수(요금 폭주 방지) */
const MAX_PER_RUN = 60;

export function noticeMissing(kind: NoticeKind, env: Env = process.env): string[] {
  return ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_FROM", "SOLAPI_KAKAO_PFID", TEMPLATE_ENV[kind]].filter((k) => !env[k]?.trim());
}

async function send(kind: NoticeKind, r: Reservation, to: string, env: Env, fetchFn: typeof fetch, link?: { templateId: string; token: string }) {
  return postSolapiMessages(
    env,
    [
      {
        to,
        from: env.SOLAPI_FROM!.replace(/\D/g, ""),
        text: noticeText(kind, r),
        type: "ATA",
        kakaoOptions: {
          pfId: env.SOLAPI_KAKAO_PFID!.trim(),
          templateId: link?.templateId ?? env[TEMPLATE_ENV[kind]]!.trim(),
          variables: { "#{visitDate}": visitDate(r.date), "#{visitTime}": r.time, "#{partySize}": String(r.people), ...(link ? { "#{token}": link.token } : {}) },
          disableSms: false,
        },
      },
    ],
    fetchFn,
  );
}

const fail = (status: number, error: string): ReservationResult => ({ status, body: { ok: false, error } });

/** 사장님이 누른 "확정 안내 보내기". 발송이 접수된 경우에만 확정으로 바꾼다. 같은 날짜·시간·인원으로는 한 번만 보낸다. */
export async function sendConfirmNotice(store: ContractStore, id: string, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  const r = await store.getReservation(id);
  if (!r) return fail(404, "예약을 찾을 수 없습니다.");
  if (r.source === "app") return fail(409, "앱 예약의 안내는 앱 예약 버튼으로 보내 주세요.");
  if (r.status === "cancelled") return fail(409, "취소된 예약에는 안내를 보낼 수 없습니다.");
  if (!r.date || !r.time || !r.people) return fail(400, "날짜, 시간, 인원이 모두 있어야 보낼 수 있습니다.");
  if (r.date < kst(now.toISOString()).date) return fail(400, "방문 날짜가 지난 예약입니다.");
  const to = isMobile(r.phone) ? mobileOf(r.phone) : null;
  if (!to) return fail(400, "휴대전화 번호가 있어야 보낼 수 있습니다.");
  if (r.confirmSentKey === noticeKey(r)) return fail(409, "이 내용의 확정 안내는 이미 보냈습니다.");
  const missing = noticeMissing("confirm", env);
  if (missing.length) return fail(503, `알림톡 설정이 비어 있습니다: ${missing.join(", ")}`);
  const sent = await send("confirm", r, to, env, fetchFn);
  if (!sent.ok) return fail(502, `안내를 보내지 못했습니다. (${sent.error ?? "오류"}) 예약 상태는 바꾸지 않았습니다.`);
  await store.updateReservation({ ...r, status: "confirmed", confirmSentKey: noticeKey(r), updatedAt: now.toISOString() });
  return { status: 200, body: { ok: true } };
}

/**
 * 예약금 입금을 확인한 예약의 "예약금이 확인되었습니다" 안내. 접수된 경우에만 확정으로 바꾼다.
 * 글에 확정 안내가 들어 있어 확정 안내도 보낸 것으로 친다. 같은 날짜·시간·인원으로는 한 번만 보낸다.
 */
export async function sendDepositNotice(store: ContractStore, id: string, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  const r = await store.getReservation(id);
  if (!r) return fail(404, "예약을 찾을 수 없습니다.");
  if (r.source === "app") return fail(409, "앱 예약의 예약금 안내는 앱에서 보내 주세요.");
  if (r.status === "cancelled") return fail(409, "취소된 예약에는 안내를 보낼 수 없습니다.");
  if (!r.deposit?.paid) return fail(400, "입금 확인을 먼저 해 주세요.");
  if (!r.date || !r.time || !r.people) return fail(400, "날짜, 시간, 인원이 모두 있어야 보낼 수 있습니다.");
  if (r.date < kst(now.toISOString()).date) return fail(400, "방문 날짜가 지난 예약입니다.");
  const to = isMobile(r.phone) ? mobileOf(r.phone) : null;
  if (!to) return fail(400, "휴대전화 번호가 있어야 보낼 수 있습니다.");
  if (r.depositSentKey === noticeKey(r)) return fail(409, "이 내용의 예약금 확인 안내는 이미 보냈습니다.");
  const missing = noticeMissing("deposit", env);
  if (missing.length) return fail(503, `입금 확인은 저장했습니다. 알림톡 설정이 비어 있어 안내는 보내지 않았습니다: ${missing.join(", ")}`);
  const sent = await send("deposit", r, to, env, fetchFn);
  if (!sent.ok) return fail(502, `입금 확인은 저장했습니다. 안내는 보내지 못했습니다. (${sent.error ?? "오류"})`);
  await store.updateReservation({ ...r, status: "confirmed", confirmSentKey: noticeKey(r), depositSentKey: noticeKey(r), updatedAt: now.toISOString() });
  return { status: 200, body: { ok: true } };
}

/** 솔라피가 받지 않은 것이 분명한 오류(요청 거절·접수 실패). 서버 오류나 시간 초과는 접수됐는지 알 수 없다. */
const isRejected = (error = "") => error === "접수 실패" || /^HTTP 4\d\d$/.test(error);

/** 매일 오후의 자동 발송: 내일 방문하는 확정 예약(통화·직접 입력)에게 한 번씩 보낸다. */
export async function runVisitReminders(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()) {
  const tomorrow = new Date(Date.parse(`${kst(now.toISOString()).date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const targets = (await store.listReservations({ status: "confirmed" })).filter((r) => r.source !== "app" && r.date === tomorrow && r.time && r.people && isMobile(r.phone) && r.remindSentFor !== tomorrow);
  const result = { date: tomorrow, targets: targets.length, sent: 0, failed: 0, fallback: 0, missing: noticeMissing("remind", env) };
  if (!targets.length || result.missing.length) return result;
  for (const r of targets.slice(0, MAX_PER_RUN)) {
    // "예약 확인" 버튼이 있는 템플릿이 승인되어 설정돼 있으면 그 템플릿으로 보낸다. 링크가 먼저 저장돼 있어야 열린다.
    const templateId = env.SOLAPI_TPL_RESERVATION_REMIND_LINK?.trim();
    const link = templateId ? { templateId, token: (await withVisitToken(store, r)).visitToken! } : undefined;
    let s = await send("remind", r, mobileOf(r.phone)!, env, fetchFn, link);
    // 버튼 템플릿이 거절되면(잘못된 ID, 승인 전 등) 손님이 안내를 못 받지 않게 기존 템플릿으로 다시 보낸다.
    // 거절이 분명할 때만 다시 보낸다. 시간 초과처럼 접수됐을 수도 있는 오류는 두 번 갈 수 있어 다시 보내지 않는다.
    if (!s.ok && link && isRejected(s.error)) {
      s = await send("remind", r, mobileOf(r.phone)!, env, fetchFn);
      if (s.ok) result.fallback++;
    }
    if (!s.ok) {
      result.failed++;
      continue;
    }
    result.sent++;
    // 보내는 동안 사장님이 고쳤을 수 있어 다시 읽어 표시만 덧붙인다.
    const cur = await store.getReservation(r.id);
    if (cur) await store.updateReservation({ ...cur, remindSentFor: tomorrow });
  }
  if (result.fallback) await notifyOwner(`[사색찬미] '예약 확인하기' 버튼 알림톡이 거절되어 ${result.fallback}건을 기존 안내로 보냈습니다. 템플릿 승인 상태와 템플릿 ID를 확인해 주세요.`, env, fetchFn);
  if (result.failed) await notifyOwner(`[사색찬미] 내일 방문 안내 ${result.failed}건을 보내지 못했습니다. 예약 화면에서 확인해 전화해 주세요.`, env, fetchFn);
  return result;
}
