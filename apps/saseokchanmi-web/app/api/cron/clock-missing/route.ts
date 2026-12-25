import { runMissingCheckoutAlert } from "@/lib/contract/server/clock-alert";
import { denyCron } from "@/lib/contract/server/cron";
import { guarded, json } from "@/lib/contract/server/http";
import { runMorningBriefing } from "@/lib/contract/server/morning-briefing";
import { purgeOldReservations } from "@/lib/contract/server/reservation-retention";
import { getStore } from "@/lib/contract/server/select";
import { runUnconfirmedAlert } from "@/lib/contract/server/unconfirmed-alert";

export const dynamic = "force-dynamic";

/**
 * 매일 오전 9시에 사업주에게 알릴 것을 모아 보낸다: 퇴근 기록이 빠진 직원, 내일 방문인데 확정 전인 예약, 오늘의 브리핑(슬랙).
 * 보유 기간(1년)이 지난 예약·통화 기록도 이때 지운다. 하나가 실패해도 나머지는 한다.
 */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = denyCron(request);
    if (denied) return denied;
    const store = getStore();
    const [clock, reservation, purge] = await Promise.allSettled([runMissingCheckoutAlert(store), runUnconfirmedAlert(store), purgeOldReservations(store)]);
    // 확정 전 알림이 앱 예약을 맞춰 둔 뒤에 브리핑을 만든다.
    const [today] = await Promise.allSettled([runMorningBriefing(store)]);
    if (today.status === "rejected") console.error("[cron] 브리핑 알림 실패", today.reason);
    if (purge.status === "rejected") console.error("[cron] 지난 예약 기록 삭제 실패", purge.reason);
    if (clock.status === "rejected") console.error("[cron] 퇴근 누락 알림 실패", clock.reason);
    if (reservation.status === "rejected") console.error("[cron] 확정 전 예약 알림 실패", reservation.reason);
    const channels = (v: { channel: string; ok: boolean }[]) => v.map((x) => ({ channel: x.channel, ok: x.ok }));
    const ok = clock.status === "fulfilled" && reservation.status === "fulfilled" && purge.status === "fulfilled" && today.status === "fulfilled";
    return json(
      {
        ok,
        count: clock.status === "fulfilled" ? clock.value.count : null,
        sent: clock.status === "fulfilled" ? channels(clock.value.sent) : [],
        purged: purge.status === "fulfilled" ? purge.value.removed : null,
        today: today.status === "fulfilled" ? { count: today.value.count, sent: channels(today.value.sent) } : null,
        unconfirmed: reservation.status === "fulfilled" ? { count: reservation.value.count, sent: channels(reservation.value.sent) } : null,
      },
      ok ? 200 : 500,
    );
  });
}
