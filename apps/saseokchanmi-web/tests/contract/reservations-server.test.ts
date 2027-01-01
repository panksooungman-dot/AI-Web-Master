import { removeEtcCalls } from "@/lib/contract/server/reservations";
import { createMemoryStore as etcStore } from "@/lib/contract/server/backends";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { buildReservationMessage, notifyReservation } from "@/lib/contract/server/notify";
import { createReservation, ingestReservation, KEEP_DAYS, removeReservation, reservationList, updateReservation } from "@/lib/contract/server/reservations";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore } from "@/lib/contract/server/store";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as listGet, POST as listPost } from "@/app/api/admin/reservations/route";
import { DELETE as itemDelete, PATCH as itemPatch } from "@/app/api/admin/reservations/[id]/route";
import { POST as ingestPost } from "@/app/api/reservations/ingest/route";
import { reservationIngestAuth } from "@/lib/contract/server/ingest-auth";

const ORIGIN = "http://localhost:4100";
const PASSWORD = "correct-horse-battery";
const SECRET = "reservation-secret-0123456789";
const NOW = new Date("2026-12-22T03:00:00.000Z"); // 2026-12-22(화) 12:00 KST
const SUMMARY = "김철수님이 12월 28일 저녁 6시에 12명 송년회 예약을 문의했습니다. 연락처는 010-1234-5678입니다. 대형버스 2대 주차가 필요합니다.";

let store: ContractStore;
beforeEach(() => {
  store = createMemoryStore();
  setStoreForTests(store);
  process.env.CONTRACT_ADMIN_PASSWORD = PASSWORD;
  process.env.CONTRACT_SESSION_SECRET = "s".repeat(40);
  delete process.env.DATABASE_URL;
  delete process.env.RESERVATION_INGEST_SECRET;
  delete process.env.DEPOSIT_INGEST_SECRET;
});
afterEach(() => vi.useRealTimers());

const fields = { name: "김철수", phone: "01012345678", date: "2026-12-28", time: "18:00", people: 12, note: "송년회" };

describe("예약 저장·수정·삭제", () => {
  it("확인한 예약을 확정으로 저장하면 정리된 값과 원문이 함께 남는다", async () => {
    const r = await createReservation(store, { ...fields, status: "confirmed", raw: SUMMARY }, NOW);
    expect(r.status).toBe(201);
    const rec = r.body.reservation as { id: string };
    expect(await store.getReservation(rec.id)).toMatchObject({ status: "confirmed", source: "paste", name: "김철수", phone: "010-1234-5678", date: "2026-12-28", time: "18:00", people: 12, raw: SUMMARY });
  });

  it("확정은 날짜·시간·인원이 있어야 하고, 취소 상태로는 새로 만들 수 없다", async () => {
    expect((await createReservation(store, { ...fields, people: 0, status: "confirmed" }, NOW)).status).toBe(400);
    expect((await createReservation(store, { ...fields, people: 0, status: "pending" }, NOW)).status).toBe(201);
    expect((await createReservation(store, { ...fields, status: "cancelled" }, NOW)).status).toBe(400);
    expect((await createReservation(store, { ...fields, date: "2026-02-30" }, NOW)).status).toBe(400);
  });

  it("상태만 바꾸는 요청은 기존 값을 지키고, 확정 조건을 지키지 못하면 거부한다", async () => {
    const id = ((await createReservation(store, { ...fields, status: "pending" }, NOW)).body.reservation as { id: string }).id;
    const ok = await updateReservation(store, id, { status: "confirmed" }, NOW);
    expect(ok.status).toBe(200);
    expect(await store.getReservation(id)).toMatchObject({ status: "confirmed", name: "김철수", people: 12 });
    expect((await updateReservation(store, id, { status: "cancelled" }, NOW)).status).toBe(200);
    expect((await updateReservation(store, id, { status: "bad" }, NOW)).status).toBe(400);
    expect((await updateReservation(store, "nope", { status: "confirmed" }, NOW)).status).toBe(404);
    const noDate = ((await createReservation(store, { name: "이영희", status: "pending" }, NOW)).body.reservation as { id: string }).id;
    expect((await updateReservation(store, noDate, { status: "confirmed" }, NOW)).status).toBe(400); // 날짜·시간·인원 없음
    expect((await updateReservation(store, noDate, { status: "confirmed", date: "2026-12-30", time: "12:00", people: 4 }, NOW)).status).toBe(200);
  });

  it("삭제하면 사라지고 없는 예약은 404", async () => {
    const id = ((await createReservation(store, { ...fields, status: "pending" }, NOW)).body.reservation as { id: string }).id;
    expect((await removeReservation(store, id)).status).toBe(200);
    expect((await removeReservation(store, id)).status).toBe(404);
  });
});

