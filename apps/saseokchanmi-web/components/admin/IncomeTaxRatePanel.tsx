"use client";

import { useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { inputCls, Notice, Panel, btnOutline } from "./ui";

/**
 * 직원별 소득세율(%). 지정하면 총지급액에 곱해 소득세를 자동 공제하고, 지방소득세(소득세의 10%)가 따로 붙는다.
 * 예: 3 입력 → 소득세 3% + 지방소득세 0.3% = 합계 3.3%. 비워 두거나 0이면 자동 계산하지 않는다.
 */
export function IncomeTaxRatePanel({ rows, rates, onChanged }: { rows: { id: string; name: string }[]; rates: Record<string, number>; onChanged: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function save(id: string) {
    const raw = (draft[id] ?? String(rates[id] ?? "")).trim();
    const rate = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(rate)) return setNotice({ tone: "error", text: "소득세율은 숫자로 입력하세요." });
    setBusy(id);
    const r = await adminApi("/api/admin/payroll/tax-rate", { method: "PUT", body: { id, rate } });
    setBusy("");
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== id)));
    setNotice({ tone: "ok", text: rate > 0 ? "소득세율을 저장했습니다. 아직 확정하지 않은 급여에 바로 반영됩니다." : "소득세 자동 계산을 껐습니다." });
    onChanged();
  }

  if (rows.length === 0) return null;
  return (
    <Panel title="소득세율 (직원별)">
      <div className="space-y-4">
        <p className="text-sm text-muted">직원마다 소득세율(%)을 정해 두면 총지급액에 곱해 소득세를 자동으로 공제합니다. 지방소득세(소득세의 10%)는 따로 붙습니다. 예: 3을 입력하면 3% + 0.3% = 합계 3.3%. 0이거나 비워 두면 자동 계산하지 않고 명세서에서 직접 입력합니다.</p>
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <ul className="divide-y divide-secondary rounded-lg border border-secondary bg-white">
          {rows.map((r) => {
            const value = draft[r.id] ?? (rates[r.id] ? String(rates[r.id]) : "");
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <span className="w-24 shrink-0 font-semibold text-foreground">{r.name}</span>
                <label htmlFor={`tax-rate-${r.id}`} className="sr-only">
                  {r.name} 소득세율
                </label>
                <input id={`tax-rate-${r.id}`} type="number" inputMode="decimal" min={0} max={50} step="0.01" className={`${inputCls} max-w-28`} value={value} placeholder="0" onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))} />
                <span className="text-muted">%</span>
                <button type="button" className={btnOutline} disabled={busy === r.id} onClick={() => save(r.id)}>
                  저장
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
