"use client";

import { useState } from "react";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import type { Reservation } from "@/lib/contract/reservation";
import { depositDue, won, type DepositHint } from "@/lib/contract/reservation-deposit";
import { btnOutline, btnPrimary, inputCls } from "./ui";

export interface DepositChange {
  estimate?: number | null;
  due?: number | null;
  paid?: number | null;
}

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const comma = (v: string) => (v ? Number(v).toLocaleString("ko-KR") : "");

/** 예약 카드의 예약금 칸: 받을 금액(예상 총액의 10%)과 입금 확인. */
export default function DepositBox({ r, hint, busy, onSave }: { r: Reservation; hint: DepositHint | null; busy: boolean; onSave: (c: DepositChange) => void }) {
  const d = r.deposit;
  const paid = d?.paid;
  const [open, setOpen] = useState(false);
  const [estimate, setEstimate] = useState("");
  const [due, setDue] = useState("");
  const [received, setReceived] = useState("");

  const planned = depositDue({ estimate: Number(estimate) || undefined, due: Number(due) || undefined });
  const toggle = () => {
    if (!open) {
      setEstimate(d?.estimate ? String(d.estimate) : "");
      setDue(d?.due ? String(d.due) : "");
      setReceived(String(paid?.amount ?? depositDue(d) ?? "").replace(/^0$/, ""));
    }
    setOpen(!open);
  };
  const values = (): DepositChange => ({ estimate: Number(estimate) || null, due: Number(due) || null });
  const money = (label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <label className="block text-xs font-semibold text-muted">
      {label}
      <input className={`${inputCls} mt-1 w-full`} inputMode="numeric" value={comma(value)} placeholder={placeholder} onChange={(e) => set(digits(e.target.value))} />
    </label>
  );

  return (
    <div className={`mt-2 w-full rounded-lg border px-2.5 py-2 text-xs ${paid ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50/70"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className={paid ? "text-emerald-800" : "text-red-700"}>
          {paid ? `예약금 ${won(paid.amount)} 입금 완료 (${toKstLocal(paid.at).slice(5, 10).replace("-", "/")})` : `예약금 미입금${depositDue(d) ? ` · ${won(depositDue(d))}` : ""}`}
        </b>
        {paid ? <span className="text-muted">{!d?.estimate ? "잔액: 메뉴가 정해지면 총액 입력" : d.estimate > paid.amount ? `예상 잔액 ${won(d.estimate - paid.amount)}` : null}</span> : null}
        <button type="button" aria-expanded={open} className="ml-auto py-1 font-semibold text-primary underline underline-offset-2" onClick={toggle}>
          {open ? "접기" : paid ? "예약금 수정" : "입력"}
        </button>
      </div>
      {!paid && hint ? (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-foreground">
          입금 문자 있음: {hint.depositor} {won(hint.amount)}
          <button type="button" className={`${btnOutline} !py-1.5 text-xs`} disabled={busy} onClick={() => onSave({ paid: hint.amount })}>
            이 금액으로 입금 확인
          </button>
        </p>
      ) : null}
      {open ? (
        <div className="mt-2 space-y-2">
          {money("예상 총액(원) — 메뉴가 정해지면 입력", estimate, setEstimate, "예: 900,000")}
          {money("예약금(원) — 비우면 총액의 10%", due, setDue, planned ? comma(String(planned)) : "")}
          {money("받은 금액(원)", received, setReceived, planned ? comma(String(planned)) : "")}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${btnPrimary} !py-2 text-xs`}
              disabled={busy || !(Number(received) || planned)}
              onClick={() => {
                onSave({ ...values(), paid: Number(received) || planned });
                setOpen(false);
              }}
            >
              입금 확인
            </button>
            <button
              type="button"
              className={`${btnOutline} !py-2 text-xs`}
              disabled={busy}
              onClick={() => {
                onSave(values());
                setOpen(false);
              }}
            >
              금액만 저장
            </button>
            {paid ? (
              <button type="button" className="px-1 py-2 font-semibold text-red-700 underline underline-offset-2" disabled={busy} onClick={() => window.confirm("입금 완료 표시를 지울까요?") && onSave({ paid: null })}>
                입금 완료 취소
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
