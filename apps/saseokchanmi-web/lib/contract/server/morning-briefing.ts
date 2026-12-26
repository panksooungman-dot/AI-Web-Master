import { SITE_URL } from "@/lib/site-config";
import { buildBriefing, noticeBrief } from "../briefing";
import { kst, toKstLocal } from "../clock-sheet";
import { NOTICE_KIND_LABEL, type NoticeEntry } from "../notice-log";
import { isOtherCall } from "../reservation-calendar";
import { noticeLog } from "./notice-log";
import { notifyOwner, safeName, type Env } from "./notify";
import type { ContractStore } from "./store";

/** 가운데 글자를 가린다: 홍길동 → 홍○동 */
const mask = (name: string) => {
  if (!name) return "";
  const c = [...safeName(name)];
  return c.length < 2 ? c.join("") : c.length === 2 ? `${c[0]}○` : `${c[0]}${"○".repeat(c.length - 2)}${c[c.length - 1]}`;
};

/**
 * 예약 화면의 브리핑(새 문의, 오늘·내일 방문, 지금 할 일, 알림 발송)을 슬랙으로 보낸다.
 * 문자는 길어서 보내지 않고, 손님 이름은 가운데를 가리며 번호는 넣지 않는다. 알릴 것이 없으면 보내지 않는다.
 */
export async function runMorningBriefing(store: ContractStore, env: Env = process.env, fetchFn: typeof fetch = fetch, now: Date = new Date()) {
  const today = kst(now.toISOString()).date;
  const items = (await store.listReservations()).map((r) => ({ ...r, name: mask(r.name) }));
  const sections = buildBriefing(items, today, toKstLocal(now.toISOString()));

  const log = await noticeLog(store, env, fetchFn, now);
  const data = log.body as { configured?: boolean; items?: NoticeEntry[]; error?: string };
  const problem = data.error || (data.configured ? "" : "발송 기록을 볼 수 없습니다(솔라피 키 없음)");
  const brief = noticeBrief(data.items ?? [], items, today, toKstLocal(now.toISOString()));
  // 인원을 모르는 오늘 항목은 방문 팀 수에 들어가지 않으므로 따로 적는다.
  const unknown = items.filter((r) => r.date === today && r.status !== "cancelled" && !isOtherCall(r) && !r.people).map((r) => r.time || "시간 미확인").sort();

  const count = sections.reduce((n, s) => n + s.lines.length, 0) + brief.failed.length + brief.planned.length + brief.sent.length + unknown.length;
  if (!count) return { date: today, count, sent: [] };

  const sends = [
    ...(problem
      ? [problem]
      : [
          ...brief.failed.map(({ entry }) => `- 실패: ${mask(entry.name) || "이름 미확인"} ${NOTICE_KIND_LABEL[entry.kind]}`),
          ...(brief.failed.length ? [] : ["- 어제·오늘 실패한 알림 없음"]),
          `- 어제·오늘 보낸 것 ${brief.sent.length}건`,
        ]),
    ...(brief.planned.length ? [`- 오늘 오후 5시 전날 안내 예정 ${brief.planned.length}건: ${brief.planned.map((r) => `${r.time} ${r.name || "이름 미확인"}`).join(", ")}`] : []),
  ];
  const text = [
    `[사색찬미] ${Number(today.slice(5, 7))}월 ${Number(today.slice(8))}일 브리핑`,
    ...sections.flatMap((s) => ["", `*${s.title}*`, ...s.lines.map((l) => `- ${l.text}`)]),
    ...(unknown.length ? ["", `오늘 인원 미확인 ${unknown.length}건, 확인 필요: ${unknown.join(", ")}`] : []),
    "",
    "*알림 발송*",
    ...sends,
    "",
    `${SITE_URL}/admin/reservations`,
  ].join("\n");
  return { date: today, count, sent: await notifyOwner(text, { SLACK_WEBHOOK_URL: env.SLACK_WEBHOOK_URL }, fetchFn) };
}
