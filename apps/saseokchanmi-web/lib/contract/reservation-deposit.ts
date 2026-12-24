import { ADDITIONAL_MENU, SIGNATURE_MENU } from "../content";
import type { Reservation } from "./reservation";
import { isOtherCall } from "./reservation-calendar";

/** 이 인원 이상이면 예약금을 받는다. */
export const DEPOSIT_MIN_PEOPLE = 30;
/** 예상 총액에서 받는 비율 */
export const DEPOSIT_RATE = 0.1;
export const MAX_WON = 100_000_000;

export const MAX_QTY = 500;

/** 고른 메뉴. price는 고를 때의 1인분 가격이라 메뉴판이 바뀌어도 그대로다. */
export interface DepositMenu {
  name: string;
  price: number;
  qty: number;
}

/** 메뉴판(lib/content)의 이름과 1인분 가격. */
export const MENU_PRICES: { name: string; price: number; extra: boolean }[] = [SIGNATURE_MENU, ADDITIONAL_MENU].flatMap((list, i) =>
  list.flatMap((m) => {
    const price = Number(m.price?.replace(/^1인/, "").replace(/\D/g, ""));
    return m.name && price ? [{ name: m.name, price, extra: i === 1 }] : [];
  }),
);

export const menuTotal = (menu: { price: number; qty: number }[]): number => menu.reduce((sum, m) => sum + m.price * m.qty, 0);

/** 여러 예약의 메뉴별 인분 합계. 메뉴판 순서. */
export function menuSum(items: Reservation[]): { name: string; qty: number }[] {
  const qty = new Map<string, number>();
  for (const r of items) for (const m of r.deposit?.menu ?? []) qty.set(m.name, (qty.get(m.name) ?? 0) + m.qty);
  const order = (name: string) => (MENU_PRICES.findIndex((m) => m.name === name) + 1 || MENU_PRICES.length + 1);
  return [...qty].map(([name, n]) => ({ name, qty: n })).sort((a, b) => order(a.name) - order(b.name));
}

export interface ReservationDeposit {
  /** 고른 메뉴. 있으면 estimate는 이 합계다. */
  menu?: DepositMenu[];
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
export const needsDeposit = (r: Reservation): boolean => !!r.deposit || !!r.appDeposit || (r.people >= DEPOSIT_MIN_PEOPLE && r.status !== "cancelled" && !isOtherCall(r));

/** 받아야 하는데 아직 확인하지 않은 예약 */
export const depositUnpaid = (r: Reservation): boolean => needsDeposit(r) && r.status !== "cancelled" && !r.deposit?.paid && !r.appDeposit;

const toWon = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_WON ? v : undefined);

export function normalizeDeposit(v: unknown): ReservationDeposit | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const p = typeof o.paid === "object" && o.paid !== null ? (o.paid as Record<string, unknown>) : null;
  const amount = toWon(p?.amount);
  const menu = (Array.isArray(o.menu) ? o.menu : []).slice(0, 30).flatMap((x): DepositMenu[] => {
    const m = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    const price = toWon(m.price);
    const qty = toWon(m.qty);
    return typeof m.name === "string" && m.name && price && qty && qty <= MAX_QTY ? [{ name: m.name.slice(0, 40), price, qty }] : [];
  });
  const d: ReservationDeposit = {
    ...(menu.length ? { menu } : {}),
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
