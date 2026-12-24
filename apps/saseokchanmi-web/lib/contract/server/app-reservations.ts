import { kst } from "../clock-sheet";
import { formatPhone, isRealDate, MAX_NAME, MAX_NOTE, MAX_PEOPLE, type Reservation, type ReservationStatus } from "../reservation";
import { KEEP_DAYS, type ReservationResult } from "./reservations";
import type { ContractStore } from "./store";

// 앱(Flutter + Firebase)에 들어온 예약 문의를 홈페이지 예약에 비춰 보여 준다.
// 앱 관리자 계정으로 로그인해 Firestore를 읽는다. 앱 쪽을 바꾸는 것은 사장님이 버튼을 누른 확정(앱의 확정 안내 서버)과 취소(상태만)뿐이다.

type Env = Record<string, string | undefined>;
export interface AppConfig {
  apiKey: string;
  projectId: string;
  email: string;
  password: string;
  /** 손님께 확정 안내를 보내는 앱 서버 */
  notifyUrl: string;
}

// 앱 빌드 스크립트의 기본 주소와 같다.
const NOTIFY_URL = "https://vercelnotify-delta.vercel.app";

export function appConfig(env: Env = process.env): AppConfig | null {
  const apiKey = env.APP_FIREBASE_API_KEY?.trim();
  const email = env.APP_ADMIN_EMAIL?.trim();
  const password = env.APP_ADMIN_PASSWORD;
  if (!apiKey || !email || !password) return null;
  const notifyUrl = (env.APP_NOTIFY_BASE_URL?.trim() || NOTIFY_URL).replace(/\/+$/, "");
  return { apiKey, email, password, notifyUrl, projectId: env.APP_FIREBASE_PROJECT_ID?.trim() || "saseokchanmi" };
}

export interface AppInquiry {
  key: string;
  name: string;
  phone: string;
  date: string;
  time: string;
  people: number;
  note: string;
  status: ReservationStatus;
  submittedAt: string;
  /** 앱에서 예약금 입금 확인 안내를 보냈다 */
  deposit?: true;
}

type Value = { stringValue?: string; integerValue?: string; doubleValue?: number; timestampValue?: string; mapValue?: { fields?: Record<string, { stringValue?: string }> } };
type Doc = { name?: string; fields?: Record<string, Value>; createTime?: string };

const text = (v: Value | undefined) => (typeof v?.stringValue === "string" ? v.stringValue.trim() : "");

/** Firestore REST 문서 하나를 예약 문의로 바꾼다. 문서 이름이 이상하면 버린다. */
export function toInquiry(doc: Doc): AppInquiry | null {
  const key = doc.name?.split("/").pop() ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) return null;
  const f = doc.fields ?? {};
  const code = text(f.status);
  const date = text(f.visitDate).slice(0, 10);
  const time = text(f.visitTime);
  const people = Number(f.partySize?.integerValue ?? f.partySize?.doubleValue ?? 0);
  const note = [text(f.occasion) && `목적: ${text(f.occasion)}`, text(f.message), text(f.memo) && `메모: ${text(f.memo)}`].filter(Boolean).join(" / ");
  return {
    key,
    name: text(f.name).slice(0, MAX_NAME),
    phone: formatPhone(text(f.phone)),
    date: isRealDate(date) ? date : "",
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : "",
    people: Number.isInteger(people) && people > 0 && people <= MAX_PEOPLE ? people : 0,
    note: note.slice(0, MAX_NOTE),
    status: code === "confirmed" || code === "visited" ? "confirmed" : code === "canceled" ? "cancelled" : "pending",
    submittedAt: f.submittedAt?.timestampValue ?? (text(f.submittedAt) || doc.createTime || ""),
    // 앱은 손님 안내가 발송된 경우에만 "sent"로 남긴다.
    ...(f.deposit?.mapValue?.fields?.status?.stringValue === "sent" ? { deposit: true as const } : {}),
  };
}

export class AppFetchError extends Error {}

