import { describe, expect, it } from "vitest";
import { countsText, kitchenCheck, sumCounts, teamCounts } from "@/lib/contract/kitchen";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { MENU_PRICES } from "@/lib/contract/reservation-deposit";

const res = (people: number, menu: [string, number][]) =>
  normalizeReservation({ id: "a", status: "confirmed", people, deposit: { menu: menu.map(([name, qty]) => ({ name, qty, price: 1000 })) } }) as Reservation;
const text = (people: number, menu: [string, number][]) => countsText(teamCounts(res(people, menu)));

describe("주방 준비량", () => {
  it("조기 1인 1마리, 가자미는 2인 1마리(올림)", () => {
    expect(text(3, [["제육 + 조기·가자미 정식", 3]])).toBe("조기 3마리 · 가자미 2마리 · 제육 3인분");
    expect(text(4, [["제육 + 조기·가자미 정식", 4]])).toBe("조기 4마리 · 가자미 2마리 · 제육 4인분");
    expect(text(3, [["명태 양념구이 + 조기·가자미 정식", 3]])).toBe("조기 3마리 · 가자미 2마리 · 코다리 2마리");
    expect(text(3, [["LA갈비 + 조기·가자미 정식", 3]])).toBe("조기 3마리 · 가자미 2마리 · LA갈비 6대");
  });

  it("추가 메뉴 1개는 2인분, 솥밥은 그릇 수", () => {
    expect(text(2, [["LA갈비", 1], ["고등어", 1], ["명태 양념구이", 2], ["제육", 1], ["솥밥", 3]])).toBe("코다리 2마리 · 고등어 1마리 · LA갈비 4대 · 제육 2인분 · 솥밥 추가 3그릇");
  });

  it("팀마다 올려서 합친다", () => {
    const three = res(3, [["고등어 + 조기·가자미 정식", 3]]);
    expect(countsText(sumCounts([three, three]))).toBe("조기 6마리 · 가자미 4마리 · 고등어 4마리");
  });

  it("다시 확인: 메뉴 미정, 인원과 인분이 다름", () => {
    expect(kitchenCheck(res(4, []))).toBe("메뉴 미정");
    expect(kitchenCheck(res(30, [["더덕 + 제육 정식", 28], ["제육", 1]]))).toBe("30명인데 정식은 28인분");
    expect(kitchenCheck(res(4, [["더덕 + 제육 정식", 4]]))).toBe("");
  });

  it("메뉴판의 모든 메뉴에 준비량이 있다", () => {
    for (const m of MENU_PRICES) expect(text(2, [[m.name, 2]]), m.name).not.toBe("");
  });
});
