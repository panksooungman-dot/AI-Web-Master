import { describe, expect, it } from "vitest";
import { defaultPayrollSettings, parsePayrollInput, parsePayrollSettings } from "@/lib/contract/server/payroll";

describe("가산수당 시간 입력 검증", () => {
  it("없거나 비어 있으면 hours를 넣지 않는다(연장은 자동 감지)", () => {
    expect(parsePayrollInput({}).ok && (parsePayrollInput({}) as { value: { hours?: unknown } }).value.hours).toBeFalsy();
    const r = parsePayrollInput({ hours: { overtime: "", night: null } });
    expect(r.ok && r.value.hours).toBeUndefined();
  });
  it("숫자(시간)를 받아 분 단위로 정리하고, 0은 '자동 감지 끄기'로 보존한다", () => {
    const r = parsePayrollInput({ hours: { overtime: 0, night: "2.5", holiday: 1.25 } });
    expect(r.ok && r.value.hours).toEqual({ overtime: 0, night: 2.5, holiday: 1.25 });
  });
  it("음수·너무 큰 값·숫자가 아닌 값은 거부한다", () => {
    for (const bad of [-1, 301, "abc", NaN]) expect(parsePayrollInput({ hours: { night: bad } }).ok).toBe(false);
    expect(parsePayrollInput({ hours: "x" }).ok).toBe(false);
  });
});

describe("연장·야간·휴일 수당 선택 입력", () => {
  it("명세서 입력의 premium은 true/false일 때만 받는다", () => {
    expect(parsePayrollInput({ premium: true }).ok && (parsePayrollInput({ premium: true }) as { value: { premium?: boolean } }).value.premium).toBe(true);
    const off = parsePayrollInput({ premium: false });
    expect(off.ok && off.value.premium).toBe(false);
    const none = parsePayrollInput({ premium: "yes" });
    expect(none.ok && "premium" in none.value).toBe(false);
  });
  it("급여 설정은 기본이 꺼짐이고, 보낸 값만 바꾼다", () => {
    const cur = defaultPayrollSettings();
    expect(cur.premiumPay).toBe(false);
    const on = parsePayrollSettings({ premiumPay: true }, cur);
    expect(on.ok && on.value.premiumPay).toBe(true);
    const keep = parsePayrollSettings({ deductBreak: false }, { ...cur, premiumPay: true });
    expect(keep.ok && keep.value.premiumPay).toBe(true);
    expect(parsePayrollSettings({ premiumPay: "x" }, cur).ok).toBe(false);
  });
});

describe("수당 배율 선택 입력", () => {
  it("명세서 입력의 premiumRate는 1 또는 1.5만 받는다", () => {
    const ok = parsePayrollInput({ premiumRate: 1 });
    expect(ok.ok && ok.value.premiumRate).toBe(1);
    const legal = parsePayrollInput({ premiumRate: 1.5 });
    expect(legal.ok && legal.value.premiumRate).toBe(1.5);
    const bad = parsePayrollInput({ premiumRate: 2 });
    expect(bad.ok && "premiumRate" in bad.value).toBe(false);
  });
  it("급여 설정의 기본 배율은 1.5배이고, 1.0배·1.5배만 저장하며 보내지 않으면 유지한다", () => {
    const cur = defaultPayrollSettings();
    expect(cur.premiumRate).toBe(1.5);
    const one = parsePayrollSettings({ premiumRate: 1 }, cur);
    expect(one.ok && one.value.premiumRate).toBe(1);
    const keep = parsePayrollSettings({ premiumPay: true }, { ...cur, premiumRate: 1 });
    expect(keep.ok && keep.value.premiumRate).toBe(1);
    expect(parsePayrollSettings({ premiumRate: 2 }, cur).ok).toBe(false);
    expect(parsePayrollSettings({ premiumRate: "1.5" }, cur).ok).toBe(false);
  });
});

describe("결근 공제 입력", () => {
  it("켜짐·주휴 공제·휴무 날짜를 받아 정리하고, 날짜는 중복 없이 정렬한다", () => {
    const r = parsePayrollInput({ absence: { enabled: true, weeklyHoliday: false, leaveDates: ["2026-11-12", "2026-11-05", "2026-11-05"] } });
    expect(r.ok && r.value.absence).toEqual({ enabled: true, weeklyHoliday: false, leaveDates: ["2026-11-05", "2026-11-12"] });
  });
  it("임금 지급일도 존재하지 않는 날짜면 오류 없이 거부한다", () => {
    expect(parsePayrollInput({ payDate: "2026-13-40" }).ok).toBe(false);
  });
  it("비어 있으면 넣지 않고, 잘못된 날짜·너무 많은 날짜는 거부한다", () => {
    const none = parsePayrollInput({ absence: {} });
    expect(none.ok && "absence" in none.value).toBe(false);
    expect(parsePayrollInput({ absence: { leaveDates: ["2026-13-40"] } }).ok).toBe(false);
    expect(parsePayrollInput({ absence: { leaveDates: Array.from({ length: 41 }, (_, i) => `2026-11-${String((i % 28) + 1).padStart(2, "0")}`) } }).ok).toBe(false);
    expect(parsePayrollInput({ absence: "x" }).ok).toBe(false);
  });
  it("급여 설정의 결근 공제 기본값은 꺼짐이고 보낸 값만 바꾼다", () => {
    const cur = defaultPayrollSettings();
    expect(cur.absenceDeduct).toBe(false);
    const on = parsePayrollSettings({ absenceDeduct: true }, cur);
    expect(on.ok && on.value.absenceDeduct).toBe(true);
    const keep = parsePayrollSettings({ premiumPay: true }, { ...cur, absenceDeduct: true });
    expect(keep.ok && keep.value.absenceDeduct).toBe(true);
    expect(parsePayrollSettings({ absenceDeduct: "x" }, cur).ok).toBe(false);
  });
});
