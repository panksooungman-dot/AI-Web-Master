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
