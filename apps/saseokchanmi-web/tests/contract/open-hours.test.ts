import { describe, expect, it } from "vitest";
import { isPhoneStale } from "@/lib/contract/deposit";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { ingestDepositSms } from "@/lib/contract/server/deposits";
import { isOpenHours } from "@/lib/contract/open-hours";

const kst = (t: string, day = "2027-01-05") => Date.parse(`${day}T${t}:00+09:00`);

describe("자동 새로고침 시간", () => {
  it("10시부터 20시 30분 전까지다", () => {
    expect(["09:59", "10:00", "20:29", "20:30", "00:00"].map((t) => isOpenHours(kst(t)))).toEqual([false, true, true, false, false]);
  });

  it("폰 끊김은 영업시간에만, 문 연 직후에는 30분 뒤부터 판단한다", () => {
    const lastNight = new Date(kst("20:20", "2027-01-04")).toISOString();
    expect(isPhoneStale(lastNight, kst("08:00"))).toBe(false);
    expect(isPhoneStale(lastNight, kst("10:20"))).toBe(false);
    expect(isPhoneStale(lastNight, kst("10:31"))).toBe(true);
  });

  it("영업시간 밖의 살아 있음 신호는 저장하지 않는다", async () => {
    const store = createMemoryStore();
    let writes = 0;
    const touch = store.touchDepositIngest.bind(store);
    store.touchDepositIngest = async (at) => {
      writes++;
      await touch(at);
    };
    expect((await ingestDepositSms(store, "heartbeat", new Date(kst("03:00")))).body).toMatchObject({ ok: true, reason: "heartbeat" });
    expect(writes).toBe(0);
    await ingestDepositSms(store, "heartbeat", new Date(kst("12:00")));
    expect(writes).toBe(1);
  });
});
