import { describe, expect, it } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { sameDayDuplicates } from "@/lib/contract/reservation-followup";

const res = (id: string, o: Partial<Reservation> = {}) => normalizeReservation({ id, status: "confirmed", phone: "010-1111-2222", date: "2027-01-10", time: "12:00", people: 40, ...o }) as Reservation;

describe("중복 의심", () => {
  it("같은 날 같은 번호의 남은 예약만 표시한다", () => {
    const list = [res("a"), res("b", { source: "app", phone: "01011112222", time: "12:30" }), res("c", { date: "2027-01-11" }), res("d", { status: "cancelled" }), res("e", { phone: "010-3333-4444" })];
    expect(sameDayDuplicates(list, list[0]).map((r) => r.id)).toEqual(["b"]);
    for (const other of list.slice(2)) expect(sameDayDuplicates(list, other)).toEqual([]);
    expect(sameDayDuplicates([res("x", { phone: "" }), res("y", { phone: "" })], res("x", { phone: "" }))).toEqual([]);
  });
});
