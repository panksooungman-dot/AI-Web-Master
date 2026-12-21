import { parseClockGeoPatch } from "@/lib/contract/clock-geo";
import { fail, guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 출근 위치 확인 설정 조회. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    return json({ ok: true, geo: await getStore().getClockGeo() });
  });
}

/** 출근 위치 확인 설정 저장. 보낸 항목(켜기·끄기, 매장 위치, 허용 거리)만 바꾸고 나머지는 유지한다. */
export async function PUT(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 2000);
    if (!body.ok) return body.response;
    const patch = parseClockGeoPatch(body.body);
    if (!patch.ok) return fail(400, patch.error);
    const store = getStore();
    const cur = await store.getClockGeo();
    const next = { ...cur, ...patch.value, updatedAt: new Date().toISOString() };
    // 매장 위치 없이 켤 수는 없다(켜 놓고 아무도 출근을 못 하는 상황을 막는다).
    if (next.enabled && (next.lat === null || next.lng === null)) return fail(400, "먼저 매장 위치를 저장해 주세요.");
    await store.putClockGeo(next);
    return json({ ok: true, geo: next });
  });
}
