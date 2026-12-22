import { describe, expect, it } from "vitest";
import { emptyMonthLock, lockableMonth, lockedMessage, monthsTouched, normalizeMonthLock } from "@/lib/contract/month-lock";

const k = (s: string) => new Date(`${s}:00+09:00`).toISOString();

describe("월 마감 규칙", () => {
  it("이미 끝난 달만 마감할 수 있다(이번 달·미래·형식 오류는 불가)", () => {
    expect(lockableMonth("2026-11", "2026-12-22")).toBe(true);
    expect(lockableMonth("2026-12", "2026-12-22")).toBe(false);
    expect(lockableMonth("2027-01", "2026-12-22")).toBe(false);
    expect(lockableMonth("2026-13", "2026-12-22")).toBe(false);
    expect(lockableMonth(undefined, "2026-12-22")).toBe(false);
  });

  it("기록이 건드리는 달: 보통 그 달, 매달 1일의 퇴근은 전달도 함께", () => {
    expect(monthsTouched(k("2026-11-15T10:00"), "in")).toEqual(["2026-11"]);
    expect(monthsTouched(k("2026-11-15T18:00"), "out")).toEqual(["2026-11"]);
    expect(monthsTouched(k("2026-12-01T00:30"), "out")).toEqual(["2026-11", "2026-12"]);
    expect(monthsTouched(k("2026-12-01T09:00"), "in")).toEqual(["2026-12"]); // 출근은 출근한 달만
    expect(monthsTouched(k("2027-01-01T00:30"), "out")).toEqual(["2026-12", "2027-01"]); // 해를 넘겨도
  });

  it("저장된 값이 없거나 깨져도 안전한 기록으로 맞춘다", () => {
    expect(normalizeMonthLock(null, "2026-11")).toEqual(emptyMonthLock("2026-11"));
    expect(normalizeMonthLock({ locked: "yes", history: "x" }, "2026-11")).toMatchObject({ locked: false, history: [] });
    const n = normalizeMonthLock({ locked: true, history: [{ action: "unlock", at: "a", reason: "r" }, 5, { action: "?", at: 1 }], updatedAt: "t" }, "2026-11");
    expect(n).toMatchObject({ locked: true, updatedAt: "t" });
    expect(n.history).toEqual([{ action: "unlock", at: "a", reason: "r" }, { action: "lock", at: "", reason: "" }]);
  });

  it("안내 문구에 달이 들어간다", () => {
    expect(lockedMessage("2026-11")).toContain("11월");
  });
});
