import { timingSafeEqual } from "node:crypto";
import { fail } from "./http";

/** Vercel Cron이 "Authorization: Bearer <CRON_SECRET>"로 호출한다. 비밀값이 없거나 틀리면 거절 응답을 돌려준다. */
export function denyCron(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return fail(503, "CRON_SECRET이 설정되지 않았습니다.");
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want) ? null : fail(401, "허용되지 않은 요청입니다.");
}
