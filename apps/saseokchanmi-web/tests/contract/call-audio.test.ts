import { describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { callerPhone, ingestCall, MAX_AUDIO, type CallAudio } from "@/lib/contract/server/call-audio";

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

  it("너무 큰 파일은 보내지 않고, 빈 파일은 거절한다", async () => {
    const big = await run({ a: audio({}, MAX_AUDIO + 1) });
    expect(big.items[0].note).toContain("너무 길어");
    expect(big.send).not.toHaveBeenCalled();
    expect((await run({ a: audio({}, 0) })).res.status).toBe(400);
  });
});
