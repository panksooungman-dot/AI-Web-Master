import { CONTACT } from "@/lib/site-config";
import { kst } from "../clock-sheet";
import { depositHint, depositUnpaid, MAX_QTY, MAX_WON, MENU_PRICES, menuTotal, normalizeDeposit, type DepositMenu } from "../reservation-deposit";
import { resolveFollowUp } from "../reservation-followup";
import { normalizeSeats, seatLabel, takenSeats } from "../seats";
import { parseReservationText, validateReservationFields, MAX_RAW, type Reservation, type ReservationSource, type ReservationStatus } from "../reservation";
import { callGroup, isOtherCall } from "../reservation-calendar";
import { newId } from "./service";
import type { ContractStore } from "./store";

export type ReservationResult = { status: number; body: Record<string, unknown> };

/** 지난 예약을 목록에 남겨 두는 기간(일). 그보다 오래된 확정·취소 예약은 목록에서 빠진다. */
export const KEEP_DAYS = 60;
/** 같은 통화 요약이 폰 자동화 재시도로 두 번 들어오는 것을 막는 시간(분). */
const DUPLICATE_MINUTES = 10;

/** 앱에서 온 예약을 홈페이지에서 고치면 다음에 가져올 때 앱 내용으로 되돌아가고, 손님 알림도 나가지 않는다. */
const APP_READONLY: ReservationResult = { status: 409, body: { ok: false, error: "앱 예약은 확정·취소 버튼을 쓰고, 수정·삭제는 앱 관리자에서 해 주세요." } };

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const STATUSES: ReservationStatus[] = ["pending", "confirmed", "cancelled"];
const statusOf = (v: unknown): ReservationStatus | null => (typeof v === "string" && (STATUSES as string[]).includes(v) ? (v as ReservationStatus) : null);

/** 예약 목록 화면에 필요한 데이터: 확인 대기는 날짜와 상관없이 모두, 그 밖에는 최근 KEEP_DAYS일 이후 예약. */
export async function reservationList(store: ContractStore, now: Date = new Date()): Promise<ReservationResult> {
  const today = kst(now.toISOString()).date;
  const from = addDays(today, -KEEP_DAYS);
  const all = await store.listReservations();
  const items = all.filter((r) => r.status === "pending" || !r.date || r.date >= from);
  const tomorrow = addDays(today, 1);
  // 예약금을 아직 확인하지 않은 예약에, 이름이 같은 입금 문자가 있으면 알려 준다.
  const waiting = items.filter(depositUnpaid);
  const received = waiting.length ? await store.listDeposits() : [];
  const depositHints = Object.fromEntries(waiting.flatMap((r) => { const h = depositHint(r, received); return h ? [[r.id, h]] : []; }));
  const active = (r: Reservation) => r.status === "confirmed";
  return {
    status: 200,
    body: {
      ok: true,
      today,
      items,
      depositHints,
      counts: { pending: all.filter((r) => r.status === "pending" && !isOtherCall(r)).length, today: all.filter((r) => active(r) && r.date === today).length, tomorrow: all.filter((r) => active(r) && r.date === tomorrow).length },
    },
  };
}

/** 사장님이 확인한 예약을 저장한다. `status`는 pending(확인 대기)·confirmed(확정, 날짜·시간·인원 필수), `raw`는 붙여넣은 통화 요약 원문. */
export async function createReservation(store: ContractStore, input: unknown, now: Date = new Date()): Promise<ReservationResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const status = b.status === undefined ? "pending" : statusOf(b.status);
  if (!status || status === "cancelled") return { status: 400, body: { ok: false, error: "저장할 상태는 확인 대기 또는 확정이어야 합니다." } };
  const f = validateReservationFields(b, status);
  if (!f.ok) return { status: 400, body: { ok: false, error: f.error } };
  const source: ReservationSource = b.source === "manual" ? "manual" : "paste";
  const at = now.toISOString();
  const rec: Reservation = { id: newId(), status, source, ...f.value, raw: typeof b.raw === "string" ? b.raw.slice(0, MAX_RAW) : "", createdAt: at, updatedAt: at };
  await store.insertReservation(rec);
  return { status: 201, body: { ok: true, reservation: rec } };
}

