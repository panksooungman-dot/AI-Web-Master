import { kst, scheduleTextOn } from "../clock-sheet";
import { applyRequest, MAX_PENDING, parseRequestInput, type RequestStatus, type ScheduleRequest } from "../requests";
import { monthOfDate } from "../month-lock";
import { mondayOf, overridesOf } from "../weekly";
import { sheetConfigOf } from "./clock";
import { lockedResponse } from "./month-lock-guard";
import type { RequestNotice } from "./notify";
import { verifyEmployeePin, type PayslipViewResult } from "./payslip-view";
import { newId } from "./service";
import { isOwnerSigned } from "./status";
import type { ContractStore } from "./store";

/**
 * 직원 신청(휴가·근무 시간 변경)의 서버 로직.
 * - 직원: 본인 링크 + 출퇴근 PIN으로 본인 확인(급여명세서·출퇴근 기록 조회와 같은 확인·같은 잠금) 후 신청·취소·내 신청 조회.
 * - 사장님: 대기 중인 신청과 최근 처리 내역 조회, 승인·반려. 승인하면 그날의 주간 근무표 칸에 바로 반영한다.
 */

export type RequestResult = PayslipViewResult;

const todayKst = (now: Date): string => kst(now.toISOString()).date;
const MAX_LIST = 50;
const MAX_NOTE_DECISION = 100;

/** 직원 화면에 내려 줄 모양(다른 직원 정보·내부 id 없음). */
function publicRequest(r: ScheduleRequest) {
  return { id: r.id, kind: r.kind, date: r.date, s: r.s, e: r.e, note: r.note, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt, decisionNote: r.decisionNote };
}

/** 직원 본인의 신청 조회·신청·취소. `input.action`은 "list" | "create" | "cancel". */
export async function employeeRequests(store: ContractStore, input: unknown, now: Date = new Date(), onCreated?: (n: RequestNotice) => Promise<void>): Promise<RequestResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const v = await verifyEmployeePin(store, b, now);
  if (!v.ok) return v.res;
  const id = v.sub.id;
  const list = async () => (await store.listRequests({ submissionId: id })).slice(0, MAX_LIST).map(publicRequest);

  if (b.action === "create") {
    const parsed = parseRequestInput(b, todayKst(now));
    if (!parsed.ok) return { status: 400, body: { ok: false, error: parsed.error } };
    const mine = await store.listRequests({ submissionId: id });
    const pending = mine.filter((r) => r.status === "pending");
    if (pending.length >= MAX_PENDING) return { status: 400, body: { ok: false, error: `대기 중인 신청이 ${MAX_PENDING}건입니다. 처리된 뒤에 다시 신청해 주세요.` } };
    if (pending.some((r) => r.kind === parsed.value.kind && r.date === parsed.value.date)) return { status: 409, body: { ok: false, error: "같은 날짜에 같은 종류의 신청이 이미 대기 중입니다." } };
    await store.insertRequest({ id: newId(), submissionId: id, ...parsed.value, status: "pending", createdAt: now.toISOString(), decidedAt: null, decisionNote: "" });
    // 신청은 이미 저장됐다. 사장님 알림이 실패해도 신청 결과에는 영향이 없다.
    try {
      await onCreated?.({ name: v.sub.name, kind: parsed.value.kind, date: parsed.value.date, s: parsed.value.s, e: parsed.value.e });
    } catch {
      /* 알림 실패는 무시 */
    }
    return { status: 201, body: { ok: true, requests: await list() } };
  }

  if (b.action === "cancel") {
    const rec = typeof b.requestId === "string" ? await store.getRequest(b.requestId) : null;
    if (!rec || rec.submissionId !== id) return { status: 404, body: { ok: false, error: "신청을 찾을 수 없습니다." } };
    if (rec.status !== "pending") return { status: 409, body: { ok: false, error: "이미 처리된 신청은 취소할 수 없습니다. 사장님께 말씀해 주세요." } };
    await store.updateRequest({ ...rec, status: "cancelled", decidedAt: now.toISOString() });
    return { status: 200, body: { ok: true, requests: await list() } };
  }

  return { status: 200, body: { ok: true, name: v.sub.name, requests: await list() } };
}

/**
 * 관리자 화면용: 대기 중인 신청(오래된 순)과 최근 처리 내역(최근 10건).
 * 대기 중인 신청에는 그날 지금 정해진 근무(`current`)를 붙여, 무엇이 어떻게 바뀌는지 보고 승인할 수 있게 한다.
 */
export async function adminRequests(store: ContractStore): Promise<RequestResult> {
  const [all, subs] = await Promise.all([store.listRequests(), store.listSubmissions()]);
  const byId = new Map(subs.filter(isOwnerSigned).map((s) => [s.id, s]));
  const weekCache = new Map<string, Awaited<ReturnType<ContractStore["getWeek"]>>>();
  const weekOf = async (date: string) => {
    const m = mondayOf(date);
    if (!weekCache.has(m)) weekCache.set(m, await store.getWeek(m));
    return weekCache.get(m)!;
  };
  const view = async (r: ScheduleRequest) => {
    const s = byId.get(r.submissionId);
    let current = "-";
    if (s) current = scheduleTextOn(sheetConfigOf(s.configSnapshot, overridesOf([await weekOf(r.date)], s.id)), r.date);
    return { ...publicRequest(r), submissionId: r.submissionId, name: s?.name ?? "(삭제된 직원)", current };
  };
  const pending = all.filter((r) => r.status === "pending").sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const decided = all.filter((r) => r.status === "approved" || r.status === "rejected").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "")).slice(0, 10);
  return { status: 200, body: { ok: true, pending: await Promise.all(pending.map(view)), recent: await Promise.all(decided.map(view)) } };
}

/** 사장님이 신청을 승인·반려한다. `input.decision`은 "approve" | "reject", `input.note`는 반려 사유(선택). */
export async function decideRequest(store: ContractStore, id: string, input: unknown, now: Date = new Date()): Promise<RequestResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  if (b.decision !== "approve" && b.decision !== "reject") return { status: 400, body: { ok: false, error: "승인 또는 반려를 선택해 주세요." } };
  const rec = await store.getRequest(id);
  if (!rec) return { status: 404, body: { ok: false, error: "신청을 찾을 수 없습니다." } };
  if (rec.status !== "pending") {
    const label: Record<RequestStatus, string> = { pending: "대기", approved: "승인", rejected: "반려", cancelled: "취소" };
    return { status: 409, body: { ok: false, error: `이미 ${label[rec.status]}된 신청입니다. 화면을 새로 고쳐 주세요.` } };
  }
  const note = typeof b.note === "string" ? b.note.trim().slice(0, MAX_NOTE_DECISION) : "";
  const at = now.toISOString();
  if (b.decision === "reject") {
    await store.updateRequest({ ...rec, status: "rejected", decidedAt: at, decisionNote: note });
    return { status: 200, body: { ok: true } };
  }
  const sub = await store.getSubmission(rec.submissionId);
  if (!sub || !isOwnerSigned(sub)) return { status: 404, body: { ok: false, error: "확정된 계약의 직원을 찾을 수 없습니다." } };
  const locked = await lockedResponse(store, [monthOfDate(rec.date)]);
  if (locked) return locked;
  // 근무표에 먼저 반영하고 신청을 승인 처리한다(반영에 실패하면 신청은 대기로 남는다).
  const week = await store.getWeek(mondayOf(rec.date));
  await store.putWeek(applyRequest(week, rec, at));
  await store.updateRequest({ ...rec, status: "approved", decidedAt: at, decisionNote: note });
  return { status: 200, body: { ok: true } };
}
