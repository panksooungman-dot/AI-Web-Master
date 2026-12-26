import { describe, expect, it, vi } from "vitest";
import { buildBriefing } from "@/lib/contract/briefing";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { runVisitReminders } from "@/lib/contract/server/reservation-notify";
import { createVisitLink, findByVisitToken, replyVisit } from "@/lib/contract/server/visit";
import { visitAnswer } from "@/lib/contract/visit";

const NOW = new Date("2027-01-10T00:00:00Z");
const SLACK = { SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/test" };
const res = (o: Partial<Reservation> = {}) => normalizeReservation({ id: "a", status: "confirmed", name: "홍길동", phone: "010-1111-2222", date: "2027-01-11", time: "12:00", people: 4, source: "phone", ...o }) as Reservation;

async function setup(o: Partial<Reservation> = {}) {
  const store = createMemoryStore();
  await store.insertReservation(res(o));
  await createVisitLink(store, "a", NOW);
  return { store, token: (await store.getReservation("a"))?.visitToken ?? "" };
}
const f = () => vi.fn<typeof fetch>(async () => new Response("ok"));

describe("손님 방문 확인", () => {
  it("토큰으로 답을 저장하고 바뀔 때만 알리며 이름·번호는 보내지 않는다", async () => {
    const { store, token } = await setup();
    expect(token).toMatch(/^[A-Za-z0-9_-]{16}$/);
    const send = f();
    for (const answer of ["coming", "coming", "change"]) expect((await replyVisit(store, token, answer, SLACK, send, NOW)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    for (const [, init] of send.mock.calls) expect(String(init?.body)).not.toMatch(/홍길동|010-1111/);
    const r = (await store.getReservation("a"))!;
    expect(visitAnswer(r)).toBe("change");
    expect(r.status).toBe("confirmed");
    expect(buildBriefing([r], "2027-01-10").flatMap((s) => s.lines.map((l) => l.text)).join(" ")).toContain("변경·취소 요청, 전화하기");
    // 시간이 바뀌면 옛 답은 무시한다.
    expect(visitAnswer({ ...r, time: "13:00" })).toBeNull();
  });

  it("모르는 토큰, 지난 예약, 취소 예약은 받지 않는다", async () => {
    const { store, token } = await setup();
    expect(await findByVisitToken(store, "")).toBeNull();
    expect((await replyVisit(store, "x".repeat(16), "coming", SLACK, f(), NOW)).status).toBe(404);
    expect((await replyVisit(store, token, "coming", SLACK, f(), new Date("2027-01-13T00:00:00Z"))).status).toBe(410);
    await store.updateReservation({ ...(await store.getReservation("a"))!, status: "cancelled" });
    expect((await replyVisit(store, token, "coming", SLACK, f(), NOW)).status).toBe(410);
  });

  it("버튼 템플릿이 거절되면 기존 템플릿으로 다시 보내고, 접수 여부를 모르면 다시 보내지 않는다", async () => {
    const env = { ...SLACK, SOLAPI_API_KEY: "k", SOLAPI_API_SECRET: "s", SOLAPI_FROM: "0319458004", SOLAPI_KAKAO_PFID: "p", SOLAPI_TPL_RESERVATION_REMIND: "old", SOLAPI_TPL_RESERVATION_REMIND_LINK: "bad" };
    const run = async (first: () => Response) => {
      const store = createMemoryStore();
      await store.insertReservation(res());
      const tried: string[] = [];
      const send = vi.fn<typeof fetch>(async (url, init) => {
        if (String(url).includes("slack")) return new Response("ok");
        const id = JSON.parse(String(init?.body)).messages[0].kakaoOptions?.templateId;
        if (id) tried.push(id);
        return id === "bad" ? first() : Response.json({});
      });
      return { result: await runVisitReminders(store, env, send, NOW), tried };
    };
    const rejected = await run(() => new Response("no", { status: 400 }));
    expect(rejected.tried).toEqual(["bad", "old"]);
    expect(rejected.result).toMatchObject({ sent: 1, failed: 0, fallback: 1 });
    const unknown = await run(() => new Response("err", { status: 500 }));
    expect(unknown.tried).toEqual(["bad"]);
    expect(unknown.result).toMatchObject({ sent: 0, failed: 1, fallback: 0 });
  });

  it("버튼 템플릿을 설정하면 전날 안내에 토큰을 실어 보낸다", async () => {
    const env = { SOLAPI_API_KEY: "k", SOLAPI_API_SECRET: "s", SOLAPI_FROM: "0319458004", SOLAPI_KAKAO_PFID: "p", SOLAPI_TPL_RESERVATION_REMIND: "old", SOLAPI_TPL_RESERVATION_REMIND_LINK: "new" };
    const store = createMemoryStore();
    await store.insertReservation(res());
    const send = vi.fn<typeof fetch>(async () => Response.json({}));
    expect((await runVisitReminders(store, env, send, NOW)).sent).toBe(1);
    const r = (await store.getReservation("a"))!;
    expect(r.remindSentFor).toBe("2027-01-11");
    const options = JSON.parse(String(send.mock.calls[0][1]?.body)).messages[0].kakaoOptions;
    expect(options.templateId).toBe("new");
    expect(options.variables["#{token}"]).toBe(r.visitToken);
  });
});
