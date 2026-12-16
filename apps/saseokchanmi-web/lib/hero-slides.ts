/** 슬라이드 번호를 처음과 끝이 이어지도록 돌린다(-1은 맨 뒤, n은 맨 앞). */
export function wrapSlideIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

/** 가로로 밀어 넘기는 칸의 스크롤 위치로 지금 보이는 슬라이드 번호를 구한다. */
export function slideIndexFromScroll(scrollLeft: number, slideWidth: number, count: number): number {
  if (slideWidth <= 0 || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(scrollLeft / slideWidth)));
}
