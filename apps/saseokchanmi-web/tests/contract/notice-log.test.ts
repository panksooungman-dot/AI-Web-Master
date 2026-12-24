import { describe, expect, it, vi } from "vitest";
import { noticesFor, type NoticeEntry } from "@/lib/contract/notice-log";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { noticeLog } from "@/lib/contract/server/notice-log";

const env = { SOLAPI_API_KEY: "k", SOLAPI_API_SECRET: "s" };
const now = new Date("2026-12-24T09:00:00Z");
const messageList = {
  a: { messageId: "a", type: "ATA", to: "01012345678", statusCode: "4000", dateCreated: "2026-12-24T06:53:00Z", text: "[사색찬미한정식] 예약이 확정되었습니다.\n\n방문일: 2026년 12월 5일 (토) 13:00" },
  b: { messageId: "b", type: "LMS", to: "01099998888", statusCode: "3104", reason: "결번", dateCreated: "2026-12-24T08:00:00Z", text: "[사색찬미한정식] 내일 예약이 있습니다." },
  c: { messageId: "c", type: "ATA", to: "01011112222", statusCode: "4000", dateCreated: "2026-12-24T08:00:00Z", text: "[사색찬미한정식]\n직원님, 급여명세서가 확정되었습니다." },
};
const reply = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("알림 발송 기록", () => {
  it("예약 알림만 골라 도착·실패를 가른다", async () => {
    const r = await noticeLog(createMemoryStore(), env, reply(200, { messageList }), now);
    const items = r.body.items as NoticeEntry[];
    expect(items.map((x) => x.id)).toEqual(["b", "a"]);
    expect(items[0]).toMatchObject({ kind: "remind", state: "fail", channel: "문자", reason: "결번" });
    expect(items[1]).toMatchObject({ kind: "confirm", state: "ok", channel: "알림톡", visitDate: "2026-12-05" });
    expect(noticesFor(items, { phone: "010-1234-5678", date: "2026-12-05" }).map((x) => x.id)).toEqual(["a"]);
    expect(noticesFor(items, { phone: "010-1234-5678", date: "2026-12-06" })).toEqual([]);
  });
  it("권한이 없으면 알려 주고, 키가 없으면 부르지 않는다", async () => {
    expect((await noticeLog(createMemoryStore(), env, reply(403), now)).body.error).toContain("권한");
    const send = vi.fn();
    expect((await noticeLog(createMemoryStore(), {}, send as unknown as typeof fetch, now)).body.configured).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
  it("날짜 조건 없이 조회해 7일 지난 것은 거르고, 거절 이유를 보여 준다", async () => {
    const old = { messageId: "o", type: "ATA", to: "01012345678", statusCode: "4000", dateCreated: "2026-12-01T00:00:00Z", text: "예약 안내" };
    const send = reply(200, { messageList: { ...messageList, o: old }, nextKey: "next" });
    const r = await noticeLog(createMemoryStore(), env, send, now);
    expect((r.body.items as NoticeEntry[]).map((x) => x.id)).toEqual(["b", "a"]);
    expect(vi.mocked(send).mock.calls).toHaveLength(1);
    expect(String(vi.mocked(send).mock.calls[0][0])).toBe("https://api.solapi.com/messages/v4/list?limit=200");
    const bad = await noticeLog(createMemoryStore(), env, reply(400, { errorCode: "ValidationError", errorMessage: "startDate 형식 오류" }), now);
    expect(bad.body.error).toContain("400 ValidationError: startDate 형식 오류");
  });
  it("접수 안내의 \"확정되지는 않습니다\"를 확정 안내로 읽지 않는다", async () => {
    const receipt = { messageId: "r", type: "ATA", to: "01012345678", statusCode: "3104", dateCreated: "2026-12-24T02:58:00Z", text: "[사색찬미한정식] 예약 문의가 접수되었습니다.\n\n방문일: 2026년 12월 26일 (토) 11:30\n※ 접수만으로 예약이 확정되지는 않습니다." };
    const items = (await noticeLog(createMemoryStore(), env, reply(200, { messageList: { r: receipt } }), now)).body.items as NoticeEntry[];
    expect(items[0].kind).toBe("receipt");
    expect(noticesFor(items, { phone: "01012345678", date: "2026-12-26" })).toEqual([]);
  });
});
