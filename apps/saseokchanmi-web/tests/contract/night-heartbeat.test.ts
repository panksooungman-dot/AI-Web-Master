import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore } from "@/lib/contract/server/store";
import { POST } from "@/app/api/deposits/ingest/route";

const SECRET = "test-ingest-secret-0123456789";
const send = (text: string, secret = SECRET) =>
  POST(new Request("http://localhost/api/deposits/ingest", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "text/plain" }, body: text }));

let calls: string[];
beforeEach(() => {
  process.env.DEPOSIT_INGEST_SECRET = SECRET;
  calls = [];
  const store = createMemoryStore();
  // 어떤 저장소 함수가 불렸는지 모두 적는다.
  setStoreForTests(
    new Proxy(store, {
      get: (target, name) => {
        const value = Reflect.get(target, name);
        return typeof value === "function" ? (...args: unknown[]) => (calls.push(String(name)), value.apply(target, args)) : value;
      },
    }) as ContractStore,
  );
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  setStoreForTests(null);
});

describe("밤의 폰 신호", () => {
  it("영업시간 밖에는 저장소를 한 번도 부르지 않는다", async () => {
    vi.setSystemTime(new Date("2027-01-05T03:00:00+09:00"));
    const res = await send("heartbeat");
    expect(await res.json()).toMatchObject({ ok: true, reason: "heartbeat" });
    expect(calls).toEqual([]);
  });

  it("영업 중 신호와 밤의 틀린 키는 저장소를 쓴다", async () => {
    vi.setSystemTime(new Date("2027-01-05T12:00:00+09:00"));
    expect((await send("heartbeat")).status).toBe(200);
    expect(calls).toContain("touchDepositIngest");
    calls.length = 0;
    vi.setSystemTime(new Date("2027-01-05T03:00:00+09:00"));
    expect((await send("heartbeat", "wrong-secret-000000000000")).status).toBe(401);
    expect(calls.length).toBeGreaterThan(0);
  });
});
