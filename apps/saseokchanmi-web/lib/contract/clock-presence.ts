import { fmtMin } from "./clock-sheet";

/** 지금 출근 중인 직원 현황 (순수 함수). 관리자 화면에서 직원 목록 응답을 가공할 때 쓴다. */

export interface PresenceInput {
  id: string;
  name: string;
  hasPin: boolean;
  status: "in" | "out";
  stale: boolean;
  /** 마지막 기록 시각(ISO). 출근 중이면 출근 시각이다. */
  lastAt: string | null;
}

export interface Presence {
  working: { id: string; name: string; since: string; elapsedMin: number }[];
  /** 전 근무의 퇴근 기록이 없는 직원: 사장님이 정정해야 한다. */
  missing: { id: string; name: string; since: string }[];
  /** 출퇴근 기기를 쓸 수 있는(PIN 있는) 직원 수 */
  total: number;
}

export function buildPresence(employees: PresenceInput[], nowMs: number): Presence {
  const working = employees
    .filter((e) => e.status === "in" && e.lastAt)
    .map((e) => ({ id: e.id, name: e.name, since: e.lastAt as string, elapsedMin: Math.max(0, Math.floor((nowMs - Date.parse(e.lastAt as string)) / 60_000)) }))
    .sort((a, b) => Date.parse(a.since) - Date.parse(b.since) || a.name.localeCompare(b.name, "ko"));
  const missing = employees
    .filter((e) => e.stale && e.lastAt)
    .map((e) => ({ id: e.id, name: e.name, since: e.lastAt as string }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return { working, missing, total: employees.filter((e) => e.hasPin).length };
}

/** "3시간 20분째" 같은 경과 표기. 1분 미만은 "방금". */
export const fmtElapsed = (min: number): string => (min < 1 ? "방금 출근" : `${fmtMin(min)}째`);

/** 관리자 출퇴근 화면이 받는 최근 기록 한 건. */
export interface PunchEvent {
  id: string;
  name: string;
  kind: "in" | "out";
  at: string;
  source: "device" | "admin";
}

/** 팝업으로 알릴 기록은 이 시간 안에 생긴 것만이다(화면을 오래 열어 둔 뒤 옛 기록이 튀어나오지 않게). */
export const PUNCH_POPUP_MAX_AGE_MS = 30 * 60_000;

/**
 * 이번에 새로 들어온 "직원이 기기에서 직접 한" 출퇴근 기록을 가려낸다(순수 함수).
 * - `seen`이 null이면 화면을 처음 연 것이라 이미 있던 기록은 알리지 않고 기억만 한다.
 * - 사장님이 관리자 화면에서 넣거나 고친 기록(source "admin")은 알리지 않는다.
 * - 오래된 기록(30분 초과)은 알리지 않는다.
 * 돌려주는 `seen`은 지금까지 본 기록 id 전체이고, 다음 호출에 그대로 넘긴다.
 */
export function newDevicePunches(events: PunchEvent[], seen: ReadonlySet<string> | null, nowMs: number): { fresh: PunchEvent[]; seen: Set<string> } {
  const next = new Set(seen ?? []);
  const fresh: PunchEvent[] = [];
  for (const ev of events) {
    const isNew = seen !== null && !seen.has(ev.id);
    next.add(ev.id);
    if (isNew && ev.source === "device" && nowMs - Date.parse(ev.at) <= PUNCH_POPUP_MAX_AGE_MS) fresh.push(ev);
  }
  fresh.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { fresh, seen: next };
}
