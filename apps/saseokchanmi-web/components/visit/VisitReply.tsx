"use client";

import { useState } from "react";
import type { VisitAnswer } from "@/lib/contract/reservation";

const BIG = "flex min-h-13 w-full items-center justify-center rounded-xl px-4 text-base font-bold disabled:opacity-60";

export default function VisitReply({ token, initial }: { token: string; initial: VisitAnswer | null }) {
  const [answer, setAnswer] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function reply(next: VisitAnswer) {
    if (next === "change" && !window.confirm("예약 변경·취소를 요청할까요? 매장에서 전화드립니다.")) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/visit/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: next }) });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.ok) setAnswer(next);
      else setError(data?.error || "전달하지 못했습니다. 매장으로 전화해 주세요.");
    } catch {
      setError("전달하지 못했습니다. 인터넷 연결을 확인하거나 매장으로 전화해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {answer ? (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-semibold ${answer === "coming" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
          {answer === "coming" ? "감사합니다. 방문해 주시는 것으로 전달했습니다." : "변경·취소 요청을 전달했습니다. 예약은 아직 그대로이며, 매장에서 전화드리겠습니다."}
        </p>
      ) : null}
      <button type="button" disabled={busy || answer === "coming"} aria-pressed={answer === "coming"} onClick={() => void reply("coming")} className={`${BIG} bg-primary text-white`}>
        {answer === "coming" ? "✔ 방문합니다" : "방문합니다"}
      </button>
      <button type="button" disabled={busy || answer === "change"} aria-pressed={answer === "change"} onClick={() => void reply("change")} className={`${BIG} border border-secondary bg-white text-foreground`}>
        변경·취소 요청
      </button>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
