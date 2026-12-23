import { ingestCall, logCall, type CallAudio } from "@/lib/contract/server/call-audio";
import { clientKey, fail, guarded, json, loginLockSeconds, recordLoginFailure } from "@/lib/contract/server/http";
import { reservationIngestAuth } from "@/lib/contract/server/ingest-auth";
import { notifyReservation } from "@/lib/contract/server/notify";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";
/** 음성 인식과 정리에 시간이 걸린다(초). */
export const maxDuration = 60;

/** 녹음 파일은 본문 그대로 보내거나 multipart의 파일 항목으로 보낸다. 파일 이름은 ?name=, 상대 번호는 ?number= 로 함께 보낼 수 있다. */
async function readAudio(request: Request): Promise<CallAudio> {
  const q = new URL(request.url).searchParams;
  let fileName = q.get("name") ?? "";
  let body: ArrayBuffer;
  if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const file = [...(await request.formData()).values()].find((v): v is File => typeof v !== "string");
    body = file ? await file.arrayBuffer() : new ArrayBuffer(0);
    fileName ||= file?.name ?? "";
  } else {
    body = await request.arrayBuffer();
  }
  return { bytes: new Uint8Array(body), fileName, callerNumber: q.get("number") ?? "" };
}

/**
 * 사장님 폰의 통화 녹음을 받는 곳. 폰의 자동화 앱이 호출한다(브라우저가 아니므로 같은 출처 검사를 하지 않는다).
 * ?log=1 로 부르면 녹음 없이 통화가 있었다는 것만 남긴다(긴 녹음은 서버가 받지 못해서 폰이 먼저 부른다).
 * 비밀 키는 통화 요약 받기와 같고, 5번 틀리면 15분간 잠근다. 결과는 "확인 대기"가 되고 사장님이 확인해야 확정된다.
 */
export async function POST(request: Request) {
  return guarded(async () => {
    const ok = reservationIngestAuth(request);
    if (ok === null) return fail(503, "예약 받기가 아직 설정되지 않았습니다. (RESERVATION_INGEST_SECRET)");
    const store = getStore();
    const key = "reservation-" + clientKey(request);
    const locked = await loginLockSeconds(store, key);
    if (locked > 0) return fail(429, `잠시 후 다시 시도해 주세요. (${Math.ceil(locked / 60)}분)`);
    if (!ok) {
      await recordLoginFailure(store, key);
      return fail(401, "허용되지 않은 요청입니다.");
    }
    const q = new URL(request.url).searchParams;
    if (q.get("log") === "1") {
      const logged = await logCall(store, { fileName: q.get("name") ?? "", callerNumber: q.get("number") ?? "" });
      return json(logged.body, logged.status);
    }
    const r = await ingestCall(store, await readAudio(request), { onCreated: (rec) => notifyReservation({ date: rec.date, time: rec.time, people: rec.people }) });
    return json(r.body, r.status);
  });
}
