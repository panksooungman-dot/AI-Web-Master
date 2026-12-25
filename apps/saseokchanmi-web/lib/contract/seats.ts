import type { Reservation } from "./reservation";

/** 매장 자리. 홀은 POS와 같은 번호와 위치(3번은 POS에 없고, 8번은 쓰지 않는다), 별관은 룸1~7. */
export interface Seat {
  id: string;
  zone: "hall" | "room";
  /** 자리표 위의 글 */
  name: string;
  capacity: number;
  /** 홀 자리표에서의 칸(가로·세로, 1부터) */
  col?: number;
  row?: number;
}

export const HALL_CAPACITY = 4;
export const ROOM_CAPACITY = 6;
/** 한 팀이 자리를 쓰는 시간. 이보다 가까운 시간의 예약은 같은 자리를 쓸 수 없다. */
export const SEAT_MINUTES = 120;

// [번호, 가로 칸, 세로 칸]
const HALL: [number, number, number][] = [
  [1, 1, 1], [4, 2, 1], [9, 5, 1], [10, 6, 1],
  [2, 1, 2], [5, 2, 2], [11, 4, 2], [12, 5, 2], [13, 6, 2],
  [6, 2, 3], [14, 4, 3], [15, 5, 3], [16, 6, 3],
  [7, 2, 4], [17, 5, 4], [18, 6, 4],
  [21, 2, 5], [20, 3, 5], [19, 4, 5],
  [25, 1, 6], [24, 2, 6], [23, 3, 6], [22, 4, 6],
];

export const SEATS: Seat[] = [
  ...[...HALL].sort((a, b) => a[0] - b[0]).map(([n, col, row]): Seat => ({ id: `H${n}`, zone: "hall", name: String(n), capacity: HALL_CAPACITY, col, row })),
  ...Array.from({ length: 7 }, (_, i): Seat => ({ id: `R${i + 1}`, zone: "room", name: `룸${i + 1}`, capacity: ROOM_CAPACITY })),
];

const ORDER = new Map(SEATS.map((s, i) => [s.id, i]));

export function normalizeSeats(v: unknown): string[] | undefined {
  const list = [...new Set(Array.isArray(v) ? v.filter((x): x is string => ORDER.has(x as string)) : [])].sort((a, b) => ORDER.get(a)! - ORDER.get(b)!);
  return list.length ? list : undefined;
}

export const seatCapacity = (ids: string[]): number => ids.reduce((n, id) => n + (SEATS[ORDER.get(id) ?? -1]?.capacity ?? 0), 0);

/**
 * 한 팀이 잡은 자리마다 몇 명이 앉는지. 자리 정원 안에서 고르게 나눈다(20명·룸 4개 → 5명씩).
 * 자리가 모자라면 정원까지만 적는다.
 */
export function seatShares(ids: string[], people: number): Map<string, number> {
  const shares = new Map(ids.map((id) => [id, 0]));
  let left = Math.min(Math.max(people, 0), seatCapacity(ids));
  while (left > 0) {
    for (const id of ids) {
      if (left > 0 && shares.get(id)! < SEATS[ORDER.get(id)!].capacity) {
        shares.set(id, shares.get(id)! + 1);
        left--;
      }
    }
  }
  return shares;
}

// 세 개 이상 이어진 번호는 "9~20"으로 줄인다.
function joinNumbers(list: number[]): string {
  const out: string[] = [];
  for (let i = 0, j = 0; i < list.length; i = j + 1) {
    j = i;
    while (list[j + 1] === list[j] + 1) j++;
    out.push(j - i >= 2 ? `${list[i]}~${list[j]}` : list.slice(i, j + 1).join("·"));
  }
  return out.join("·");
}

