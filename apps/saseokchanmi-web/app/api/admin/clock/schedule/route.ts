import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { saveSchedule, scheduleView } from "@/lib/contract/server/schedule";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 주간 근무표 조회. `?week=YYYY-MM-DD`(그 날짜가 속한 주). 없으면 이번 주. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const r = await scheduleView(getStore(), new URL(request.url).searchParams.get("week"));
    return json(r.body, r.status);
  });
}

/** 주간 근무표 저장: { week, cells, presets }. 그 주의 기록 전체를 바꾼다. */
export async function PUT(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 60_000);
    if (!body.ok) return body.response;
    const r = await saveSchedule(getStore(), body.body);
    return json(r.body, r.status);
  });
}
