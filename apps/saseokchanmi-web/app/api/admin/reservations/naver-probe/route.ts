import { guarded, json, requireAdmin } from "@/lib/contract/server/http";
import { naverToken } from "@/lib/contract/server/naver-probe";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 톡톡에 넣을 주소의 경로와 지금까지 받은 기록. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const token = naverToken();
    return json({ ok: true, path: token ? `/api/naver/talk/${token}` : "", items: token ? await getStore().getNaverProbes() : [] });
  });
}
