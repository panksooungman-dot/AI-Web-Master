import { kst } from "../clock-sheet";
import type { Reservation } from "../reservation";
import { menuTotal, MENU_PRICES } from "../reservation-deposit";
import type { ContractStore } from "./store";

/** 화면을 시험해 보는 가짜 예약. id가 이 말로 시작하는 것만 지운다. */
export const TEST_ID = "test-";
// 휴대전화 번호가 아니어서 확정 안내·전날 안내가 나가지 않는다.
const PHONE = "000-0000-0001";

export async function removeTestData(store: ContractStore): Promise<number> {
  let removed = 0;
  for (const r of await store.listReservations()) if (r.id.startsWith(TEST_ID) && (await store.deleteReservation(r.id))) removed++;
  return removed;
}

/** 업데이트 표시가 있는 예약 하나, 예약금 미입금 예약 하나를 2주 뒤 날짜로 넣는다. 다시 누르면 새로 넣는다. */
export async function addTestData(store: ContractStore, now: Date = new Date()): Promise<number> {
  await removeTestData(store);
  const at = now.toISOString();
  const date = new Date(Date.parse(`${kst(at).date}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  const menu = (qty: number) => [{ name: MENU_PRICES[0].name, price: MENU_PRICES[0].price, qty }];
  const base = { status: "confirmed", source: "phone", phone: PHONE, date, raw: "", createdAt: at, updatedAt: at } as const;
  const items: Reservation[] = [
    {
      ...base,
      id: `${TEST_ID}update`,
      name: "[시험] 김단체",
      time: "12:00",
      people: 30,
      note: "시험 데이터",
      deposit: { menu: menu(35), estimate: menuTotal(menu(35)), due: 100_000 },
      followUps: [{ id: `${TEST_ID}call`, at, summary: "메뉴 결정, 인원 35명, 예약금 10만 원", filled: ["메뉴", "예약금"], changes: { people: 35 } }],
    },
    { ...base, id: `${TEST_ID}unpaid`, name: "[시험] 이모임", phone: "000-0000-0002", time: "18:00", people: 40, note: "시험 데이터", deposit: { menu: menu(40), estimate: menuTotal(menu(40)) } },
  ];
  for (const r of items) await store.insertReservation(r);
  return items.length;
}
