import { readJson } from "@/lib/contract/server/http";
import { isNaverToken, recordProbe } from "@/lib/contract/server/naver-probe";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

/**
 * 네이버 톡톡 챗봇 API가 이벤트를 보내는 곳(연결 시험). 본문 없이 200만 돌려준다 — 손님에게 답장하지 않는다.
 * 네이버는 5초 안에 200을 받지 못하면 실패로 보므로, 기록에 실패해도 200을 돌려준다.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { token } = await params;
  if (!isNaverToken(token)) return new Response(null, { status: 404 });
  const body = await readJson(request);
  if (body.ok) {
    try {
      await recordProbe(getStore(), body.body);
    } catch {
      console.error("[naver-probe] 기록하지 못했습니다.");
    }
  }
  return new Response(null, { status: 200 });
}
