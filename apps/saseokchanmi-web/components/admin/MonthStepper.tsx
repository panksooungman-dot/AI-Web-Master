"use client";

import { isMonth } from "@/lib/contract/clock-sheet";
import { shiftMonth } from "@/lib/contract/month";
import { inputCls } from "./ui";

const stepCls =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-primary text-primary transition hover:bg-secondary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** 월 선택 칸 양옆에 이전 달·다음 달 버튼을 붙인 입력. 월말 정산 때 한 번에 넘기기 위한 것. */
export function MonthStepper({ id, value, onChange }: { id: string; value: string; onChange: (month: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="이전 달" className={stepCls} onClick={() => onChange(shiftMonth(value, -1))}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <input id={id} type="month" className={inputCls} value={value} onChange={(e) => isMonth(e.target.value) && onChange(e.target.value)} />
      <button type="button" aria-label="다음 달" className={stepCls} onClick={() => onChange(shiftMonth(value, 1))}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}
