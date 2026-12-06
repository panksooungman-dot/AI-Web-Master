import { describe, expect, it } from "vitest";
import { matchesQuery } from "@/lib/contract/list-filter";
import { shiftMonth } from "@/lib/contract/month";

describe("목록 검색", () => {
  it("빈 검색어는 모두 통과한다", () => {
    expect(matchesQuery("", "홍길동")).toBe(true);
    expect(matchesQuery("   ", "홍길동")).toBe(true);
  });
  it("부분 일치, 공백·대소문자 무시", () => {
    expect(matchesQuery("길동", "홍길동")).toBe(true);
    expect(matchesQuery("홍 길동", "홍길동")).toBe(true);
    expect(matchesQuery("KIM", "kim minsu")).toBe(true);
    expect(matchesQuery("박", "홍길동")).toBe(false);
  });
  it("여러 항목 중 하나라도 맞으면 통과하고 빈 값은 무시한다", () => {
    expect(matchesQuery("010", "홍길동", "010-1234-5678")).toBe(true);
    expect(matchesQuery("x", null, undefined, "")).toBe(false);
  });
});

describe("월 이동", () => {
  it("앞뒤로 한 달씩 옮긴다", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-05", -1)).toBe("2026-04");
  });
  it("잘못된 형식은 그대로 둔다", () => {
    expect(shiftMonth("2026-13", 1)).toBe("2026-13");
    expect(shiftMonth("", 1)).toBe("");
  });
});
