import { createHmac, timingSafeEqual } from "node:crypto";
import { MAX_PROBES, type NaverProbe } from "../naver-probe";
import type { ContractStore } from "./store";

type Env = Record<string, string | undefined>;

/** 톡톡에 넣는 주소에 들어가는 값. 폰 비밀 키에서 만들어 원래 키는 밖으로 나가지 않는다. 키가 없으면 null. */
export function naverToken(env: Env = process.env): string | null {
  const secret = (env.RESERVATION_INGEST_SECRET || env.DEPOSIT_INGEST_SECRET)?.trim();
  if (!secret || secret.length < 16) return null;
  return createHmac("sha256", secret).update("naver-talk").digest("hex").slice(0, 32);
}

export function isNaverToken(given: string, env: Env = process.env): boolean {
  const want = naverToken(env);
  return !!want && given.length === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want));
}

/** 어떤 항목이 어떤 모양으로 오는지만 알 수 있게, 정해진 낱말 말고는 글자를 "가"·"a"·"0"으로 바꾼다. */
const MASK = /(예약번호|예약상품|예약자명|전화번호|예약시간|이용일시|예약내용|결제금액|사색찬미한정식|예약|확정|취소|변경|신청|되었습니다|인원|오전|오후|(?<=\d\s?)[년월일명원]|\([월화수목금토일]\))|([가-힣])|(\p{L})|(\p{N})/gu;
export const maskText = (s: string): string => s.replace(MASK, (_, keep: string, ko: string, other: string) => keep ?? (ko ? "가" : other ? "a" : "0"));

function maskValue(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return maskText(v.slice(0, 600));
  if (typeof v === "number") return 0;
  if (typeof v !== "object" || v === null) return v;
  if (depth > 8) return "…";
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => maskValue(x, depth + 1));
  return Object.fromEntries(
    Object.entries(v)
      .slice(0, 30)
      .map(([k, x]) => [/^[A-Za-z_]{1,30}$/.test(k) ? k : maskText(k.slice(0, 30)), maskValue(x, depth + 1)]),
  );
}

export function toProbe(body: unknown, at: string): NaverProbe {
  const o = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const word = (v: unknown) => (typeof v === "string" && /^[A-Za-z_]{1,30}$/.test(v) ? v : "");
  const event = word(o.event) || "알 수 없음";
  const text = JSON.stringify(body) ?? "";
  // 손님이 보낸 일반 대화는 모양도 남기지 않는다.
  const keep = event === "echo" || text.includes("예약번호");
  return { at, event, echoed: word(o.echoedEvent), card: text.includes("예약번호"), shape: keep ? JSON.stringify(maskValue(body)).slice(0, 3000) : "" };
}

export async function recordProbe(store: ContractStore, body: unknown, now: Date = new Date()): Promise<void> {
  await store.putNaverProbes([toProbe(body, now.toISOString()), ...(await store.getNaverProbes())].slice(0, MAX_PROBES));
}
