import { describe, expect, it } from "vitest";
import { slideIndexFromScroll, wrapSlideIndex } from "@/lib/hero-slides";

describe("배너 슬라이드 번호", () => {
  it("처음과 끝이 이어지게 돌린다", () => {
    expect(wrapSlideIndex(0, 4)).toBe(0);
    expect(wrapSlideIndex(4, 4)).toBe(0);
    expect(wrapSlideIndex(-1, 4)).toBe(3);
    expect(wrapSlideIndex(5, 4)).toBe(1);
    expect(wrapSlideIndex(3, 0)).toBe(0);
  });

  it("스크롤 위치로 지금 보이는 슬라이드를 구하고 범위를 넘지 않는다", () => {
    expect(slideIndexFromScroll(0, 1000, 4)).toBe(0);
    expect(slideIndexFromScroll(1010, 1000, 4)).toBe(1);
    expect(slideIndexFromScroll(1600, 1000, 4)).toBe(2); // 반 넘게 넘어가면 다음 장으로 본다
    expect(slideIndexFromScroll(99999, 1000, 4)).toBe(3);
    expect(slideIndexFromScroll(-50, 1000, 4)).toBe(0);
    expect(slideIndexFromScroll(500, 0, 4)).toBe(0);
  });
});
