import { normalizeFollowUps, type FollowUp } from "./reservation-followup";
import { normalizeSeats } from "./seats";
import { normalizeDeposit, type ReservationDeposit } from "./reservation-deposit";
/**
 * 예약 정리(순수 함수, 서버·클라이언트 공용).
 * 통화 요약처럼 자유롭게 쓴 한글 글에서 날짜·시간·인원·이름·연락처·요청사항을 뽑는다. AI 없이 규칙으로만 읽으므로 항상 같은 결과가 나오고,
 * 읽지 못한 항목은 `missing`으로 알려 사장님이 확인·보충한 뒤 저장하게 한다(잘못 읽은 값이 그대로 확정되지 않도록).
 */

export type ReservationStatus = "pending" | "confirmed" | "cancelled";
/** "app"은 앱(Firebase)에서 읽어 온 예약. 홈페이지에서는 보기만 한다. */
/** "naver"는 네이버 예약 알림 메일로 들어온 예약(전화번호가 없고 이름이 가려져 온다). */
export type ReservationSource = "paste" | "phone" | "manual" | "app" | "naver";

export const STATUS_LABEL: Record<ReservationStatus, string> = { pending: "확인 대기", confirmed: "확정", cancelled: "취소" };

export const MAX_NAME = 30;
export const MAX_NOTE = 500;
export const MAX_RAW = 4000;
export const MAX_PEOPLE = 300;

export interface ReservationFields {
  name: string;
  /** 숫자만 또는 하이픈 형식으로 정리된 연락처. 없으면 빈 문자열 */
  phone: string;
  /** YYYY-MM-DD. 모르면 빈 문자열 */
  date: string;
  /** HH:mm(24시간). 모르면 빈 문자열 */
  time: string;
  /** 모르면 0 */
  people: number;
  note: string;
}

export type VisitAnswer = "coming" | "change";

export interface Reservation extends ReservationFields {
  id: string;
  status: ReservationStatus;
  source: ReservationSource;
  /** 붙여넣은(받은) 통화 요약 원문 */
  raw: string;
  /** 녹음 파일로 받은 경우 파일 내용의 지문. 같은 파일이 다시 오면 새로 만들지 않는다 */
  audioKey?: string;
  /** 녹음 파일 이름의 지문. 통화 기록만 먼저 받고 녹음이 뒤따라 올 때 같은 통화로 묶는다 */
  callKey?: string;
  /** 예약이 아닌 통화의 종류: 일반 문의(영업시간·위치 등) / 기타(광고·거래처 등). 예약 통화는 없다 */
  callKind?: "inquiry" | "etc";
  /** 확정 안내를 보낸 때의 "날짜 시간 인원". 내용이 바뀌면 다시 보낼 수 있다 */
  confirmSentKey?: string;
  /** 실패한 알림 대신 문자를 직접 보냈다고 표시한 발송 기록 id */
  smsDone?: string[];
  /** 30명 이상 예약의 예약금 */
  deposit?: ReservationDeposit;
  /** 같은 손님과 다시 통화한 기록 */
  followUps?: FollowUp[];
  /** 앱에서 예약금 입금을 확인하고 안내를 보낸 앱 예약 */
  appDeposit?: true;
  /** 예약금 확인 안내를 보낸 때의 "날짜 시간 인원" */
  depositSentKey?: string;
  /** 배정한 자리(lib/contract/seats의 id) */
  seats?: string[];
  /** 전날 안내를 보낸 방문 날짜 */
  remindSentFor?: string;
  /** 손님 방문 확인 화면(/visit/토큰)의 추측할 수 없는 토큰 */
  visitToken?: string;
  /** 손님의 답. key는 답할 때의 "날짜 시간 인원"이라 예약이 바뀌면 옛 답은 무시한다 */
  visitReply?: { answer: VisitAnswer; at: string; key: string };
  createdAt: string;
  updatedAt: string;
}

export type MissingField = "date" | "time" | "people" | "name" | "phone";
export interface ParsedReservation extends ReservationFields {
  missing: MissingField[];
}

// ── 날짜 도우미 ────────────────────────────────────────────────

