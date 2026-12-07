"use client";

import { useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { DEFAULT_INCOME_TAX_RATE } from "@/lib/contract/payroll";
import { inputCls, Notice, Panel, btnOutline } from "./ui";

/**
 * 소득세는 기본 3%(지방소득세 0.3%가 따로 붙어 합계 3.3%)로 모든 직원에게 자동 공제한다.
 * 이 패널은 직원별로 다른 세율을 쓰거나(예: 2), 공제하지 않을 직원(0)을 정할 때만 쓴다. 비우고 저장하면 기본값(3%)으로 돌아간다.
 */
export function IncomeTaxRatePanel({ rows, rates, onChanged }: { rows: { id: string; name: string }[]; rates: Record<string, number>; onChanged: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function save(id: string) {
    const raw = (draft[id] ?? String(rates[id] ?? "")).trim();
    const rate = raw === "" ? null : Number(raw);
    if (rate !== null && !Number.isFinite(rate)) return setNotice({ tone: "error", text: "소득세율은 숫자로 입력하세요." });
    setBusy(id);
    const r = await adminApi("/api/admin/payroll/tax-rate", { method: "PUT", body: { id, rate } });
    setBusy("");
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== id)));
    setNotice({ tone: "ok", text: rate === null ? "기본 소득세율(3%)로 되돌렸습니다." : rate > 0 ? "소득세율을 저장했습니다. 아직 확정하지 않은 급여에 바로 반영됩니다." : "이 직원은 소득세를 공제하지 않습니다." });
    onChanged();
  }

  if (rows.length === 0) return null;
  return (
    <Panel title="소득세율 (직원별)">
      <div className="space-y-4">
        <p className="text-sm text-muted">소득세는 기본 3%에 지방소득세 0.3%를 더한 합계 3.3%를 총지급액에서 자동으로 공제합니다. 직원마다 세율을 다르게 하려면 여기서 바꾸고, 공제하지 않을 직원은 0을 입력하세요. 비우고 저장하면 기본값(3%)으로 돌아갑니다.</p>
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <ul className="divide-y divide-secondary rounded-lg border border-secondary bg-white">
          {rows.map((r) => {
            const value = draft[r.id] ?? String(rates[r.id] ?? DEFAULT_INCOME_TAX_RATE);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
                <span className="w-full font-semibold text-foreground sm:w-24 sm:shrink-0">{r.name}</span>
                <label htmlFor={`tax-rate-${r.id}`} className="sr-only">
                  {r.name} 소득세율
                </label>
                <input id={`tax-rate-${r.id}`} type="number" inputMode="decimal" min={0} max={50} step="0.01" className={`${inputCls} max-w-28`} value={value} placeholder={String(DEFAULT_INCOME_TAX_RATE)} onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))} />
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
