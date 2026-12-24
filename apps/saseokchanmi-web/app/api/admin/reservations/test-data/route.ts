import { guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";
import { addTestData, removeTestData } from "@/lib/contract/server/test-data";

export const dynamic = "force-dynamic";

/** 시험용 가짜 예약 넣기 */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    return json({ ok: true, added: await addTestData(getStore()) });
  });
}

/** 시험용 가짜 예약만 지우기 */
export async function DELETE(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    return json({ ok: true, removed: await removeTestData(getStore()) });
  });
}