const DAY_MS = 86_400_000;
const p2 = (n: number) => String(n).padStart(2, "0");
const utc = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const ymdOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => ymdOf(utc(ymd) + n * DAY_MS);
/** 월=0 … 일=6 */
const dowOf = (ymd: string) => (new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7;

export function isRealDate(ymd: unknown): ymd is string {
  if (typeof ymd !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const d = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && ymdOf(d.getTime()) === ymd;
}

export const isHm = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const DOW_KO = ["월", "화", "수", "목", "금", "토", "일"];
export const dowLabel = (ymd: string): string => DOW_KO[dowOf(ymd)];

/** 월/일로 정해진 날짜를 오늘 이후의 가장 가까운 날로 만든다(이미 지난 날짜면 내년). 없는 날짜(2/30 등)면 "". */
function upcoming(month: number, day: number, today: string): string {
  const y = Number(today.slice(0, 4));
  for (const year of [y, y + 1]) {
    const c = `${year}-${p2(month)}-${p2(day)}`;
    if (isRealDate(c) && c >= today) return c;
  }
  return "";
}

// ── 한글 수 ───────────────────────────────────────────────────

const UNITS: Record<string, number> = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 석: 3, 네: 4, 넷: 4, 넉: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
const TENS: Record<string, number> = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50 };

/** "열두", "스물다섯", "다섯" 같은 고유어 수를 숫자로. 못 읽으면 0. */
export function koreanCount(word: string): number {
  const w = word.replace(/\s+/g, "");
  if (UNITS[w]) return UNITS[w];
  for (const [t, v] of Object.entries(TENS)) {
    if (w === t) return v;
    if (w.startsWith(t) && UNITS[w.slice(t.length)]) return v + UNITS[w.slice(t.length)];
  }
  return 0;
}

const NATIVE = "(?:스물|스무|서른|마흔|쉰|열)?(?:한|하나|두|둘|세|셋|석|네|넷|넉|다섯|여섯|일곱|여덟|아홉)?";

// ── 읽기 ──────────────────────────────────────────────────────

function readTime(text: string): { time: string; span: [number, number] | null } {
  // 17:30, 6:30
  const colon = /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/.exec(text);
  const word = /(오전|오후|아침|점심|낮|저녁|밤|새벽)?\s*(\d{1,2})\s*시(?:\s*(?:(\d{1,2})\s*분(?!이서|이|들|께서)|(반)))?/.exec(text);
  const hit = [colon, word].filter((m): m is RegExpExecArray => m !== null).sort((a, b) => a.index - b.index)[0];
  if (!hit) return { time: "", span: null };
  const span: [number, number] = [hit.index, hit.index + hit[0].length];
  if (hit === colon) {
    const h = Number(colon![1]);
    return { time: `${p2(h)}:${colon![2]}`, span };
  }
  const meridiem = word![1] ?? "";
  let h = Number(word![2]);
  const m = word![4] ? 30 : word![3] ? Number(word![3]) : 0;
  if (h > 24 || m > 59) return { time: "", span: null };
  if (/오후|저녁|밤/.test(meridiem)) {
    if (h < 12) h += 12;
  } else if (/오전|아침|새벽/.test(meridiem)) {
    if (h === 12) h = 0;
  } else if (/점심|낮/.test(meridiem)) {
    if (h <= 5) h += 12;
  } else if (h >= 1 && h <= 8) {
    h += 12; // 식당 예약에서 "6시"는 저녁 6시, "1시"는 오후 1시
  }
  if (h > 23) return { time: "", span: null };
  return { time: `${p2(h)}:${p2(m)}`, span };
}

function readDate(text: string, today: string): string {
  let m = /(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/.exec(text);
  if (m) {
    const c = `${m[1]}-${p2(Number(m[2]))}-${p2(Number(m[3]))}`;
    if (isRealDate(c)) return c;
  }
  m = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(text);
  if (m) return upcoming(Number(m[1]), Number(m[2]), today);
  m = /(?<![\d.\-/])(\d{1,2})\s*[./]\s*(\d{1,2})(?![\d.\-/:])/.exec(text);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return upcoming(Number(m[1]), Number(m[2]), today);

  if (/모레|내일모레/.test(text)) return addDays(today, 2);
  if (/내일/.test(text)) return addDays(today, 1);
  if (/오늘/.test(text)) return today;

  const wk = /(이번\s*주|다음\s*주|담주|차주)?\s*(월|화|수|목|금|토|일)요일/.exec(text);
  if (wk) {
    const target = DOW_KO.indexOf(wk[2]);
    const monday = addDays(today, -dowOf(today));
    if (wk[1]) {
      const next = /다음|담주|차주/.test(wk[1]);
      return addDays(monday, target + (next ? 7 : 0));
    }
    let delta = target - dowOf(today);
    if (delta < 0) delta += 7;
    return addDays(today, delta);
  }

  m = /(?<![\d월])(\d{1,2})\s*일(?!\s*(?:전|후|간|동안|째|정도|이상|이내))/.exec(text);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(today.slice(5, 7));
    const thisMonth = upcoming(mo, d, today);
    if (thisMonth && thisMonth.slice(0, 7) === today.slice(0, 7)) return thisMonth;
    return upcoming(mo === 12 ? 1 : mo + 1, d, mo === 12 ? `${Number(today.slice(0, 4)) + 1}-01-01` : today);
  }
  return "";
}

function readPeople(text: string): number {
  type Hit = { n: number; before: string };
  const hits: Hit[] = [];
  const push = (n: number, idx: number) => {
    if (n >= 1 && n <= MAX_PEOPLE) hits.push({ n, before: text.slice(Math.max(0, idx - 8), idx) });
  };
  for (const m of text.matchAll(/(\d{1,3})\s*(?:명|분이서|분이|분들|분께서)(?![가-힣]*\s*전)/g)) push(Number(m[1]), m.index!);
  for (const m of text.matchAll(new RegExp(`(?<![가-힣])(${NATIVE})\\s*(?:명|분이서|분이|분들)`, "g"))) {
    const n = koreanCount(m[1]);
    if (n) push(n, m.index!);
  }
  if (!hits.length) return 0;
  const total = hits.find((h) => /총|합계|모두|전체|인원/.test(h.before));
  if (total) return total.n;
  const kids = hits.filter((h) => /아이|어린이|유아|아기|애들|초등|학생/.test(h.before));
  const adults = hits.filter((h) => !kids.includes(h));
  if (kids.length && adults.length) return adults[0].n + kids.reduce((a, h) => a + h.n, 0);
  return hits[0].n;
}

/** 연락처를 하이픈 형식으로. 숫자가 9~11자리가 아니면 "". */
export function formatPhone(v: string): string {
  const d = v.replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return d.startsWith("02") ? `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9 && d.startsWith("02")) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return "";
}

function readPhone(text: string, ignore: string[]): string {
  const skip = new Set(ignore.map((p) => p.replace(/\D/g, "")));
  const found: string[] = [];
  for (const m of text.matchAll(/(?<!\d)0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g)) {
    const f = formatPhone(m[0]);
    if (f && !skip.has(f.replace(/\D/g, ""))) found.push(f);
  }
  return found.find((f) => f.startsWith("01")) ?? found[0] ?? "";
}

const NOT_NAME = new Set(["고객", "사장", "손님", "직원", "담당", "담당자", "식당", "매장", "예약", "문의", "확인", "정보", "대표", "원장", "선생", "목사", "장로", "집사", "권사", "어르신", "여러분", "가게", "모르겠음", "모르겠다", "모름", "몰라", "미정", "미확인", "불명", "없음", "알수없음"]);

/** 이름으로 볼 수 없는 말(서술어로 끝나는 말, 호칭·불명 표현)인가. */
const notAName = (w: string) => NOT_NAME.has(w) || /(?:음|다|요|서|고)$/.test(w);

function readName(text: string): string {
  // 이름 뒤에 "않음·못·없음·모르겠음"이 이어지면 이름이 아니라 "이름을 모른다"는 말이다("성함은 확인되지 않음").
  const labelled = /(?:예약자|예약자명|성함|성명|이름)\s*(?:은|는|이|가|:|：)?\s*([가-힣]{2,4})(?:고객님|님|씨)?(?:께서|이|가|은|는)?(?![가-힣])(?!\s*(?:않|못|없|모르))/.exec(text);
  const label = labelled?.[1].replace(/(?:고객님|손님|님|씨)$/, "");
  if (label && label.length >= 2 && !notAName(label)) return label;
  for (const m of text.matchAll(/(?<![가-힣])([가-힣]{2,4})\s*(?:고객님|손님|님|씨)(?:이|은|는|께서|께|을|를|의|도|과|와|으로|에게)?(?![가-힣])/g)) {
    if (!notAName(m[1]) && !/안녕|감사|문의|예약/.test(m[1])) return m[1];
  }
  const titled = /(?<![가-힣])([가-힣]{2,3})\s+(?:대표|사장|팀장|부장|과장|목사|장로|집사|권사|선생|원장)님/.exec(text);
  return titled && !notAName(titled[1]) ? titled[1] : "";
}

const NOTE_WORDS = /룸|방으로|단체석|좌석|자리|창가|조용|유아|아기|의자|주차|버스|생일|케이크|돌잔치|환갑|칠순|송년회|회식|모임|기도원|수목원|관광|알레르기|채식|휠체어|어르신|노인|코스|솥밥|정식|메뉴|세금계산서|영수증|선결제|포장|취소|변경|늦|미리|도착/;

/** 날짜·시간·인원·연락처처럼 이미 다른 칸에 읽어 낸 정보가 들어 있는 조각인가. */
const INFO = /\d{1,2}\s*월|\d{1,2}\s*일|\d{1,2}\s*시|\d{1,2}:\d{2}|\d{1,3}\s*명|\d{2,4}[-\s]?\d{3,4}[-\s]?\d{4}|오늘|내일|모레|(?:월|화|수|목|금|토|일)요일/;

/**
 * 요청사항·메모. 요청과 관련된 문장만 모으되, 날짜·시간·인원이 이미 들어 있는 조각은 그 정보가 다른 칸과 겹치므로
 * 요청 키워드(예: "송년회")만 남긴다. 같은 내용은 한 번만 쓴다.
 */
function readNote(text: string): string {
  const sentences = text
    .split(/\n+|(?<=[.!?。])\s+|(?<=다)\s+(?=[가-힣])/)
    .map((x) => x.replace(/^[\s\-•·*▪●]+/, "").trim())
    .filter((x) => x.length >= 4 && NOTE_WORDS.test(x));
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (v: string) => {
    if (!v || seen.has(v)) return;
    seen.add(v);
    out.push(v);
  };
  for (const sentence of sentences) {
    for (const clause of sentence.split(/[,，、]\s*/)) {
      if (!NOTE_WORDS.test(clause)) continue;
      if (INFO.test(clause)) for (const k of clause.match(new RegExp(NOTE_WORDS.source, "g")) ?? []) add(k);
      else add(clause.trim());
    }
  }
  return out.join(" / ").slice(0, MAX_NOTE);
}

/**
 * 통화 요약에서 예약 항목을 읽는다. `today`는 한국 날짜 "YYYY-MM-DD"(상대 날짜와 연도를 정하는 기준).
 * `ignorePhones`에는 가게 번호를 넣어 고객 연락처로 잘못 읽지 않게 한다.
 */
export function parseReservationText(input: string, today: string, opts: { ignorePhones?: string[] } = {}): ParsedReservation {
  const text = input.replace(/[\u200b\ufeff]/g, "").replace(/[ \t]+/g, " ").slice(0, MAX_RAW);
  const phone = readPhone(text, opts.ignorePhones ?? []);
  // 연락처 숫자가 날짜·시간·인원으로 읽히지 않도록 먼저 지운다.
  const body = text.replace(/(?<!\d)0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g, " ");
  const { time, span } = readTime(body);
  const rest = span ? body.slice(0, span[0]) + " " + body.slice(span[1]) : body;
  const date = readDate(rest, today);
  const people = readPeople(rest);
  const name = readName(text);
  const note = readNote(text);
  const missing: MissingField[] = [];
  if (!date) missing.push("date");
  if (!time) missing.push("time");
  if (!people) missing.push("people");
  if (!name) missing.push("name");
  if (!phone) missing.push("phone");
  return { name, phone, date, time, people, note, missing };
}

// ── 저장 전 검사 ─────────────────────────────────────────────

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");

/** 사장님이 보낸 예약 항목을 검사해 저장할 값으로 만든다. 확정(`confirmed`)으로 저장하려면 날짜·시간·인원이 있어야 한다. */
export function validateReservationFields(input: unknown, status: ReservationStatus): { ok: true; value: ReservationFields } | { ok: false; error: string } {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const date = str(b.date, 10);
  const time = str(b.time, 5);
  if (date && !isRealDate(date)) return { ok: false, error: "날짜를 확인해 주세요." };
  if (time && !isHm(time)) return { ok: false, error: "시간을 확인해 주세요." };
  const rawPeople = typeof b.people === "number" ? b.people : Number(str(b.people, 6) || 0);
  if (!Number.isInteger(rawPeople) || rawPeople < 0 || rawPeople > MAX_PEOPLE) return { ok: false, error: `인원은 0~${MAX_PEOPLE}명 사이로 입력해 주세요.` };
  const phoneIn = str(b.phone, 20);
  const phone = phoneIn ? formatPhone(phoneIn) : "";
  if (phoneIn && !phone) return { ok: false, error: "연락처를 확인해 주세요." };
  const value: ReservationFields = { name: str(b.name, MAX_NAME), phone, date, time, people: rawPeople, note: str(b.note, MAX_NOTE) };
  if (status === "confirmed" && (!value.date || !value.time || !value.people)) return { ok: false, error: "확정하려면 날짜, 시간, 인원이 모두 있어야 합니다." };
  return { ok: true, value };
}

/** 저장된 값(오래된 파일·DB)을 안전한 모양으로 바로잡는다. 읽을 수 없으면 null. */
function visitReplyValue(v: unknown): Reservation["visitReply"] {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  if (!o || (o.answer !== "coming" && o.answer !== "change") || typeof o.at !== "string" || typeof o.key !== "string") return undefined;
  return { answer: o.answer, at: o.at, key: o.key.slice(0, 40) };
}

export function normalizeReservation(v: unknown): Reservation | null {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  if (!o || typeof o.id !== "string" || !o.id) return null;
  const status: ReservationStatus = o.status === "confirmed" || o.status === "cancelled" ? o.status : "pending";
  const source: ReservationSource = o.source === "phone" || o.source === "manual" || o.source === "app" || o.source === "naver" ? o.source : "paste";
  const date = typeof o.date === "string" && isRealDate(o.date) ? o.date : "";
  const time = typeof o.time === "string" && isHm(o.time) ? o.time : "";
  const people = typeof o.people === "number" && Number.isInteger(o.people) && o.people >= 0 && o.people <= MAX_PEOPLE ? o.people : 0;
  return {
    id: o.id,
    status,
    source,
    name: str(o.name, MAX_NAME),
    phone: typeof o.phone === "string" ? formatPhone(o.phone) : "",
    date,
    time,
    people,
    note: str(o.note, MAX_NOTE),
    raw: typeof o.raw === "string" ? o.raw.slice(0, MAX_RAW) : "",
    ...(typeof o.audioKey === "string" && o.audioKey ? { audioKey: o.audioKey.slice(0, 64) } : {}),
    ...(typeof o.callKey === "string" && o.callKey ? { callKey: o.callKey.slice(0, 64) } : {}),
    ...(o.callKind === "inquiry" || o.callKind === "etc" ? { callKind: o.callKind } : {}),
    ...(typeof o.confirmSentKey === "string" && o.confirmSentKey ? { confirmSentKey: o.confirmSentKey.slice(0, 40) } : {}),
    ...(Array.isArray(o.smsDone) && o.smsDone.length ? { smsDone: o.smsDone.filter((x): x is string => typeof x === "string").slice(-20) } : {}),
    ...(normalizeDeposit(o.deposit) ? { deposit: normalizeDeposit(o.deposit) } : {}),
    ...(normalizeFollowUps(o.followUps) ? { followUps: normalizeFollowUps(o.followUps) } : {}),
    ...(o.appDeposit === true ? { appDeposit: true as const } : {}),
    ...(typeof o.depositSentKey === "string" && o.depositSentKey ? { depositSentKey: o.depositSentKey.slice(0, 40) } : {}),
    ...(normalizeSeats(o.seats) ? { seats: normalizeSeats(o.seats) } : {}),
    ...(typeof o.remindSentFor === "string" && o.remindSentFor ? { remindSentFor: o.remindSentFor.slice(0, 10) } : {}),
    ...(typeof o.visitToken === "string" && o.visitToken ? { visitToken: o.visitToken.slice(0, 32) } : {}),
    ...(visitReplyValue(o.visitReply) ? { visitReply: visitReplyValue(o.visitReply) } : {}),
    createdAt: typeof o.createdAt === "string" ? o.createdAt : "",
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
  };
}

export const noticeKey = (r: Pick<ReservationFields, "date" | "time" | "people">): string => `${r.date} ${r.time} ${r.people}`;
/** 알림톡을 받을 수 있는 휴대전화 번호인지 */
export const isMobile = (phone: string): boolean => /^01[016789]\d{7,8}$/.test(phone.replace(/\D/g, ""));

/** 목록 정렬: 날짜·시간 순(날짜 없는 것은 뒤로), 같으면 먼저 들어온 순. */
export function compareReservations(a: Reservation, b: Reservation): number {
  const ka = a.date ? `${a.date} ${a.time || "99:99"}` : "9999";
  const kb = b.date ? `${b.date} ${b.time || "99:99"}` : "9999";
  return ka.localeCompare(kb) || a.createdAt.localeCompare(b.createdAt);
}