/** 예약을 고친다. 상태를 함께 보내면 상태도 바뀐다(확정·확인 대기·취소). 확정으로 두려면 날짜·시간·인원이 있어야 한다. */
export async function updateReservation(store: ContractStore, id: string, input: unknown, now: Date = new Date()): Promise<ReservationResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const cur = await store.getReservation(id);
  if (!cur) return { status: 404, body: { ok: false, error: "예약을 찾을 수 없습니다." } };
  if (cur.source === "app") return APP_READONLY;
  const status = b.status === undefined ? cur.status : statusOf(b.status);
  if (!status) return { status: 400, body: { ok: false, error: "상태가 올바르지 않습니다." } };
  // 항목을 보내지 않으면(상태만 바꾸는 요청) 기존 값을 그대로 쓴다.
  const f = validateReservationFields({ name: cur.name, phone: cur.phone, date: cur.date, time: cur.time, people: cur.people, note: cur.note, ...b }, status);
  if (!f.ok) return { status: 400, body: { ok: false, error: f.error } };
  const rec: Reservation = { ...cur, ...f.value, status, updatedAt: now.toISOString() };
  // 취소했다가 되살리면 손님 안내를 다시 보낼 수 있어야 한다.
  if (status === "cancelled") {
    delete rec.confirmSentKey;
    delete rec.depositSentKey;
    delete rec.remindSentFor;
  }
  await store.updateReservation(rec);
  return { status: 200, body: { ok: true, reservation: rec } };
}

/** "기타 통화" 일괄 삭제. 화면에서 본 것만 받고, 지금도 기타인 것만 지운다(그사이 채우거나 확정한 것은 남긴다). */
/** 실패한 알림 대신 문자를 직접 보냈다는 표시를 남기거나 지운다. 실제 전송을 확인하는 것은 아니다. 앱 예약에도 남는다. */
export async function markSmsDone(store: ContractStore, id: string, input: unknown): Promise<ReservationResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const noticeId = typeof b.noticeId === "string" ? b.noticeId.slice(0, 80) : "";
  if (!noticeId) return { status: 400, body: { ok: false, error: "어떤 알림인지 알 수 없습니다." } };
  const cur = await store.getReservation(id);
  if (!cur) return { status: 404, body: { ok: false, error: "예약을 찾을 수 없습니다." } };
  const rest = (cur.smsDone ?? []).filter((x) => x !== noticeId);
  await store.updateReservation({ ...cur, smsDone: (b.done === false ? rest : [...rest, noticeId]).slice(-20) });
  return { status: 200, body: { ok: true } };
}

/** 예약에 자리를 정한다. 빈 목록은 자리 비우기. 이용 시간이 겹치는 팀의 자리는 받지 않는다. */
export async function setReservationSeats(store: ContractStore, id: string, input: unknown, now: Date = new Date()): Promise<ReservationResult> {
  const raw = (input as { seats?: unknown } | null)?.seats;
  const seats = normalizeSeats(raw) ?? [];
  if (!Array.isArray(raw) || seats.length !== new Set(raw).size) return { status: 400, body: { ok: false, error: "자리를 확인해 주세요." } };
  const cur = await store.getReservation(id);
  if (!cur) return { status: 404, body: { ok: false, error: "예약을 찾을 수 없습니다." } };
  if (seats.length) {
    if (!cur.date || !cur.time) return { status: 400, body: { ok: false, error: "날짜와 시간을 먼저 채워 주세요." } };
    const taken = takenSeats(await store.listReservations(), cur);
    const clash = seats.filter((s) => taken.has(s));
    if (clash.length) return { status: 409, body: { ok: false, error: `${seatLabel(clash)} 자리는 다른 팀이 먼저 잡았습니다. 새로고침한 뒤 다시 골라 주세요.` } };
  }
  const rec: Reservation = { ...cur, seats, updatedAt: now.toISOString() };
  if (!seats.length) delete rec.seats;
  await store.updateReservation(rec);
  return { status: 200, body: { ok: true } };
}

/** 재통화 업데이트를 확인한다. apply면 다르게 말한 값으로 바꾼다. */
export async function confirmFollowUp(store: ContractStore, id: string, input: unknown, now: Date = new Date()): Promise<ReservationResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const cur = await store.getReservation(id);
  if (!cur) return { status: 404, body: { ok: false, error: "예약을 찾을 수 없습니다." } };
  const rec = typeof b.followUpId === "string" ? resolveFollowUp(cur, b.followUpId, b.apply === true) : null;
  if (!rec) return { status: 400, body: { ok: false, error: "어떤 업데이트인지 알 수 없습니다." } };
  await store.updateReservation({ ...rec, updatedAt: now.toISOString() });
  return { status: 200, body: { ok: true } };
}

