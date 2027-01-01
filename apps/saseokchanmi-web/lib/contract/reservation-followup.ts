import { dowLabel, type Reservation } from "./reservation";
import { isExpired, isOtherCall } from "./reservation-calendar";
import { DEPOSIT_MIN_PEOPLE, menuTotal, normalizeDeposit, won, type DepositMenu } from "./reservation-deposit";

/** 이미 있는 예약의 손님과 다시 통화한 기록. 빈 칸은 채우고, 다른 값은 사장님이 바꿀지 고른다. */
export interface FollowUp {
  id: string;
  at: string;
  summary: string;
  audioKey?: string;
  callKey?: string;
  /** 자동으로 채운 항목 이름 */
  filled: string[];
  /** 적힌 값과 다르게 말한 것. 사장님이 고를 때까지 반영하지 않는다 */
  changes?: FollowUpChanges;
  /** 사장님이 확인했으면 목록의 업데이트 표시를 지운다 */
  seen?: boolean;
}

export interface FollowUpChanges {
  time?: string;
  people?: number;
  menu?: DepositMenu[];
  due?: number;
}

export interface CallValues {
  name: string;
  date: string;
  time: string;
  people: number;
  menu: DepositMenu[];
  due: number;
  summary: string;
}

export const MAX_FOLLOWUPS = 10;

const digits = (s: string) => s.replace(/\D/g, "");
const sum = (menu: DepositMenu[]) => menu.reduce((n, m) => n + m.qty, 0);
const menuKey = (menu: DepositMenu[]) => menu.map((m) => `${m.name} ${m.qty}`).sort().join(",");
export const menuText = (menu: DepositMenu[]) => menu.map((m) => `${m.name} ${m.qty}인분`).join(" · ");

/** 같은 번호의 남은 예약. 취소·기타 통화·지난 예약은 뺀다. */
export function openByPhone(list: Reservation[], phone: string, today: string): Reservation[] {
  const n = digits(phone);
  if (n.length < 9) return [];
  return list
    .filter((r) => digits(r.phone) === n && r.status !== "cancelled" && !isOtherCall(r) && !isExpired(r, today) && (!r.date || r.date >= today))
    .sort((a, b) => `${a.date || "9999"} ${a.time}`.localeCompare(`${b.date || "9999"} ${b.time}`));
}

/**
 * 중복 의심: 같은 날 같은 번호로 잡힌 다른 예약(통화·앱·직접 입력이 겹친 경우).
 * 점심·저녁을 따로 잡았을 수도 있어 표시만 한다.
 */
export function sameDayDuplicates(list: Reservation[], r: Reservation): Reservation[] {
  if (!r.date || r.status === "cancelled" || isOtherCall(r)) return [];
  return openByPhone(list, r.phone, r.date).filter((o) => o.id !== r.id && o.date === r.date);
}

/** 이어 붙일 예약. 통화에서 다른 날짜를 말했으면 새 예약일 수 있어 고르지 않는다. */
export const followUpTarget = (open: Reservation[], date: string): Reservation | null =>
  (date ? open.find((r) => r.date === date) ?? open.find((r) => !r.date) : open[0]) ?? null;

/** 빈 칸을 채우고 통화 기록을 남긴다. 앱 예약의 날짜·인원 등은 앱이 정하므로 예약금 칸만 다룬다. */
export function attachFollowUp(r: Reservation, v: CallValues, call: { id: string; at: string; audioKey?: string; callKey?: string }): Reservation {
  const next: Reservation = { ...r };
  const filled: string[] = [];
  const changes: FollowUpChanges = {};
  if (r.source !== "app") {
    if (v.name && !r.name) {
      next.name = v.name;
      filled.push("이름");
    }
    if (v.date && !r.date) {
      next.date = v.date;
      filled.push("날짜");
    }
    if (v.time && !r.time) {
      next.time = v.time;
      filled.push("시간");
    }
    else if (v.time && v.time !== r.time) changes.time = v.time;
    if (v.people && !r.people) {
      next.people = v.people;
      filled.push("인원");
    }
    else if (v.people && v.people !== r.people) changes.people = v.people;
  }
  const d = r.deposit;
  const relevant = !!d || v.due > 0 || Math.max(next.people, v.people, sum(v.menu)) >= DEPOSIT_MIN_PEOPLE;
  if (relevant) {
    const dep = { ...d };
    if (v.menu.length) {
      if (!d?.menu) {
        dep.menu = v.menu;
        dep.estimate = menuTotal(v.menu);
        filled.push("메뉴");
      } else if (menuKey(d.menu) !== menuKey(v.menu)) changes.menu = v.menu;
    }
    if (v.due && !d?.paid) {
      if (!d?.due) {
        dep.due = v.due;
        filled.push("예약금");
      } else if (d.due !== v.due) changes.due = v.due;
    }
    const deposit = normalizeDeposit(dep);
    if (deposit) next.deposit = deposit;
  }
  const f: FollowUp = {
    ...call,
    summary: v.summary.slice(0, 200),
    filled,
    ...(Object.keys(changes).length ? { changes } : {}),
  };
  next.followUps = [...(r.followUps ?? []), f].slice(-MAX_FOLLOWUPS);
  return next;
}

