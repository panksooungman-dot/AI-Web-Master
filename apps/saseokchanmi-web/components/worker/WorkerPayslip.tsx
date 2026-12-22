"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import "@/lib/contract/paper.css";
import { Field, Notice, btnOutline, btnPrimary, inputCls } from "@/components/admin/ui";
import { publicApi } from "@/lib/contract/client/api";
import { downloadImage, downloadPdf, safeFileName } from "@/lib/contract/client/export";
import { monthLabel } from "@/lib/contract/clock-sheet";
import { payslipHTML } from "@/lib/contract/payroll";
import type { EmployeePayslip } from "@/lib/contract/server/payslip-view";
import { WorkerRecords, type LoadRecords, type RecordsData } from "./WorkerRecords";
import { WorkerRequests, type CallRequests, type MyRequest } from "./WorkerRequests";
import { WorkerSchedule, type LoadSchedule, type ScheduleData } from "./WorkerSchedule";

type Loaded = { name: string; watermark: boolean; payslips: EmployeePayslip[] };

/** 직원용 급여명세서 확인: 출퇴근 PIN 4자리로 본인 확인을 하면 확정된 명세서를 보고 PDF·이미지로 저장할 수 있다. */
export function WorkerPayslip({ id }: { id: string }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<Loaded | null>(null);
  const [month, setMonth] = useState("");
  const [tab, setTab] = useState<"payslip" | "records" | "schedule" | "requests">("payslip");
  // 출퇴근 기록을 달마다 다시 불러올 때 쓰는 본인 확인 PIN. 화면 메모리에만 두고 저장하지 않는다.
  const pinRef = useRef("");

  async function open(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) return setError("PIN 숫자 4자리를 입력해 주세요.");
    setBusy(true);
    setError("");
    const r = await publicApi<Loaded>("/api/payslip", { method: "POST", body: { id, pin } });
    setBusy(false);
    if (!r.ok) {
      setPin("");
      return setError(r.error);
    }
    pinRef.current = pin;
    setPin("");
    setData({ name: r.name, watermark: r.watermark !== false, payslips: r.payslips });
    setMonth(r.payslips[0]?.month ?? "");
  }

  const loadRecords = useCallback<LoadRecords>(
    async (m) => {
      const r = await publicApi<RecordsData>("/api/payslip/records", { method: "POST", body: { id, pin: pinRef.current, month: m } });
      return r.ok ? { ok: true, data: { month: r.month, config: r.config, events: r.events, deductBreak: r.deductBreak } } : { ok: false, error: r.error };
    },
    [id],
  );

  const loadSchedule = useCallback<LoadSchedule>(async () => {
    const r = await publicApi<ScheduleData>("/api/payslip/schedule", { method: "POST", body: { id, pin: pinRef.current } });
    return r.ok ? { ok: true, data: { today: r.today, weeks: r.weeks } } : { ok: false, error: r.error };
  }, [id]);

  const callRequests = useCallback<CallRequests>(
    async (body) => {
      const r = await publicApi<{ requests: MyRequest[] }>("/api/payslip/requests", { method: "POST", body: { ...body, id, pin: pinRef.current } });
      return r.ok ? { ok: true, requests: r.requests } : { ok: false, error: r.error };
    },
    [id],
  );

  const slip = data?.payslips.find((p) => p.month === month) ?? null;
  const html = useMemo(() => (slip ? payslipHTML(slip.statement, { biz: slip.biz, owner: slip.owner, bizNo: slip.bizNo, name: slip.employeeName, employeeNo: slip.employeeNo, payDate: slip.payDate, revision: slip.revision, watermark: data?.watermark !== false }) : ""), [slip, data?.watermark]);

  async function save(kind: "pdf" | "png") {
    if (!slip) return;
    setBusy(true);
    setError("");
    try {
      const name = `${safeFileName(`급여명세서_${slip.employeeName}_${slip.month}`)}.${kind}`;
      if (kind === "pdf") await downloadPdf(html, data?.watermark !== false, name);
      else await downloadImage(html, data?.watermark !== false, name);
    } catch {
      setError("파일을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <form onSubmit={open} className="space-y-5 rounded-2xl border border-secondary bg-white p-6">
        <div>
          <h1 className="text-xl font-bold text-foreground">내 출퇴근·급여 확인</h1>
          <p className="mt-1 text-sm leading-relaxed text-muted">본인 확인을 위해 출퇴근 기록에 쓰는 PIN 숫자 4자리를 입력해 주세요. PIN을 모르면 사장님께 문의해 주세요.</p>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field id="payslip-pin" label="PIN 4자리">
          <input id="payslip-pin" className={inputCls} type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} />
        </Field>
        <button type="submit" className={btnPrimary} disabled={busy || pin.length !== 4}>
          {busy ? "확인 중..." : "명세서 보기"}
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-foreground">{data.name}님의 {tab === "records" ? "출퇴근 기록" : tab === "schedule" ? "근무표" : tab === "requests" ? "휴가·근무 변경 신청" : "급여명세서"}</h1>
        <p className="mt-1 text-sm text-muted">{tab === "schedule" ? "이번 주부터 3주 동안의 내 근무 시간입니다. 사장님이 근무표를 바꾸면 여기에도 바로 반영됩니다." : tab === "requests" ? "쉬고 싶은 날이나 근무 시간을 바꾸고 싶을 때 신청하세요. 사장님이 승인하면 근무표에 반영됩니다." : tab === "records" ? "본인의 출근·퇴근 기록과 지각 여부를 달별로 확인할 수 있습니다." : "사장님이 확정한 명세서만 표시됩니다. 금액 문의는 매장으로 해 주세요."}</p>
      </div>
      <div role="tablist" aria-label="확인할 내용" className="flex flex-wrap gap-2">
        {([["payslip", "급여명세서"], ["records", "출퇴근 기록"], ["schedule", "근무표"], ["requests", "신청"]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? btnPrimary : btnOutline} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {tab === "records" ? (
        <WorkerRecords load={loadRecords} />
      ) : tab === "schedule" ? (
        <WorkerSchedule load={loadSchedule} />
      ) : tab === "requests" ? (
        <WorkerRequests call={callRequests} />
      ) : data.payslips.length === 0 ? (
        <Notice tone="info">아직 확정된 급여명세서가 없습니다.</Notice>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {data.payslips.map((p) => (
              <button key={p.month} type="button" className={p.month === month ? btnPrimary : btnOutline} onClick={() => setMonth(p.month)}>
                {monthLabel(p.month)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => save("pdf")}>
              PDF로 저장
            </button>
            <button type="button" className={btnOutline} disabled={busy} onClick={() => save("png")}>
              이미지로 저장
            </button>
          </div>
          <p className="text-xs text-muted sm:hidden">표가 넓어요. 좌우로 밀어서 전체를 볼 수 있어요.</p>
          <div className="overflow-x-auto rounded-xl border border-secondary bg-white">
            <div className="paper min-w-[640px]" dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </>
      )}
    </div>
  );
}
