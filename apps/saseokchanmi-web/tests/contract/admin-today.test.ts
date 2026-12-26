import { describe, expect, it } from "vitest";
import { buildTodaySummary, type TodayInput } from "@/lib/contract/admin-today";
import { normalizeReservation } from "@/lib/contract/reservation";

const NOW = Date.parse("2026-12-06T05:00:00Z");
const base: TodayInput = { reservations: [], today: "2026-12-06", deposits: [], lastIngestAt: new Date(NOW - 5 * 60_000).toISOString(), employees: [], contractStatuses: [], nowMs: NOW };
const pick = (input: TodayInput, key: string) => buildTodaySummary(input).find((i) => i.key === key)!;

describe("관리자 오늘 할 일 요약", () => {
  it("아무 일도 없으면 확인할 일이 없다고(경고 없이) 보여 준다", () => {
    const items = buildTodaySummary(base);
    expect(items.map((i) => i.key)).toEqual(["pending", "visit", "deposit", "receipt", "phone", "clock", "contract"]);
    expect(items.some((i) => i.tone === "warn")).toBe(false);
  });

  it("확인 안 된 입금과 해석 실패 건을 센다", () => {
    const item = pick({ ...base, deposits: [{ confirmedAt: null }, { confirmedAt: "x" }, { confirmedAt: null, unparsed: true }] }, "deposit");
    expect(item.value).toBe("2건");
    expect(item.tone).toBe("warn");
    expect(item.detail).toContain("해석 실패 1건");
  });

  it("현금영수증은 발행 필요(needed)인 건만 센다", () => {
    const item = pick({ ...base, deposits: [{ confirmedAt: "x", receipt: "needed" }, { confirmedAt: "x", receipt: "done" }, { confirmedAt: "x" }] }, "receipt");
    expect(item.value).toBe("1건");
    expect(item.tone).toBe("warn");
  });

  it("폰 신호가 30분 넘게 없으면 끊김 의심, 한 번도 없으면 경고 없이 안내만 한다", () => {
    expect(pick({ ...base, lastIngestAt: new Date(NOW - 45 * 60_000).toISOString() }, "phone")).toMatchObject({ value: "끊김 의심", tone: "warn" });
    expect(pick({ ...base, lastIngestAt: null }, "phone")).toMatchObject({ value: "신호 없음", tone: "neutral" });
    expect(pick(base, "phone")).toMatchObject({ value: "정상", tone: "ok" });
  });

  it("출근 중 직원 수와 퇴근 기록이 빠진 직원을 보여 준다", () => {
    const working = { id: "a", name: "김직원", hasPin: true, status: "in" as const, stale: false, lastAt: new Date(NOW - 90 * 60_000).toISOString() };
    expect(pick({ ...base, employees: [working] }, "clock")).toMatchObject({ value: "1명", tone: "neutral" });
    const missing = { id: "b", name: "이직원", hasPin: true, status: "in" as const, stale: true, lastAt: new Date(NOW - 20 * 3600_000).toISOString() };
    const item = pick({ ...base, employees: [missing] }, "clock");
    expect(item.tone).toBe("warn");
    expect(item.detail).toContain("이직원");
  });

  it("확인할 예약 문의와 오늘·내일 확정 예약을 센다", () => {
    const r = (status: string, date: string, people: number) => normalizeReservation({ id: `${status}-${date}-${people}`, status, source: "manual", date, time: "12:00", people, createdAt: "2026-12-01T00:00:00Z" })!;
    const reservations = [r("pending", "2026-12-06", 2), r("confirmed", "2026-12-06", 4), r("confirmed", "2026-12-07", 10), r("cancelled", "2026-12-06", 8)];
    expect(pick({ ...base, reservations }, "pending")).toMatchObject({ value: "1건", tone: "warn" });
    expect(pick({ ...base, reservations }, "visit")).toMatchObject({ value: "1건 4명", detail: "내일 1건 10명" });
  });

  it("사업주 서명 대기 계약을 센다", () => {
    const item = pick({ ...base, contractStatuses: ["awaiting_owner", "confirmed", "unsubmitted", "awaiting_owner"] }, "contract");
    expect(item.value).toBe("2건");
    expect(item.tone).toBe("warn");
  });
});
