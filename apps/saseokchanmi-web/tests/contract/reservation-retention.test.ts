import { describe, expect, it } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { purgeOldReservations, retentionCutoff } from "@/lib/contract/server/reservation-retention";

// 한국 시각 2027-12-24
const now = new Date("2027-12-23T16:00:00Z");
const res = (id: string, o: Partial<Reservation>) => normalizeReservation({ id, status: "pending", source: "phone", ...o }) as Reservation;

describe("예약·통화 기록 1년 보관", () => {
  it("방문일(없으면 접수한 날)이 1년 넘게 지난 것만 지운다", async () => {
    expect(retentionCutoff(now)).toBe("2026-12-24");
    const store = createMemoryStore();
    for (const r of [
      res("old-visit", { date: "2026-12-23", createdAt: "2027-12-01T00:00:00Z" }),
      res("edge", { date: "2026-12-24", createdAt: "2026-01-01T00:00:00Z" }),
      res("future", { date: "2028-01-05", createdAt: "2026-01-01T00:00:00Z" }),
      res("old-call", { createdAt: "2026-12-23T14:00:00Z" }), // 한국 12/23
      res("call-kst-next-day", { createdAt: "2026-12-23T16:00:00Z" }), // 한국 12/24
      res("unknown", { createdAt: "" }),
    ])
      await store.insertReservation(r);
    expect(await purgeOldReservations(store, now)).toEqual({ removed: 2 });
    expect((await store.listReservations()).map((r) => r.id).sort()).toEqual(["call-kst-next-day", "edge", "future", "unknown"]);
  });
});
