import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { setReservationSeats } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** 예약에 자리를 정한다. 앱 예약에도 남는다. */
export async function POST(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 2_000);
    if (!body.ok) return body.response;
    const { id } = await params;
    const r = await setReservationSeats(getStore(), id, body.body);
    return json(r.body, r.status);
  });
}
