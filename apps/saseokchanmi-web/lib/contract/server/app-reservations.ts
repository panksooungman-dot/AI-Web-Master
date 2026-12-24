import { kst } from "../clock-sheet";
import { formatPhone, isRealDate, MAX_NAME, MAX_NOTE, MAX_PEOPLE, type Reservation, type ReservationStatus } from "../reservation";
import { KEEP_DAYS, type ReservationResult } from "./reservations";
import type { ContractStore } from "./store";

// 앱(Flutter + Firebase)에 들어온 예약 문의를 홈페이지 예약에 비춰 보여 준다.
// 앱 관리자 계정으로 로그인해 Firestore를 "읽기만" 하며, 앱 쪽 데이터는 바꾸지 않는다.

type Env = Record<string, string | undefined>;
export interface AppConfig {
  apiKey: string;
  projectId: string;
  email: string;
  password: string;
}

export function appConfig(env: Env = process.env): AppConfig | null {
  const apiKey = env.APP_FIREBASE_API_KEY?.trim();
  const email = env.APP_ADMIN_EMAIL?.trim();
  const password = env.APP_ADMIN_PASSWORD;
  if (!apiKey || !email || !password) return null;
  return { apiKey, email, password, projectId: env.APP_FIREBASE_PROJECT_ID?.trim() || "saseokchanmi" };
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
}

type Value = { stringValue?: string; integerValue?: string; doubleValue?: number; timestampValue?: string };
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
  };
}

export class AppFetchError extends Error {}

const LOGIN_ERRORS: Record<string, string> = {
  INVALID_LOGIN_CREDENTIALS: "앱 관리자 이메일이나 비밀번호가 맞지 않습니다.",
  INVALID_PASSWORD: "앱 관리자 비밀번호가 맞지 않습니다.",
  EMAIL_NOT_FOUND: "앱 관리자 이메일이 없습니다.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "로그인 시도가 많아 잠시 막혔습니다. 나중에 다시 시도해 주세요.",
};

export async function fetchAppInquiries(c: AppConfig, fetchFn: typeof fetch = fetch): Promise<AppInquiry[]> {
  const signal = AbortSignal.timeout(15_000);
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

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents/reservation_inquiries`;
  const out: AppInquiry[] = [];
  let pageToken = "";
  for (let page = 0; page < 20; page++) {
    const res = await fetchFn(`${base}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`, { headers: { authorization: `Bearer ${auth.idToken}` }, signal });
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

    const fields = { status: q.status, name: q.name, phone: q.phone, date: q.date, time: q.time, people: q.people, note: q.note };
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
