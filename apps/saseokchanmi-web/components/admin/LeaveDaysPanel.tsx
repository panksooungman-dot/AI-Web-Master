"use client";

import { useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { Field, inputCls, Notice, Panel, btnPrimary } from "./ui";

const md = (d: string) => d.slice(5).replace("-", "/");
const dow = (d: string) => new Date(`${d}T12:00:00+09:00`).toLocaleDateString("ko-KR", { weekday: "short" });

/**
 * 직원별 휴무일 미리 지정. 여기서 지정한 날은 월급제 결근 공제 후보에서 자동으로 빠진다.
 * 매주 쉬는 요일은 계약서의 요일별 근무표에서 정하고, 이 화면은 그 밖에 사업주가 정해 주는 휴무일(가게 휴무, 연차, 합의된 병가 등)에 쓴다.
 */
export function LeaveDaysPanel({ month, rows, leave, onChanged }: { month: string; rows: { id: string; name: string }[]; leave: Record<string, string[]>; onChanged: () => void }) {
  const [id, setId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const picked = id || rows[0]?.id || "";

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
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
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
