import { toKstLocal } from "./clock-sheet";
import { isMobile, compareReservations, type Reservation } from "./reservation";

export interface ReservationDay {
  date: string;
  day: number;
  /** 월요일이 0, 일요일이 6 */
  dow: number;
  /** 취소를 뺀 그날 예약. 시간 순서. */
  items: Reservation[];
  confirmed: number;
  pending: number;
  /** 확정 예약의 인원 합계 */
  people: number;
}

export interface ReservationMonth {
  weeks: (ReservationDay | null)[][];
  confirmed: number;
  pending: number;
  people: number;
}

export function shiftMonth(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** 한 달 예약 달력. 월요일부터 시작하며, 날짜를 모르는 예약과 취소한 예약은 넣지 않는다. */
export function buildReservationMonth(month: string, items: Reservation[]): ReservationMonth {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() + 6) % 7;

  const days: ReservationDay[] = Array.from({ length: last }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    const list = items.filter((r) => r.date === date && r.status !== "cancelled").sort(compareReservations);
    const confirmed = list.filter((r) => r.status === "confirmed");
    return {
      date,
      day: i + 1,
      dow: (lead + i) % 7,
      items: list,
      confirmed: confirmed.length,
      pending: list.length - confirmed.length,
      people: confirmed.reduce((sum, r) => sum + r.people, 0),
    };
  });

  const cells: (ReservationDay | null)[] = [...Array.from({ length: lead }, () => null), ...days];
  while (cells.length % 7) cells.push(null);

  return {
    weeks: Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7)),
    confirmed: days.reduce((sum, d) => sum + d.confirmed, 0),
    pending: days.reduce((sum, d) => sum + d.pending, 0),
    people: days.reduce((sum, d) => sum + d.people, 0),
  };
}

/** 화면 위 요약: 오늘부터 `days`일(오늘 포함) 안의 확정 예약 건수와 인원. */
export function confirmedWithin(items: Reservation[], today: string, offset: number, days: number): { count: number; people: number } {
  const at = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const from = at(offset);
  const to = at(offset + days - 1);
  const list = items.filter((r) => r.status === "confirmed" && r.date >= from && r.date <= to);
  return { count: list.length, people: list.reduce((sum, r) => sum + r.people, 0) };
}

/** 이름·연락처(숫자만)·메모에서 찾는다. 빈 검색어는 모두 통과. */
export function matchesReservation(r: Reservation, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  return `${r.name} ${r.note}`.toLowerCase().includes(q) || (digits.length >= 3 && /^[\d\s-]+$/.test(q) && r.phone.replace(/\D/g, "").includes(digits));
}

/** 예약이 들어온 길. 통화 요약은 폰에서 자동으로 받았든 붙여넣었든 "통화 예약"이다. */
export type ReservationChannel = "app" | "call" | "naver" | "direct";
export const CHANNEL_LABEL: Record<ReservationChannel, string> = { app: "앱 예약", call: "통화 예약", naver: "네이버 예약", direct: "직접 입력" };
export const channelOf = (r: Pick<Reservation, "source">): ReservationChannel => (r.source === "app" || r.source === "naver" ? r.source : r.source === "manual" ? "direct" : "call");

/** 번호가 없는 네이버 예약. 안내는 네이버가 하므로 홈페이지의 안내 경고 대상이 아니다. */
export const isNaverOnly = (r: Pick<Reservation, "source" | "phone">): boolean => r.source === "naver" && !isMobile(r.phone);

/**
 * 확인 대기 통화를 나눈다. booking: 예약 문의(그 밖의 모든 것) / check: 내용을 못 적은 통화(예약일 수 있어 눈에 띄게) /
 * inquiry: 일반 문의 / etc: 광고·거래처·저장된 연락처 등. inquiry와 etc는 접어 둔다. 날짜·시간·인원이 모두 채워지면 예약으로 본다.
 */
export type CallGroup = "booking" | "check" | "inquiry" | "etc";
export function callGroup(r: Reservation): CallGroup {
  if (r.status !== "pending" || r.source !== "phone" || (r.date && r.time && r.people > 0)) return "booking";
  const empty = !r.date && !r.time && !r.people;
  if (r.callKind) return r.callKind;
  if (r.note.includes("[예약 아닌 듯]") || (empty && r.note.includes("저장된 연락처"))) return "etc";
  return empty && !r.raw ? "check" : "booking";
}
/** 접어 두고 확인 대기 건수에서 빼는 통화인지 */
export const isOtherCall = (r: Reservation): boolean => ["inquiry", "etc"].includes(callGroup(r));

