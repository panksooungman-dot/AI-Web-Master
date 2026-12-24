import { kst } from "../clock-sheet";
import { noticeText, smsKind, visitDate, type NoticeKind } from "../notice-text";
import { isMobile, noticeKey, type Reservation } from "../reservation";
import { mobileOf } from "./alimtalk";
import { notifyOwner, postSolapiMessages, type Env } from "./notify";
import type { ReservationResult } from "./reservations";
import type { ContractStore } from "./store";

/**
 * 통화·직접 입력 예약의 손님 알림(확정 안내, 방문 전날 안내). 앱 예약은 앱의 알림 서버가 보내므로 여기서 다루지 않는다.
 * 문구는 SOLAPI에서 승인받은 템플릿(앱과 같은 것)과 글자까지 같아야 한다. 알림톡이 닿지 않으면 같은 글을 문자로 보낸다.
 */

const TEMPLATE_ENV: Record<NoticeKind, string> = { confirm: "SOLAPI_TPL_RESERVATION_CONFIRM", remind: "SOLAPI_TPL_RESERVATION_REMIND" };
/** 한 번의 자동 발송에서 보내는 최대 건수(요금 폭주 방지) */
const MAX_PER_RUN = 60;

export function noticeMissing(kind: NoticeKind, env: Env = process.env): string[] {
  return ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_FROM", "SOLAPI_KAKAO_PFID", TEMPLATE_ENV[kind]].filter((k) => !env[k]?.trim());
}

async function send(kind: NoticeKind, r: Reservation, to: string, env: Env, fetchFn: typeof fetch) {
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
          templateId: env[TEMPLATE_ENV[kind]]!.trim(),
          variables: { "#{visitDate}": visitDate(r.date), "#{visitTime}": r.time, "#{partySize}": String(r.people) },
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

/** 매일 오후의 자동 발송: 내일 방문하는 확정 예약(통화·직접 입력)에게 한 번씩 보낸다. */
export async function runVisitReminders(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()) {
  const tomorrow = new Date(Date.parse(`${kst(now.toISOString()).date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const targets = (await store.listReservations({ status: "confirmed" })).filter((r) => r.source !== "app" && r.date === tomorrow && r.time && r.people && isMobile(r.phone) && r.remindSentFor !== tomorrow);
  const result = { date: tomorrow, targets: targets.length, sent: 0, failed: 0, missing: noticeMissing("remind", env) };
  if (!targets.length || result.missing.length) return result;
  for (const r of targets.slice(0, MAX_PER_RUN)) {
    const s = await send("remind", r, mobileOf(r.phone)!, env, fetchFn);
    if (!s.ok) {
      result.failed++;
      continue;
    }
    result.sent++;
    // 보내는 동안 사장님이 고쳤을 수 있어 다시 읽어 표시만 덧붙인다.
    const cur = await store.getReservation(r.id);
    if (cur) await store.updateReservation({ ...cur, remindSentFor: tomorrow });
  }
  if (result.failed) await notifyOwner(`[사색찬미] 내일 방문 안내 ${result.failed}건을 보내지 못했습니다. 예약 화면에서 확인해 전화해 주세요.`, env, fetchFn);
  return result;
}

/** 알림톡이 닿지 않는 손님(카카오톡 미사용 등)에게 같은 안내를 문자로만 다시 보낼 때의 간격 */
const SMS_AGAIN_MINUTES = 10;

/**
 * 사장님이 누른 "문자로 안내 보내기". 확정된 예약에만, 지금 저장된 날짜·시간·인원으로 글을 만든다.
 * 내일 방문이면 전날 안내, 그 밖에는 확정 안내를 보낸다. 앱 예약에도 쓸 수 있다.
 */
export async function sendSmsNotice(store: ContractStore, id: string, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  const r = await store.getReservation(id);
  if (!r) return fail(404, "예약을 찾을 수 없습니다.");
  if (r.status !== "confirmed") return fail(409, "확정한 예약에만 보낼 수 있습니다.");
  if (!r.date || !r.time || !r.people) return fail(400, "날짜, 시간, 인원이 모두 있어야 보낼 수 있습니다.");
  const today = kst(now.toISOString()).date;
  if (r.date < today) return fail(400, "방문 날짜가 지난 예약입니다.");
  const to = isMobile(r.phone) ? mobileOf(r.phone) : null;
  if (!to) return fail(400, "휴대전화 번호가 있어야 보낼 수 있습니다.");
  if (r.smsSentAt && now.getTime() - Date.parse(r.smsSentAt) < SMS_AGAIN_MINUTES * 60_000) return fail(409, `방금 보냈습니다. ${SMS_AGAIN_MINUTES}분 뒤에 다시 보낼 수 있습니다.`);
  const missing = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_FROM"].filter((k) => !env[k]?.trim());
  if (missing.length) return fail(503, `문자 설정이 비어 있습니다: ${missing.join(", ")}`);
  const kind = smsKind(r.date, today);
  const sent = await postSolapiMessages(env, [{ to, from: env.SOLAPI_FROM!.replace(/\D/g, ""), text: noticeText(kind, r) }], fetchFn);
  if (!sent.ok) return fail(502, `문자를 보내지 못했습니다. (${sent.error ?? "오류"})`);
  // 통화·직접 입력 예약은 같은 안내가 자동으로 또 나가지 않게 표시한다. 앱 예약의 자동 안내는 앱 서버가 맡는다.
  const mark = r.source === "app" ? {} : kind === "remind" ? { remindSentFor: r.date } : { confirmSentKey: noticeKey(r) };
  await store.updateReservation({ ...r, ...mark, smsSentAt: now.toISOString(), updatedAt: now.toISOString() });
  return { status: 200, body: { ok: true } };
}