describe("예약 목록", () => {
  it("확인 대기는 날짜와 상관없이 모두, 확정·취소는 최근 기간만 보이고 오늘·내일 건수를 센다", async () => {
    const mk = (date: string, status: "pending" | "confirmed" | "cancelled") => store.insertReservation({ id: `${status}-${date || "none"}`, status, source: "paste", name: "a", phone: "", date, time: "18:00", people: 4, note: "", raw: "", createdAt: "x", updatedAt: "x" });
    await mk("2026-12-22", "confirmed"); // 오늘
    await mk("2026-12-23", "confirmed"); // 내일
    await mk("2026-12-23", "cancelled"); // 취소는 건수에 안 센다
    await mk("2026-12-30", "pending");
    await mk("", "pending"); // 날짜를 못 읽은 확인 대기
    await mk("2020-01-01", "pending"); // 아주 오래됐어도 확인 대기는 남는다
    await mk("2020-01-01", "confirmed"); // 오래된 확정은 목록에서 빠진다
    const r = await reservationList(store, NOW);
    // 방문 날짜가 지난 문의(2020-01-01)는 목록에는 있어도 확인 대기 건수에서는 뺀다.
    expect(r.body.counts).toEqual({ pending: 2, today: 1, tomorrow: 1 });
    const ids = (r.body.items as { id: string }[]).map((i) => i.id);
    expect(ids).toContain("pending-2020-01-01");
    expect(ids).not.toContain("confirmed-2020-01-01");
    expect(KEEP_DAYS).toBe(60);
  });
});

describe("폰에서 받은 통화 요약", () => {
  it("요약을 읽어 확인 대기로 저장하고 알림 함수를 부른다", async () => {
    const seen: { date: string; people: number }[] = [];
    const r = await ingestReservation(store, SUMMARY, NOW, async (rec) => void seen.push({ date: rec.date, people: rec.people }));
    expect(r.status).toBe(201);
    expect(r.body.missing).toEqual([]);
    const rec = (await store.listReservations())[0];
    expect(rec).toMatchObject({ status: "pending", source: "phone", name: "김철수", phone: "010-1234-5678", date: "2026-12-28", time: "18:00", people: 12, raw: SUMMARY });
    expect(rec.note).toContain("대형버스");
    expect(seen).toEqual([{ date: "2026-12-28", people: 12 }]);
  });

  it("읽지 못한 항목이 있어도 저장하고, 무엇을 못 읽었는지 알려 준다", async () => {
    const r = await ingestReservation(store, "단체 예약 문의 전화가 왔습니다.", NOW);
    expect(r.status).toBe(201);
    expect(r.body.missing).toEqual(["date", "time", "people", "name", "phone"]);
  });

  it("너무 짧거나 빈 글은 거부한다", async () => {
    expect((await ingestReservation(store, "  ", NOW)).status).toBe(400);
    expect((await ingestReservation(store, "안녕", NOW)).status).toBe(400);
  });

  it("같은 요약이 10분 안에 다시 오면 새로 만들지 않고, 그 뒤에 오면 새로 만든다", async () => {
    const first = await ingestReservation(store, SUMMARY, NOW);
    const again = await ingestReservation(store, SUMMARY, new Date(NOW.getTime() + 5 * 60_000));
    expect(again).toMatchObject({ status: 200, body: { duplicate: true, id: first.body.id } });
    expect(await store.listReservations()).toHaveLength(1);
    await ingestReservation(store, SUMMARY, new Date(NOW.getTime() + 11 * 60_000));
    expect(await store.listReservations()).toHaveLength(2);
  });

  it("알림이 실패해도 접수는 끝난다", async () => {
    const r = await ingestReservation(store, SUMMARY, NOW, async () => {
      throw new Error("slack down");
    });
    expect(r.status).toBe(201);
    expect(await store.listReservations()).toHaveLength(1);
  });

  it("가게 전화번호는 고객 연락처로 읽지 않는다", async () => {
    await ingestReservation(store, "12월 28일 저녁 6시 4명 예약. 031-945-8004로 전화하셨습니다.", NOW);
    expect((await store.listReservations())[0].phone).toBe("");
  });
});

