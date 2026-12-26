"use client";

import { useEffect, useState, type ReactNode } from "react";
import { briefingSpeech, buildBriefing, noticeBrief } from "@/lib/contract/briefing";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import { maskPhone, NOTICE_KIND_LABEL, NOTICE_STATE_LABEL, type NoticeEntry } from "@/lib/contract/notice-log";
import type { SmsRetry } from "@/lib/contract/notice-retry";
import type { Reservation } from "@/lib/contract/reservation";
import { btnOutline } from "./ui";

export interface BriefingNotices {
  /** 읽는 중이면 null */
  log: { items: NoticeEntry[]; configured: boolean; error: string } | null;
  nowLocal: string;
  busy: boolean;
  confirmSms: (e: React.MouseEvent, x: SmsRetry, phone: string) => void;
  markSms: (r: Reservation, noticeId: string) => void;
}

/** 예약 화면 맨 위의 브리핑. 줄을 누르면 그 예약 카드가 펼쳐지고, 듣기를 누르면 읽어 준다. */
export default function BriefingPanel({ items, today, renderCard, notices }: { items: Reservation[]; today: string; renderCard: (r: Reservation) => ReactNode; notices: BriefingNotices }) {
  const [open, setOpen] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [showSent, setShowSent] = useState(false);
  const [slack, setSlack] = useState<{ busy: boolean; message: string }>({ busy: false, message: "" });
  const { log, nowLocal } = notices;
  const sections = buildBriefing(items, today, nowLocal);
  const brief = noticeBrief(log?.items ?? [], items, today, nowLocal);
  // 발송 기록을 못 읽었는데 "실패 없음"으로 보이면 안 된다.
  const logProblem = !log ? "발송 기록을 읽는 중입니다" : log.error || (log.configured ? "" : "발송 기록을 볼 수 없습니다(솔라피 키 없음)");
  const counts = logProblem ? logProblem : `실패 ${brief.failed.length}건, 오늘 오후 5시 전날 안내 예정 ${brief.planned.length}건, 어제·오늘 보낸 것 ${brief.sent.length}건`;
  const nameOf = (e: NoticeEntry) => e.name || maskPhone(e.phone);
  const speech = briefingSpeech([...sections, { title: `알림 발송, ${counts}`, lines: [] }]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  async function sendSlack() {
    setSlack({ busy: true, message: "" });
    try {
      const res = await fetch("/api/admin/reservations/briefing-slack", { method: "POST" });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setSlack({ busy: false, message: res.ok ? "슬랙으로 보냈습니다." : data?.error || "보내지 못했습니다." });
    } catch {
      setSlack({ busy: false, message: "보내지 못했습니다. 인터넷 연결을 확인해 주세요." });
    }
  }

  function listen() {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    if (speaking) return setSpeaking(false);
    const u = new SpeechSynthesisUtterance(speech);
    u.lang = "ko-KR";
    u.onend = u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
  }

  return (
    // 휴대폰에서도 바로 보여야 해서 접지 않는다.
    <section aria-label="브리핑" className="rounded-xl border border-secondary bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-foreground">📋 브리핑</h2>
        <div className="flex gap-2">
          <button type="button" className={`${btnOutline} !py-2 text-sm`} disabled={slack.busy} onClick={() => void sendSlack()}>
            {slack.busy ? "보내는 중" : "슬랙 보내기"}
          </button>
          <button type="button" className={`${btnOutline} !py-2 text-sm`} aria-pressed={speaking} onClick={listen}>
            {speaking ? "■ 그만 듣기" : "▶ 듣기"}
          </button>
        </div>
      </div>
      {slack.message ? (
        <p role="status" className="mt-2 text-sm text-muted">
          {slack.message}
        </p>
      ) : null}
      {sections.map((s, i) => (
        <section key={i} className="mt-3 border-t border-secondary pt-2">
          <h3 className="text-sm font-bold text-foreground">{s.title}</h3>
          <ul className="mt-1 space-y-1">
            {s.lines.map((line, j) => {
              const key = line.id ? `${i}-${line.id}-${line.text}` : `${i}-${j}`;
              const r = line.id ? items.find((x) => x.id === line.id) : undefined;
              const tone = line.warn ? "font-semibold text-red-800" : "text-foreground";
              return (
                <li key={key} className="text-sm">
                  {r ? (
                    <button type="button" aria-expanded={open === key} className={`flex w-full items-start gap-2 py-1 text-left ${tone}`} onClick={() => setOpen(open === key ? "" : key)}>
                      <span className="min-w-0 flex-1 break-words">{line.text}</span>
                      <span aria-hidden className="shrink-0 text-muted">
                        {open === key ? "▴" : "▾"}
                      </span>
                    </button>
                  ) : (
                    <p className={`py-1 ${tone}`}>{line.text}</p>
                  )}
                  {r && open === key ? <ul className="mb-2">{renderCard(r)}</ul> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <section className="mt-3 border-t border-secondary pt-2 text-sm">
        <h3 className="font-bold text-foreground">📨 알림 발송</h3>
        {logProblem ? <p className="mt-1 text-muted">{logProblem}</p> : null}
        {brief.failed.map(({ entry, retry }) => (
          <div key={entry.id} className="mt-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2">
            <p className="font-semibold text-red-800">
              ⚠ 실패: {nameOf(entry)} {NOTICE_KIND_LABEL[entry.kind]}
              {entry.visitDate ? ` (방문 ${Number(entry.visitDate.slice(5, 7))}/${Number(entry.visitDate.slice(8))})` : ""}
            </p>
            {retry ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <a href={`sms:${entry.phone}?body=${encodeURIComponent(retry.body)}`} className={`${btnOutline} !py-2 text-sm`} onClick={(e) => notices.confirmSms(e, retry, entry.phone)}>
                  문자 앱으로 보내기
                </a>
                <button type="button" className="px-1 py-2 font-semibold text-muted underline underline-offset-2" disabled={notices.busy} onClick={() => notices.markSms(retry.reservation, entry.id)}>
                  문자 보냈음
                </button>
              </div>
            ) : null}
          </div>
        ))}
        {brief.planned.length ? (
          <p className="mt-1.5 text-foreground">
            오늘 오후 5시 전날 안내 예정 {brief.planned.length}건: {brief.planned.map((r) => `${r.time} ${r.name || "이름 미확인"}`).join(", ")}
          </p>
        ) : null}
        {!logProblem && !brief.failed.length ? <p className="mt-1.5 text-muted">어제·오늘 실패한 알림이 없습니다.</p> : null}
        {brief.sent.length ? (
          <>
            <button type="button" aria-expanded={showSent} className="mt-1 flex w-full items-center justify-between py-1 text-left text-foreground" onClick={() => setShowSent(!showSent)}>
              <span>어제·오늘 보낸 것 {brief.sent.length}건</span>
              <span aria-hidden className="text-muted">
                {showSent ? "▴" : "▾"}
              </span>
            </button>
            {showSent ? (
              <ul className="space-y-0.5 text-xs text-muted">
                {brief.sent.map((e) => (
                  <li key={e.id} className="tabular-nums">
                    {toKstLocal(e.at).slice(5).replace("T", " ")} {nameOf(e)} {NOTICE_KIND_LABEL[e.kind]} · {NOTICE_STATE_LABEL[e.state]}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </section>
    </section>
  );
}
