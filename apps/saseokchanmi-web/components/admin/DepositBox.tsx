"use client";

import { useState } from "react";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import type { Reservation } from "@/lib/contract/reservation";
import { depositDue, MAX_QTY, MENU_PRICES, menuTotal, won, type DepositHint } from "@/lib/contract/reservation-deposit";
import { btnOutline, btnPrimary, inputCls } from "./ui";

export interface DepositChange {
  menu?: { name: string; qty: number }[] | null;
  estimate?: number | null;
  due?: number | null;
  paid?: number | null;
}

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const comma = (v: string) => (v ? Number(v).toLocaleString("ko-KR") : "");

/** 예약 카드의 예약금 칸: 받을 금액(예상 총액의 10%)과 입금 확인. */
export default function DepositBox({ r, hint, busy, onSave, onNotice }: { r: Reservation; hint: DepositHint | null; busy: boolean; onSave: (c: DepositChange) => void; onNotice: (() => void) | null }) {
  const d = r.deposit;
  const paid = d?.paid;
  const done = !!paid || !!r.appDeposit;
  const [open, setOpen] = useState(false);
  const [estimate, setEstimate] = useState("");
  const [due, setDue] = useState("");
  const [received, setReceived] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});

  // 이미 적어 둔 메뉴는 그때 가격으로, 메뉴판에서 빠졌어도 목록에 남긴다.
  const saved = d?.menu ?? [];
  const choices = [
    ...MENU_PRICES.map((m) => ({ ...m, price: saved.find((s) => s.name === m.name)?.price ?? m.price })),
    ...saved.filter((s) => !MENU_PRICES.some((m) => m.name === s.name)).map((s) => ({ name: s.name, price: s.price, extra: false })),
  ];
  const picked = choices.flatMap((m) => (Number(qty[m.name]) ? [{ name: m.name, price: m.price, qty: Math.min(Number(qty[m.name]), MAX_QTY) }] : []));
  const total = picked.length ? menuTotal(picked) : Number(estimate);
  const planned = depositDue({ estimate: total || undefined, due: Number(due) || undefined });
  const toggle = () => {
    if (!open) {
      setEstimate(d?.estimate && !d.menu ? String(d.estimate) : "");
      setQty(Object.fromEntries(saved.map((m) => [m.name, String(m.qty)])));
      setDue(d?.due ? String(d.due) : "");
      setReceived(String(paid?.amount ?? depositDue(d) ?? "").replace(/^0$/, ""));
    }
    setOpen(!open);
  };
  const values = (): DepositChange => ({
    ...(picked.length ? { menu: picked.map(({ name, qty }) => ({ name, qty })) } : { menu: null, estimate: Number(estimate) || null }),
    due: Number(due) || null,
  });
  const menuRow = (m: (typeof choices)[number]) => (
    <label key={m.name} className="flex items-center gap-2 py-0.5">
      <span className="min-w-0 flex-1 text-foreground">
        {m.name} <span className="text-muted">{won(m.price)}</span>
      </span>
      <input className={`${inputCls} !w-16 text-right`} inputMode="numeric" aria-label={`${m.name} 인분`} placeholder="0" value={qty[m.name] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [m.name]: e.target.value.replace(/\D/g, "").slice(0, 3) }))} />
      <span className="text-muted">인분</span>
    </label>
  );
  const money = (label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <label className="block text-xs font-semibold text-muted">
      {label}
      <input className={`${inputCls} mt-1 w-full`} inputMode="numeric" value={comma(value)} placeholder={placeholder} onChange={(e) => set(digits(e.target.value))} />
    </label>
  );

  return (
    <div className={`mt-2 w-full rounded-lg border px-2.5 py-2 text-xs ${done ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50/70"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className={done ? "text-emerald-800" : "text-red-700"}>
          {paid ? `예약금 ${won(paid.amount)} 입금 완료 (${toKstLocal(paid.at).slice(5, 10).replace("-", "/")})` : r.appDeposit ? "예약금 입금 확인됨 (앱)" : `예약금 미입금${depositDue(d) ? ` · ${won(depositDue(d))}` : ""}`}
        </b>
        {paid ? <span className="text-muted">{!d?.estimate ? "잔액: 메뉴가 정해지면 인분 입력" : d.estimate > paid.amount ? `예상 잔액 ${won(d.estimate - paid.amount)}` : null}</span> : null}
        <button type="button" aria-expanded={open} className="ml-auto py-1 font-semibold text-primary underline underline-offset-2" onClick={toggle}>
          {open ? "접기" : paid ? "예약금 수정" : "입력"}
        </button>
      </div>
      {!open && d?.menu ? <p className="mt-1 text-foreground">{d.menu.map((m) => `${m.name} ${m.qty}인분`).join(" · ")} = {won(menuTotal(d.menu))}</p> : null}
      {r.appDeposit ? <p className="mt-1 font-semibold text-emerald-800">앱에서 손님께 안내를 이미 보냈습니다. 다시 보내지 않아도 됩니다.</p> : null}
      {r.depositSentKey ? <p className="mt-1 font-semibold text-emerald-800">예약금 확인 안내 보냄</p> : null}
      {onNotice ? (
        <button type="button" className={`${btnOutline} mt-1.5 !py-1.5 text-xs`} disabled={busy} onClick={onNotice}>
          예약금 확인 안내 보내기
        </button>
      ) : null}
      {!done && hint ? (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-foreground">
          입금 문자 있음: {hint.depositor} {won(hint.amount)}
          <button type="button" className={`${btnOutline} !py-1.5 text-xs`} disabled={busy} onClick={() => onSave({ paid: hint.amount })}>
            이 금액으로 입금 확인
          </button>
        </p>
      ) : null}
      {open ? (
        <div className="mt-2 space-y-2">
          <fieldset>
            <legend className="font-semibold text-muted">메뉴 (정해지면 인분 수 입력)</legend>
            {choices.filter((m) => !m.extra).map(menuRow)}
            <details open={choices.some((m) => m.extra && saved.some((s) => s.name === m.name))}>
              <summary className="cursor-pointer py-1 font-semibold text-primary">추가메뉴</summary>
              {choices.filter((m) => m.extra).map(menuRow)}
            </details>
          </fieldset>
          {picked.length ? (
            <p className="text-sm font-bold text-foreground">메뉴 합계 {won(total)}</p>
          ) : (
            money("메뉴 없이 총액만 적기(원)", estimate, setEstimate, "예: 900,000")
          )}
          {money("예약금(원) — 비우면 총액의 10%", due, setDue, planned ? comma(String(planned)) : "")}
          {money("받은 금액(원)", received, setReceived, planned ? comma(String(planned)) : "")}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${btnPrimary} !py-2 text-xs`}
              disabled={busy || (!paid && !(Number(received) || planned))}
              onClick={() => {
                // 받은 금액이 그대로면 입금 날짜를 다시 찍지 않는다.
                const amount = Number(received) || planned;
                onSave({ ...values(), ...(amount && amount !== paid?.amount ? { paid: amount } : {}) });
                setOpen(false);
              }}
            >
              {paid ? "저장" : "입금 확인"}
            </button>
            {paid ? null : (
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
            )}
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
