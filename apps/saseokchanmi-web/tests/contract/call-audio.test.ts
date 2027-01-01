import { describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { confirmFollowUp } from "@/lib/contract/server/reservations";
import { callerPhone, callParty, ingestCall, logCall, MAX_AUDIO, transcribeReason, type CallAudio } from "@/lib/contract/server/call-audio";

const now = new Date("2026-12-22T06:30:00Z"); // 한국 15:30
const audio = (over: Partial<CallAudio> = {}, size = 500, fill = 1): CallAudio => ({ bytes: new Uint8Array(size).fill(fill), fileName: "통화 녹음 010-1234-5678_261222_153000.m4a", callerNumber: "", ...over });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const answer = { isReservation: true, name: "김철수", phone: "", date: "2026-12-28", time: "18:00", people: 12, note: "송년회" };
const api = (extracted: unknown = answer, transcript = "네 12월 28일 저녁 6시 열두 명이요") =>
  vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/transcriptions") ? reply({ text: transcript }) : reply({ choices: [{ message: { content: JSON.stringify(extracted) } }] })));
const env = { OPENAI_API_KEY: "test-key" };
const run = async (opts: { a?: CallAudio; send?: ReturnType<typeof api>; e?: Record<string, string> } = {}) => {
  const store = createMemoryStore();
  const send = opts.send ?? api();
  const onCreated = vi.fn(async () => {});
  const go = (a = opts.a ?? audio()) => ingestCall(store, a, { env: opts.e ?? env, fetch: send as unknown as typeof fetch, now, onCreated });
  const res = await go();
  return { store, send, onCreated, res, go, items: await store.listReservations() };
};

describe("callerPhone", () => {
  it("파일 이름·따로 받은 번호에서 찾고 녹음 날짜 숫자는 번호로 보지 않는다", () => {
    expect(callerPhone({ callerNumber: "", fileName: "통화 녹음 01012345678_261222_153000.m4a" })).toBe("010-1234-5678");
    expect(callerPhone({ callerNumber: "+821098765432", fileName: "" })).toBe("010-9876-5432");
    expect(callerPhone({ callerNumber: "", fileName: "통화 녹음 김철수_261222_153000.m4a" })).toBe("");
    expect(callerPhone({ callerNumber: "031-945-8004", fileName: "" })).toBe("");
  });
});

describe("ingestCall", () => {
  it("녹음을 글로 바꿔 확인 대기로 저장하고 알린다", async () => {
    const { res, items, onCreated, send } = await run();
    expect(res).toMatchObject({ status: 201, body: { transcribed: true } });
    expect(items[0]).toMatchObject({ status: "pending", source: "phone", name: "김철수", phone: "010-1234-5678", date: "2026-12-28", time: "18:00", people: 12, note: "12/22 15:30 통화 · 송년회" });
    expect(items[0].raw).toContain("열두 명");
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("같은 녹음이 다시 오면 돈이 드는 변환을 다시 하지 않는다", async () => {
    const { go, send, store } = await run();
    expect(await go()).toMatchObject({ status: 200, body: { duplicate: true } });
    expect(send).toHaveBeenCalledTimes(2);
    expect(await store.listReservations()).toHaveLength(1);
  });

  it("키가 없으면 밖으로 보내지 않고 통화 시각과 번호만 남긴다(알림 없음)", async () => {
    const { res, items, send, onCreated } = await run({ e: {} });
    expect(res.body.transcribed).toBe(false);
    expect(items[0]).toMatchObject({ phone: "010-1234-5678", people: 0, raw: "" });
    expect(items[0].note).toContain("12/22 15:30 통화");
    expect(send).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("변환이 실패해도 통화는 남기고 알린다", async () => {
    const send = vi.fn(async () => reply({}, 500));
    const { items, onCreated } = await run({ send });
    expect(items[0].note).toContain("글로 바꾸지 못했습니다");
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("실패 이유를 메모에 적는다", async () => {
    const send = vi.fn(async () => reply({ error: { code: "insufficient_quota" } }, 429));
    const { items } = await run({ send });
    expect(items[0].note).toContain("글로 바꾸지 못했습니다(OpenAI 충전 잔액 부족)");
  });

  it("실패 이유를 구분한다", () => {
    const timeout = Object.assign(new Error("aborted"), { name: "TimeoutError" });
    expect([timeout, new Error("transcribe empty"), new Error("transcribe 401 invalid_api_key"), new Error("transcribe 429 rate_limit_exceeded"), new Error("fetch failed")].map(transcribeReason)).toEqual(["시간 초과", "말소리 없음", "OpenAI 키 오류", "요청이 몰림", "연결 실패"]);
  });

  it("정리 단계만 실패하면 규칙 방식으로 읽는다", async () => {
    const send = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/transcriptions") ? reply({ text: "12월 28일 저녁 6시 12명 김철수님" }) : reply({}, 429)));
    const { items } = await run({ send });
    expect(items[0]).toMatchObject({ date: "2026-12-28", time: "18:00", people: 12, name: "김철수" });
  });

  it("예약과 관계없는 통화는 표시해 남기고 알리지 않는다", async () => {
    const { items, onCreated } = await run({ send: api({ ...answer, isReservation: false, name: "", date: "", time: "", people: 0, note: "" }) });
    expect(items[0].note).toContain("[예약 아닌 듯]");
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("모델이 이상한 값을 주면 비워 둔다", async () => {
    const { items } = await run({ send: api({ ...answer, date: "2026-13-40", time: "25:00", people: -3 }) });
    expect(items[0]).toMatchObject({ date: "", time: "", people: 0 });
  });

  it("단체 통화의 메뉴·인분·예약금을 예약금 칸에 채우고 입금 완료는 표시하지 않는다", async () => {
    const menu = [{ name: "제육 + 조기·가자미 정식", qty: 30 }, { name: "없는 메뉴", qty: 3 }, { name: "솥밥", qty: 0 }];
    const big = await run({ send: api({ ...answer, people: 30, menu, deposit: 100_000 }) });
    expect(big.items[0].deposit).toEqual({ menu: [{ name: "제육 + 조기·가자미 정식", price: 20_000, qty: 30 }], estimate: 600_000, due: 100_000 });
    const small = await run({ send: api({ ...answer, menu: [{ name: "제육 + 조기·가자미 정식", qty: 12 }], deposit: 0 }) });
    expect(small.items[0].deposit).toBeUndefined();
  });

  it("예약이 있는 번호로 다시 통화하면 그 예약의 빈 칸을 채우고 다른 값은 남겨 둔다", async () => {
    const { store } = await run({ send: api({ ...answer, people: 30, menu: [], deposit: 0 }) });
    const again = api({ ...answer, date: "", time: "", people: 35, note: "메뉴 결정", menu: [{ name: "제육 + 조기·가자미 정식", qty: 35 }], deposit: 100_000 });
    const res = await ingestCall(store, audio({ fileName: "통화 녹음 010-1234-5678_261222_170000.m4a" }, 500, 2), { env, fetch: again as unknown as typeof fetch, now });
    expect(res.body).toMatchObject({ updated: true });
    const [r, ...rest] = await store.listReservations();
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ people: 30, deposit: { estimate: 700_000, due: 100_000 }, followUps: [{ filled: ["메뉴", "예약금"], changes: { people: 35 } }] });
    expect((await confirmFollowUp(store, r.id, { followUpId: r.followUps![0].id, apply: true })).status).toBe(200);
    expect(await store.getReservation(r.id)).toMatchObject({ people: 35, followUps: [{ seen: true }] });
    // 같은 녹음이 다시 와도 두 번 붙이지 않는다
    expect((await ingestCall(store, audio({ fileName: "통화 녹음 010-1234-5678_261222_170000.m4a" }, 500, 2), { env, fetch: again as unknown as typeof fetch, now })).body).toMatchObject({ duplicate: true });
  });

  it("같은 번호라도 다른 날짜를 말하면 새로 올리고 기존 예약이 있다고 적는다", async () => {
    const { store } = await run();
    await ingestCall(store, audio({ fileName: "통화 녹음 010-1234-5678_261222_180000.m4a" }, 500, 4), { env, fetch: api({ ...answer, date: "2027-01-05" }) as unknown as typeof fetch, now });
    const items = await store.listReservations();
    expect(items).toHaveLength(2);
    expect(items.find((r) => r.date === "2027-01-05")?.note).toContain("같은 번호 예약 12/28(월) 있음");
  });

  it("너무 큰 파일은 보내지 않고, 빈 파일은 거절한다", async () => {
    const big = await run({ a: audio({}, MAX_AUDIO + 1) });
    expect(big.items[0].note).toContain("너무 길어");
    expect(big.send).not.toHaveBeenCalled();
    expect((await run({ a: audio({}, 0) })).res.status).toBe(400);
  });
});

describe("callParty", () => {
  const of = (fileName: string, callerNumber = "") => callParty({ fileName, callerNumber });
  it("파일 이름으로 저장된 사람과 처음 보는 번호를 가른다", () => {
    expect(of("통화 녹음 01012345678_261223_150000.m4a")).toEqual({ kind: "unsaved" });
    expect(of("통화 녹음 +821012345678_261223_150000.m4a")).toEqual({ kind: "unsaved" });
    expect(of("통화 녹음 우리 엄마_261223_150000.m4a", "01012345678")).toEqual({ kind: "contact", name: "우리 엄마" });
    expect(of("통화 녹음 거래처 2_261223_150000.m4a")).toEqual({ kind: "contact", name: "거래처 2" });
    expect(of("")).toEqual({ kind: "unknown" });
    expect(of("{file_name}")).toEqual({ kind: "unknown" });
  });
});

const SAVED = "통화 녹음 우리 엄마_261223_150000.m4a";

describe("저장된 연락처와 알 수 없는 상대", () => {
  it("저장된 연락처 통화는 밖으로 보내지 않고 이름만 남긴다", async () => {
    const { items, send, onCreated } = await run({ a: audio({ fileName: SAVED }) });
    expect(items[0]).toMatchObject({ name: "우리 엄마", note: "12/22 15:30 통화 · 저장된 연락처", raw: "" });
    expect(send).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("파일 이름을 알 수 없으면 보내지 않고 받은 이름을 적어 둔다", async () => {
    const { items, send } = await run({ a: audio({ fileName: "{file_name}" }) });
    expect(items[0].note).toContain("받은 이름: {file_name}");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("logCall", () => {
  const file = audio().fileName;
  it("녹음 없이 시각·번호를 남기고, 녹음이 뒤따라 오면 같은 항목에 채운다", async () => {
    const store = createMemoryStore();
    expect((await logCall(store, { fileName: file, callerNumber: "" }, now)).status).toBe(201);
    expect((await store.listReservations())[0]).toMatchObject({ phone: "010-1234-5678", note: "12/22 15:30 통화", people: 0 });
    const send = api();
    const res = await ingestCall(store, audio(), { env, fetch: send as unknown as typeof fetch, now: new Date(now.getTime() + 20_000) });
    const items = await store.listReservations();
    expect(res.status).toBe(200);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ date: "2026-12-28", people: 12, note: "12/22 15:30 통화 · 송년회" });
  });

  it("같은 통화를 두 번 기록하지 않는다", async () => {
    const store = createMemoryStore();
    await logCall(store, { fileName: file, callerNumber: "" }, now);
    expect((await logCall(store, { fileName: file, callerNumber: "" }, now)).body.duplicate).toBe(true);
    expect(await store.listReservations()).toHaveLength(1);
  });

  it("사장님이 이미 처리한 통화는 녹음이 와도 건드리거나 보내지 않는다", async () => {
    const store = createMemoryStore();
    await logCall(store, { fileName: file, callerNumber: "" }, now);
    const [rec] = await store.listReservations();
    await store.updateReservation({ ...rec, status: "cancelled" });
    const send = api();
    expect((await ingestCall(store, audio(), { env, fetch: send as unknown as typeof fetch, now })).body.duplicate).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(await store.listReservations()).toHaveLength(1);
  });

  it("사장님이 채운 값은 덮어쓰지 않는다", async () => {
    const store = createMemoryStore();
    await logCall(store, { fileName: file, callerNumber: "" }, now);
    const [rec] = await store.listReservations();
    await store.updateReservation({ ...rec, people: 30, note: "직접 적음", updatedAt: new Date(now.getTime() + 1000).toISOString() });
    await ingestCall(store, audio(), { env, fetch: api() as unknown as typeof fetch, now });
    expect((await store.listReservations())[0]).toMatchObject({ people: 30, note: "직접 적음", date: "2026-12-28" });
  });
});

describe("통화 종류와 단골", () => {
  const none = { name: "", date: "", time: "", people: 0, note: "" };
  it("예약이 아니면 일반 문의와 기타를 가른다", async () => {
    const q = await run({ send: api({ ...answer, ...none, isReservation: false, isInquiry: true }) });
    expect(q.items[0].callKind).toBe("inquiry");
    const e = await run({ send: api({ ...answer, ...none, isReservation: false, isInquiry: false }) });
    expect(e.items[0].callKind).toBe("etc");
    expect((await run()).items[0]).not.toHaveProperty("callKind");
  });

  it("연락처 이름에 단골이 있으면 글로 바꾸고, 다른 저장된 사람은 바꾸지 않는다", async () => {
    const regular = await run({ a: audio({ fileName: "통화 녹음 단골 김사장_261222_153000.m4a" }), send: api({ ...answer, name: "" }) });
    expect(regular.items[0]).toMatchObject({ name: "단골 김사장", people: 12 });
    expect(regular.onCreated).toHaveBeenCalledTimes(1);
    const other = await run({ a: audio({ fileName: "통화 녹음 엄마_261222_153000.m4a" }) });
    expect(other.send).not.toHaveBeenCalled();
    expect(other.items[0].note).toContain("저장된 연락처");
  });
});
