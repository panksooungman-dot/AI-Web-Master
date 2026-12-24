import { syncAppReservations } from "@/lib/contract/server/app-reservations";
import { guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 앱에 들어온 예약을 읽어 와 홈페이지 예약에 맞춘다. 앱 연결 값이 없으면 아무것도 하지 않는다. */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const r = await syncAppReservations(getStore());
    return json(r.body, r.status);
  });
}
