import { dowLabel, type Reservation } from "./reservation";

/** 손님에게 보내는 예약 안내 글. 서버가 보내고, 화면은 보내기 전에 같은 글을 보여 준다. */
export type NoticeKind = "confirm" | "remind" | "deposit";

/** 문자로 보낼 때: 내일 방문이면 전날 안내, 그 밖에는 확정 안내 */
export const smsKind = (date: string, today: string): NoticeKind => (date === new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) ? "remind" : "confirm");

export const visitDate = (ymd: string) => `${ymd.slice(0, 4)}년 ${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8))}일 (${dowLabel(ymd)})`;

export function noticeText(kind: NoticeKind, r: Pick<Reservation, "date" | "time" | "people">): string {
  // 예약금 확인 안내는 앱에서 승인받은 템플릿과 같은 글이다.
  if (kind === "deposit")
    return ["[사색찬미한정식] 예약금이 확인되었습니다.", "", `방문일: ${visitDate(r.date)} ${r.time}`, `인원: ${r.people}명`, "", "예약이 확정되었습니다. 방문 전 다시 연락드리겠습니다.", "문의 031-945-8004"].join("\n");
  return [
    kind === "confirm" ? "[사색찬미한정식] 예약이 확정되었습니다." : "[사색찬미한정식] 내일 예약이 있습니다.",
    "",
    `방문일: ${visitDate(r.date)} ${r.time}`,
    `인원: ${r.people}명`,
    "주소: 경기 파주시 광탄면 만장산로 363 1층",
    "",
    kind === "confirm" ? "방문 전 매장에서 한 번 더 연락드립니다." : "방문이 어려우시면 미리 연락 주시면 자리를 정리하겠습니다.",
    "문의 031-945-8004",
  ].join("\n");
}
