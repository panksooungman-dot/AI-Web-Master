import { runMissingCheckoutAlert } from "@/lib/contract/server/clock-alert";
import { denyCron } from "@/lib/contract/server/cron";
import { guarded, json } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 퇴근 기록이 빠진 직원이 있으면 사업주에게 알린다. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = denyCron(request);
    if (denied) return denied;
    const r = await runMissingCheckoutAlert(getStore());
    return json({ ok: true, count: r.count, sent: r.sent.map((x) => ({ channel: x.channel, ok: x.ok })) });
  });
}