const LOGIN_ERRORS: Record<string, string> = {
  INVALID_LOGIN_CREDENTIALS: "앱 관리자 이메일이나 비밀번호가 맞지 않습니다.",
  INVALID_PASSWORD: "앱 관리자 비밀번호가 맞지 않습니다.",
  EMAIL_NOT_FOUND: "앱 관리자 이메일이 없습니다.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "로그인 시도가 많아 잠시 막혔습니다. 나중에 다시 시도해 주세요.",
};

async function appLogin(c: AppConfig, fetchFn: typeof fetch, signal: AbortSignal): Promise<string> {
  const login = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(c.apiKey)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: c.email, password: c.password, returnSecureToken: true }),
    signal,
  });
  const auth = (await login.json().catch(() => ({}))) as { idToken?: string; error?: { message?: string } };
  if (!login.ok || !auth.idToken) {
    const code = (auth.error?.message ?? "").split(" ")[0];
    throw new AppFetchError(LOGIN_ERRORS[code] ?? `앱 로그인에 실패했습니다. (${code || login.status})`);
  }
  return auth.idToken;
}

const docsUrl = (c: AppConfig) => `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents/reservation_inquiries`;

export async function fetchAppInquiries(c: AppConfig, fetchFn: typeof fetch = fetch): Promise<AppInquiry[]> {
  const signal = AbortSignal.timeout(15_000);
  const idToken = await appLogin(c, fetchFn, signal);
  const base = docsUrl(c);
  const out: AppInquiry[] = [];
  let pageToken = "";
  for (let page = 0; page < 20; page++) {
    const res = await fetchFn(`${base}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`, { headers: { authorization: `Bearer ${idToken}` }, signal });
    if (!res.ok) throw new AppFetchError(res.status === 403 ? "이 계정은 앱 예약을 볼 권한이 없습니다." : `앱 예약을 읽지 못했습니다. (${res.status})`);
    const body = (await res.json()) as { documents?: Doc[]; nextPageToken?: string };
    for (const d of body.documents ?? []) {
      const x = toInquiry(d);
      if (x) out.push(x);
    }
    if (!body.nextPageToken) return out;
    pageToken = body.nextPageToken;
  }
  throw new AppFetchError("앱 예약이 너무 많아 모두 읽지 못했습니다.");
}

/**
 * 읽어 온 앱 예약을 저장소에 맞춘다.
 * - 새로 가져오는 것은 오늘 이후(또는 날짜를 모르는) 확인 대기·확정만. 지난 문의가 "확인해 주세요"에 쌓이지 않게 한다.
 * - 이미 가져온 것은 앱의 상태·내용을 따라간다. 날짜가 지난 확인 대기, 앱에서 지운 문의는 없앤다.
 */
export async function mirrorAppInquiries(store: ContractStore, inquiries: AppInquiry[], now: Date = new Date()): Promise<{ added: number; updated: number; removed: number }> {
  const today = kst(now.toISOString()).date;
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const mine = new Map((await store.listReservations()).filter((r) => r.source === "app").map((r) => [r.id, r]));
  const result = { added: 0, updated: 0, removed: 0 };
  const seen = new Set<string>();

  for (const q of inquiries) {
    const id = `app-${q.key}`;
    seen.add(id);
    const cur = mine.get(id);
    const past = q.date !== "" && q.date < today;
    if (cur && ((past && q.status === "pending") || (q.date !== "" && q.date < oldest))) {
      if (await store.deleteReservation(id)) result.removed++;
      continue;
    }
    if (!cur && (past || q.status === "cancelled")) continue;

    const fields = { status: q.status, name: q.name, phone: q.phone, date: q.date, time: q.time, people: q.people, note: q.note, appDeposit: q.deposit };
    if (!cur) {
      const rec: Reservation = { id, source: "app", raw: "", ...fields, createdAt: q.submittedAt || now.toISOString(), updatedAt: now.toISOString() };
      try {
        await store.insertReservation(rec);
        result.added++;
      } catch (e) {
        // 화면 두 곳에서 동시에 가져오면 같은 id가 먼저 들어갈 수 있다.
        if (!(await store.getReservation(id))) throw e;
      }
    } else if ((Object.keys(fields) as (keyof typeof fields)[]).some((k) => cur[k] !== fields[k])) {
      await store.updateReservation({ ...cur, ...fields, updatedAt: now.toISOString() });
      result.updated++;
    }
  }

  // 하나도 못 읽은 경우에는 지우지 않는다(잘못된 응답 한 번에 목록이 비지 않게).
  if (inquiries.length) {
    for (const id of mine.keys()) if (!seen.has(id) && (await store.deleteReservation(id))) result.removed++;
  }
  return result;
}