/** 업데이트 표시를 지운다. apply면 다르게 말한 값으로 바꾼다. */
export function resolveFollowUp(r: Reservation, id: string, apply: boolean): Reservation | null {
  const f = r.followUps?.find((x) => x.id === id);
  if (!f) return null;
  const next: Reservation = { ...r, followUps: r.followUps?.map((x) => (x.id === id ? { ...x, seen: true } : x)) };
  const c = apply ? f.changes : undefined;
  if (c) {
    if (r.source !== "app") {
      if (c.time) next.time = c.time;
      if (c.people) next.people = c.people;
    }
    if (c.menu || c.due) {
      const dep = { ...r.deposit };
      if (c.menu) {
        dep.menu = c.menu;
        dep.estimate = menuTotal(c.menu);
      }
      if (c.due) dep.due = c.due;
      next.deposit = normalizeDeposit(dep);
    }
  }
  return next;
}

/** "인원 30명 → 35명" 처럼 다르게 말한 것. */
export function changeLines(r: Reservation, c: FollowUpChanges): string[] {
  return [
    c.time ? `시간 ${r.time} → ${c.time}` : "",
    c.people ? `인원 ${r.people}명 → ${c.people}명` : "",
    c.menu ? `메뉴 ${menuText(r.deposit?.menu ?? [])} → ${menuText(c.menu)}` : "",
    c.due ? `예약금 ${won(r.deposit?.due ?? 0)} → ${won(c.due)}` : "",
  ].filter(Boolean);
}

export const sameNumberNote = (date: string) => `같은 번호 예약 ${Number(date.slice(5, 7))}/${Number(date.slice(8))}(${dowLabel(date)}) 있음`;

export const unseenFollowUps = (r: Reservation): FollowUp[] => (r.followUps ?? []).filter((f) => !f.seen);

export function normalizeFollowUps(v: unknown): FollowUp[] | undefined {
  const list = (Array.isArray(v) ? v : []).flatMap((x): FollowUp[] => {
    const o = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || typeof o.at !== "string") return [];
    const c = (typeof o.changes === "object" && o.changes !== null ? o.changes : {}) as Record<string, unknown>;
    const dep = normalizeDeposit({ menu: c.menu, due: c.due });
    const changes: FollowUpChanges = {
      ...(typeof c.time === "string" && /^\d{2}:\d{2}$/.test(c.time) ? { time: c.time } : {}),
      ...(typeof c.people === "number" && Number.isInteger(c.people) && c.people > 0 ? { people: c.people } : {}),
      ...(dep?.menu ? { menu: dep.menu } : {}),
      ...(dep?.due ? { due: dep.due } : {}),
    };
    return [
      {
        id: o.id.slice(0, 64),
        at: o.at.slice(0, 30),
        summary: typeof o.summary === "string" ? o.summary.slice(0, 200) : "",
        ...(typeof o.audioKey === "string" && o.audioKey ? { audioKey: o.audioKey.slice(0, 64) } : {}),
        ...(typeof o.callKey === "string" && o.callKey ? { callKey: o.callKey.slice(0, 64) } : {}),
        filled: Array.isArray(o.filled) ? o.filled.filter((s): s is string => typeof s === "string").slice(0, 8) : [],
        ...(Object.keys(changes).length ? { changes } : {}),
        ...(o.seen === true ? { seen: true } : {}),
      },
    ];
  });
  return list.length ? list.slice(-MAX_FOLLOWUPS) : undefined;
}
