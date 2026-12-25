"use client";

import { useEffect, useState, type ReactNode } from "react";
import { briefingSpeech, buildBriefing } from "@/lib/contract/briefing";
import type { Reservation } from "@/lib/contract/reservation";
import { btnOutline } from "./ui";

/** 예약 화면 맨 위의 브리핑. 줄을 누르면 그 예약 카드가 펼쳐지고, 듣기를 누르면 읽어 준다. */
export default function BriefingPanel({ items, today, renderCard }: { items: Reservation[]; today: string; renderCard: (r: Reservation) => ReactNode }) {
  const [open, setOpen] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const sections = buildBriefing(items, today);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function listen() {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    if (speaking) return setSpeaking(false);
    const u = new SpeechSynthesisUtterance(briefingSpeech(sections));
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
        <button type="button" className={`${btnOutline} !py-2 text-sm`} aria-pressed={speaking} onClick={listen}>
          {speaking ? "■ 그만 듣기" : "▶ 듣기"}
        </button>
      </div>
      {sections.map((s, i) => (
        <section key={i} className="mt-3 border-t border-secondary pt-2">
          <h3 className="text-sm font-bold text-foreground">{s.title}</h3>
          <ul className="mt-1 space-y-1">
            {s.lines.map((line, j) => {
              const key = `${i}-${j}`;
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
    </section>
  );
}
