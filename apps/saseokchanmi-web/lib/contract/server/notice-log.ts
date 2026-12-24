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
  if (is(env.SOLAPI_TPL_RESERVATION_DEPOSIT) || (!owner && text.includes("예약금이 확인되었습니다"))) kind = "deposit";
  else if (is(env.SOLAPI_TPL_RESERVATION_CONFIRM) || (!owner && text.includes("예약이 확정되었습니다"))) kind = "confirm";
  else if (is(env.SOLAPI_TPL_RESERVATION_REMIND) || (!owner && text.includes("내일 예약이 있습니다"))) kind = "remind";
  else if (!owner && text.includes("접수되었습니다") && text.includes("예약")) kind = "receipt";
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

/** 솔라피가 알려 준 거절 이유. 화면에 보여 줄 수 있게 짧게 자른다. */
async function solapiReason(res: Response): Promise<string> {
  const e = (await res.json().catch(() => null)) as { errorCode?: unknown; errorMessage?: unknown } | null;
  return [e?.errorCode, e?.errorMessage].filter((x) => typeof x === "string" && x).join(": ").slice(0, 160);
}

export async function noticeLog(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  if (!env.SOLAPI_API_KEY?.trim() || !env.SOLAPI_API_SECRET?.trim()) return { status: 200, body: { ok: true, configured: false, items: [] } };
  // 솔라피에는 조건 없이 최근 것부터 달라고 하고, 기간은 여기서 거른다(날짜 조건을 붙인 조회가 거절된 적이 있다).
  const since = now.getTime() - DAYS_BACK * 86_400_000;
  const messages: SolapiMessage[] = [];
  let startKey = "";
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(PAGE_SIZE), ...(startKey ? { startKey } : {}) });
      const res = await fetchFn(`https://api.solapi.com/messages/v4/list?${query}`, {
        headers: { authorization: solapiAuthHeader(env.SOLAPI_API_KEY, env.SOLAPI_API_SECRET) },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const reason = await solapiReason(res);
        console.error("[notice-log]", res.status, reason);
        const head = res.status === 401 || res.status === 403 ? "솔라피 키에 발송 내역 조회 권한이 없습니다." : "솔라피 발송 내역을 읽지 못했습니다.";
        return { status: 502, body: { ok: false, error: `${head} (${res.status}${reason ? ` ${reason}` : ""})` } };
      }
      const data = (await res.json()) as { messageList?: Record<string, SolapiMessage>; nextKey?: string | null };
      const found = Object.values(data.messageList ?? {});
      messages.push(...found.filter((m) => !(Date.parse(m.dateCreated ?? "") < since)));
      // 기간보다 오래된 것이 나오면 더 넘길 필요가 없다.
      if (!data.nextKey || found.some((m) => Date.parse(m.dateCreated ?? "") < since)) break;
      startKey = data.nextKey;
    }
  } catch (e) {
    console.error("[notice-log]", e instanceof Error ? e.name : "unknown");
    return { status: 502, body: { ok: false, error: "솔라피에 연결하지 못했습니다." } };
  }
  const names = new Map((await store.listReservations()).filter((r) => r.phone && r.name).map((r) => [r.phone.replace(/\D/g, ""), r.name]));
  const items: NoticeEntry[] = messages
    .flatMap((m) => toNotice(m, env) ?? [])
    .map((e) => ({ ...e, name: names.get(e.phone) ?? "" }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return { status: 200, body: { ok: true, configured: true, items } };
}
