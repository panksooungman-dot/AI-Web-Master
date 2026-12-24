import type { Reservation } from "./reservation";
import { isOtherCall } from "./reservation-calendar";

/** 이 인원 이상이면 예약금을 받는다. */
export const DEPOSIT_MIN_PEOPLE = 30;
/** 예상 총액에서 받는 비율 */
export const DEPOSIT_RATE = 0.1;
export const MAX_WON = 100_000_000;

export interface ReservationDeposit {
  /** 예상 총액(원) */
  estimate?: number;
  /** 사장님이 직접 정한 예약금. 없으면 예상 총액의 10% */
  due?: number;
  /** 입금을 확인한 것 */
  paid?: { amount: number; at: string };
}

export const won = (n: number): string => `${n.toLocaleString("ko-KR")}원`;

/** 받을 예약금. 총액을 모르고 직접 정하지도 않았으면 0. */
export const depositDue = (d: ReservationDeposit | undefined): number => d?.due ?? (d?.estimate ? Math.round((d.estimate * DEPOSIT_RATE) / 100) * 100 : 0);

/** 예약금 칸을 보여 줄 예약: 30명 이상이거나 이미 적어 둔 것이 있는 예약(취소·기타 통화는 적어 둔 것이 있을 때만). */
export const needsDeposit = (r: Reservation): boolean => !!r.deposit || (r.people >= DEPOSIT_MIN_PEOPLE && r.status !== "cancelled" && !isOtherCall(r));

/** 받아야 하는데 아직 확인하지 않은 예약 */
export const depositUnpaid = (r: Reservation): boolean => needsDeposit(r) && r.status !== "cancelled" && !r.deposit?.paid;

const toWon = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_WON ? v : undefined);

export function normalizeDeposit(v: unknown): ReservationDeposit | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const p = typeof o.paid === "object" && o.paid !== null ? (o.paid as Record<string, unknown>) : null;
  const amount = toWon(p?.amount);
  const d: ReservationDeposit = {
    ...(toWon(o.estimate) ? { estimate: toWon(o.estimate) } : {}),
    ...(toWon(o.due) ? { due: toWon(o.due) } : {}),
    ...(amount && typeof p?.at === "string" ? { paid: { amount, at: p.at.slice(0, 30) } } : {}),
  };
  return Object.keys(d).length ? d : undefined;
}

export interface DepositHint {
  depositor: string;
  amount: number;
}

/** 예약자 이름과 입금자명이 같은 입금 문자. 완료 처리는 사장님이 확인하고 누른다. */
export function depositHint(r: Reservation, deposits: { depositor: string; amount: number }[]): DepositHint | null {
  const name = r.name.replace(/\s/g, "");
  if (name.length < 2) return null;
  const hit = deposits.find((d) => d.amount > 0 && d.depositor.replace(/\s/g, "") === name);
  return hit ? { depositor: hit.depositor, amount: hit.amount } : null;
}
