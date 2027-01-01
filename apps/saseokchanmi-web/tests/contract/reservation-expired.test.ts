import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { isExpired, needsCheck, receivedStamp } from "@/lib/contract/reservation-calendar";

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

describe("내용 없는 오래된 통화", () => {
  const today = "2027-01-08";
  const call = (createdAt: string, over: Partial<Reservation> = {}) => r({ source: "phone", createdAt, ...over });
  it("7일이 지나면 확인 대기에서 뺀다(한국 날짜 기준)", () => {
    expect(needsCheck(call("2027-01-01T03:00:00Z"), today)).toBe(false);
    expect(needsCheck(call("2027-01-01T16:00:00Z"), today)).toBe(true); // 한국 1/2
  });
  it("내용이 있는 통화나 직접 입력은 옮기지 않는다", () => {
    expect(needsCheck(call("2026-12-01T00:00:00Z", { raw: "받아쓴 글" }), today)).toBe(true);
    expect(needsCheck(r({ createdAt: "2026-12-01T00:00:00Z" }), today)).toBe(true);
  });
  it("받은 시각을 한국 시간으로 적는다", () => {
    expect(receivedStamp(call("2027-01-01T05:20:00Z"))).toBe("1/1 14:20 통화");
  });
});
