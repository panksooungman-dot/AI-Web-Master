import { fail, guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { alimtalkMissing, mobileOf, sendAlimtalk } from "@/lib/contract/server/alimtalk";
import { absenceDatesOf, loadPayrollSettings, noticedToday, recordAbsenceNotice } from "@/lib/contract/server/payroll";
import { getStore } from "@/lib/contract/server/select";
import { absenceDateVar } from "@/lib/contract/leave-overview";
import { isMonth } from "@/lib/contract/clock-sheet";
import { safeName } from "@/lib/contract/server/notify";
import { SITE_URL } from "@/lib/site-config";

export const dynamic = "force-dynamic";

/** 결근 후보가 있는 직원에게 "출근 기록이 없으니 확인해 달라"는 알림톡을 보낸다. 날짜는 화면이 보낸 값이 아니라 서버가 다시 계산한다. 금액은 보내지 않는다. */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 2_000);
    if (!body.ok) return body.response;
    const b = (body.body ?? {}) as Record<string, unknown>;
    const id = String(b.id ?? "");
    const month = String(b.month ?? "");
    if (!id || !isMonth(month)) return fail(400, "직원과 귀속 월을 확인해 주세요.");
    const store = getStore();
    // 같은 날 두 번째 발송은 화면에서 확인(force)을 받은 경우에만 보낸다. 직원에게 같은 알림이 반복되는 것을 막는다.
    if (b.force !== true && noticedToday(await loadPayrollSettings(store), id, month)) return fail(409, "오늘 이미 보냈습니다. 다시 보내려면 확인 후 한 번 더 눌러 주세요.");
    const missing = alimtalkMissing("absence");
    if (missing.length) return fail(503, `알림톡이 아직 설정되지 않았습니다. (${missing.join(", ")})`);
    const found = await absenceDatesOf(store, id, month);
    if (!found) return fail(404, "확정된 계약의 직원을 찾을 수 없습니다.");
    if (found.dates.length === 0) return fail(409, "이 달에 확인할 결근 후보가 없습니다.");
    if (!mobileOf(found.phone)) return fail(400, "이 직원의 휴대전화 번호가 올바르지 않아 보낼 수 없습니다.");
    const r = await sendAlimtalk("absence", { to: found.phone, vars: { 이름: safeName(found.name), 날짜: absenceDateVar(found.dates) }, link: SITE_URL });
    if (r.ok) await recordAbsenceNotice(store, id, month);
    return r.ok ? json({ ok: true, count: found.dates.length }) : fail(502, r.error ?? "알림톡을 보내지 못했습니다.");
  });
}
