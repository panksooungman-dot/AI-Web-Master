import { describe, expect, it } from "vitest";
import { payslipShareText } from "@/lib/contract/payslip-share";

describe("직원 안내 문구", () => {
  const base = { biz: "사색찬미한정식", name: "홍길동", month: "2026-10", payDate: "2026-11-10", url: "https://example.com/payslip/abc" };
  it("월·지급일·링크·PIN 안내를 담고 금액은 넣지 않는다", () => {
    const t = payslipShareText(base);
    expect(t).toContain("[사색찬미한정식] 홍길동님, 10월 급여명세서가 확정되었습니다.");
    expect(t).toContain("지급일은 11월 10일입니다.");
    expect(t).toContain("PIN 숫자 4자리");
    expect(t.endsWith("https://example.com/payslip/abc")).toBe(true);
    expect(t).not.toMatch(/원/);
  });
  it("지급일 형식이 아니거나 상호가 없으면 그 부분만 뺀다", () => {
    const t = payslipShareText({ ...base, biz: "", payDate: "" });
    expect(t).toContain("[급여명세서] 홍길동님");
    expect(t).not.toContain("지급일은");
  });
});
