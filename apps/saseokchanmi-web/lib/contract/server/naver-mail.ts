import { createHmac, timingSafeEqual } from "node:crypto";
import { parseNaverMail, type NaverMail } from "../naver-mail";
import { isRealDate, MAX_NAME, MAX_PEOPLE, type Reservation } from "../reservation";
import type { ContractStore } from "./store";

type Env = Record<string, string | undefined>;

/** Gmail 스크립트에 넣는 키. 폰 비밀 키에서 만들어 원래 키는 밖으로 나가지 않는다. 키가 없으면 null. */
export function naverMailKey(env: Env = process.env): string | null {
  const secret = (env.RESERVATION_INGEST_SECRET || env.DEPOSIT_INGEST_SECRET)?.trim();
  if (!secret || secret.length < 16) return null;
  return createHmac("sha256", secret).update("naver-mail").digest("hex").slice(0, 32);
}

export function isNaverMailKey(given: string, env: Env = process.env): boolean {
  const want = naverMailKey(env);
  return !!want && Buffer.byteLength(given) === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want));
}

export function readNaverMail(input: unknown): NaverMail | null {
  const o = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  if (typeof o.subject !== "string" || typeof o.body !== "string") return null;
  const m = parseNaverMail(o.subject, o.body);
  return m && isRealDate(m.date) && m.people <= MAX_PEOPLE ? m : null;
}

export type NaverMailOutcome = "created" | "updated" | "cancelled" | "unchanged";

/** 예약번호 하나에 예약 하나. 같은 메일이 다시 와도, 취소 뒤에 확정 메일이 늦게 와도 결과가 바뀌지 않는다. */
export async function applyNaverMail(store: ContractStore, m: NaverMail, now: Date = new Date()): Promise<NaverMailOutcome> {
  const id = `naver-${m.bookingNo}`;
  const at = now.toISOString();
  const cur = await store.getReservation(id);
  if (!cur) {
    const status = m.kind === "cancelled" ? "cancelled" : m.kind === "pending" || !m.people ? "pending" : "confirmed";
    const twin =
      status !== "cancelled" &&
      (await store.listReservations({ status: "confirmed" })).some((r) => r.date === m.date && r.time === m.time && r.people === m.people && r.source !== "naver");
    const note = [`네이버 예약번호 ${m.bookingNo}`, m.request, twin ? "같은 시간·인원의 예약이 이미 있음, 겹쳤는지 확인" : ""].filter(Boolean).join(" · ");
    const rec: Reservation = { id, source: "naver", status, name: m.name.slice(0, MAX_NAME), phone: "", date: m.date, time: m.time, people: m.people, note, raw: "", createdAt: at, updatedAt: at };
    await store.insertReservation(rec);
    return status === "cancelled" ? "cancelled" : "created";
  }
  if (cur.status === "cancelled") return "unchanged";
  if (m.kind === "cancelled") {
    await store.updateReservation({ ...cur, status: "cancelled", updatedAt: at });
    return "cancelled";
  }
  const people = m.people || cur.people;
  const status = m.kind === "confirmed" && people ? "confirmed" : cur.status;
  // 확정 메일을 다시 읽은 것은 화면에서 고친 값을 덮지 않는다. 손님이 바꾼 경우만 날짜·시간·인원을 바꾼다.
  const next = m.kind === "changed" ? { ...cur, date: m.date, time: m.time, people, status } : { ...cur, status };
  if (next.date === cur.date && next.time === cur.time && next.people === cur.people && next.status === cur.status) return "unchanged";
  await store.updateReservation({ ...next, updatedAt: at });
  return "updated";
}
