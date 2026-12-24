import type { NoticeEntry } from "../notice-log";
import { solapiAuthHeader, type Env } from "./notify";
import type { ReservationResult } from "./reservations";
import type { ContractStore } from "./store";

/**
 * 솔라피의 발송 내역에서 예약 알림만 골라 보여 준다(홈페이지와 앱 서버가 같은 계정으로 보낸 것 모두).
 * 직원 계약·급여 알림은 "예약"이 들어 있지 않아 빠진다. Slack 알림은 여기에 없다.
 */

const DAYS_BACK = 7;
const PAGE_SIZE = 200;
const MAX_PAGES = 3;

interface SolapiMessage {
  messageId?: string;
  type?: string | null;
  to?: string | string[];
  text?: string | null;
  statusCode?: string | null;
  reason?: string | null;
  dateCreated?: string;
  kakaoOptions?: { templateId?: string } | null;
}

export function toNotice(m: SolapiMessage, env: Env): Omit<NoticeEntry, "name"> | null {
  const text = m.text ?? "";
  const template = m.kakaoOptions?.templateId ?? "";
  const is = (id: string | undefined) => !!id?.trim() && template === id.trim();
  const owner = text.startsWith("[사색찬미] ");
  let kind: NoticeEntry["kind"];
  if (is(env.SOLAPI_TPL_RESERVATION_CONFIRM) || (!owner && text.includes("예약이 확정"))) kind = "confirm";
  else if (is(env.SOLAPI_TPL_RESERVATION_REMIND) || (!owner && text.includes("내일 예약이 있습니다"))) kind = "remind";
  else if (text.includes("예약")) kind = owner ? "owner" : "other";
  else return null;
  const phone = String(Array.isArray(m.to) ? m.to[0] : (m.to ?? "")).replace(/\D/g, "");
  const date = /방문일: (\d{4})년 (\d{1,2})월 (\d{1,2})일/.exec(text);
  // 솔라피 상태 코드: 4000 수신 완료, 2000·3000대는 접수·통신사 처리 중, 그 밖은 실패
  const code = m.statusCode ?? "";
  const state = code === "4000" ? "ok" : code === "2000" || code === "3000" ? "wait" : "fail";
  return {
    id: m.messageId ?? `${m.dateCreated}-${phone}`,
    at: m.dateCreated ?? "",
    kind,
    phone,
    visitDate: date ? `${date[1]}-${date[2].padStart(2, "0")}-${date[3].padStart(2, "0")}` : "",
    state,
    channel: m.type === "ATA" ? "알림톡" : "문자",
    reason: state === "fail" ? (m.reason || (code ? `오류 코드 ${code}` : "알 수 없음")).slice(0, 80) : "",
  };
}

export async function noticeLog(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  if (!env.SOLAPI_API_KEY?.trim() || !env.SOLAPI_API_SECRET?.trim()) return { status: 200, body: { ok: true, configured: false, items: [] } };
  const startDate = new Date(now.getTime() - DAYS_BACK * 86_400_000).toISOString();
  const messages: SolapiMessage[] = [];
  let startKey = "";
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(PAGE_SIZE), dateType: "CREATED", startDate, endDate: now.toISOString(), ...(startKey ? { startKey } : {}) });
      const res = await fetchFn(`https://api.solapi.com/messages/v4/list?${query}`, {
        headers: { authorization: solapiAuthHeader(env.SOLAPI_API_KEY, env.SOLAPI_API_SECRET) },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 401 || res.status === 403) return { status: 502, body: { ok: false, error: "솔라피 키에 발송 내역 조회 권한이 없습니다." } };
      if (!res.ok) return { status: 502, body: { ok: false, error: `솔라피 발송 내역을 읽지 못했습니다. (${res.status})` } };
      const data = (await res.json()) as { messageList?: Record<string, SolapiMessage>; nextKey?: string | null };
      messages.push(...Object.values(data.messageList ?? {}));
      if (!data.nextKey) break;
      startKey = data.nextKey;
    }
  } catch {
    return { status: 502, body: { ok: false, error: "솔라피에 연결하지 못했습니다." } };
  }
  const names = new Map((await store.listReservations()).filter((r) => r.phone && r.name).map((r) => [r.phone.replace(/\D/g, ""), r.name]));
  const items: NoticeEntry[] = messages
    .flatMap((m) => toNotice(m, env) ?? [])
    .map((e) => ({ ...e, name: names.get(e.phone) ?? "" }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return { status: 200, body: { ok: true, configured: true, items } };
}
