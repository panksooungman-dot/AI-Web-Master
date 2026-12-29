import { kst } from "./clock-sheet";
import type { NoticeEntry } from "./notice-log";
import { smsRetry, type SmsRetry } from "./notice-retry";
import { compareReservations, dowLabel, type Reservation } from "./reservation";
import { isOtherCall, remindInfo, remindMissed } from "./reservation-calendar";
import { sameDayDuplicates } from "./reservation-followup";
import { fullTimes } from "./seats";
import { visitAnswer } from "./visit";

export interface BriefLine {
  text: string;
  /** 눌렀을 때 카드를 펼칠 예약 */
  id?: string;
  warn?: boolean;
}
export interface BriefSection {
  title: string;
  lines: BriefLine[];
}

const day = (date: string) => (date ? `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일(${dowLabel(date)})` : "날짜 미확인");
const who = (r: Reservation) => `${r.time || "시간 미확인"} ${r.name || "이름 미확인"} ${r.people ? `${r.people}명` : "인원 미확인"}`;
/** 답이 없으면 전화할 단체 인원 */
const GROUP = 10;
const next = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// 손님 방문 확인 결과. 링크를 보낸 적이 없으면 아무것도 적지 않는다.
const visitNote = (r: Reservation) => {
  const answer = visitAnswer(r);
  return answer === "coming" ? " · 방문 확인" : answer === "change" ? " · 변경 요청" : r.visitToken ? " · 답 없음" : "";
};

/**
 * 저장된 예약으로 만드는 브리핑: 새로 들어온 문의(어제·오늘 접수한 확인 대기), 오늘·내일 방문, 지금 할 일.
 * 숫자는 모두 예약에서 세며 AI를 쓰지 않는다. nowLocal("YYYY-MM-DDTHH:mm")을 주면 놓친 전날 안내도 알린다.
 */
export function buildBriefing(items: Reservation[], today: string, nowLocal = ""): BriefSection[] {
  const live = items.filter((r) => r.status !== "cancelled" && !isOtherCall(r));
  const since = next(today, -1);
  const fresh = live
    .filter((r) => r.status === "pending" && kst(r.createdAt).date >= since && (!r.date || r.date >= today))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sections: BriefSection[] = [];
  if (fresh.length)
    sections.push({
      title: `새로 들어온 예약 문의 ${fresh.length}건`,
      lines: fresh.map((r) => ({ id: r.id, text: `${day(r.date)} ${who(r)} · ${r.source === "app" ? "앱" : r.source === "naver" ? "네이버" : r.source === "phone" ? "통화" : "직접 입력"}` })),
    });

  const todo: BriefLine[] = [];
  for (const [label, date] of [["오늘", today], ["내일", next(today, 1)]] as const) {
    const visits = live.filter((r) => r.date === date && r.people > 0).sort(compareReservations);
    sections.push({
      title: visits.length ? `${label} ${day(date)} ${visits.length}팀 ${visits.reduce((n, r) => n + r.people, 0)}명` : `${label} 예약 없음`,
      lines: visits.map((r) => ({ id: r.id, text: `${who(r)}${r.status === "pending" ? " · 확정 전" : ""}${visitNote(r)}` })),
    });
    for (const f of fullTimes(visits)) todo.push({ text: `${label} ${f.time} 만석: 일반 손님을 받기 어렵습니다`, warn: true });
    for (const r of visits) {
      const name = `${label} ${r.time} ${r.name || "이름 미확인"}`;
      if (visitAnswer(r) === "change") todo.push({ id: r.id, text: `${name} 변경·취소 요청, 전화하기`, warn: true });
      // 단체는 안 오면 손해가 커서, 확인 링크에 답이 없으면 전화하도록 올린다.
      if (r.status === "confirmed" && r.people >= GROUP && r.visitToken && !visitAnswer(r)) todo.push({ id: r.id, text: `${name} ${r.people}명 방문 확인 답 없음, 전화하기`, warn: true });
      if (nowLocal && remindMissed(r, nowLocal)) todo.push({ id: r.id, text: `${name} 전날 안내 안 감, 전화하기`, warn: true });
      if (r.status === "pending") todo.push({ id: r.id, text: `${name} 확정하기`, warn: true });
      if (sameDayDuplicates(live, r).length) todo.push({ id: r.id, text: `${name} 중복 의심 확인`, warn: true });
      const missing = [r.seats ? "" : "자리", r.deposit?.menu?.length ? "" : "메뉴"].filter(Boolean).join("·");
      if (missing) todo.push({ id: r.id, text: `${name} ${missing} 정하기` });
    }
  }
  const pending = live.filter((r) => r.status === "pending" && (!r.date || r.date >= today)).length;
  if (pending) todo.push({ text: `확인 안 한 예약 문의 ${pending}건이 있습니다` });
  sections.push({ title: todo.length ? "지금 할 일" : "지금 할 일이 없습니다", lines: todo });
  return sections;
}

/** 소리로 읽을 글. 시각은 "11시 30분"처럼 읽히게 바꾼다. */
export const briefingSpeech = (sections: BriefSection[]): string =>
  sections
    .flatMap((s) => [s.title, ...s.lines.map((l) => l.text)])
    .join(". ")
    .replace(/\((.)\)/g, " $1요일")
    .replace(/(\d{1,2}):(\d{2})/g, (_, h: string, m: string) => `${Number(h)}시${m === "00" ? "" : ` ${Number(m)}분`}`)
    .replace(/·/g, ", ");

export interface NoticeBrief {
  /** 아직 닿지 않은 손님 알림. retry가 있으면 문자 앱으로 보낼 수 있다 */
  failed: { entry: NoticeEntry; retry: SmsRetry | null }[];
  /** 오늘 오후 5시에 홈페이지가 전날 안내를 보낼 예약 */
  planned: Reservation[];
  /** 어제·오늘 손님에게 보낸 것 */
  sent: NoticeEntry[];
}

/** 발송 기록에서 브리핑에 올릴 것만 고른다. 사장님에게 간 알림은 뺀다. */
export function noticeBrief(entries: NoticeEntry[], items: Reservation[], today: string, nowLocal: string): NoticeBrief {
  const since = next(today, -1);
  const guest = entries.filter((e) => e.kind !== "owner" && e.kind !== "other");
  const recent = (e: NoticeEntry) => !!e.at && kst(e.at).date >= since;
  const same = (a: NoticeEntry, b: NoticeEntry) => a.kind === b.kind && a.phone === b.phone && a.visitDate === b.visitDate;
  const failed = guest
    // 뒤에 다시 보내 닿았으면 뺀다.
    .filter((e) => e.state === "fail" && !guest.some((o) => o.state !== "fail" && same(o, e) && o.at > e.at))
    .map((entry) => ({ entry, retry: smsRetry(entry, items, today) }))
    // 문자 보냄으로 표시한 것은 빼고, 지금 보낼 수 있거나 어제·오늘 실패한 것만 올린다.
    .filter(({ entry, retry }) => (retry ? !retry.reservation.smsDone?.includes(entry.id) : recent(entry)));
  const planned = items.filter((r) => r.source !== "app" && r.date === next(today, 1) && remindInfo(r, nowLocal)?.tone === "ready").sort(compareReservations);
  return { failed, planned, sent: guest.filter((e) => e.state !== "fail" && recent(e)).sort((a, b) => b.at.localeCompare(a.at)) };
}
