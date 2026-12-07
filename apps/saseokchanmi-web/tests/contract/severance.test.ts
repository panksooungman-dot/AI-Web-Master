import { describe, expect, it } from "vitest";
import { addDaysYmd, computeSeverance, monthDays, severanceMonths, tenureDaysOf, tenureTextOf, type SeveranceMonth } from "@/lib/contract/severance";

const m = (month: string, gross: number, over: Partial<SeveranceMonth> = {}): SeveranceMonth => ({ month, days: monthDays(month), gross, workedMin: 0, source: "confirmed", ...over });

describe("퇴직금 계산: 기간", () => {
  it("계속근로일수는 입사일과 마지막 근로일을 모두 센다(365일부터 1년 이상)", () => {
    expect(tenureDaysOf("2025-01-01", "2025-12-31")).toBe(365);
    expect(tenureDaysOf("2025-01-01", "2026-01-01")).toBe(366);
    expect(tenureDaysOf("2025-01-01", "2025-01-01")).toBe(1);
  });
  it("근속 기간 문구: 년·개월·일, 말일 넘김", () => {
    expect(tenureTextOf("2025-01-01", "2026-03-04")).toBe("1년 2개월 4일");
    expect(tenureTextOf("2025-11-15", "2026-11-14")).toBe("1년");
    expect(tenureTextOf("2025-01-31", "2025-03-15")).toBe("1개월 13일");
    expect(tenureTextOf("2025-01-01", "2025-01-01")).toBe("1일");
  });
  it("평균임금 3개월: 월말 퇴직이면 그 달 포함, 아니면 직전 3개월(연도 넘김 포함)", () => {
    expect(severanceMonths("2026-10-31")).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(severanceMonths("2026-10-15")).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(severanceMonths("2026-01-31")).toEqual(["2025-11", "2025-12", "2026-01"]);
    expect(severanceMonths("2026-01-10")).toEqual(["2025-10", "2025-11", "2025-12"]);
    expect(severanceMonths("2024-02-29")).toEqual(["2023-12", "2024-01", "2024-02"]);
  });
  it("달 일수와 날짜 더하기", () => {
    expect(monthDays("2024-02")).toBe(29);
    expect(monthDays("2026-02")).toBe(28);
    expect(addDaysYmd("2026-10-31", 14)).toBe("2026-11-14");
  });
});

describe("퇴직금 계산: 금액과 대상 여부", () => {
  const months = [m("2026-08", 1_000_000), m("2026-09", 1_000_000), m("2026-10", 1_000_000)];
  it("평균임금 × 30일 × 근속일수 ÷ 365", () => {
    const r = computeSeverance({ start: "2025-01-01", lastDay: "2026-10-31", months, scheduledWeekHours: 20 });
    expect(r.tenureDays).toBe(669);
    expect(r.totalDays).toBe(92);
    expect(r.avgDaily).toBe(Math.round(3_000_000 / 92));
    expect(r.amount).toBe(Math.round(((3_000_000 / 92) * 30 * 669) / 365));
    expect(r.eligible).toBe(true);
    expect(r.payBy).toBe("2026-11-14");
  });
  it("1년 미만이거나 주 15시간 미만이면 대상이 아니다(금액은 참고용으로 계산)", () => {
    expect(computeSeverance({ start: "2026-03-01", lastDay: "2026-10-31", months, scheduledWeekHours: 20 })).toMatchObject({ tenureOk: false, eligible: false });
    const short = computeSeverance({ start: "2025-01-01", lastDay: "2026-10-31", months, scheduledWeekHours: 14.5 });
    expect(short).toMatchObject({ hoursOk: false, eligible: false });
    expect(short.amount).toBeGreaterThan(0);
  });
  it("근무표가 없으면 최근 3개월 실제 근무시간으로 주당 시간을 구하고, 기록이 없으면 대상 여부를 알 수 없다", () => {
    const worked = months.map((x) => ({ ...x, workedMin: 5_300 })); // 3개월 ≈ 265시간 ÷ (92/7주) ≈ 20.2시간
    const r = computeSeverance({ start: "2025-01-01", lastDay: "2026-10-31", months: worked, scheduledWeekHours: null });
    expect(r.weeklyHours).toBeGreaterThan(19);
    expect(r.eligible).toBe(true);
    expect(r.notes.join(" ")).toContain("실제 근무시간 평균");
    expect(computeSeverance({ start: "2025-01-01", lastDay: "2026-10-31", months, scheduledWeekHours: null })).toMatchObject({ weeklyHours: null, hoursOk: null, eligible: null });
  });
  it("확정하지 않은 달이 있으면 예상 금액이라는 안내가 붙고, 퇴직소득세·통상임금 비교는 하지 않는다고 알린다", () => {
    const est = computeSeverance({ start: "2025-01-01", lastDay: "2026-10-31", months: [m("2026-08", 1, { source: "estimate" }), ...months.slice(1)], scheduledWeekHours: 20 });
    const t = est.notes.join(" ");
    expect(t).toContain("예상 금액");
    expect(t).toContain("퇴직소득세");
    expect(t).toContain("통상임금");
    expect(computeSeverance({ start: "2025-01-01", lastDay: "2026-10-31", months, scheduledWeekHours: 20 }).notes.join(" ")).not.toContain("확정하지 않은 달");
  });
});
