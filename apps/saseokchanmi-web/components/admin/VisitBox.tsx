"use client";

import { isMobile, type Reservation } from "@/lib/contract/reservation";
import { canAskVisit, VISIT_ANSWER_LABEL, visitAnswer, visitSmsText } from "@/lib/contract/visit";
import { SITE_URL } from "@/lib/site-config";

const LINK = "py-1 font-semibold text-primary underline underline-offset-2";

/** 예약 카드의 방문 확인: 손님 답, 확인 링크 만들기, 문자 앱으로 보내기. */
export default function VisitBox({ r, today, busy, onMake }: { r: Reservation; today: string; busy: boolean; onMake: () => void }) {
  const answer = visitAnswer(r);
  const ask = canAskVisit(r, today) && isMobile(r.phone);
  if (!ask && !answer) return null;
  const url = r.visitToken ? `${SITE_URL}/visit/${r.visitToken}` : "";

  return (
    <div className="mt-2 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-secondary px-2.5 py-1.5 text-xs">
      {answer ? (
        <b className={answer === "coming" ? "text-emerald-700" : "text-red-700"}>
          {answer === "coming" ? "✔ " : "⚠ "}
          {VISIT_ANSWER_LABEL[answer]}
        </b>
      ) : (
        <b className="text-foreground">{url ? "방문 확인: 답 없음" : "방문 확인"}</b>
      )}
      {ask ? (
        <span className="ml-auto flex gap-3">
          {url ? (
            <>
              <a href={`sms:${r.phone.replace(/\D/g, "")}?body=${encodeURIComponent(visitSmsText(r, url))}`} className={LINK}>
                문자로 보내기
              </a>
              <a href={url} target="_blank" rel="noreferrer" className={LINK}>
                화면 보기
              </a>
            </>
          ) : (
            <button type="button" className={LINK} disabled={busy} onClick={onMake}>
              확인 링크 만들기
            </button>
          )}
        </span>
      ) : null}
    </div>
  );
}
