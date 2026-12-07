import Link from "next/link";
import type { CheckItem, CheckLevel } from "@/lib/contract/payroll-checklist";
import { Panel } from "./ui";

const LABEL: Record<CheckLevel, { text: string; cls: string }> = {
  must: { text: "꼭 확인", cls: "bg-red-100 text-red-800" },
  check: { text: "확인", cls: "bg-amber-100 text-amber-900" },
  info: { text: "참고", cls: "bg-secondary/60 text-foreground" },
  ok: { text: "완료", cls: "bg-emerald-100 text-emerald-900" },
};

/** 이 달 급여에서 지금 사업주가 해야 할 일. 중요한 것부터 나열하고, 직원 이름을 누르면 그 직원의 명세서로 간다. */
export function PayrollChecklist({ items, month }: { items: CheckItem[]; month: string }) {
  if (items.length === 0) return null;
  return (
    <Panel title="이번 달 확인할 것">
      <ul className="space-y-2.5">
        {items.map((it, i) => (
          <li key={i} className="flex items-start gap-2 text-sm">
            <span className={`mt-0.5 inline-flex w-16 shrink-0 items-center justify-center rounded-full px-2.5 py-1 text-xs font-semibold ${LABEL[it.level].cls}`}>{LABEL[it.level].text}</span>
            <div className="min-w-0 flex-1">
              <p className="text-foreground">{it.text}</p>
              {it.people.length ? (
                <p className="mt-1 flex flex-wrap gap-1.5">
                  {it.people.map((p) => (
                    <Link key={p.id} href={`/admin/payroll/slip?id=${p.id}&month=${month}`} className="rounded-full border border-secondary bg-white px-2.5 py-0.5 text-xs font-semibold text-primary hover:border-primary/40">
                      {p.name}
                    </Link>
                  ))}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
