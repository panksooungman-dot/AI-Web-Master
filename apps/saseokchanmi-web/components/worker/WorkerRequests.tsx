"use client";

import { useCallback, useEffect, useState } from "react";
import { Field, Notice, btnOutline, btnPrimary, inputCls } from "@/components/admin/ui";
import { DAYS } from "@/lib/contract/defaults";
import { MAX_AHEAD_DAYS, MAX_NOTE, KIND_LABEL, STATUS_LABEL, type RequestKind, type RequestStatus } from "@/lib/contract/requests";
import { addDays } from "@/lib/contract/weekly";

export type MyRequest = { id: string; kind: RequestKind; date: string; s: string; e: string; note: string; status: RequestStatus; createdAt: string; decidedAt: string | null; decisionNote: string };
export type CallRequests = (body: Record<string, unknown>) => Promise<{ ok: true; requests: MyRequest[] } | { ok: false; error: string }>;

const dayLabel = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))} (${DAYS[(new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7]})`;
const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const TONE: Record<RequestStatus, string> = {
  pending: "bg-amber-50 text-amber-800",
  approved: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-secondary/50 text-muted",
};

/** 직원 본인의 신청: 휴가·근무 시간 변경을 신청하고, 처리 결과를 확인한다. */
export function WorkerRequests({ call }: { call: CallRequests }) {
  const [today] = useState(todayKst);
  const [list, setList] = useState<MyRequest[] | null>(null);
  const [kind, setKind] = useState<RequestKind>("leave");
  const [date, setDate] = useState("");
  const [s, setS] = useState("");
  const [e, setE] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await call({ action: "list" });
    if (!r.ok) return setMsg({ tone: "error", text: r.error });
    setList(r.requests);
  }, [call]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await call({ action: "create", kind, date, s, e, note });
    setBusy(false);
    if (!r.ok) return setMsg({ tone: "error", text: r.error });
    setList(r.requests);
    setDate("");
    setS("");
    setE("");
    setNote("");
    setMsg({ tone: "ok", text: "신청했습니다. 사장님이 확인하면 결과가 아래에 표시됩니다." });
  }

  async function cancel(id: string) {
    if (!window.confirm("이 신청을 취소할까요?")) return;
    setBusy(true);
    setMsg(null);
    const r = await call({ action: "cancel", requestId: id });
    setBusy(false);
    if (!r.ok) return setMsg({ tone: "error", text: r.error });
    setList(r.requests);
  }

  return (
    <div className="space-y-5">
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      <form onSubmit={submit} className="space-y-4 rounded-xl border border-secondary bg-white p-4">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-foreground">신청 종류</legend>
          <div className="flex flex-wrap gap-2">
            {(["leave", "change"] as const).map((k) => (
              <label key={k} className={`cursor-pointer rounded-lg border px-4 py-2.5 text-sm font-semibold transition ${kind === k ? "border-primary bg-primary text-white" : "border-primary text-primary hover:bg-secondary/40"}`}>
                <input type="radio" name="req-kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />
                {KIND_LABEL[k]}
              </label>
            ))}
          </div>
        </fieldset>

        <Field id="req-date" label={kind === "leave" ? "쉬고 싶은 날" : "바꾸고 싶은 날"}>
          <input id="req-date" type="date" className={inputCls} value={date} min={today} max={addDays(today, MAX_AHEAD_DAYS)} onChange={(ev) => setDate(ev.target.value)} required />
        </Field>

        {kind === "change" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="req-s" label="바꿀 출근 시각">
              <input id="req-s" type="time" className={inputCls} value={s} onChange={(ev) => setS(ev.target.value)} required />
            </Field>
            <Field id="req-e" label="바꿀 퇴근 시각">
              <input id="req-e" type="time" className={inputCls} value={e} onChange={(ev) => setE(ev.target.value)} required />
            </Field>
          </div>
        ) : null}

        <Field id="req-note" label="사유 (선택)" hint={`${MAX_NOTE}자까지 적을 수 있습니다.`}>
          <input id="req-note" className={inputCls} value={note} maxLength={MAX_NOTE} onChange={(ev) => setNote(ev.target.value)} />
        </Field>

        <button type="submit" className={btnPrimary} disabled={busy || !date}>
          {busy ? "처리 중..." : "신청하기"}
        </button>
      </form>

      <section aria-label="내 신청 내역" className="space-y-2">
        <h2 className="text-base font-bold text-foreground">내 신청 내역</h2>
        {list === null ? (
          <p className="text-sm text-muted">불러오는 중입니다...</p>
        ) : list.length === 0 ? (
          <Notice tone="info">아직 신청한 내역이 없습니다.</Notice>
        ) : (
          <ul className="divide-y divide-secondary overflow-hidden rounded-xl border border-secondary bg-white">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    {dayLabel(r.date)} · {KIND_LABEL[r.kind]}
                    {r.kind === "change" ? <span className="font-normal tabular-nums"> → {r.s}~{r.e}</span> : null}
                  </p>
                  {r.note ? <p className="text-xs text-muted">사유: {r.note}</p> : null}
                  {r.decisionNote ? <p className="text-xs text-red-700">사장님 메모: {r.decisionNote}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                  {r.status === "pending" ? (
                    <button type="button" className={btnOutline} disabled={busy} onClick={() => cancel(r.id)}>
                      취소
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-muted">승인되면 그날의 근무표가 바뀝니다. 급하거나 지난 날짜의 변경은 사장님께 직접 말씀해 주세요.</p>
      </section>
    </div>
  );
}
