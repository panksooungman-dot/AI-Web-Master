import { visitDate, noticeText, smsKind } from "./notice-text";
import type { NoticeEntry } from "./notice-log";
import { isMobile, type Reservation } from "./reservation";
import { isOtherCall } from "./reservation-calendar";

/** 알림이 실패한 손님에게 문자 앱으로 보낼 글. 종류는 예약의 지금 상태에 맞춘다. */
export interface SmsRetry {
  reservation: Reservation;
  /** 글 종류를 사람이 읽는 이름 */
  label: "접수 안내" | "확정 안내" | "전날 안내" | "예약금 확인 안내";
  body: string;
}

const receiptText = (r: Reservation): string =>
  [
    "[사색찬미한정식] 예약 문의가 접수되었습니다.",
    "",
    `방문일: ${visitDate(r.date)} ${r.time}`,
    ...(r.people ? [`인원: ${r.people}명`] : []),
    "",
    "※ 접수만으로 예약이 확정되지는 않습니다.",
    "매장 확인 후 연락드립니다.",
    "문의 031-945-8004",
  ].join("\n");

/**
 * 실패한 손님 알림에 맞는 예약을 찾는다. 보낼 것이 없으면 null:
 * 손님 알림이 아니거나, 예약이 지워졌거나 취소·지난 것이거나, 확정 전인데 확정·전날 안내가 실패한 경우.
 */
export function smsRetry(e: NoticeEntry, items: Reservation[], today: string): SmsRetry | null {
  if (e.state !== "fail" || (e.kind !== "confirm" && e.kind !== "remind" && e.kind !== "receipt" && e.kind !== "deposit") || !isMobile(e.phone)) return null;
  const r = items
    .filter((x) => x.phone.replace(/\D/g, "") === e.phone && x.status !== "cancelled" && !isOtherCall(x) && x.date >= today && x.time && (!e.visitDate || x.date === e.visitDate))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))[0];
  if (!r) return null;
  if (r.status === "confirmed") {
    if (!r.people) return null;
    if (e.kind === "deposit" && smsKind(r.date, today) !== "remind") return { reservation: r, label: "예약금 확인 안내", body: noticeText("deposit", r) };
    const kind = smsKind(r.date, today);
    return { reservation: r, label: kind === "remind" ? "전날 안내" : "확정 안내", body: noticeText(kind, r) };
  }
  // 확정 전에는 "확정되었습니다"라고 보내지 않는다.
  return e.kind === "receipt" ? { reservation: r, label: "접수 안내", body: receiptText(r) } : null;
}
