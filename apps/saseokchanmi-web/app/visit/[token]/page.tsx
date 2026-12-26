import type { Metadata } from "next";
import { notFound } from "next/navigation";
import VisitReply from "@/components/visit/VisitReply";
import { kst } from "@/lib/contract/clock-sheet";
import { visitDate } from "@/lib/contract/notice-text";
import { getStore } from "@/lib/contract/server/select";
import { findByVisitToken } from "@/lib/contract/server/visit";
import { visitAnswer } from "@/lib/contract/visit";
import { CONTACT } from "@/lib/site-config";

export const dynamic = "force-dynamic";
// 주소에 토큰이 들어 있어 검색에 나오거나 다른 사이트로 새지 않게 한다.
export const metadata: Metadata = { title: "예약 확인", robots: { index: false, follow: false }, referrer: "no-referrer" };

const ADDRESS = "경기 파주시 광탄면 만장산로 363 1층";

/** 손님용 예약 확인 화면: 단계, 방문일, 방문 여부 답하기. 이름과 전화번호는 보여 주지 않는다. */
export default async function VisitPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await findByVisitToken(getStore(), token);
  if (!r) notFound();
  const today = kst(new Date().toISOString()).date;
  const past = r.date < today;
  const cancelled = r.status === "cancelled";
  // 0 접수, 1 확정, 2 방문일
  const step = r.status === "confirmed" ? (r.date <= today ? 2 : 1) : 0;
  const headline = cancelled ? "취소된 예약입니다" : past ? "지난 예약입니다" : r.date === today ? "오늘은 방문일입니다" : r.status === "confirmed" ? "예약이 확정되었습니다" : "예약을 접수했습니다";

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8">
      <p className="text-center text-sm font-semibold text-primary">사색찬미한정식</p>
      {cancelled ? null : (
        <ol className="mt-5 flex items-start" aria-label="예약 단계">
          {["예약접수", "예약확정", "방문일"].map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className="relative flex flex-1 flex-col items-center gap-1.5">
              {i ? <span aria-hidden className={`absolute right-1/2 top-4 h-0.5 w-full ${i <= step ? "bg-primary" : "bg-secondary"}`} /> : null}
              <span className={`relative z-10 flex size-8 items-center justify-center rounded-full text-sm font-bold ${i <= step ? "bg-primary text-white" : "border-2 border-secondary bg-white text-muted"}`}>{i < step ? "✓" : i + 1}</span>
              <span className={`text-xs ${i === step ? "font-bold text-primary" : "text-muted"}`}>{label}</span>
            </li>
          ))}
        </ol>
      )}
      <h1 className="mt-6 text-center text-2xl font-bold text-foreground">{headline}</h1>
      <dl className="mt-5 space-y-2 rounded-xl border border-secondary bg-white p-4 text-base">
        {[
          ["방문일", `${visitDate(r.date)} ${r.time}`],
          ["인원", `${r.people}명`],
          ["주소", ADDRESS],
        ].map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-14 shrink-0 text-muted">{k}</dt>
            <dd className="font-semibold text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5">
        {cancelled || past ? <p className="text-center text-sm text-muted">문의는 전화해 주세요.</p> : <VisitReply token={token} initial={visitAnswer(r)} />}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a href="/location#directions" className="flex min-h-12 items-center justify-center rounded-xl border border-secondary bg-white font-semibold text-foreground">
          길찾기
        </a>
        <a href={`tel:${CONTACT.phone.replace(/\D/g, "")}`} className="flex min-h-12 items-center justify-center rounded-xl border border-secondary bg-white font-semibold text-foreground">
          전화하기
        </a>
      </div>
      <p className="mt-4 text-center text-xs text-muted">문의 {CONTACT.phone} ·{" "}
        <a href="/privacy" className="underline underline-offset-2">
          개인정보처리방침
        </a>
      </p>
    </div>
  );
}
