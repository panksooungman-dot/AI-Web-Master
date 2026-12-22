import { fetchWindow, isMonth, kst, MAX_RECORD_MONTHS, type SheetEvent } from "../clock-sheet";
import { sheetConfigOf } from "./clock";
import { loadPayrollSettings } from "./payroll";
import { monthOverrides } from "./weekly";
import type { PayslipViewResult } from "./payslip-view";
import { verifyEmployeePin } from "./payslip-view";
import type { ContractStore } from "./store";

/**
 * 직원 본인의 월간 출퇴근 기록 조회. 급여명세서와 같은 방식으로 직원 링크 + 출퇴근 PIN 4자리로 본인 확인을 하고(같은 잠금),
 * 본인의 기록만 준다. 관리자 정정 사유(note)와 정정 이력은 내려 주지 않고, 정정된 기록인지 여부(source)만 알려 준다.
 * 지각·근무시간 계산은 화면에서 관리자 기록부와 같은 함수(buildSheet)로 한다.
 */

const p2 = (n: number) => String(n).padStart(2, "0");

/** 조회할 수 있는 가장 이른 달(YYYY-MM). */
export function earliestRecordMonth(now: Date): string {
  const k = kst(now.toISOString());
  const idx = k.y * 12 + (k.m - 1) - (MAX_RECORD_MONTHS - 1);
  return `${Math.floor(idx / 12)}-${p2((idx % 12) + 1)}`;
}

export async function employeeRecords(store: ContractStore, input: unknown, now: Date = new Date()): Promise<PayslipViewResult> {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const month = b.month;
  if (!isMonth(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  const thisMonth = kst(now.toISOString()).date.slice(0, 7);
  if (month > thisMonth || month < earliestRecordMonth(now)) {
    return { status: 400, body: { ok: false, error: `조회할 수 있는 기간은 최근 ${MAX_RECORD_MONTHS}개월입니다.` } };
  }

  const v = await verifyEmployeePin(store, b, now);
  if (!v.ok) return v.res;
  const { sub } = v;

  const win = fetchWindow(month);
  const [raw, payroll, ov] = await Promise.all([store.listClockEvents({ submissionId: sub.id, from: win.from, to: win.to }), loadPayrollSettings(store), monthOverrides(store, month)]);
  const events: SheetEvent[] = raw.map((e) => ({ id: e.id, kind: e.kind, at: e.at, source: e.source, note: "" }));
  return {
    status: 200,
    body: { ok: true, name: sub.name, month, config: sheetConfigOf(sub.configSnapshot, ov.of(sub.id)), events, deductBreak: payroll.deductBreak },
  };
}
