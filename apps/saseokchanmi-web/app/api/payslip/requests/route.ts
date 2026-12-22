import { fail, guarded, json, readJson, requireSameOrigin } from "@/lib/contract/server/http";
import { notifyRequest } from "@/lib/contract/server/notify";
import { employeeRequests } from "@/lib/contract/server/requests";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 직원 본인의 신청(휴가·근무 시간 변경) 조회·신청·취소. 직원 id와 출퇴근 PIN 4자리가 맞아야 한다(로그인 없음). */
export async function POST(request: Request) {
  return guarded(async () => {
    const blocked = requireSameOrigin(request);
    if (blocked) return blocked;
    const body = await readJson(request, 2000);
    if (!body.ok) return body.response;
    const r = await employeeRequests(getStore(), body.body, new Date(), async (n) => {
      // 알림이 실패해도 신청은 이미 저장됐다. 실패 사유만 서버 로그에 남긴다(개인정보 제외).
      for (const s of await notifyRequest(n)) if (!s.ok) console.error(`[request-notify] ${s.channel} 실패: ${s.error}`);
    });
    if (r.status >= 500) return fail(500, "잠시 후 다시 시도해 주세요.");
    return json(r.body, r.status);
  });
}