/** 고른 메뉴의 가격을 서버에서 매긴다. 이미 적힌 메뉴는 그때 가격을 지킨다. 잘못된 입력은 null. */
function pricedMenu(input: unknown, saved: DepositMenu[] = []): DepositMenu[] | null {
  if (!Array.isArray(input) || !input.length || input.length > 30) return null;
  const out: DepositMenu[] = [];
  for (const x of input) {
    const { name, qty } = (x ?? {}) as { name?: unknown; qty?: unknown };
    const price = (saved.find((m) => m.name === name) ?? MENU_PRICES.find((m) => m.name === name))?.price;
    if (typeof name !== "string" || !price || typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return null;
    if (out.some((m) => m.name === name)) return null;
    out.push({ name, price, qty });
  }
  return out;
}

/** 예약금 금액을 적고 입금 확인을 남기거나 지운다. 보내지 않은 항목은 그대로 둔다. null은 지움. */
export async function setReservationDeposit(store: ContractStore, id: string, input: unknown, now: Date = new Date()): Promise<ReservationResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const keys = (["estimate", "due", "paid"] as const).filter((k) => b[k] !== undefined);
  const hasMenu = b.menu !== undefined;
  if ((!keys.length && !hasMenu) || !keys.every((k) => b[k] === null || (typeof b[k] === "number" && Number.isInteger(b[k]) && (b[k] as number) > 0 && (b[k] as number) <= MAX_WON)))
    return { status: 400, body: { ok: false, error: "금액을 확인해 주세요." } };
  const cur = await store.getReservation(id);
  if (!cur) return { status: 404, body: { ok: false, error: "예약을 찾을 수 없습니다." } };
  const next: Record<string, unknown> = { ...cur.deposit };
  for (const k of keys) next[k] = b[k] === null ? undefined : k === "paid" ? { amount: b[k], at: now.toISOString() } : b[k];
  if (hasMenu) {
    const menu = b.menu === null ? undefined : pricedMenu(b.menu, cur.deposit?.menu);
    if (menu === null) return { status: 400, body: { ok: false, error: "메뉴와 인분 수를 확인해 주세요." } };
    next.menu = menu;
    if (menu) next.estimate = menuTotal(menu);
  }
  const rec: Reservation = { ...cur, deposit: normalizeDeposit(next), updatedAt: now.toISOString() };
  if (!rec.deposit) delete rec.deposit;
  await store.updateReservation(rec);
  return { status: 200, body: { ok: true } };
}

export async function removeEtcCalls(store: ContractStore, input: unknown): Promise<ReservationResult> {
  const ids = (input as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((x) => typeof x === "string")) return { status: 400, body: { ok: false, error: "삭제할 통화가 없습니다." } };
  let removed = 0;
  for (const id of ids as string[]) {
    const r = await store.getReservation(id);
    if (r && callGroup(r) === "etc" && (await store.deleteReservation(id))) removed++;
  }
  return { status: 200, body: { ok: true, removed } };
}

export async function removeReservation(store: ContractStore, id: string): Promise<ReservationResult> {
  if ((await store.getReservation(id))?.source === "app") return APP_READONLY;
  return (await store.deleteReservation(id)) ? { status: 200, body: { ok: true } } : { status: 404, body: { ok: false, error: "예약을 찾을 수 없습니다." } };
}

/**
 * 폰이 보낸 통화 요약을 예약 문의로 정리해 "확인 대기"로 저장한다. 읽지 못한 항목은 비워 두고 사장님이 확인하며 채운다.
 * 같은 글이 짧은 시간에 다시 오면(자동화 앱의 재시도) 새로 만들지 않고 이미 만든 예약을 돌려준다.
 * `onCreated`는 새로 만든 경우에만 불리며(알림용), 실패해도 접수에는 영향이 없다.
 */
export async function ingestReservation(store: ContractStore, text: string, now: Date = new Date(), onCreated?: (r: Reservation) => Promise<unknown>): Promise<ReservationResult> {
  const raw = text.replace(/\r\n/g, "\n").trim().slice(0, MAX_RAW);
  if (raw.length < 5) return { status: 400, body: { ok: false, error: "통화 요약 내용이 비어 있습니다." } };
  const since = now.getTime() - DUPLICATE_MINUTES * 60_000;
  const dup = (await store.listReservations({ status: "pending" })).find((r) => r.raw === raw && r.source === "phone" && Date.parse(r.createdAt) >= since);
  if (dup) return { status: 200, body: { ok: true, duplicate: true, id: dup.id } };
  const parsed = parseReservationText(raw, kst(now.toISOString()).date, { ignorePhones: [CONTACT.phone] });
  const at = now.toISOString();
  const { missing, ...fields } = parsed;
  const rec: Reservation = { id: newId(), status: "pending", source: "phone", ...fields, raw, createdAt: at, updatedAt: at };
  await store.insertReservation(rec);
  if (onCreated) {
    try {
      await onCreated(rec);
    } catch {
      /* 알림이 실패해도 예약 접수는 끝난 뒤다 */
    }
  }
  return { status: 201, body: { ok: true, id: rec.id, missing } };
}

