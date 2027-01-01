import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { isExpired, needsCheck } from "@/lib/contract/reservation-calendar";

const r = (over: Partial<Reservation>): Reservation => ({ id: "a", status: "pending", source: "manual", name: "", phone: "", date: "", time: "", people: 0, note: "", raw: "", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", ...over });

describe("방문 날짜가 지난 문의", () => {
  const today = "2027-01-01";
  it("확인 대기에서 뺀다", () => {
    expect(isExpired(r({ date: "2026-12-31" }), today)).toBe(true);
    expect(needsCheck(r({ date: "2026-12-31" }), today)).toBe(false);
  });
  it("오늘 이후이거나 날짜를 모르면 남긴다", () => {
    for (const date of ["2027-01-01", "2027-01-02", ""]) expect(needsCheck(r({ date }), today)).toBe(true);
  });
  it("지난 확정 예약은 해당하지 않는다", () => {
    expect(isExpired(r({ status: "confirmed", date: "2026-12-31" }), today)).toBe(false);
  });
});
