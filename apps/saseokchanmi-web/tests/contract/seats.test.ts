import { describe, expect, it } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { seatCapacity, seatLabel, SEATS } from "@/lib/contract/seats";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { setReservationSeats } from "@/lib/contract/server/reservations";

const res = (id: string, time: string, o: Partial<Reservation> = {}) => normalizeReservation({ id, status: "confirmed", source: "app", name: id, date: "2027-01-10", time, people: 12, ...o }) as Reservation;

describe("자리 배정", () => {
  it("홀 23개(3번 없음, 8번 제외)와 룸 7개, 모두 134명", () => {
    expect(SEATS.filter((s) => s.zone === "hall")).toHaveLength(23);
    expect(SEATS.some((s) => s.id === "H8")).toBe(false);
    expect(seatCapacity(SEATS.map((s) => s.id))).toBe(134);
    expect(seatLabel(["H4", "R2", "R1"])).toBe("룸1·2, 홀 4");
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
