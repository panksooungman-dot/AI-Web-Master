import { addDays, isHm, isYmd, type DayCell, type WeekRecord } from "./weekly";

/**
 * 직원 신청(휴가·근무 시간 변경) (순수 함수, 서버·클라이언트 공용).
 * 직원이 본인 링크와 PIN으로 신청하면 사장님이 승인·반려한다. 승인하면 그날의 주간 근무표 칸에 바로 반영된다
 * (휴가 → 휴무, 근무 시간 변경 → 새 근무 시간). 날짜는 한국 시간 기준 "YYYY-MM-DD"다.
 */

export type RequestKind = "leave" | "change";
export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface ScheduleRequest {
  id: string;
  submissionId: string;
  kind: RequestKind;
  /** 신청한 날짜 */
  date: string;
  /** 근무 시간 변경일 때만 의미가 있다(새 근무 시작·종료). 휴가는 빈 문자열. */
  s: string;
  e: string;
  note: string;
  status: RequestStatus;
  createdAt: string;
  decidedAt: string | null;
  /** 사장님이 반려할 때 남기는 사유(선택) */
  decisionNote: string;
}

export const KIND_LABEL: Record<RequestKind, string> = { leave: "휴가", change: "근무 시간 변경" };
export const STATUS_LABEL: Record<RequestStatus, string> = { pending: "대기", approved: "승인", rejected: "반려", cancelled: "취소" };

export const MAX_NOTE = 100;
/** 한 직원이 동시에 대기시킬 수 있는 신청 수 */
export const MAX_PENDING = 10;
/** 오늘부터 이 일수 뒤까지만 신청할 수 있다. */
export const MAX_AHEAD_DAYS = 120;

const minOf = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** 직원이 보낸 신청 내용을 검증한다. `today`는 오늘(한국 시간) "YYYY-MM-DD". */
export function parseRequestInput(
  input: unknown,
  today: string,
): { ok: true; value: { kind: RequestKind; date: string; s: string; e: string; note: string } } | { ok: false; error: string } {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  if (b.kind !== "leave" && b.kind !== "change") return { ok: false, error: "신청 종류를 선택해 주세요." };
  if (!isYmd(b.date)) return { ok: false, error: "날짜를 선택해 주세요." };
  if (b.date < today) return { ok: false, error: "지난 날짜는 신청할 수 없습니다. 사장님께 직접 말씀해 주세요." };
  if (b.date > addDays(today, MAX_AHEAD_DAYS)) return { ok: false, error: `${MAX_AHEAD_DAYS}일 뒤까지만 신청할 수 있습니다.` };
  let s = "";
  let e = "";
  if (b.kind === "change") {
    if (!isHm(b.s) || !isHm(b.e) || minOf(b.s) >= minOf(b.e)) return { ok: false, error: "바꾸려는 근무 시간의 시작과 종료를 입력해 주세요. 시작이 종료보다 빨라야 합니다." };
    s = b.s;
    e = b.e;
  }
  const note = typeof b.note === "string" ? b.note.trim().slice(0, MAX_NOTE) : "";
  return { ok: true, value: { kind: b.kind, date: b.date, s, e, note } };
}

/** 승인한 신청을 그 주의 근무표에 반영한다(원본은 바꾸지 않는다). */
export function applyRequest(week: WeekRecord, req: Pick<ScheduleRequest, "submissionId" | "kind" | "date" | "s" | "e">, now: string): WeekRecord {
  const cell: DayCell = req.kind === "leave" ? { t: "off" } : { t: "work", s: req.s, e: req.e };
  return { ...week, cells: { ...week.cells, [req.submissionId]: { ...(week.cells[req.submissionId] ?? {}), [req.date]: cell } }, updatedAt: now };
}

const KINDS: readonly string[] = ["leave", "change"];
const STATUSES: readonly string[] = ["pending", "approved", "rejected", "cancelled"];

/** 저장된 값(오래된 파일·DB)을 안전한 모양으로 바로잡는다. 못 쓰는 값이면 null. */
export function normalizeRequest(v: unknown): ScheduleRequest | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.submissionId !== "string" || !KINDS.includes(o.kind as string) || !STATUSES.includes(o.status as string) || !isYmd(o.date)) return null;
  return {
    id: o.id,
    submissionId: o.submissionId,
    kind: o.kind as RequestKind,
    date: o.date,
    s: typeof o.s === "string" ? o.s : "",
    e: typeof o.e === "string" ? o.e : "",
    note: typeof o.note === "string" ? o.note : "",
    status: o.status as RequestStatus,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : "",
    decidedAt: typeof o.decidedAt === "string" ? o.decidedAt : null,
    decisionNote: typeof o.decisionNote === "string" ? o.decisionNote : "",
  };
}
