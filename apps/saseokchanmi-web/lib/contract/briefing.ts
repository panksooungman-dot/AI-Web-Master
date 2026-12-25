import { kst } from "./clock-sheet";
import { compareReservations, dowLabel, type Reservation } from "./reservation";
import { isOtherCall } from "./reservation-calendar";
import { sameDayDuplicates } from "./reservation-followup";
import { fullTimes } from "./seats";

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
const next = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * 저장된 예약으로 만드는 브리핑: 새로 들어온 문의(어제·오늘 접수한 확인 대기), 오늘·내일 방문, 지금 할 일.
 * 숫자는 모두 예약에서 세며 AI를 쓰지 않는다.
 */
export function buildBriefing(items: Reservation[], today: string): BriefSection[] {
  const live = items.filter((r) => r.status !== "cancelled" && !isOtherCall(r));
  const since = next(today, -1);
  const fresh = live
    .filter((r) => r.status === "pending" && kst(r.createdAt).date >= since && (!r.date || r.date >= today))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sections: BriefSection[] = [];
  if (fresh.length)
    sections.push({
      title: `새로 들어온 예약 문의 ${fresh.length}건`,
      lines: fresh.map((r) => ({ id: r.id, text: `${day(r.date)} ${who(r)} · ${r.source === "app" ? "앱" : r.source === "phone" ? "통화" : "직접 입력"}` })),
    });

  const todo: BriefLine[] = [];
  for (const [label, date] of [["오늘", today], ["내일", next(today, 1)]] as const) {
    const visits = live.filter((r) => r.date === date && r.people > 0).sort(compareReservations);
    sections.push({
      title: visits.length ? `${label} ${day(date)} ${visits.length}팀 ${visits.reduce((n, r) => n + r.people, 0)}명` : `${label} 예약 없음`,
      lines: visits.map((r) => ({ id: r.id, text: `${who(r)}${r.status === "pending" ? " · 확정 전" : ""}` })),
    });
    for (const f of fullTimes(visits)) todo.push({ text: `${label} ${f.time} 만석: 일반 손님을 받기 어렵습니다`, warn: true });
    for (const r of visits) {
      const name = `${label} ${r.time} ${r.name || "이름 미확인"}`;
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
