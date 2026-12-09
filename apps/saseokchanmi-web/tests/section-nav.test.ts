import { describe, expect, it } from "vitest";
import { HOME_SECTION_NAV, itemOwnsSection, pickActiveIndex } from "@/lib/section-nav";

describe("홈 화면 구역 점 메뉴", () => {
  it("읽는 위치를 지난 마지막 구역이 현재 구역이다", () => {
    expect(pickActiveIndex([0, 600, 1200, 1800], 300)).toBe(0);
    expect(pickActiveIndex([-200, 400, 1000, 1600], 300)).toBe(0);
    expect(pickActiveIndex([-900, -300, 250, 1000], 300)).toBe(2);
    expect(pickActiveIndex([-2000, -1500, -900, -300], 300)).toBe(3);
  });

  it("아직 어느 구역에도 닿지 않았거나 구역을 찾지 못하면 첫 구역", () => {
    expect(pickActiveIndex([500, 1100], 300)).toBe(0);
    expect(pickActiveIndex([], 300)).toBe(0);
    expect(pickActiveIndex([Number.POSITIVE_INFINITY], 300)).toBe(0);
  });

  it("점 하나가 구역 여러 개를 가리켜도, 그중 어느 구역에서든 켜진다", () => {
    const ids = HOME_SECTION_NAV.flatMap((i) => i.ids);
    const local = HOME_SECTION_NAV.find((i) => i.label === "광탄·파주")!;
    expect(itemOwnsSection(local, ids, ids.indexOf("home-local"))).toBe(true);
    expect(itemOwnsSection(local, ids, ids.indexOf("home-tour"))).toBe(true);
    expect(itemOwnsSection(local, ids, ids.indexOf("home-review"))).toBe(false);
  });

  it("점마다 이름이 있고, 구역 id가 중복되지 않으며, 홈 화면 섹션 순서와 같다", () => {
    const ids = HOME_SECTION_NAV.flatMap((i) => i.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(HOME_SECTION_NAV.every((i) => i.label.length > 0 && i.ids.length > 0)).toBe(true);
    expect(ids).toEqual(["home-top", "home-menu", "home-space", "home-occasion", "home-local", "home-tour", "home-review", "home-location", "home-reserve"]);
  });
});
