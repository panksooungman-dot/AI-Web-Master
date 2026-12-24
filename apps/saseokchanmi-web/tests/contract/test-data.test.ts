import { describe, expect, it } from "vitest";
import { isMobile, normalizeReservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { addTestData, removeTestData } from "@/lib/contract/server/test-data";

describe("시험 데이터", () => {
  it("알림이 가지 않는 가짜 예약을 넣고, 시험 예약만 지운다", async () => {
    const store = createMemoryStore();
    await store.insertReservation(normalizeReservation({ id: "real", status: "confirmed", source: "manual", name: "손님", people: 2 })!);
    await addTestData(store, new Date("2026-12-24T16:00:00Z"));
    await addTestData(store, new Date("2026-12-24T16:00:00Z"));
    const items = await store.listReservations();
    expect(items).toHaveLength(3);
    for (const r of items.filter((x) => x.id.startsWith("test-"))) {
      expect(r.date).toBe("2027-01-08");
      expect(isMobile(r.phone)).toBe(false);
      expect(r.deposit?.menu).toHaveLength(1);
    }
    expect(await removeTestData(store)).toBe(2);
    expect((await store.listReservations()).map((r) => r.id)).toEqual(["real"]);
  });
});
