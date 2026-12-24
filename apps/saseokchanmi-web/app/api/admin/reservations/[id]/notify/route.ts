import { guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { sendConfirmNotice } from "@/lib/contract/server/reservation-notify";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** 통화·직접 입력 예약의 손님에게 확정 안내를 보내고 확정으로 바꾼다. */
export async function POST(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const { id } = await params;
    const r = await sendConfirmNotice(getStore(), id);
    return json(r.body, r.status);
  });
}
