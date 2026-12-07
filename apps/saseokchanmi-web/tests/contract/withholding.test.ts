import { describe, expect, it } from "vitest";
import type { PayStatement } from "@/lib/contract/payroll";
import { dueDateOf, withholdingCsv, withholdingSummary } from "@/lib/contract/withholding";

const st = (gross: number, incomeTax: number, localTax: number): PayStatement =>
  ({
    month: "2026-10",
    earnings: [],
    deductions: [
      ...(incomeTax ? [{ key: "incomeTax", label: "소득세", amount: incomeTax, basis: "" }] : []),
      ...(localTax ? [{ key: "localTax", label: "지방소득세", amount: localTax, basis: "" }] : []),
      { key: "pension", label: "국민연금", amount: 5000, basis: "" },
    ],
    gross,
    deductionTotal: 0,
    net: 0,
    work: { workedMin: 0, workedDays: 0, scheduledMin: null, deductBreak: false },
    blocking: [],
    errors: [],
    notes: [],
  }) as PayStatement;

describe("원천세 월 요약", () => {
  const list = [
    { name: "홍길동", month: "2026-10", payDate: "2026-11-10", statement: st(1_000_000, 30_000, 3_000) },
    { name: "김철수", month: "2026-10", payDate: "2026-11-10", statement: st(500_000, 15_000, 1_500) },
    { name: "이영희", month: "2026-10", payDate: "2026-11-10", statement: st(400_000, 0, 0) }, // 면제
  ];
  it("소득세·지방소득세만 모으고(다른 공제는 제외) 직원 이름순으로 정렬한다", () => {
    const s = withholdingSummary(list);
    expect(s.rows.map((r) => r.name)).toEqual(["김철수", "이영희", "홍길동"]);
    expect(s.incomeTax).toBe(45_000);
    expect(s.localTax).toBe(4_500);
    expect(s.total).toBe(49_500);
    expect(s.rows.find((r) => r.name === "이영희")).toMatchObject({ incomeTax: 0, localTax: 0, total: 0 });
  });
  it("납부 기한은 지급일이 속한 달의 다음 달 10일이다(12월 지급은 이듬해 1월)", () => {
    expect(dueDateOf("2026-11-10")).toBe("2026-12-10");
    expect(dueDateOf("2026-12-31")).toBe("2027-01-10");
    expect(dueDateOf("")).toBe("");
    const s = withholdingSummary([...list, { name: "박민수", month: "2026-11", payDate: "2026-12-05", statement: st(100_000, 3_000, 300) }]);
    expect(s.due).toEqual([
      { payMonth: "2026-11", date: "2026-12-10" },
      { payMonth: "2026-12", date: "2027-01-10" },
    ]);
  });
  it("CSV: 머리글·직원별 행·합계 행", () => {
    const csv = withholdingCsv(withholdingSummary(list)).trim().split("\r\n");
    expect(csv[0]).toBe("직원,귀속 월,지급일,총지급액,소득세,지방소득세,원천징수 합계");
    expect(csv[1]).toBe("김철수,2026-10,2026-11-10,500000,15000,1500,16500");
    expect(csv.at(-1)).toBe("합계,,,1900000,45000,4500,49500");
  });
  it("직원이 없으면 합계 행 없이 머리글만", () => {
    expect(withholdingCsv(withholdingSummary([])).trim().split("\r\n")).toHaveLength(1);
  });
});
