/** 솔라피에서 읽어 온 예약 알림 발송 기록. 화면과 서버가 같이 쓴다. */
export interface NoticeEntry {
  id: string;
  /** ISO 시각 */
  at: string;
  kind: "confirm" | "remind" | "deposit" | "receipt" | "owner" | "other";
  /** 숫자만 */
  phone: string;
  /** 번호가 같은 예약의 이름(없으면 빈 문자열) */
  name: string;
  /** 글에 적힌 방문일 "YYYY-MM-DD"(없으면 빈 문자열) */
  visitDate: string;
  state: "ok" | "wait" | "fail";
  channel: "알림톡" | "문자";
  reason: string;
}

export const NOTICE_KIND_LABEL: Record<NoticeEntry["kind"], string> = { confirm: "확정 안내", remind: "전날 안내", deposit: "예약금 확인 안내", receipt: "접수 안내", owner: "사장님 알림", other: "예약 알림" };
export const NOTICE_STATE_LABEL: Record<NoticeEntry["state"], string> = { ok: "도착", wait: "전송 중", fail: "실패" };

export const maskPhone = (p: string): string => (p.length >= 8 ? `${p.slice(0, 3)}-••••-${p.slice(-4)}` : "번호 미확인");

/** 예약 카드에 붙일 것: 같은 번호·같은 방문일의 확정·전날 안내 중 종류별로 가장 새것. */
export function noticesFor(entries: NoticeEntry[], r: { phone: string; date: string }): NoticeEntry[] {
  const phone = r.phone.replace(/\D/g, "");
  if (!phone || !r.date) return [];
  return (["confirm", "deposit", "remind"] as const).flatMap((kind) => {
    const hit = entries.filter((e) => e.kind === kind && e.phone === phone && e.visitDate === r.date).sort((a, b) => b.at.localeCompare(a.at))[0];
    return hit ? [hit] : [];
  });
}
