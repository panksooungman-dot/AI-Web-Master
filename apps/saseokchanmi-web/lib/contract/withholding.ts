import { csvCell } from "./clock-summary";
import type { PayStatement } from "./payroll";

/** 확정된 급여의 원천징수(소득세·지방소득세) 월 요약. 세무사에게 넘기거나 신고 금액을 맞춰 볼 때 쓴다. */
export interface WithholdingInput {
  name: string;
  month: string;
  payDate: string;
  statement: PayStatement;
}

export interface WithholdingRow {
  name: string;
  month: string;
  payDate: string;
  gross: number;
  incomeTax: number;
  localTax: number;
  total: number;
}

export interface WithholdingSummary {
  rows: WithholdingRow[];
  incomeTax: number;
  localTax: number;
  total: number;
  /** 지급일이 속한 달별 납부 기한(지급일이 속한 달의 다음 달 10일). 휴일이면 다음 영업일로 넘어간다. */
  due: { payMonth: string; date: string }[];
}

const sumOf = (s: PayStatement, key: string) => s.deductions.filter((l) => l.key === key).reduce((t, l) => t + l.amount, 0);

export function dueDateOf(payDate: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(payDate);
  if (!m) return "";
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return `${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}-10`;
}

export function withholdingSummary(list: WithholdingInput[]): WithholdingSummary {
  const rows = list
    .map((r) => {
      const incomeTax = sumOf(r.statement, "incomeTax");
      const localTax = sumOf(r.statement, "localTax");
      return { name: r.name, month: r.month, payDate: r.payDate, gross: r.statement.gross, incomeTax, localTax, total: incomeTax + localTax };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const payMonths = [...new Set(rows.map((r) => r.payDate.slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort();
  return {
    rows,
    incomeTax: rows.reduce((t, r) => t + r.incomeTax, 0),
    localTax: rows.reduce((t, r) => t + r.localTax, 0),
    total: rows.reduce((t, r) => t + r.total, 0),
    due: payMonths.map((pm) => ({ payMonth: pm, date: dueDateOf(`${pm}-01`) })),
  };
}

/** 원천세 요약 CSV. 엑셀에서 한글이 깨지지 않게 하려면 저장할 때 파일 맨 앞에 BOM(﻿)을 붙인다. */
export function withholdingCsv(s: WithholdingSummary): string {
  const header = ["직원", "귀속 월", "지급일", "총지급액", "소득세", "지방소득세", "원천징수 합계"];
  const rows = s.rows.map((r) => [r.name, r.month, r.payDate, r.gross, r.incomeTax, r.localTax, r.total]);
  const gross = s.rows.reduce((t, r) => t + r.gross, 0);
  const total = ["합계", "", "", gross, s.incomeTax, s.localTax, s.total];
  return [header, ...rows, ...(rows.length ? [total] : [])].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
