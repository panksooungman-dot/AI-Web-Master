import { fail, guarded, json, readJson } from "@/lib/contract/server/http";
import { applyNaverMail, isNaverMailKey, naverMailKey, readNaverMail } from "@/lib/contract/server/naver-mail";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/**
 * 사장님 Gmail의 스크립트가 네이버 예약 알림 메일을 보내는 곳. 브라우저가 아니므로 비밀 키로 확인한다.
 * 키 확인과 메일 읽기가 끝나기 전에는 저장소를 부르지 않는다(틀린 요청이 저장소를 깨우지 않게).
 */
export async function POST(request: Request) {
  return guarded(async () => {
    if (!naverMailKey()) return fail(503, "네이버 메일 받기가 아직 설정되지 않았습니다. (DEPOSIT_INGEST_SECRET)");
    if (!isNaverMailKey(request.headers.get("x-naver-key") ?? "")) return fail(401, "허용되지 않은 요청입니다.");
    const body = await readJson(request);
    if (!body.ok) return body.response;
    const mail = readNaverMail(body.body);
    if (!mail) return fail(422, "메일에서 예약번호와 이용일시를 읽지 못했습니다.");
    return json({ ok: true, result: await applyNaverMail(getStore(), mail) });
  });
}