/** 내용을 못 적은 통화를 "지난·취소"로 옮기기까지의 날수 */
export const STALE_CALL_DAYS = 7;

/** 확인 대기에서 빼고 "지난·취소"에 두는 문의: 방문 날짜가 지났거나, 내용을 못 적은 채 STALE_CALL_DAYS일이 지난 통화. */
export function isExpired(r: Reservation, today: string): boolean {
  if (r.status !== "pending") return false;
  if (r.date) return r.date < today;
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) - STALE_CALL_DAYS * 86_400_000).toISOString().slice(0, 10);
  return callGroup(r) === "check" && toKstLocal(r.createdAt).slice(0, 10) <= limit;
}

/** 접힌 줄에 적는 받은 시각. 예: "1/1 14:20 통화" */
export function receivedStamp(r: Pick<Reservation, "source" | "createdAt">): string {
  const at = toKstLocal(r.createdAt);
  return `${Number(at.slice(5, 7))}/${Number(at.slice(8, 10))} ${at.slice(11)} ${r.source === "phone" ? "통화" : "접수"}`;
}
/** 사장님이 지금 확인해야 하는 문의. 화면의 모든 "확인 대기" 숫자는 이것을 센다. */
export const needsCheck = (r: Reservation, today: string): boolean => r.status === "pending" && !isOtherCall(r) && !isExpired(r, today);

/** 내일 방문하는 확정 예약인데 오늘 자동 발송(오후 5~6시)이 끝나도록 안내를 못 보냈다. 5시 이후에 확정한 예약이 여기에 걸린다. */
export function remindMissed(r: Reservation, nowLocal: string): boolean {
  if (r.source === "app" || isNaverOnly(r) || r.status !== "confirmed" || r.remindSentFor === r.date || isOtherCall(r)) return false;
  const tomorrow = new Date(Date.parse(`${nowLocal.slice(0, 10)}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return r.date === tomorrow && Number(nowLocal.slice(11, 13)) >= 18;
}

/**
 * 카드에 적는 "방문 전날 안내" 상태. nowLocal은 한국 시각 "YYYY-MM-DDTHH:mm".
 * 홈페이지 자동 발송은 전날 17시대, 앱 서버는 전날 17시 정각에 돈다. 그 뒤에 확정하면 전날 안내는 가지 않는다.
 * 지난·취소 예약, 날짜를 모르는 것, 예약이 아닌 통화에는 적지 않는다.
 */
export interface RemindInfo {
  tone: "need" | "warn" | "ready" | "done" | "info";
  text: string;
}
export function remindInfo(r: Reservation, nowLocal: string): RemindInfo | null {
  if (remindMissed(r, nowLocal)) return { tone: "warn", text: "오늘 전날 안내가 안 갔습니다 · 전화해 주세요" };
  const today = nowLocal.slice(0, 10);
  if (r.status === "cancelled" || !r.date || r.date < today || isOtherCall(r) || isNaverOnly(r)) return null;
  const app = r.source === "app";
  if (!app && r.remindSentFor === r.date) return { tone: "done", text: "전날 안내 보냄" };
  const sendDay = new Date(Date.parse(`${r.date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const passed = today > sendDay || (today === sendDay && Number(nowLocal.slice(11, 13)) >= (app ? 17 : 18));
  if (passed && !(app && r.status === "confirmed")) return { tone: "info", text: "전날 안내 시간 지남" };
  if (r.status === "pending") return { tone: "need", text: "확정해야 전날 안내가 갑니다" };
  if (app) return { tone: "info", text: "전날 안내는 앱에서 발송" };
  if (!isMobile(r.phone)) return { tone: "warn", text: "번호 확인 필요 · 전날 안내를 못 보냅니다" };
  if (!r.time || !r.people) return { tone: "warn", text: "시간·인원 확인 필요 · 전날 안내를 못 보냅니다" };
  return { tone: "ready", text: `전날 안내 예정 · ${Number(sendDay.slice(5, 7))}/${Number(sendDay.slice(8))} 오후 5시` };
}

/** 확인 대기 순서: 날짜를 아직 모르는 것(새로 온 것부터)을 먼저, 그다음 방문 날짜가 가까운 순. */
export function sortPending(items: Reservation[]): Reservation[] {
  return [...items].sort((a, b) => {
    if (!a.date !== !b.date) return a.date ? 1 : -1;
    if (!a.date) return b.createdAt.localeCompare(a.createdAt);
    return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
  });
}
