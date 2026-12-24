import { runMissingCheckoutAlert } from "@/lib/contract/server/clock-alert";
import { denyCron } from "@/lib/contract/server/cron";
import { guarded, json } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";
import { runUnconfirmedAlert } from "@/lib/contract/server/unconfirmed-alert";

export const dynamic = "force-dynamic";

/**
 * 매일 오전 9시에 사업주에게 알릴 것을 모아 보낸다: 퇴근 기록이 빠진 직원, 내일 방문인데 확정 전인 예약.
 * 한쪽이 실패해도 다른 쪽은 보낸다.
 */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = denyCron(request);
    if (denied) return denied;
    const store = getStore();
    const [clock, reservation] = await Promise.allSettled([runMissingCheckoutAlert(store), runUnconfirmedAlert(store)]);
    if (clock.status === "rejected") console.error("[cron] 퇴근 누락 알림 실패", clock.reason);
    if (reservation.status === "rejected") console.error("[cron] 확정 전 예약 알림 실패", reservation.reason);
    const channels = (v: { channel: string; ok: boolean }[]) => v.map((x) => ({ channel: x.channel, ok: x.ok }));
    const ok = clock.status === "fulfilled" && reservation.status === "fulfilled";
    return json(
      {
        ok,
        count: clock.status === "fulfilled" ? clock.value.count : null,
        sent: clock.status === "fulfilled" ? channels(clock.value.sent) : [],
        unconfirmed: reservation.status === "fulfilled" ? { count: reservation.value.count, sent: channels(reservation.value.sent) } : null,
      },
      ok ? 200 : 500,
    );
  });
}
