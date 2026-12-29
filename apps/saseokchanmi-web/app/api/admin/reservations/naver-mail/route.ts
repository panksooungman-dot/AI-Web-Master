import { guarded, json, requireAdmin } from "@/lib/contract/server/http";
import { naverMailKey } from "@/lib/contract/server/naver-mail";

export const dynamic = "force-dynamic";

/** Gmail 스크립트에 넣을 키. 관리자만 본다. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    return json({ ok: true, key: naverMailKey() ?? "" });
  });
}
