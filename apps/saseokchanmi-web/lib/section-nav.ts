/** 화면 오른쪽 구역 이동 점 메뉴(홈 화면)에서 쓰는 순수 함수. */

export interface SectionNavItem {
  /** 점에 마우스를 올리거나 현재 구역일 때 보이는 이름 */
  label: string;
  /** 이 점이 가리키는 구역 id들. 첫 번째 id로 이동하고, 이 중 어느 구역에 있어도 이 점이 켜진다. */
  ids: readonly string[];
}

/** 홈 화면 구역 순서(app/page.tsx의 섹션 순서와 같아야 한다). */
export const HOME_SECTION_NAV: readonly SectionNavItem[] = [
  { label: "사색찬미", ids: ["home-top"] },
  { label: "대표 한정식", ids: ["home-menu"] },
  { label: "매장 공간", ids: ["home-space"] },
  { label: "모임 안내", ids: ["home-occasion"] },
  { label: "광탄·파주", ids: ["home-local", "home-tour"] },
  { label: "고객 후기", ids: ["home-review"] },
  { label: "오시는 길", ids: ["home-location", "home-reserve"] },
];

/**
 * 읽는 위치(line, 화면 위에서부터의 거리)를 지난 마지막 구역의 번호.
 * tops는 위에서 아래 순서로 놓인 각 구역의 화면 기준 윗변 위치. 아직 어느 구역에도 닿지 않았으면 0.
 */
export function pickActiveIndex(tops: readonly number[], line: number): number {
  let active = 0;
  tops.forEach((top, i) => {
    if (top <= line) active = i;
  });
  return active;
}

/** 점 하나가 가리키는 구역들 중 현재 구역(sectionIndex)이 있으면 true. */
export function itemOwnsSection(item: SectionNavItem, sectionIds: readonly string[], sectionIndex: number): boolean {
  const id = sectionIds[sectionIndex];
  return id !== undefined && item.ids.includes(id);
}
