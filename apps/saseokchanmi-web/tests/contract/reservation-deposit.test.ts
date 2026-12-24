import { describe, expect, it } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { depositDue, depositHint, depositUnpaid, MENU_PRICES, menuSum, needsDeposit } from "@/lib/contract/reservation-deposit";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { setReservationDeposit } from "@/lib/contract/server/reservations";

const res = (o: Partial<Reservation> = {}) => normalizeReservation({ id: "r1", status: "confirmed", source: "app", name: "김단체", date: "2027-01-10", time: "12:00", people: 30, ...o }) as Reservation;

describe("예약금", () => {
  it("30명 이상에만 표시하고 취소 예약은 미입금으로 세지 않는다", () => {
    expect(needsDeposit(res())).toBe(true);
    expect(needsDeposit(res({ people: 29 }))).toBe(false);
    expect(depositUnpaid(res({ status: "cancelled" }))).toBe(false);
    expect(depositUnpaid(res({ people: 20, deposit: { due: 50_000 } }))).toBe(true);
  });
  it("총액의 10%를 받되 직접 정한 금액이 먼저다", () => {
    expect(depositDue({ estimate: 900_000 })).toBe(90_000);
    expect(depositDue({ estimate: 900_000, due: 100_000 })).toBe(100_000);
    expect(depositDue(undefined)).toBe(0);
  });
  it("메뉴와 인분 수로 총액을 매기고 가격은 서버가 정한다", async () => {
    const store = createMemoryStore();
    await store.insertReservation(res());
    const [a, b] = ["제육 + 조기·가자미 정식", "LA갈비 + 조기·가자미 정식"];
    expect(MENU_PRICES.find((m) => m.name === a)?.price).toBe(20_000);
    await setReservationDeposit(store, "r1", { paid: 100_000 });
    expect((await setReservationDeposit(store, "r1", { menu: [{ name: a, qty: 30, price: 1 }, { name: b, qty: 10 }] })).status).toBe(200);
    expect((await store.getReservation("r1"))?.deposit).toMatchObject({ estimate: 880_000, paid: { amount: 100_000 } });
    for (const menu of [[{ name: "없는 메뉴", qty: 1 }], [{ name: a, qty: 0 }], [], [{ name: a, qty: 1 }, { name: a, qty: 2 }]])
      expect((await setReservationDeposit(store, "r1", { menu })).status).toBe(400);
    await setReservationDeposit(store, "r1", { menu: null, estimate: 500_000 });
    expect((await store.getReservation("r1"))?.deposit).toMatchObject({ estimate: 500_000 });
    expect((await store.getReservation("r1"))?.deposit?.menu).toBeUndefined();
  });
  it("여러 예약의 메뉴별 인분을 메뉴판 순서로 더한다", () => {
    const [a, b] = MENU_PRICES;
    const m = (name: string, qty: number) => ({ name, price: 1, qty });
    expect(menuSum([res({ deposit: { menu: [m(b.name, 2), m(a.name, 30)] } }), res({ deposit: { menu: [m(a.name, 5)] } }), res()])).toEqual([
      { name: a.name, qty: 35 },
      { name: b.name, qty: 2 },
    ]);
  });
  it("이름이 같은 입금 문자만 알려 준다", () => {
    const list = [{ depositor: "김 단체", amount: 90_000 }];
    expect(depositHint(res(), list)?.amount).toBe(90_000);
    expect(depositHint(res({ name: "이손님" }), list)).toBeNull();
    expect(depositHint(res({ name: "" }), [{ depositor: "", amount: 1 }])).toBeNull();
  });
  it("금액 저장, 입금 확인, 취소가 앱 예약에도 남는다", async () => {
    const store = createMemoryStore();
    await store.insertReservation(res());
    const get = async () => (await store.getReservation("r1"))?.deposit;
    expect((await setReservationDeposit(store, "r1", { estimate: 900_000 })).status).toBe(200);
    await setReservationDeposit(store, "r1", { paid: 90_000 });
    expect(await get()).toMatchObject({ estimate: 900_000, paid: { amount: 90_000 } });
    await setReservationDeposit(store, "r1", { paid: null });
    expect(await get()).toEqual({ estimate: 900_000 });
    await setReservationDeposit(store, "r1", { estimate: null, due: null });
    expect(await get()).toBeUndefined();
    for (const bad of [{}, { paid: -1 }, { paid: 1.5 }, { due: "5" }]) expect((await setReservationDeposit(store, "r1", bad)).status).toBe(400);
    expect((await setReservationDeposit(store, "none", { paid: 1 })).status).toBe(404);
  });
});
