import { createHmac, randomBytes } from "node:crypto";
import { SITE_URL } from "@/lib/site-config";
import { DAYS } from "../defaults";

/**
 * 근로자가 계약서에 서명·제출하면 사업주에게 알린다(Slack, SOLAPI 문자).
 * - 환경변수가 있는 채널만 보낸다. 하나도 없으면 아무것도 하지 않는다.
 * - 알림은 서명 제출과 별개다. 어떤 이유로든 실패해도 예외를 던지지 않고 결과만 돌려준다(제출은 이미 끝난 뒤다).
 * - 근로자가 입력한 이름만 넣고 전화번호·주소는 넣지 않는다(문자는 통신사를 거치고 휴대폰에 남는다).
 */

export type Env = Record<string, string | undefined>;
export type NotifyResult = { channel: "slack" | "solapi" | "kakao"; ok: boolean; error?: string };

const TIMEOUT_MS = 4000;

/** 근로자가 입력한 이름에서 Slack 멘션·링크·서식 문자를 없애고 길이를 줄인다. */
export function safeName(name: string): string {
  const cleaned = name.replace(/[<>&*_~`|@#\\[\]]/g, "").replace(/\s+/g, " ").trim();
  return (cleaned || "근로자").slice(0, 20);
}

export function buildMessage(name: string, link = `${SITE_URL}/admin/submissions`): string {
  return `[사색찬미] ${safeName(name)}님이 근로계약서에 서명했습니다. 사업주 서명 후 확정해 주세요.\n${link}`;
}

async function sendSlack(url: string, text: string, fetchFn: typeof fetch): Promise<NotifyResult> {
  try {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? { channel: "slack", ok: true } : { channel: "slack", ok: false, error: `HTTP ${res.status}` };
  } catch (e) {
    return { channel: "slack", ok: false, error: e instanceof Error ? e.name : "error" };
  }
}

/** SOLAPI 인증 헤더: HMAC-SHA256(secret, 날짜+salt). */
export function solapiAuthHeader(apiKey: string, apiSecret: string, now = new Date(), salt = randomBytes(16).toString("hex")): string {
  const date = now.toISOString();
  const signature = createHmac("sha256", apiSecret).update(date + salt).digest("hex");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

/** SOLAPI 메시지 발송 요청. 문자·알림톡이 같이 쓴다. HTTP 오류와 접수 전체 실패(예: 발신번호 미등록)는 실패로 돌려준다. */
export async function postSolapiMessages(env: Env, messages: unknown[], fetchFn: typeof fetch): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetchFn("https://api.solapi.com/messages/v4/send-many/detail", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: solapiAuthHeader(env.SOLAPI_API_KEY!, env.SOLAPI_API_SECRET!) },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = (await res.json().catch(() => null)) as { groupInfo?: { count?: { total?: number; registeredFailed?: number } } } | null;
    const c = data?.groupInfo?.count;
    if (c && typeof c.total === "number" && c.total > 0 && c.registeredFailed === c.total) return { ok: false, error: "접수 실패" };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : "error" };
  }
}

async function sendSolapi(env: Env, text: string, fetchFn: typeof fetch): Promise<NotifyResult> {
  const r = await postSolapiMessages(env, [{ to: env.SOLAPI_TO!.replace(/\D/g, ""), from: env.SOLAPI_FROM!.replace(/\D/g, ""), text }], fetchFn);
  return { channel: "solapi", ...r };
}

/** 켜져 있는 채널로 같은 글을 보내고 채널별 결과를 돌려준다. 채널이 없으면 빈 배열. */
export async function notifyOwner(text: string, env: Env = process.env, fetchFn: typeof fetch = fetch): Promise<NotifyResult[]> {
  const jobs: Promise<NotifyResult>[] = [];
  const slack = env.SLACK_WEBHOOK_URL?.trim();
  if (slack && slack.startsWith("https://hooks.slack.com/")) jobs.push(sendSlack(slack, text, fetchFn));
  if (env.SOLAPI_API_KEY && env.SOLAPI_API_SECRET && env.SOLAPI_FROM && env.SOLAPI_TO) jobs.push(sendSolapi(env, text, fetchFn));
  return Promise.all(jobs);
}

export interface RequestNotice {
  name: string;
  kind: "leave" | "change";
  /** 신청한 날짜 "YYYY-MM-DD" */
  date: string;
  /** 근무 시간 변경일 때 새 근무 시간 */
  s: string;
  e: string;
}

/** 직원 신청 알림 글. 직원 이름·종류·날짜(·새 근무 시간)만 넣는다(사유 같은 자유 입력은 문자에 남기지 않는다). */
export function buildRequestMessage(n: RequestNotice, link = `${SITE_URL}/admin/clock`): string {
  const dow = DAYS[(new Date(`${n.date}T00:00:00Z`).getUTCDay() + 6) % 7];
  const day = `${Number(n.date.slice(5, 7))}/${Number(n.date.slice(8))} ${dow}`;
  const what = n.kind === "leave" ? `휴가를 신청했습니다. (${day})` : `근무 시간 변경을 신청했습니다. (${day} ${n.s}~${n.e})`;
  return `[사색찬미] ${safeName(n.name)}님이 ${what}\n승인해 주세요.\n${link}`;
}

/** 직원 신청 알림. */
export const notifyRequest = (n: RequestNotice, env: Env = process.env, fetchFn: typeof fetch = fetch): Promise<NotifyResult[]> => notifyOwner(buildRequestMessage(n), env, fetchFn);

export interface ReservationNotice {
  /** YYYY-MM-DD. 모르면 빈 문자열 */
  date: string;
  /** HH:mm. 모르면 빈 문자열 */
  time: string;
  /** 모르면 0 */
  people: number;
}

/** 새 예약 문의 알림 글. 날짜·시간·인원만 넣는다(고객 이름·연락처는 문자에 남기지 않는다). */
export function buildReservationMessage(n: ReservationNotice, link = `${SITE_URL}/admin/reservations`): string {
  const when = n.date ? `${Number(n.date.slice(5, 7))}/${Number(n.date.slice(8))} ${DAYS[(new Date(`${n.date}T00:00:00Z`).getUTCDay() + 6) % 7]}${n.time ? ` ${n.time}` : ""}` : "날짜 미확인";
  return `[사색찬미] 통화 요약으로 새 예약 문의가 정리됐습니다. (${when}${n.people ? ` · ${n.people}명` : ""})\n확인 후 확정해 주세요.\n${link}`;
}

/** 새 예약 문의 알림. */
export const notifyReservation = (n: ReservationNotice, env: Env = process.env, fetchFn: typeof fetch = fetch): Promise<NotifyResult[]> => notifyOwner(buildReservationMessage(n), env, fetchFn);

/** 서명 제출 알림. */
export const notifySubmission = (name: string, env: Env = process.env, fetchFn: typeof fetch = fetch): Promise<NotifyResult[]> => notifyOwner(buildMessage(name), env, fetchFn);
