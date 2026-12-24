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
