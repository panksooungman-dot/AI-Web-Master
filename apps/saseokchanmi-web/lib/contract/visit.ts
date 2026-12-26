import { dowLabel, noticeKey, type Reservation, type VisitAnswer } from "./reservation";

/** 지금 예약 내용에 대한 손님의 답. 날짜·시간·인원이 바뀌었으면 없는 것으로 본다. */
export const visitAnswer = (r: Reservation): VisitAnswer | null => (r.visitReply && r.visitReply.key === noticeKey(r) ? r.visitReply.answer : null);

export const VISIT_ANSWER_LABEL: Record<VisitAnswer, string> = { coming: "방문한다고 답함", change: "변경·취소 요청" };

/** 방문 확인을 받을 수 있는 예약: 취소하지 않았고 날짜·시간·인원이 있으며 아직 지나지 않았다. */
export const canAskVisit = (r: Reservation, today: string): boolean => r.status !== "cancelled" && !!r.date && !!r.time && r.people > 0 && r.date >= today;

/** 사장님이 문자 앱으로 직접 보낼 때의 글 */
export const visitSmsText = (r: Pick<Reservation, "date" | "time" | "people">, url: string): string =>
  `[사색찬미한정식] ${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8))}일(${dowLabel(r.date)}) ${r.time} ${r.people}명 예약입니다.\n방문 여부를 눌러 주세요.\n${url}`;
