import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { buildReservationMonth, shiftMonth } from "@/lib/contract/reservation-calendar";

const r = (over: Partial<Reservation>): Reservation => ({
  id: "id",
  status: "confirmed",
  source: "manual",
  name: "",
  phone: "",
  date: "2027-01-02",
  time: "12:00",
  people: 4,
  note: "",
  raw: "",
  createdAt: "2026-12-23T00:00:00.000Z",
  updatedAt: "2026-12-23T00:00:00.000Z",
  ...over,
});

describe("예약 달력", () => {
  it("월요일부터 시작하는 주 단위로 채운다", () => {
    // 2027-01-01은 금요일
    const { weeks } = buildReservationMonth("2027-01", []);
    expect(weeks[0].map((d) => d?.day ?? null)).toEqual([null, null, null, null, 1, 2, 3]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("날짜별로 시간 순서로 모으고, 인원은 확정 예약만 더한다", () => {
    const m = buildReservationMonth("2027-01", [
      r({ id: "b", time: "18:00", people: 10 }),
      r({ id: "a", time: "11:30", people: 4 }),
      r({ id: "p", status: "pending", time: "13:00", people: 30 }),
      r({ id: "c", status: "cancelled", people: 99 }),
      r({ id: "none", date: "" }),
      r({ id: "other", date: "2027-02-02" }),
    ]);
    const day = m.weeks.flat().find((d) => d?.date === "2027-01-02");
    expect(day?.items.map((x) => x.id)).toEqual(["a", "p", "b"]);
    expect(day).toMatchObject({ confirmed: 2, pending: 1, people: 14 });
    expect(m).toMatchObject({ confirmed: 2, pending: 1, people: 14 });
  });

  it("해를 넘겨 달을 옮긴다", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});
