"use client";

import { useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { absenceConfirmText, type LeaveOverview } from "@/lib/contract/leave-overview";
import { won } from "@/lib/contract/format";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import { Field, inputCls, Notice, Panel, btnPrimary } from "./ui";

const md = (d: string) => d.slice(5).replace("-", "/");
const dow = (d: string) => new Date(`${d}T12:00:00+09:00`).toLocaleDateString("ko-KR", { weekday: "short" });

/**
 * 직원별 휴무일 미리 지정. 여기서 지정한 날은 월급제 결근 공제 후보에서 자동으로 빠진다.
 * 매주 쉬는 요일은 계약서의 요일별 근무표에서 정하고, 이 화면은 그 밖에 사업주가 정해 주는 휴무일(가게 휴무, 연차, 합의된 병가 등)에 쓴다.
 */
export function LeaveDaysPanel({ month, rows, leave, info, absenceDeduct, onChanged }: { month: string; rows: { id: string; name: string }[]; leave: Record<string, string[]>; info: Record<string, LeaveOverview>; absenceDeduct: boolean; onChanged: () => void }) {
  const [id, setId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const picked = id || rows[0]?.id || "";

  async function copyConfirm(name: string, dates: string[]) {
    try {
      await navigator.clipboard.writeText(absenceConfirmText(name, dates));
      setNotice({ tone: "ok", text: `${name}님께 보낼 확인 문구를 복사했습니다. 문자나 카카오톡에 붙여넣어 보내세요.` });
    } catch {
      setNotice({ tone: "error", text: "복사하지 못했습니다. 브라우저의 클립보드 권한을 확인하세요." });
    }
  }

  async function sendNotice(empId: string, name: string, count: number, noticedAt: string) {
    const again = !!noticedAt && toKstLocal(noticedAt).slice(0, 10) === toKstLocal(new Date().toISOString()).slice(0, 10);
    const ask = again ? `${name}님께 오늘 ${toKstLocal(noticedAt).slice(11, 16)}에 이미 보냈습니다. 같은 알림톡을 또 보낼까요?` : `${name}님께 ${count}일의 출근 기록 확인 알림톡을 보낼까요?`;
    if (!window.confirm(ask)) return;
    setBusy(true);
    const r = await adminApi("/api/admin/payroll/absence-notify", { method: "POST", body: { id: empId, month, force: again } });
    setBusy(false);
    setNotice(r.ok ? { tone: "ok", text: `${name}님께 출근 기록 확인 알림톡을 보냈습니다.` } : { tone: "error", text: r.error });
  }

  async function testSend() {
    if (!window.confirm("결근 알림톡을 사장님 번호로 시험 발송합니다. 직원에게는 가지 않습니다. 보낼까요?")) return;
    setBusy(true);
    const r = await adminApi<{ sent: string[]; failed: string[] }>("/api/admin/payroll/absence-test", { method: "POST", body: {} });
    setBusy(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setNotice({ tone: r.failed.length ? "error" : "ok", text: `시험 알림톡을 보냈습니다: ${r.sent.join(", ")}. 카카오톡에 도착했는지 확인하세요.${r.failed.length ? ` 보내지 못한 번호: ${r.failed.join(" / ")}` : ""}` });
  }

  async function change(empId: string, f: string, t: string, on: boolean) {
    setBusy(true);
    const r = await adminApi("/api/admin/payroll/leave", { method: "PUT", body: { id: empId, from: f, ...(t ? { to: t } : {}), on } });
    setBusy(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setNotice({ tone: "ok", text: on ? "휴무일로 지정했습니다. 결근 공제에서 제외됩니다." : "휴무일 지정을 지웠습니다." });
    onChanged();
  }

  if (rows.length === 0) return null;
  const withLeave = rows.filter((r) => (leave[r.id] ?? []).length > 0);
  return (
    <Panel title="휴무일 지정">
      <div className="space-y-4">
        <p className="text-sm text-muted">사업주가 정해 주는 휴무일(가게 휴무, 연차, 합의된 병가 등)을 직원별로 미리 지정해 두면, 월급제 결근 공제에서 자동으로 빠집니다. 매주 쉬는 요일은 계약서의 요일별 근무표에서 정합니다.</p>
        <div className="overflow-x-auto rounded-lg border border-secondary bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">직원별 고정 휴무 요일, 이번 달 지정 휴무일, 결근 후보</caption>
            <thead className="bg-secondary/40 text-xs text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">직원</th>
                <th scope="col" className="px-3 py-2 font-semibold">매주 쉬는 요일 (계약서)</th>
                <th scope="col" className="px-3 py-2 font-semibold">이번 달 지정 휴무일</th>
                <th scope="col" className="px-3 py-2 font-semibold">결근 후보 (기록 없음)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary">
              {rows.map((r) => {
                const i = info[r.id];
                return (
                  <tr key={r.id}>
                    <th scope="row" className="px-3 py-2 font-semibold text-foreground">{r.name}</th>
                    <td className="px-3 py-2 text-foreground">{!i ? "-" : i.hasSched ? (i.weekOff.length ? i.weekOff.map((d) => `${d}요일`).join(", ") : "쉬는 요일 없음") : <span className="text-muted">근무표 없음</span>}</td>
                    <td className="px-3 py-2 text-foreground">{i && i.registered.length ? i.registered.map((d) => `${md(d)}(${dow(d)})`).join(", ") : <span className="text-muted">없음</span>}</td>
                    <td className="px-3 py-2">
                      {!i ? "-" : !i.hasSched ? <span className="text-muted">근무표가 없어 찾을 수 없음</span> : !i.monthly ? <span className="text-muted">시급제: 일한 시간만큼만 지급</span> : i.absent.length ? <span className="font-semibold text-foreground">{i.absent.length}일 ({i.absent.map(md).join(", ")}){absenceDeduct ? " · 공제됨" : " · 공제 꺼짐"}{i.deduction > 0 ? <span className="block text-xs font-normal text-foreground">{absenceDeduct ? "공제 금액" : "켜면 공제될 예상 금액"} −{won(i.deduction)}</span> : null}<button type="button" className="mt-1 block text-xs font-semibold text-primary underline" onClick={() => void copyConfirm(r.name, i.absent)}>직원 확인 문구 복사</button><button type="button" disabled={busy} className="mt-1 block text-xs font-semibold text-primary underline disabled:opacity-50" onClick={() => void sendNotice(r.id, r.name, i.absent.length, i.noticedAt)}>알림톡으로 보내기</button>{i.noticedAt ? <span className="block text-xs font-normal text-muted">마지막 발송 {toKstLocal(i.noticedAt).slice(5, 16).replace("-", "/").replace("T", " ")}</span> : null}{i.suspect.length ? <span className="mt-1 block text-xs font-normal text-foreground">⚠ {i.suspect.map(md).join(", ")}: 퇴근 기록만 있음 — 출근 기록이 빠졌는지 먼저 확인하세요</span> : null}</span> : <span className="text-muted">없음</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!absenceDeduct ? <p className="text-xs text-muted">월급제 결근 공제가 꺼져 있어 결근 후보가 있어도 급여에서 빼지 않습니다. 아래 &lsquo;결근 공제&rsquo; 설정에서 켜세요.</p> : null}
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-secondary bg-white px-3 py-2">
          <p className="min-w-0 flex-1 text-xs text-muted">결근 알림톡 설정이 맞는지, 직원에게 보내기 전에 사장님 번호로 먼저 받아 볼 수 있습니다.</p>
          <button type="button" disabled={busy} className="text-sm font-semibold text-primary underline disabled:opacity-50" onClick={() => void testSend()}>
            알림톡 시험 발송 (사장님 번호)
          </button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field id="leave-emp" label="직원" className="w-full sm:w-auto">
            <select id="leave-emp" className={`${inputCls} sm:max-w-48`} value={picked} onChange={(e) => setId(e.target.value)}>
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="leave-from" label="휴무 시작일" className="w-full sm:w-auto">
            <input id="leave-from" type="date" className={`${inputCls} sm:max-w-44`} value={from} min={`${month}-01`} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field id="leave-to" label="종료일 (하루면 비워 두세요)" className="w-full sm:w-auto">
            <input id="leave-to" type="date" className={`${inputCls} sm:max-w-44`} value={to} min={from || `${month}-01`} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <button type="button" className={`${btnPrimary} w-full sm:w-auto`} disabled={busy || !from || !picked} onClick={() => change(picked, from, to, true)}>
            휴무일로 지정
          </button>
        </div>
        {withLeave.length === 0 ? (
          <p className="text-sm text-muted">{month.replace("-", "년 ")}월에 지정한 휴무일이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-secondary rounded-lg border border-secondary bg-white">
            {withLeave.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="w-full font-semibold text-foreground sm:w-24 sm:shrink-0">{r.name}</span>
                <span className="flex flex-wrap gap-1.5">
                  {(leave[r.id] ?? []).map((d) => (
                    <span key={d} className="inline-flex items-center gap-1 rounded-full bg-secondary/60 px-2.5 py-1 text-xs font-semibold text-foreground">
                      {md(d)}({dow(d)})
                      <button type="button" aria-label={`${r.name} ${md(d)} 휴무일 지정 지우기`} disabled={busy} className="text-muted hover:text-foreground" onClick={() => change(r.id, d, "", false)}>
                        ×
                      </button>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