export async function syncAppReservations(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  const config = appConfig(env);
  if (!config) return { status: 200, body: { ok: true, configured: false } };
  let inquiries: AppInquiry[];
  try {
    inquiries = await fetchAppInquiries(config, fetchFn);
  } catch (e) {
    return { status: 502, body: { ok: false, error: e instanceof AppFetchError ? e.message : "앱 서버에 연결하지 못했습니다." } };
  }
  return { status: 200, body: { ok: true, configured: true, ...(await mirrorAppInquiries(store, inquiries, now)) } };
}

/** 앱의 안내 서버에 손님 알림을 맡긴다. 성공하면 서버가 앱 예약에 기록한다. */
async function askAppServer(c: AppConfig, path: "confirm" | "deposit", body: Record<string, unknown>, idToken: string, fetchFn: typeof fetch): Promise<{ ok: true; channel: string | null } | { ok: false; error: string }> {
  const label = path === "confirm" ? "확정 안내" : "예약금 확인 안내";
  let sent: { ok?: boolean; channel?: string; error?: string } | null;
  let status: number;
  try {
    const res = await fetchFn(`${c.notifyUrl}/api/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${idToken}`, "content-type": "application/json; charset=utf-8", accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
    status = res.status;
    sent = (await res.json().catch(() => null)) as typeof sent;
  } catch {
    return { ok: false, error: `${label} 서버의 응답이 없습니다. 손님께 보내졌는지 앱에서 먼저 확인해 주세요.` };
  }
  if (status !== 200 || sent?.ok !== true) {
    const why = typeof sent?.error === "string" ? sent.error.trim().slice(0, 200) : "";
    return { ok: false, error: why || `${label}를 보내지 못했습니다. (${status})` };
  }
  return { ok: true, channel: sent.channel ?? null };
}

export type AppAction = "confirm" | "cancel" | "deposit";

const fail = (status: number, error: string): ReservationResult => ({ status, body: { ok: false, error } });

/**
 * 홈페이지에서 누른 앱 예약의 확정·취소·예약금 확인 안내를 앱에 반영한다.
 * 예약금 안내는 앱의 "예약금 입금 확인"과 같은 서버를 부르므로 앱에도 보낸 것으로 남는다.
 * 확정은 앱의 확정 안내 서버에 맡긴다(손님께 알림을 보내고, 성공하면 앱 상태를 바꾼다). 취소는 앱의 상태만 바꾼다.
 * 보내기 전에 앱의 최신 내용을 다시 읽어, 화면과 다르면 보내지 않는다.
 */
export async function actOnAppReservation(store: ContractStore, id: string, action: AppAction, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<ReservationResult> {
  const cur = await store.getReservation(id);
  if (!cur || cur.source !== "app" || !id.startsWith("app-")) return fail(404, "앱 예약을 찾을 수 없습니다.");
  const c = appConfig(env);
  if (!c) return fail(409, "앱 연결 값이 설정되어 있지 않습니다.");
  const save = async (over: Partial<Reservation>) => {
    const rec = { ...cur, ...over, updatedAt: now.toISOString() };
    await store.updateReservation(rec);
    return rec;
  };

  const key = id.slice(4);
  const url = `${docsUrl(c)}/${encodeURIComponent(key)}`;
  let idToken: string;
  let app: AppInquiry | null;
  try {
    const signal = AbortSignal.timeout(15_000);
    idToken = await appLogin(c, fetchFn, signal);
    const res = await fetchFn(url, { headers: { authorization: `Bearer ${idToken}` }, signal });
    if (res.status === 404) return fail(409, "앱에서 이미 삭제된 예약입니다. 화면을 새로고침해 주세요.");
    if (!res.ok) return fail(502, `앱 예약을 읽지 못했습니다. (${res.status})`);
    app = toInquiry((await res.json()) as Doc);
  } catch (e) {
    return fail(502, e instanceof AppFetchError ? e.message : "앱 서버에 연결하지 못했습니다.");
  }
  if (!app) return fail(502, "앱 예약 내용을 읽지 못했습니다.");

  const changed = app.status !== cur.status || app.date !== cur.date || app.time !== cur.time || app.people !== cur.people;
  if (changed) {
    await save({ status: app.status, name: app.name, phone: app.phone, date: app.date, time: app.time, people: app.people, note: app.note });
    return fail(409, "앱에서 내용이 바뀌었습니다. 바뀐 내용을 확인한 뒤 다시 눌러 주세요.");
  }

  if (action === "cancel") {
    if (app.status === "cancelled") return { status: 200, body: { ok: true } };
    try {
      const res = await fetchFn(`${url}?updateMask.fieldPaths=status&currentDocument.exists=true`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${idToken}`, "content-type": "application/json" },
        body: JSON.stringify({ fields: { status: { stringValue: "canceled" } } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return fail(502, `앱에 취소를 반영하지 못했습니다. (${res.status})`);
    } catch {
      return fail(502, "앱 서버에 연결하지 못했습니다.");
    }
    await save({ status: "cancelled" });
    return { status: 200, body: { ok: true } };
  }

  if (action === "deposit") {
    if (app.status === "cancelled") return fail(409, "취소된 예약에는 안내를 보낼 수 없습니다.");
    if (app.deposit) {
      await save({ appDeposit: true });
      return fail(409, "앱에서 이미 예약금 확인 안내를 보냈습니다. 다시 보내지 않았습니다.");
    }
    if (!app.date || !app.time || !app.people) return fail(400, "날짜, 시간, 인원이 모두 있어야 보낼 수 있습니다. 앱에서 확인해 주세요.");
    if (app.date < kst(now.toISOString()).date) return fail(400, "방문 날짜가 지난 예약입니다.");
    const sent = await askAppServer(c, "deposit", { id: key, markConfirmed: app.status !== "confirmed", force: false }, idToken, fetchFn);
    if (!sent.ok) return fail(502, sent.error);
    await save({ status: "confirmed", appDeposit: true });
    return { status: 200, body: { ok: true, channel: sent.channel } };
  }

  // 앱의 안내 서버는 취소된 예약의 상태를 되살리지 않는다. 보내면 문자만 나가고 취소로 남으므로 막는다.
  if (app.status === "cancelled") return fail(409, "취소된 예약은 여기서 다시 확정할 수 없습니다. 앱에서 상태를 바꾼 뒤 처리해 주세요.");
  // 이미 확정된 예약에는 안내를 다시 보내지 않는다.
  if (app.status === "confirmed") return { status: 200, body: { ok: true, already: true } };
  if (!app.date || !app.time || !app.people) return fail(400, "날짜, 시간, 인원이 모두 있어야 확정할 수 있습니다. 앱에서 확인해 주세요.");
  if (app.date < kst(now.toISOString()).date) return fail(400, "방문 날짜가 지난 예약입니다.");
  const sent = await askAppServer(c, "confirm", { id: key, markConfirmed: true, force: false }, idToken, fetchFn);
  if (!sent.ok) return fail(502, sent.error);
  await save({ status: "confirmed" });
  return { status: 200, body: { ok: true, channel: sent.channel } };
}
