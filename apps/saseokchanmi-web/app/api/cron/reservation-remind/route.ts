import { denyCron } from "@/lib/contract/server/cron";
import { guarded, json } from "@/lib/contract/server/http";
import { runVisitReminders } from "@/lib/contract/server/reservation-notify";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** 매일 오후 5시(KST): 내일 방문하는 통화·직접 입력 예약 손님에게 안내를 보낸다. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = denyCron(request);
    if (denied) return denied;
    return json({ ok: true, ...(await runVisitReminders(getStore())) });
  });
}