/** "룸1·2, 홀 9~20" */
export function seatLabel(ids: string[]): string {
  const of = (zone: Seat["zone"]) => SEATS.filter((s) => s.zone === zone && ids.includes(s.id)).map((s) => Number(s.id.slice(1)));
  const rooms = of("room");
  const hall = of("hall");
  return [rooms.length ? `룸${joinNumbers(rooms)}` : "", hall.length ? `홀 ${joinNumbers(hall)}` : ""].filter(Boolean).join(", ");
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** 같은 날 이용 시간이 겹치는 다른 예약이 잡은 자리 → 그 예약. 취소한 예약은 비운 것으로 본다. */
export function takenSeats(items: Reservation[], r: Pick<Reservation, "id" | "date" | "time">): Map<string, Reservation> {
  const taken = new Map<string, Reservation>();
  if (!r.date || !r.time) return taken;
  for (const o of items) {
    if (o.id === r.id || o.status === "cancelled" || o.date !== r.date || !o.time || Math.abs(minutes(o.time) - minutes(r.time)) >= SEAT_MINUTES) continue;
    for (const id of o.seats ?? []) taken.set(id, o);
  }
  return taken;
}

/** 시간이나 날짜를 바꿔서 다른 팀과 겹치게 된 자리 */
export const clashingSeats = (items: Reservation[], r: Reservation): string[] => {
  if (r.status === "cancelled") return [];
  const taken = takenSeats(items, r);
  return (r.seats ?? []).filter((id) => taken.has(id));
};

/** 그 시각에 자리를 쓰고 있는 팀: 시작해서 이용 시간이 지나지 않은 예약 */
export const teamsAt = (items: Reservation[], time: string): Reservation[] =>
  items.filter((r) => {
    if (r.status === "cancelled" || !r.time) return false;
    const gap = minutes(time) - minutes(r.time);
    return gap >= 0 && gap < SEAT_MINUTES;
  });

/** 이 인원까지는 홀의 작은 팀으로 앉힌다. */
export const SMALL_TEAM = 8;
// 작은 팀은 홀 17번부터.
const SMALL_ORDER = [17, 18, 15, 16, 12, 13, 9, 10, 14, 11, 19, 20, 22, 23, 24, 25, 21, 7, 6, 5, 4, 2, 1].map((n) => `H${n}`);
// 홀에 앉는 단체는 왼쪽부터. 작은 팀 자리와 섞이지 않는다.
const GROUP_ORDER = [1, 4, 2, 5, 6, 7, 21, 25, 24, 20, 23, 19, 22, 11, 14, 12, 15, 9, 13, 16, 10, 17, 18].map((n) => `H${n}`);
const ROOMS = SEATS.filter((s) => s.zone === "room").map((s) => s.id);

const touching = (a: string, b: string) => {
  const x = SEATS[ORDER.get(a)!];
  const y = SEATS[ORDER.get(b)!];
  return Math.abs(x.col! - y.col!) + Math.abs(x.row! - y.row!) === 1;
};

// 순서대로 인원이 다 앉을 때까지 고른다.
function fill(order: string[], people: number): string[] {
  const out: string[] = [];
  for (const id of order) {
    if (seatCapacity(out) >= people) break;
    out.push(id);
  }
  return out;
}

/**
 * 인원에 맞는 자리 추천. 8명 이하는 홀 17번부터(두 테이블은 붙은 것),
 * 9명부터는 별관 룸1부터, 별관에 다 못 앉으면 홀에 한데 모은다.
 * 빈 자리가 모자라면 고를 수 있는 만큼만 돌려준다.
 */
export function recommendSeats(people: number, taken: ReadonlySet<string> | ReadonlyMap<string, unknown>): string[] {
  if (!(people > 0)) return [];
  const free = (list: string[]) => list.filter((id) => !taken.has(id));
  if (people <= SMALL_TEAM) {
    const hall = free(SMALL_ORDER);
    if (people > HALL_CAPACITY) {
      for (const a of hall) {
        const b = hall.find((x) => x !== a && touching(a, x));
        if (b) return [a, b];
      }
    }
    const picks = fill(hall, people);
    return seatCapacity(picks) >= people ? picks : fill([...hall, ...free(ROOMS)], people);
  }
  const rooms = free(ROOMS);
  if (seatCapacity(rooms) >= people) return fill(rooms, people);
  const hall = free(GROUP_ORDER);
  if (seatCapacity(hall) >= people) return fill(hall, people);
  return fill([...rooms, ...hall], people);
}

export const TOTAL_SEATS = seatCapacity(SEATS.map((s) => s.id));
/** 남는 자리가 이 이하이면 만석으로 본다. */
export const FULL_LEFT = 8;

// 한 팀이 차지하는 자리 수. 자리를 안 정한 팀은 홀 테이블 단위로 올려 센다(2명도 테이블 하나).
const occupied = (r: Reservation) => (r.seats ? Math.max(r.people, seatCapacity(r.seats)) : Math.max(1, Math.ceil(r.people / HALL_CAPACITY)) * HALL_CAPACITY);

/**
 * 그날 만석이 되는 시간.
 * left가 음수면 그만큼 자리가 모자란다.
 */
export function fullTimes(items: Reservation[]): { time: string; left: number }[] {
  const times = [...new Set(items.filter((r) => r.status !== "cancelled" && r.time).map((r) => r.time))].sort();
  return times
    .map((time) => ({ time, left: TOTAL_SEATS - teamsAt(items, time).reduce((n, r) => n + occupied(r), 0) }))
    .filter((t) => t.left <= FULL_LEFT);
}
