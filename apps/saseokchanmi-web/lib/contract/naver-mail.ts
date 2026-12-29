/**
 * 네이버 예약 알림 메일(사업주용) 읽기. 순수 함수.
 * 메일에는 예약번호, 가려진 예약자명(예: 황*림), 이용일시와 인원, 요청사항이 있고 전화번호는 없다.
 */
export type NaverMailKind = "confirmed" | "pending" | "changed" | "cancelled";

export interface NaverMail {
  kind: NaverMailKind;
  bookingNo: string;
  name: string;
  date: string;
  time: string;
  people: number;
  request: string;
}

const kindOf = (subject: string): NaverMailKind | null =>
  subject.includes("취소") ? "cancelled" : subject.includes("변경") ? "changed" : subject.includes("확정") ? "confirmed" : /신청|접수/.test(subject) ? "pending" : null;

/** 읽지 못하면 null. 표를 글로 바꾼 모양은 메일 앱마다 달라서 항목 사이의 공백·줄바꿈·별표를 모두 허용한다. */
export function parseNaverMail(subject: string, body: string): NaverMail | null {
  if (!subject.includes("네이버 예약")) return null;
  const kind = kindOf(subject);
  const text = body.replace(/\u00a0/g, " ");
  const bookingNo = /예약번호[\s*:：|]*(\d{6,15})/.exec(text)?.[1];
  const when = /이용일시[\s*:：|]*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(?:\([월화수목금토일]\))?\s*(오전|오후)\s*(\d{1,2}):(\d{2})(?:\s*,\s*(\d{1,3})\s*명)?/.exec(text);
  if (!kind || !bookingNo || !when) return null;
  const [, y, m, d, half, h, min, people] = when;
  const hour = (Number(h) % 12) + (half === "오후" ? 12 : 0);
  const name = /예약자명[\s:：|]*([^\n]{1,30}?)\s*님/.exec(text)?.[1]?.trim() ?? "";
  const request = /요청사항[\s*:：|]*([\s\S]*?)(?:\n\s*(?:취소사유|자세히\s*보기|스마트플레이스|본 메일)|$)/.exec(text)?.[1]?.trim() ?? "";
  const pad = (v: string | number) => String(v).padStart(2, "0");
  return {
    kind,
    bookingNo,
    name,
    date: `${y}-${pad(m!)}-${pad(d!)}`,
    time: `${pad(hour)}:${min}`,
    people: Number(people ?? 0),
    request: request === "-" ? "" : request.slice(0, 200),
  };
}
