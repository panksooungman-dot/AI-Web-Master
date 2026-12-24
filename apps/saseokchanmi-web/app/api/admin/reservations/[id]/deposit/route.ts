import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { setReservationDeposit } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** 예약금 금액과 입금 확인 표시. 앱 예약에도 남는다. */
export async function POST(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 6_000);
    if (!body.ok) return body.response;
    const { id } = await params;
    const r = await setReservationDeposit(getStore(), id, body.body);
    return json(r.body, r.status);
  });
}
