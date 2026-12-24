import type { Reservation } from "./reservation";
import { MENU_PRICES } from "./reservation-deposit";

/**
 * 주방 준비량. 매장주가 알려 준 기준: 조기 1인 1마리, 가자미·코다리(명태 양념구이)·고등어 2인 1마리,
 * LA갈비 1인 2대. 추가 메뉴 1개는 2인분. 마릿수는 팀마다 올린다(3명이면 가자미 2마리).
 */
const ITEMS = [
  { name: "조기", unit: "마리", of: (n: number) => n },
  { name: "가자미", unit: "마리", of: (n: number) => Math.ceil(n / 2) },
  { name: "코다리", unit: "마리", of: (n: number) => Math.ceil(n / 2) },
  { name: "고등어", unit: "마리", of: (n: number) => Math.ceil(n / 2) },
  { name: "LA갈비", unit: "대", of: (n: number) => n * 2 },
  { name: "제육", unit: "인분", of: (n: number) => n },
  { name: "불고기", unit: "인분", of: (n: number) => n },
  { name: "더덕", unit: "인분", of: (n: number) => n },
  { name: "솥밥 추가", unit: "그릇", of: (n: number) => n },
];
const EXTRA_PORTIONS = 2;
// 메뉴 이름의 한 부분 → 들어가는 재료
const PARTS: Record<string, string[]> = { "조기·가자미": ["조기", "가자미"], "명태 양념구이": ["코다리"], 솥밥: ["솥밥 추가"] };

export type Counts = Map<string, number>;

/** 한 팀의 메뉴로 재료별 수량을 센다. 메뉴가 없으면 빈 값. */
export function teamCounts(r: Reservation): Counts {
  const portions = new Map<string, number>();
  for (const m of r.deposit?.menu ?? []) {
    const extra = MENU_PRICES.find((p) => p.name === m.name)?.extra;
    const n = m.qty * (extra && m.name !== "솥밥" ? EXTRA_PORTIONS : 1);
    for (const part of m.name.replace(/ 정식$/, "").split(" + ")) for (const item of PARTS[part] ?? [part]) portions.set(item, (portions.get(item) ?? 0) + n);
  }
  return new Map(ITEMS.flatMap((i) => (portions.get(i.name) ? [[i.name, i.of(portions.get(i.name)!)] as const] : [])));
}

export function sumCounts(items: Reservation[]): Counts {
  const total: Counts = new Map();
  for (const r of items) for (const [k, v] of teamCounts(r)) total.set(k, (total.get(k) ?? 0) + v);
  return total;
}

export const countsText = (c: Counts): string => ITEMS.filter((i) => c.has(i.name)).map((i) => `${i.name} ${c.get(i.name)}${i.unit}`).join(" · ");

/** 다시 확인할 것: 메뉴 미정, 인원과 정식 인분 수가 다름, 모르는 메뉴. */
export function kitchenCheck(r: Reservation): string {
  const menu = r.deposit?.menu ?? [];
  if (!menu.length) return "메뉴 미정";
  const unknown = menu.filter((m) => !MENU_PRICES.some((p) => p.name === m.name)).map((m) => m.name);
  if (unknown.length) return `계산에 없는 메뉴: ${unknown.join(", ")}`;
  const sets = menu.filter((m) => !MENU_PRICES.find((p) => p.name === m.name)!.extra).reduce((n, m) => n + m.qty, 0);
  return r.people && sets !== r.people ? `${r.people}명인데 정식은 ${sets}인분` : "";
}
