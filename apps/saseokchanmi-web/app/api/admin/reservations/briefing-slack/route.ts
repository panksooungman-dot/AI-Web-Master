import { guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { runMorningBriefing } from "@/lib/contract/server/morning-briefing";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 지금 브리핑을 슬랙으로 보낸다. */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const r = await runMorningBriefing(getStore());
    if (!r.count) return json({ ok: false, error: "알릴 내용이 없습니다." }, 400);
    if (!r.sent.some((s) => s.ok)) return json({ ok: false, error: "슬랙으로 보내지 못했습니다. 슬랙 연결 설정을 확인해 주세요." }, 502);
    return json({ ok: true });
  });
}
