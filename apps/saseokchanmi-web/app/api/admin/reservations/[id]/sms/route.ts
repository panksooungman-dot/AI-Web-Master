import { guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { sendSmsNotice } from "@/lib/contract/server/reservation-notify";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** 확정한 예약의 손님에게 안내를 문자로 보낸다(알림톡이 닿지 않을 때). */
export async function POST(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const { id } = await params;
    const r = await sendSmsNotice(getStore(), id);
    return json(r.body, r.status);
  });
}
