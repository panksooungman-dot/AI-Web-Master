import { describe, expect, it } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { fullTimes, recommendSeats, seatCapacity, seatLabel, SEATS, seatShares, teamsAt } from "@/lib/contract/seats";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { setReservationSeats } from "@/lib/contract/server/reservations";

const res = (id: string, time: string, o: Partial<Reservation> = {}) => normalizeReservation({ id, status: "confirmed", source: "app", name: id, date: "2027-01-10", time, people: 12, ...o }) as Reservation;

describe("자리 배정", () => {
  it("홀 23개(3번 없음, 8번 제외)와 룸 7개, 모두 134명", () => {
    expect(SEATS.filter((s) => s.zone === "hall")).toHaveLength(23);
    expect(SEATS.some((s) => s.id === "H8")).toBe(false);
    expect(seatCapacity(SEATS.map((s) => s.id))).toBe(134);
    expect(seatLabel(["H4", "R2", "R1"])).toBe("룸1·2, 홀 4");
    expect(seatLabel(["R1", "R2", "R3", "H1", "H2", "H4", "H9", "H10", "H11"])).toBe("룸1~3, 홀 1·2·4·9~11");
  });

  it("배치도: 그 시각에 앉아 있는 팀만", () => {
    const list = [res("a", "12:00"), res("b", "13:59"), res("c", "14:00"), res("d", "12:00", { status: "cancelled" })];
    expect(teamsAt(list, "12:00").map((r) => r.id)).toEqual(["a"]);
    expect(teamsAt(list, "14:00").map((r) => r.id)).toEqual(["b", "c"]);
  });

  it("추천: 작은 팀은 홀 17번부터, 단체는 별관부터, 넘치면 홀에 한데", () => {
    const rec = (people: number, taken: string[] = []) => seatLabel(recommendSeats(people, new Set(taken)));
    expect(rec(3)).toBe("홀 17");
    expect(rec(6)).toBe("홀 17·18");
    expect(rec(6, ["H18", "H16"])).toBe("홀 15·17");
    expect(rec(9)).toBe("룸1·2");
    expect(rec(42)).toBe("룸1~7");
    expect(recommendSeats(46, new Set()).every((id) => id.startsWith("H"))).toBe(true);
    expect(seatCapacity(recommendSeats(46, new Set()))).toBe(48);
    expect(rec(12, ["R1", "R2", "R3", "R4", "R5", "R6"])).toBe("홀 1·2·4");
    expect(seatCapacity(recommendSeats(130, new Set()))).toBeGreaterThanOrEqual(130);
    expect(rec(4, SEATS.map((s) => s.id))).toBe("");
    expect(rec(0)).toBe("");
  });

  it("만석: 남는 자리 8석 이하인 시간. 자리 미정 팀은 테이블 단위로 센다", () => {
    expect(fullTimes([res("a", "12:00", { people: 124 })])).toEqual([]);
    expect(fullTimes([res("a", "12:00", { people: 125 })])).toEqual([{ time: "12:00", left: 6 }]);
    const small = Array.from({ length: 23 }, (_, i) => res(`s${i}`, "12:00", { people: 2 }));
    const group = res("g", "12:00", { people: 42, seats: ["R1", "R2", "R3", "R4", "R5", "R6", "R7"] });
    expect(fullTimes([group, ...small])).toEqual([{ time: "12:00", left: 0 }]);
    expect(fullTimes([res("a", "12:00", { people: 100 }), res("b", "13:00", { people: 40 })])).toEqual([{ time: "13:00", left: -6 }]);
    expect(fullTimes([res("a", "12:00", { people: 100 }), res("b", "14:00", { people: 100 })])).toEqual([]);
  });

  it("두 시간 안에 겹치는 자리는 막고, 그 뒤 시간과 취소 예약 자리는 다시 쓴다", async () => {
    const store = createMemoryStore();
    for (const r of [res("a", "12:00"), res("b", "13:59"), res("c", "14:00"), res("d", "12:00", { status: "cancelled", seats: ["R5"] })]) await store.insertReservation(r);
    const set = (id: string, seats: unknown) => setReservationSeats(store, id, { seats });
    expect((await set("a", ["R2", "R1", "R5"])).status).toBe(200);
    expect((await store.getReservation("a"))?.seats).toEqual(["R1", "R2", "R5"]);
    expect((await set("b", ["R1"])).status).toBe(409);
    expect((await set("c", ["R1"])).status).toBe(200);
    for (const bad of [["H3"], ["H8"], ["R9"], "R1", [1]]) expect((await set("a", bad)).status).toBe(400);
    expect((await set("a", [])).status).toBe(200);
    expect((await store.getReservation("a"))?.seats).toBeUndefined();
    expect((await set("none", [])).status).toBe(404);
  });
});

describe("자리별 인원", () => {
  const counts = (ids: string[], people: number) => [...seatShares(ids, people).values()];
  it("정원 안에서 고르게 나누고 합이 예약 인원과 같다", () => {
    expect(counts(["R1", "R2", "R3", "R4"], 20)).toEqual([5, 5, 5, 5]);
    expect(counts(["R1", "R2"], 10)).toEqual([5, 5]);
    expect(counts(["H17", "R1"], 9)).toEqual([4, 5]);
  });
  it("자리가 모자라면 정원까지만, 인원을 모르면 0", () => {
    expect(counts(["R1"], 20)).toEqual([6]);
    expect(counts(["H17"], 0)).toEqual([0]);
  });
});
