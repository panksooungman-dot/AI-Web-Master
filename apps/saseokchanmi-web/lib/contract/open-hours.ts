/**
 * 자동 새로고침을 돌리는 시간. 저장소(DB)는 요청이 없어야 쉬면서 사용량이 줄기 때문에, 영업시간(10~20시)에
 * 마감 정산 여유를 더한 시간 밖에는 화면이 저절로 다시 읽지 않는다. 처음 열거나 사람이 누를 때는 언제든 읽는다.
 */
const OPEN_MIN = 10 * 60;
const CLOSE_MIN = 20 * 60 + 30;
const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

/** 그 시각이 속한 한국 날짜의 여는 시각(ms). */
export const openedAt = (nowMs: number): number => Math.floor((nowMs + KST_MS) / DAY_MS) * DAY_MS - KST_MS + OPEN_MIN * 60_000;

export function isOpenHours(nowMs: number): boolean {
  const since = nowMs - openedAt(nowMs);
  return since >= 0 && since < (CLOSE_MIN - OPEN_MIN) * 60_000;
}
