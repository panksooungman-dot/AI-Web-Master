import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig, effectiveMinWage, officialMinWage, wageCalcSummary } from "@/lib/contract";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { loadSettings } from "@/lib/contract/server/service";
import type { ContractStore } from "@/lib/contract/server/store";

describe("법정 최저시급(연도별)", () => {
  it("2027-01-01부터 10,700원, 그 전에는 2026년 10,320원이다", () => {
    expect(officialMinWage("2026-12-31")).toEqual({ year: 2026, wage: 10320 });
    expect(officialMinWage("2027-01-01")).toEqual({ year: 2027, wage: 10700 });
    expect(officialMinWage("2027-12-31")).toEqual({ year: 2027, wage: 10700 });
    expect(officialMinWage("2025-06-01").wage).toBe(10320); // 가장 이른 값보다 앞선 날짜
  });

  it("저장된 값이 법정 최저시급이면 날짜에 맞게 바뀌고, 직접 정한 다른 값은 그대로다", () => {
    expect(effectiveMinWage(10320, "2026-12-31")).toBe(10320);
    expect(effectiveMinWage(10320, "2027-01-01")).toBe(10700); // 2026년에 저장해 둔 값도 2027년에는 새 값
    expect(effectiveMinWage(10700, "2026-12-31")).toBe(10320);
    expect(effectiveMinWage(11000, "2027-01-01")).toBe(11000);
    expect(effectiveMinWage(0, "2027-01-01")).toBe(10700);
  });
});

describe("공통 설정의 최저시급", () => {
  let store: ContractStore;
  beforeEach(() => {
    store = createMemoryStore();
  });

  it("저장된 설정이 없으면 날짜에 맞는 법정 값을 돌려준다", async () => {
    expect((await loadSettings(store, "2026-12-01")).minWage).toBe(10320);
    expect((await loadSettings(store, "2027-01-01")).minWage).toBe(10700);
  });

  it("2026년 값(10,320원)으로 저장돼 있어도 2027년 달에는 10,700원이고 2026년 달에는 그대로다", async () => {
    const cur = await loadSettings(store, "2026-12-01");
    await store.putSettings({ ...cur, minWage: 10320, updatedAt: "2026-12-01T00:00:00.000Z" });
    expect((await loadSettings(store, "2026-12-01")).minWage).toBe(10320);
    expect((await loadSettings(store, "2027-01-01")).minWage).toBe(10700);
  });

  it("사업주가 직접 정한 값(10,500원)은 해가 바뀌어도 유지된다", async () => {
    const cur = await loadSettings(store, "2026-12-01");
    await store.putSettings({ ...cur, minWage: 10500, updatedAt: "2026-12-01T00:00:00.000Z" });
    expect((await loadSettings(store, "2027-01-01")).minWage).toBe(10500);
  });
});

describe("임금 계산 경고", () => {
  const hourly = (wage: string) => buildConfig(null, { type: "hourly", wage });
  it("시급 10,500원은 2026년 기준으로는 괜찮고 2027년 기준(10,700원)으로는 경고한다", () => {
    expect(wageCalcSummary(hourly("10500"), effectiveMinWage(10320, "2026-12-31")).warning).toBeUndefined();
    expect(wageCalcSummary(hourly("10500"), effectiveMinWage(10320, "2027-01-01")).warning).toContain("10,700원");
  });
});
