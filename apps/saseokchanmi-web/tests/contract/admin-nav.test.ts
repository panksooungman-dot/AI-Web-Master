import { describe, expect, it } from "vitest";
import { activeAdminNav } from "@/lib/contract/admin-nav";

describe("관리자 메뉴 활성 판단", () => {
  it("/admin 정확히 일치할 때만 홈이다", () => {
    expect(activeAdminNav("/admin")).toBe("/admin");
    expect(activeAdminNav("/admin/unknown")).toBeNull();
  });
  it("계약 목록·만들기·수정은 모두 직원 계약 메뉴다", () => {
    for (const p of ["/admin/contracts", "/admin/contracts/new", "/admin/contracts/abc123"]) expect(activeAdminNav(p)).toBe("/admin/contracts");
  });
  it("하위 화면은 해당 메뉴로 묶인다", () => {
    expect(activeAdminNav("/admin/submissions/xyz")).toBe("/admin/submissions");
    expect(activeAdminNav("/admin/clock/summary")).toBe("/admin/clock");
    expect(activeAdminNav("/admin/payroll/slip")).toBe("/admin/payroll");
  });
  it("예약 화면은 예약 메뉴다", () => {
    expect(activeAdminNav("/admin/reservations")).toBe("/admin/reservations");
  });
  it("이름만 비슷한 다른 주소는 묶지 않는다", () => {
    expect(activeAdminNav("/admin/contractsX")).toBeNull();
  });
});