describe("알림 문구", () => {
  it("날짜·시간·인원만 넣고 고객 이름·연락처는 넣지 않는다", () => {
    const m = buildReservationMessage({ date: "2026-12-28", time: "18:00", people: 12 }, "https://x/admin/reservations");
    expect(m).toContain("12/28 월 18:00 · 12명");
    expect(m).toContain("https://x/admin/reservations");
    expect(m).not.toMatch(/010|김철수/);
    expect(buildReservationMessage({ date: "", time: "", people: 0 }, "l")).toContain("날짜 미확인");
  });
  it("Slack으로 보낸다", async () => {
    const calls: string[] = [];
    const fake = (async (_u: string, init?: RequestInit) => {
      calls.push(String(init?.body));
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;
    const r = await notifyReservation({ date: "2026-12-28", time: "18:00", people: 12 }, { SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T/B/x" }, fake);
    expect(r).toEqual([{ channel: "slack", ok: true }]);
    expect(calls[0]).toContain("새 예약 문의");
  });
});

describe("API", () => {
  const req = (method: string, p: string, o: { body?: unknown; raw?: string; cookie?: string; origin?: string; headers?: Record<string, string> } = {}) =>
    new Request(ORIGIN + p, {
      method,
      headers: { "content-type": o.raw !== undefined ? "text/plain" : "application/json", origin: o.origin ?? ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.headers ?? {}) },
      body: o.raw !== undefined ? o.raw : o.body === undefined ? undefined : JSON.stringify(o.body),
    });
  const adminCookie = async () => (await login(req("POST", "/api/admin/login", { body: { password: PASSWORD } }))).headers.get("set-cookie")!.split(";")[0];
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  it("관리자 API는 로그인한 관리자만, 변경은 같은 사이트 요청만 받는다", async () => {
    expect((await listGet(req("GET", "/x"))).status).toBe(401);
    expect((await listPost(req("POST", "/x", { body: { ...fields, status: "pending" } }))).status).toBe(401);
    const cookie = await adminCookie();
    expect((await listPost(req("POST", "/x", { cookie, origin: "https://evil.example", body: { ...fields, status: "pending" } }))).status).toBe(403);
    const made = await listPost(req("POST", "/x", { cookie, body: { ...fields, status: "pending" } }));
    expect(made.status).toBe(201);
    const id = ((await made.json()) as { reservation: { id: string } }).reservation.id;
    expect((await itemPatch(req("PATCH", "/x", { body: { status: "confirmed" } }), ctx(id))).status).toBe(401);
    expect((await itemPatch(req("PATCH", "/x", { cookie, body: { status: "confirmed" } }), ctx(id))).status).toBe(200);
    expect(((await (await listGet(req("GET", "/x", { cookie }))).json()) as { items: unknown[] }).items).toHaveLength(1);
    expect((await itemDelete(req("DELETE", "/x"), ctx(id))).status).toBe(401);
    expect((await itemDelete(req("DELETE", "/x", { cookie }), ctx(id))).status).toBe(200);
  });

  it("폰 연결: 키가 없으면 503, 틀리면 401, 맞으면 저장하며 글을 그대로(text/plain)도 JSON으로도 받는다", async () => {
    expect((await ingestPost(req("POST", "/x", { raw: SUMMARY }))).status).toBe(503); // 키 미설정
    process.env.RESERVATION_INGEST_SECRET = SECRET;
    expect((await ingestPost(req("POST", "/x", { raw: SUMMARY }))).status).toBe(401);
    expect((await ingestPost(req("POST", "/x", { raw: SUMMARY, headers: { authorization: "Bearer wrong-secret-000000000" } }))).status).toBe(401);
    expect(await store.listReservations()).toHaveLength(0);
    const ok = await ingestPost(req("POST", "/x", { raw: SUMMARY, headers: { authorization: `Bearer ${SECRET}` }, origin: "https://anything.example" })); // 브라우저가 아니므로 출처는 보지 않는다
    expect(ok.status).toBe(201);
    const viaJson = await ingestPost(req("POST", "/x", { body: { text: "1월 3일 점심 12시 6명 박영희님 예약" }, headers: { "x-reservation-secret": SECRET } }));
    expect(viaJson.status).toBe(201);
    expect(await store.listReservations()).toHaveLength(2);
  });

  it("예약 전용 키가 없으면 입금 문자 키를 함께 쓰고, 16자 미만 키는 거부한다", () => {
    const r = new Request(ORIGIN, { headers: { authorization: `Bearer ${SECRET}` } });
    expect(reservationIngestAuth(r, {})).toBeNull();
    expect(reservationIngestAuth(r, { DEPOSIT_INGEST_SECRET: SECRET })).toBe(true);
    expect(reservationIngestAuth(r, { RESERVATION_INGEST_SECRET: "x".repeat(20), DEPOSIT_INGEST_SECRET: SECRET })).toBe(false); // 전용 키가 우선
    expect(reservationIngestAuth(r, { DEPOSIT_INGEST_SECRET: "short" })).toBeNull();
  });

  it("키를 5번 틀리면 잠겨 맞는 키도 잠시 막힌다", async () => {
    process.env.RESERVATION_INGEST_SECRET = SECRET;
    for (let i = 0; i < 5; i++) await ingestPost(req("POST", "/x", { raw: SUMMARY, headers: { authorization: "Bearer wrong-secret-000000000" } }));
    expect((await ingestPost(req("POST", "/x", { raw: SUMMARY, headers: { authorization: `Bearer ${SECRET}` } }))).status).toBe(429);
  });
});

describe("기타 통화 일괄 삭제", () => {
  it("지금도 기타인 것만 지운다", async () => {
    const store = etcStore();
    const base = { status: "pending" as const, source: "phone" as const, name: "", phone: "", date: "", time: "", people: 0, raw: "x", createdAt: "x", updatedAt: "x" };
    await store.insertReservation({ ...base, id: "spam", note: "", callKind: "etc" });
    await store.insertReservation({ ...base, id: "ask", note: "", callKind: "inquiry" });
    await store.insertReservation({ ...base, id: "done", note: "", callKind: "etc", status: "confirmed" });
    expect((await removeEtcCalls(store, { ids: ["spam", "ask", "done", "none"] })).body).toEqual({ ok: true, removed: 1 });
    expect((await store.listReservations()).map((r) => r.id).sort()).toEqual(["ask", "done"]);
    expect((await removeEtcCalls(store, { ids: [] })).status).toBe(400);
  });
});
