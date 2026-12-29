"use client";

import { isOpenHours } from "@/lib/contract/open-hours";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { buildPresence, fmtElapsed, newDevicePunches, type PunchEvent } from "@/lib/contract/clock-presence";
import type { LateEntry } from "@/lib/contract/clock-late";
import { fmtMin, LATE_GRACE_MIN } from "@/lib/contract/clock-sheet";
import { fmtClockDateTime, fmtClockTime } from "@/lib/contract/client/clock-format";
import { Badge, btnDanger, btnOutline, btnPrimary, inputCls, Notice, Panel } from "./ui";
import { ClockGeoPanel } from "./ClockGeoPanel";
import { ClockPunchPopups } from "./ClockPunchPopups";
import { ScheduleRequestsPanel, type AdminRequest } from "./ScheduleRequestsPanel";

type Employee = { id: string; name: string; hasPin: boolean; status: "in" | "out"; stale: boolean; lastAt: string | null };
// 직원이 출근·퇴근하면 팝업으로 알려 주려고 15초마다 새로 불러온다.
const REFRESH_MS = 60_000;
type Ev = PunchEvent;

/** 출퇴근 관리: 기기 등록, 직원 PIN 발급, 최근 기록. */
export function ClockAdmin() {
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [events, setEvents] = useState<Ev[]>([]);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const seenRef = useRef<Set<string> | null>(null);
  const seenReqRef = useRef<Set<string> | null>(null);
  const [punchPopups, setPunchPopups] = useState<PunchEvent[]>([]);
  const [late, setLate] = useState<LateEntry[] | null>(null);
  const [requests, setRequests] = useState<{ pending: AdminRequest[]; recent: AdminRequest[] } | null>(null);

  const load = useCallback(async () => {
    const [d, e, l, q] = await Promise.all([
      adminApi<{ registered: boolean }>("/api/admin/clock/device"),
      adminApi<{ employees: Employee[]; events: Ev[] }>("/api/admin/clock/employees"),
      adminApi<{ late: LateEntry[] }>("/api/admin/clock/today"),
      adminApi<{ pending: AdminRequest[]; recent: AdminRequest[] }>("/api/admin/clock/requests"),
    ]);
    if (d.ok) setRegistered(d.registered);
    if (l.ok) setLate(l.late);
    if (q.ok) {
      setRequests({ pending: q.pending, recent: q.recent });
      // 이 화면을 열어 둔 동안 새 신청이 들어오면 안내한다(처음 불러올 때는 안내하지 않는다).
      const fresh = seenReqRef.current ? q.pending.filter((r) => !seenReqRef.current!.has(r.id)) : [];
      seenReqRef.current = new Set(q.pending.map((r) => r.id));
      if (fresh.length) setNotice({ tone: "ok", text: `새 신청이 ${fresh.length}건 들어왔습니다: ${fresh.map((r) => r.name).join(", ")}. 아래 '직원 신청 승인'에서 처리해 주세요.` });
    }
    if (e.ok) {
      setEmployees(e.employees);
      setEvents(e.events);
      const r = newDevicePunches(e.events, seenRef.current, Date.now());
      seenRef.current = r.seen;
      if (r.fresh.length) setPunchPopups((p) => [...p, ...r.fresh].slice(-4));
    } else setNotice({ tone: "error", text: e.error });
  }, []);

  const [now, setNow] = useState(0);
  useEffect(() => {
    queueMicrotask(() => {
      setNow(Date.now());
      void load();
    });
    // 근무 현황과 새 출퇴근 기록을 주기적으로 새로 불러온다.
    const reload = () => {
      setNow(Date.now());
      void load();
    };
    const onShow = () => {
      if (document.visibilityState === "visible") reload();
    };
    const t = setInterval(() => {
      if (document.visibilityState === "visible" && isOpenHours(Date.now())) reload();
    }, REFRESH_MS);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  const presence = useMemo(() => buildPresence(employees, now), [employees, now]);

  async function decide(id: string, decision: "approve" | "reject", note?: string) {
    setBusy(true);
    const r = await adminApi<Record<string, never>>(`/api/admin/clock/requests/${id}`, { method: "PATCH", body: { decision, note } });
    setBusy(false);
    setNotice(r.ok ? { tone: "ok", text: decision === "approve" ? "승인했습니다. 그날의 주간 근무표에 반영됐습니다." : "반려했습니다." } : { tone: "error", text: r.error });
    void load();
  }

  async function device(method: "POST" | "DELETE") {
    setBusy(true);
    const r = await adminApi<{ registered: boolean }>("/api/admin/clock/device", { method });
    setBusy(false);
    if (r.ok) {
      setRegistered(r.registered);
      setNotice({ tone: "ok", text: r.registered ? "이 기기를 출퇴근 기기로 등록했습니다. 이제 이 기기에서 /clock 화면을 열면 됩니다." : "이 기기의 등록을 해제했습니다." });
    } else setNotice({ tone: "error", text: r.error });
  }

  async function savePin(id: string, generate: boolean) {
    const pin = pins[id] ?? "";
    if (!generate && !/^\d{4}$/.test(pin)) return setNotice({ tone: "error", text: "PIN은 숫자 4자리로 입력해 주세요." });
    setBusy(true);
    const r = await adminApi<{ pin?: string }>(`/api/admin/clock/employees/${id}/pin`, { method: "PUT", body: generate ? { generate: true } : { pin } });
    setBusy(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    const name = employees.find((x) => x.id === id)?.name ?? "";
    setNotice({ tone: "ok", text: r.pin ? `${name}님의 새 PIN은 ${r.pin} 입니다. 이 화면을 벗어나면 다시 볼 수 없으니 지금 직원에게 알려 주세요.` : `${name}님의 PIN을 저장했습니다.` });
    setPins((p) => ({ ...p, [id]: "" }));
    void load();
  }

  async function removePin(id: string, name: string) {
    if (!window.confirm(`${name}님의 PIN을 삭제할까요? 삭제하면 출퇴근 화면의 직원 목록에서 빠집니다. 기존 기록은 그대로 남습니다.`)) return;
    setBusy(true);
    const r = await adminApi<{ deleted: boolean }>(`/api/admin/clock/employees/${id}/pin`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setNotice({ tone: "ok", text: `${name}님의 PIN을 삭제했습니다.` });
    void load();
  }

  return (
    <div className="space-y-6">
      <ClockPunchPopups items={punchPopups} onClose={(id) => setPunchPopups((p) => p.filter((x) => x.id !== id))} />
      <div>
        <h1 className="text-xl font-bold text-foreground">출퇴근</h1>
        <p className="mt-1 text-sm text-muted">매장 기기(포스·태블릿)에서 직원이 이름과 PIN으로 출근·퇴근을 기록합니다. 시각은 서버 시각으로 저장됩니다.</p>
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3" aria-label="오늘 근무 현황">
        <div className="rounded-xl border border-secondary bg-white p-5 shadow-sm">
          <p className="text-sm text-muted">근무 중</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-foreground">{presence.working.length}명</p>
          <p className="mt-2 text-xs text-muted">출퇴근 가능 {presence.total}명 중</p>
        </div>
        <div className="rounded-xl border border-secondary bg-white p-5 shadow-sm">
          <p className="text-sm text-muted">오늘 지각</p>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${late && late.length > 0 ? "text-red-700" : "text-foreground"}`}>{late === null ? "-" : `${late.length}명`}</p>
          {late && late.length > 0 ? (
            <ul className="mt-2 space-y-0.5 text-sm text-foreground">
              {late.map((l) => (
                <li key={l.id}>
                  <Link href={`/admin/clock/sheet?id=${l.id}`} className="font-semibold text-primary underline underline-offset-2">
                    {l.name}
                  </Link>{" "}
                  <span className="text-muted tabular-nums">
                    {fmtClockTime(l.inAt)} 출근 · {fmtMin(l.lateMin)} 늦음
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-muted">약정 출근 시각보다 {LATE_GRACE_MIN}분 넘게 늦은 첫 출근만 셉니다.</p>
          )}
        </div>
        <div className="rounded-xl border border-secondary bg-white p-5 shadow-sm">
          <p className="text-sm text-muted">승인 대기</p>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${requests && requests.pending.length > 0 ? "text-amber-700" : "text-foreground"}`}>{requests === null ? "-" : `${requests.pending.length}건`}</p>
          <p className="mt-2 text-xs text-muted">직원이 신청한 휴가·근무 시간 변경입니다. 아래에서 승인하세요.</p>
        </div>
      </div>

      {requests ? <ScheduleRequestsPanel pending={requests.pending} recent={requests.recent} busy={busy} onDecide={decide} /> : null}

      <div className="flex flex-wrap gap-2">
        <Link href="/admin/clock/schedule" className={btnOutline}>
          주간 근무표
        </Link>
        <Link href="/admin/clock/summary" className={btnOutline}>
          전 직원 월간 요약 보기
        </Link>
      </div>

      <Panel title="지금 근무 중" aside={<Badge tone={presence.working.length ? "ok" : "neutral"}>{`${presence.working.length}명 / 출퇴근 가능 ${presence.total}명`}</Badge>}>
        {presence.working.length === 0 ? (
          <p className="text-sm text-muted">지금 출근 중인 직원이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-secondary">
            {presence.working.map((w) => (
              <li key={w.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <Link href={`/admin/clock/sheet?id=${w.id}`} className="font-semibold text-primary underline underline-offset-2">
                  {w.name}
                </Link>
                <span className="text-sm text-foreground tabular-nums">
                  {fmtClockTime(w.since)} 출근 · <span className="text-muted">{fmtElapsed(w.elapsedMin)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {presence.missing.length ? (
          <div className="mt-3">
            <Notice tone="error">
              퇴근 기록이 없는 직원: {presence.missing.map((m) => `${m.name}(${fmtClockDateTime(m.since)} 출근)`).join(", ")}. 월간 기록부에서 퇴근 시각을 정정해 주세요. 정정하기 전에는 그 직원이 출근을 기록할 수 없습니다.
            </Notice>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-muted">15초마다 자동으로 새로 불러오며, 직원이 출근·퇴근하면 팝업으로 알려 드립니다.</p>
      </Panel>

      <Panel title="출퇴근 기기" aside={registered === null ? null : <Badge tone={registered ? "ok" : "warn"}>{registered ? "이 기기는 등록됨" : "이 기기는 미등록"}</Badge>}>
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>출퇴근은 <b>등록된 기기에서만</b> 할 수 있어서, 직원이 집이나 다른 곳에서 대신 찍을 수 없습니다. 매장 기기의 브라우저로 이 관리자 화면에 로그인해 아래 버튼을 누르세요.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => device("POST")}>
              이 기기를 출퇴근 기기로 등록
            </button>
            {registered ? (
              <button type="button" className={btnOutline} disabled={busy} onClick={() => device("DELETE")}>
                이 기기 등록 해제
              </button>
            ) : null}
            <a href="/clock" target="_blank" rel="noreferrer" className={btnOutline}>
              출퇴근 화면 열기
            </a>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>등록은 이 브라우저에 180일간 유지됩니다. 기기를 바꾸면 새 기기에서 다시 등록하세요.</li>
            <li>앱처럼 쓰려면 출퇴근 화면(/clock)을 연 뒤 Edge는 메뉴(⋯) → 앱 → &lsquo;이 사이트를 앱으로 설치&rsquo;, Chrome은 주소창 오른쪽의 설치 아이콘을 누르세요.</li>
            <li>등록한 기기를 잃어버렸다면 Vercel의 CONTRACT_SESSION_SECRET을 바꾸고 재배포하면 모든 기기의 등록이 풀립니다(관리자 로그인도 풀립니다).</li>
          </ul>
        </div>
      </Panel>

      <ClockGeoPanel />

      <Panel title="직원 PIN">
        {employees.length === 0 ? (
          <p className="text-sm text-muted">사업주 서명까지 끝나 확정된 계약의 직원이 아직 없습니다.</p>
        ) : (
          <ul className="divide-y divide-secondary">
            {employees.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:min-w-40">
                  <span className="font-semibold text-foreground">{e.name}</span>
                  <Badge tone={e.status === "in" ? "ok" : e.stale ? "warn" : "neutral"}>{e.status === "in" ? "출근 중" : e.stale ? "전 근무 퇴근 기록 없음" : "퇴근"}</Badge>
                  <Badge tone={e.hasPin ? "ok" : "warn"}>{e.hasPin ? "PIN 있음" : "PIN 없음"}</Badge>
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1">
                  <input
                    id={`pin-${e.id}`}
                    aria-label={`${e.name} PIN 4자리`}
                    className={`${inputCls} max-w-28`}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={4}
                    placeholder="PIN 4자리"
                    value={pins[e.id] ?? ""}
                    onChange={(ev) => setPins((p) => ({ ...p, [e.id]: ev.target.value.replace(/\D/g, "") }))}
                  />
                  <button type="button" className={btnOutline} disabled={busy} onClick={() => savePin(e.id, false)}>
                    저장
                  </button>
                  <button type="button" className={btnOutline} disabled={busy} onClick={() => savePin(e.id, true)}>
                    자동 발급
                  </button>
                  <Link href={`/admin/clock/sheet?id=${e.id}`} className={btnOutline}>
                    월간 기록부
                  </Link>
                  {e.hasPin ? (
                    <button type="button" className={btnDanger} disabled={busy} onClick={() => removePin(e.id, e.name)}>
                      PIN 삭제
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">PIN은 암호화해서 저장하므로 나중에 다시 볼 수 없습니다. 잊어버리면 새로 만들어 주세요. 5번 틀리면 10분간 잠기고, PIN을 새로 만들면 잠금이 풀립니다.</p>
      </Panel>

      <Panel title="최근 7일 기록">
        {events.length === 0 ? (
          <p className="text-sm text-muted">아직 기록이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-80 text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2 pr-4 font-semibold">시각</th>
                  <th className="py-2 pr-4 font-semibold">직원</th>
                  <th className="py-2 font-semibold">구분</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2 pr-4 tabular-nums">{fmtClockDateTime(ev.at)}</td>
                    <td className="py-2 pr-4 font-semibold">{ev.name}</td>
                    <td className="py-2">
                      <Badge tone={ev.kind === "in" ? "ok" : "neutral"}>{ev.kind === "in" ? "출근" : "퇴근"}</Badge>
                      {ev.source === "admin" ? <span className="ml-2 text-xs text-muted">(관리자 입력)</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
