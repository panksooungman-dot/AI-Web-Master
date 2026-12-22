"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import type { CalendarDay, CalendarMonth, CalendarPerson, CalendarPlan } from "@/lib/contract/clock-calendar";
import { fmtMin, toKstLocal } from "@/lib/contract/clock-sheet";
import { Badge, btnOutline, btnPrimary, inputCls, Notice } from "./ui";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];
const dowTone = (i: number) => (i === 6 ? "text-red-600" : i === 5 ? "text-blue-700" : "text-muted");

/** 월간 출퇴근 달력. 날짜를 누르면 그 날 일한 직원별 출퇴근 시각을 팝업으로 보여준다. */
export function ClockCalendar({ calendar, month, locked = false, onChanged }: { calendar: CalendarMonth; month: string; locked?: boolean; onChanged: () => Promise<void> | void }) {
  const [today] = useState(() => toKstLocal(new Date().toISOString()).slice(0, 10));
  const [picked, setPicked] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const day = picked ? (calendar.weeks.flat().find((d) => d?.date === picked) ?? null) : null;

  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener.current?.focus();
    };
  }, [picked]);

  if (calendar.weeks.length === 0) return <p className="text-sm text-muted">이 달에 표시할 직원이 없습니다.</p>;

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold sm:gap-1.5" aria-hidden>
        {DOW.map((w, i) => (
          <div key={w} className={`py-1 ${dowTone(i)}`}>
            {w}
          </div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
        {calendar.weeks.flat().map((d, i) =>
          d ? (
            <button
              key={d.date}
              type="button"
              onClick={(e) => {
                opener.current = e.currentTarget;
                setPicked(d.date);
              }}
              aria-label={`${Number(d.date.slice(5, 7))}월 ${d.day}일 ${DOW[d.dow]}요일, ${d.people.length ? `${d.people.length}명 근무` : "근무 기록 없음"}${d.lateCount ? `, 지각 ${d.lateCount}명` : ""}${d.openCount ? `, 퇴근 기록 없음 ${d.openCount}건` : ""}${d.absent.length ? `, 미출근 ${d.absent.length}명` : ""}${d.off.length ? `, 휴무 ${d.off.length}명` : ""}${d.planned.length ? `, 근무 예정 ${d.planned.length}명` : ""}`}
              className={`flex min-h-16 flex-col items-stretch rounded-lg border p-1 text-left transition-colors sm:min-h-24 sm:p-2 ${
                d.date === today ? "border-primary bg-primary/5" : "border-secondary bg-white"
              } ${d.people.length || d.absent.length ? "hover:bg-primary/5" : "opacity-70 hover:opacity-100"}`}
            >
              <span className={`text-xs font-bold tabular-nums sm:text-sm ${d.date === today ? "text-primary" : d.dow === 6 ? "text-red-600" : d.dow === 5 ? "text-blue-700" : "text-foreground"}`}>{d.day}</span>
              {d.people.length ? (
                <>
                  <span className="mt-0.5 text-[11px] font-semibold leading-tight text-foreground sm:text-xs">{d.people.length}명</span>
                  <span className="mt-0.5 hidden text-[11px] leading-snug text-muted sm:block">
                    {d.people.slice(0, 3).map((p) => (
                      <span key={p.id} className="block truncate">
                        {p.name}
                      </span>
                    ))}
                    {d.people.length > 3 ? <span className="block">외 {d.people.length - 3}명</span> : null}
                  </span>
                </>
              ) : null}
              <PlanLines day={d} />
              <span className="mt-auto flex gap-0.5 pt-1">
                {d.lateCount ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500 sm:h-2 sm:w-2" title="지각" /> : null}
                {d.openCount ? <span className="h-1.5 w-1.5 rounded-full bg-red-500 sm:h-2 sm:w-2" title="퇴근 기록 없음" /> : null}
                {d.absent.length ? <span className="h-1.5 w-1.5 rounded-full bg-violet-600 sm:h-2 sm:w-2" title="미출근" /> : null}
              </span>
            </button>
          ) : (
            <div key={`blank-${i}`} aria-hidden />
          ),
        )}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-500" /> 지각
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-red-500" /> 퇴근 기록 없음
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-violet-600" /> 근무 예정인데 출근 기록 없음
        </span>
        <span>날짜를 누르면 자세히 볼 수 있습니다.</span>
      </p>

      {day ? <DayDialog day={day} today={today} month={month} locked={locked} onClose={() => setPicked(null)} onChanged={onChanged} /> : null}
    </div>
  );
}

/** 달력 칸 안의 미출근·휴무·근무 예정 요약. 좁은 화면에서는 인원 수만, 넓은 화면에서는 이름까지 보여준다. */
function PlanLines({ day }: { day: CalendarDay }) {
  if (!day.absent.length && !day.off.length && !day.planned.length) return null;
  const names = (l: CalendarPlan[]) => l.map((x) => x.name).join(", ");
  return (
    <>
      <span className="mt-0.5 block whitespace-nowrap text-[10px] leading-snug tracking-tighter text-muted sm:hidden">
        {day.absent.length ? <span className="block text-violet-700">미출근 {day.absent.length}</span> : null}
        {day.off.length ? <span className="block">휴무 {day.off.length}</span> : null}
        {day.planned.length ? <span className="block">예정 {day.planned.length}</span> : null}
      </span>
      <span className="mt-0.5 hidden text-[11px] leading-snug text-muted sm:block">
        {day.absent.length ? <span className="block truncate font-semibold text-violet-700">미출근 {names(day.absent)}</span> : null}
        {day.off.length ? <span className="block truncate">휴무 {names(day.off)}</span> : null}
        {day.planned.length ? <span className="block truncate">예정 {names(day.planned)}</span> : null}
      </span>
    </>
  );
}

const REASONS = ["퇴근 체크 깜빡함", "기기 오류", "인터넷 끊김", "직원 요청으로 정정"];

type Kind = "in" | "out";
type Form =
  | { t: "add"; sid: string; time: string; reason: string }
  | { t: "addBoth"; sid: string; inTime: string; outTime: string; reason: string }
  | { t: "edit"; eventId: string; kind: Kind; date: string; time: string; reason: string }
  | { t: "del"; eventId: string; kind: Kind; reason: string };

/** 약정 근무 문구("09:00~18:00 (휴게 ...)")에서 퇴근 시각을 뽑아 퇴근 입력의 기본값으로 쓴다. 없으면 빈 칸. */
const scheduledEnd = (text: string) => /\d{2}:\d{2}\s*~\s*(\d{2}:\d{2})/.exec(text)?.[1] ?? "";
const scheduledStart = (text: string) => /(\d{2}:\d{2})\s*~\s*\d{2}:\d{2}/.exec(text)?.[1] ?? "";

function DayDialog({ day, today, month, locked, onClose, onChanged }: { day: CalendarDay; today: string; month: string; locked: boolean; onClose: () => void; onChanged: () => Promise<void> | void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => closeRef.current?.focus(), []);
  const title = `${Number(day.date.slice(5, 7))}월 ${day.day}일 (${DOW[day.dow]})`;

  const ownsForm = (p: CalendarPerson) =>
    form != null && (form.t === "add" || form.t === "addBoth" ? form.sid === p.id : p.shifts.some((s) => s.inId === form.eventId || s.outId === form.eventId));

  async function submit() {
    if (!form || busy) return;
    const reason = form.reason.trim();
    if (!reason) return;
    setBusy(true);
    setError("");
    if (form.t === "addBoth") {
      // 출근을 먼저 넣고 퇴근을 넣는다. 퇴근 저장이 실패해도 출근은 남으므로 화면을 새로 고쳐 "퇴근 시각 넣기"로 이어서 고치게 한다.
      const post = (kind: Kind, time: string) => adminApi("/api/admin/clock/events", { method: "POST", body: { submissionId: form.sid, kind, at: `${day.date}T${time}`, reason } });
      const a = await post("in", form.inTime);
      if (!a.ok) {
        setBusy(false);
        setError(a.error ?? "처리하지 못했습니다.");
        return;
      }
      const b = await post("out", form.outTime);
      setBusy(false);
      if (b.ok) setForm(null);
      else setError(`출근 ${form.inTime}은 저장됐지만 퇴근은 저장하지 못했습니다: ${b.error ?? "처리하지 못했습니다."}`);
      await onChanged();
      return;
    }
    const r =
      form.t === "add"
        ? await adminApi("/api/admin/clock/events", { method: "POST", body: { submissionId: form.sid, kind: "out", at: `${day.date}T${form.time}`, reason } })
        : form.t === "edit"
          ? await adminApi(`/api/admin/clock/events/${form.eventId}`, { method: "PATCH", body: { kind: form.kind, at: `${form.date}T${form.time}`, reason } })
          : await adminApi(`/api/admin/clock/events/${form.eventId}`, { method: "DELETE", body: { reason } });
    setBusy(false);
    if (r.ok) {
      setForm(null);
      await onChanged();
    } else setError(r.error ?? "처리하지 못했습니다.");
  }

  const open = (f: Form) => {
    setError("");
    setForm(f);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cal-day-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border border-secondary bg-white shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-secondary px-5 py-4">
          <div>
            <h2 id="cal-day-title" className="text-lg font-bold text-foreground">
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              {day.people.length ? `${day.people.length}명 근무 · 합계 ${fmtMin(day.workedMin)}` : "근무 기록이 없습니다."}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-xl border border-secondary px-4 text-sm font-semibold text-foreground">
            닫기
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">
          {locked ? (
            <div className="mb-4">
              <Notice tone="info">이 달은 마감되어 있어 기록을 고칠 수 없습니다. 고쳐야 한다면 먼저 위쪽 &quot;월 마감&quot;에서 마감을 해제해 주세요.</Notice>
            </div>
          ) : null}
          {day.people.length === 0 && !day.absent.length && !day.planned.length && !day.off.length ? (
            <p className="text-sm text-muted">이 날은 출근 기록도, 근무 예정도 없습니다.</p>
          ) : (
            <ul className="space-y-4">
              {day.people.map((p) => (
                <li key={p.id} className="space-y-1.5 border-b border-secondary pb-4 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/clock/sheet?id=${p.id}&month=${month}`} className="text-base font-bold text-primary underline underline-offset-2">
                      {p.name}
                    </Link>
                    {p.lateMin > 0 ? <Badge tone="warn">지각 {p.lateMin}분</Badge> : null}
                    {p.open ? <Badge tone="warn">퇴근 없음</Badge> : null}
                    {p.shifts.some((s) => s.edited) ? <Badge>정정 포함</Badge> : null}
                  </div>
                  {p.shifts.map((s) => (
                    <div key={s.inId} className="space-y-1">
                      <TimeLine
                        label="출근"
                        time={s.inTime}
                        disabled={busy}
                        readOnly={locked}
                        onEdit={() => open({ t: "edit", eventId: s.inId, kind: "in", date: s.inDate, time: s.inTime, reason: "" })}
                        onDelete={() => open({ t: "del", eventId: s.inId, kind: "in", reason: "" })}
                      />
                      {s.outId && s.outTime && s.outDate ? (
                        <TimeLine
                          label="퇴근"
                          time={s.outTime}
                          note={fmtMin(s.workedMin)}
                          disabled={busy}
                          readOnly={locked}
                          onEdit={() => open({ t: "edit", eventId: s.outId!, kind: "out", date: s.outDate!, time: s.outTime!, reason: "" })}
                          onDelete={() => open({ t: "del", eventId: s.outId!, kind: "out", reason: "" })}
                        />
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="w-9 font-semibold text-muted">퇴근</span>
                          <span className="text-red-700">기록 없음</span>
                          {locked ? null : (
                            <button type="button" disabled={busy} className={`${btnOutline} min-h-9 px-3 py-1 text-xs`} onClick={() => open({ t: "add", sid: p.id, time: scheduledEnd(p.scheduledText), reason: "" })}>
                              퇴근 시각 넣기
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  <p className="text-xs text-muted">
                    근무 {fmtMin(p.workedMin)}
                    {p.scheduledText ? ` · 약정 ${p.scheduledText}` : ""}
                  </p>
                  {p.flags
                    .filter((f) => f !== "관리자 입력·정정 포함" && f !== "퇴근 기록이 없습니다.")
                    .map((f) => (
                      <p key={f} className="text-xs text-red-700">
                        {f}
                      </p>
                    ))}
                  {ownsForm(p) && form ? (
                    <ReasonForm form={form} busy={busy} error={error} onChange={setForm} onCancel={() => setForm(null)} onSubmit={() => void submit()} />
                  ) : null}
                </li>
              ))}
              {([
                ["미출근", "근무 예정이었는데 출근 기록이 없습니다. 결근이거나 기록을 빠뜨린 것입니다.", day.absent, !locked],
                ["근무 예정", "아직 출근 기록이 없습니다.", day.planned, !locked && day.date <= today],
                ["휴무", "", day.off, false],
              ] as [string, string, CalendarPlan[], boolean][]).map(([label, hint, list, canAdd]) =>
                list.length ? (
                  <li key={label} className="space-y-2 border-b border-secondary pb-4 last:border-0 last:pb-0">
                    <div>
                      <p className={`text-sm font-bold ${label === "미출근" ? "text-violet-700" : "text-foreground"}`}>
                        {label} {list.length}명
                      </p>
                      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
                    </div>
                    {list.map((x) => (
                      <div key={x.id} className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <Link href={`/admin/clock/sheet?id=${x.id}&month=${month}`} className="font-semibold text-primary underline underline-offset-2">
                            {x.name}
                          </Link>
                          <span className="tabular-nums text-muted">{x.text}</span>
                          {canAdd ? (
                            <button
                              type="button"
                              disabled={busy}
                              className={`${btnOutline} min-h-9 px-3 py-1 text-xs`}
                              onClick={() => open({ t: "addBoth", sid: x.id, inTime: scheduledStart(x.text), outTime: scheduledEnd(x.text), reason: "" })}
                            >
                              출근·퇴근 기록 넣기
                            </button>
                          ) : null}
                        </div>
                        {form?.t === "addBoth" && form.sid === x.id ? (
                          <ReasonForm form={form} busy={busy} error={error} onChange={setForm} onCancel={() => setForm(null)} onSubmit={() => void submit()} />
                        ) : null}
                      </div>
                    ))}
                  </li>
                ) : null,
              )}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function TimeLine({ label, time, note, disabled, readOnly, onEdit, onDelete }: { label: string; time: string; note?: string; disabled: boolean; readOnly: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-9 font-semibold text-muted">{label}</span>
      <span className="font-bold tabular-nums text-foreground">{time}</span>
      {note ? <span className="text-xs text-muted">{note}</span> : null}
      {readOnly ? null : (
        <>
          <button type="button" disabled={disabled} className={`${btnOutline} min-h-9 px-3 py-1 text-xs`} onClick={onEdit}>
            수정
          </button>
          <button type="button" disabled={disabled} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-red-700 underline underline-offset-2 disabled:opacity-50" onClick={onDelete}>
            삭제
          </button>
        </>
      )}
    </div>
  );
}

/** 시각과 사유를 입력받는 정정 폼. 사유는 필수이고 관리자 정정 이력에 남는다. */
function ReasonForm({ form, busy, error, onChange, onCancel, onSubmit }: { form: Form; busy: boolean; error: string; onChange: (f: Form) => void; onCancel: () => void; onSubmit: () => void }) {
  const both = form.t === "addBoth";
  const kindLabel = form.t === "add" || both ? "퇴근" : form.kind === "in" ? "출근" : "퇴근";
  const heading = both ? "출근·퇴근 기록 넣기" : form.t === "add" ? "퇴근 시각 넣기" : form.t === "edit" ? `${kindLabel} 시각 수정` : `${kindLabel} 기록 삭제`;
  const okTime = (v: string) => /^\d{2}:\d{2}$/.test(v);
  const order = form.t === "addBoth" && okTime(form.inTime) && okTime(form.outTime) && form.outTime <= form.inTime ? "퇴근 시각은 출근 시각보다 늦어야 합니다. (자정을 넘기는 근무는 직원 월간 기록부에서 넣어 주세요.)" : "";
  const ready =
    form.reason.trim() !== "" &&
    !order &&
    (form.t === "del" || (form.t === "addBoth" ? okTime(form.inTime) && okTime(form.outTime) : okTime(form.time)));
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-secondary bg-secondary/20 p-3">
      <p className="text-sm font-bold text-foreground">{heading}</p>
      {form.t === "addBoth" ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1">
              <label htmlFor="cal-in-time" className="block text-xs font-semibold text-muted">
                출근 시각
              </label>
              <input id="cal-in-time" type="time" className={`${inputCls} w-40`} value={form.inTime} onChange={(e) => onChange({ ...form, inTime: e.target.value })} />
            </div>
            <div className="space-y-1">
              <label htmlFor="cal-out-time" className="block text-xs font-semibold text-muted">
                퇴근 시각
              </label>
              <input id="cal-out-time" type="time" className={`${inputCls} w-40`} value={form.outTime} onChange={(e) => onChange({ ...form, outTime: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-muted">약정 시각을 채워 두었습니다. 실제와 다르면 고쳐 주세요.</p>
          {order ? <p className="text-xs font-semibold text-red-700">{order}</p> : null}
        </div>
      ) : null}
      {form.t !== "del" && form.t !== "addBoth" ? (
        <div className="space-y-1">
          <label htmlFor="cal-time" className="block text-xs font-semibold text-muted">
            {kindLabel} 시각
          </label>
          <input id="cal-time" type="time" className={`${inputCls} w-40`} value={form.time} onChange={(e) => onChange({ ...form, time: e.target.value })} />
          {form.t === "add" && form.time ? <p className="text-xs text-muted">약정 퇴근 시각을 채워 두었습니다. 실제와 다르면 고쳐 주세요.</p> : null}
        </div>
      ) : null}
      <div className="space-y-1">
        <label htmlFor="cal-reason" className="block text-xs font-semibold text-muted">
          사유 (필수 · 정정 이력에 남습니다)
        </label>
        <div className="flex flex-wrap gap-1.5">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChange({ ...form, reason: r })}
              className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${form.reason === r ? "border-primary bg-primary text-white" : "border-secondary bg-white text-foreground"}`}
            >
              {r}
            </button>
          ))}
        </div>
        <input id="cal-reason" className={inputCls} maxLength={100} placeholder="직접 입력해도 됩니다" value={form.reason} onChange={(e) => onChange({ ...form, reason: e.target.value })} />
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="button" className={btnPrimary} disabled={busy || !ready} onClick={onSubmit}>
          {busy ? "처리 중..." : form.t === "del" ? "삭제" : "저장"}
        </button>
        <button type="button" className={btnOutline} disabled={busy} onClick={onCancel}>
          취소
        </button>
      </div>
    </div>
  );
}
