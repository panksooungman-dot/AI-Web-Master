import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { checkClockGeo, CLOCK_GEO_RADIUS_CHOICES, DEFAULT_CLOCK_GEO, distanceM, isGeoActive, normalizeClockGeo, parseClockGeoPatch, parsePosition, type ClockGeoSettings } from "@/lib/contract/clock-geo";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { createDeviceToken, DEVICE_COOKIE, punch, setPin } from "@/lib/contract/server/clock";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as geoGet, PUT as geoPut } from "@/app/api/admin/clock/geo/route";
import { GET as rosterGet } from "@/app/api/clock/roster/route";
import { POST as punchPost } from "@/app/api/clock/punch/route";

// 테스트용 임의 좌표(실제 매장 위치가 아니다). 위도 1도 ≈ 111.2km.
const SHOP = { lat: 37.5, lng: 127.0 };
const north = (m: number) => ({ lat: SHOP.lat + m / 111_195, lng: SHOP.lng });
const on = (over: Partial<ClockGeoSettings> = {}): ClockGeoSettings => ({ enabled: true, ...SHOP, radiusM: 200, updatedAt: "2026-12-21T00:00:00.000Z", ...over });

describe("출근 위치 확인: 계산", () => {
  it("두 지점 거리(하버사인)가 대략 맞는다", () => {
    expect(distanceM(SHOP, SHOP)).toBeCloseTo(0, 5);
    expect(distanceM(SHOP, north(1000))).toBeGreaterThan(995);
    expect(distanceM(SHOP, north(1000))).toBeLessThan(1005);
  });

  it("꺼져 있거나 매장 위치가 없으면 위치가 없어도 통과한다", () => {
    expect(checkClockGeo(DEFAULT_CLOCK_GEO, null).ok).toBe(true);
    expect(checkClockGeo({ ...on(), enabled: false }, null).ok).toBe(true);
    expect(checkClockGeo({ ...on(), lat: null, lng: null }, null).ok).toBe(true); // 켜져 있어도 위치를 아직 안 정했다
    expect(isGeoActive({ ...on(), lat: null, lng: null })).toBe(false);
    expect(isGeoActive(on())).toBe(true);
  });

  it("켜져 있으면 위치가 없을 때 막고, 허용 거리 안은 통과·밖은 막는다", () => {
    const none = checkClockGeo(on(), null);
    expect(none.ok).toBe(false);
    expect(!none.ok && none.code).toBe("geo-needed");

    expect(checkClockGeo(on(), { ...north(50), accuracy: 10 }).ok).toBe(true);
    const far = checkClockGeo(on(), { ...north(600), accuracy: 10 });
    expect(far.ok).toBe(false);
    expect(!far.ok && far.code).toBe("geo-far");
    expect(!far.ok && far.error).toContain("600m");
  });

  it("위치 오차는 최대 100m까지만 봐준다", () => {
    // 거리 250m, 허용 200m: 오차 60m면 190m로 보고 통과, 오차가 아무리 커도 100m까지만 빼므로 150m 이하로는 안 본다.
    expect(checkClockGeo(on(), { ...north(250), accuracy: 60 }).ok).toBe(true);
    expect(checkClockGeo(on(), { ...north(250), accuracy: 5000 }).ok).toBe(true);
    expect(checkClockGeo(on(), { ...north(350), accuracy: 5000 }).ok).toBe(false); // 350-100=250 > 200
    expect(checkClockGeo(on(), { ...north(250), accuracy: null }).ok).toBe(false);
  });

  it("받은 위치 값을 검사한다", () => {
    expect(parsePosition({ lat: 37.5, lng: 127, accuracy: 12 })).toEqual({ lat: 37.5, lng: 127, accuracy: 12 });
    expect(parsePosition({ lat: 37.5, lng: 127 })).toEqual({ lat: 37.5, lng: 127, accuracy: null });
    expect(parsePosition({ lat: "37.5", lng: 127 })).toBeNull();
    expect(parsePosition({ lat: 91, lng: 127 })).toBeNull();
    expect(parsePosition({ lat: 37.5, lng: NaN })).toBeNull();
    expect(parsePosition(null)).toBeNull();
    expect(parsePosition("x")).toBeNull();
  });

  it("관리자 입력을 검사하고, 저장된 값은 안전하게 정리한다", () => {
    expect(parseClockGeoPatch({ enabled: true })).toEqual({ ok: true, value: { enabled: true } });
    expect(parseClockGeoPatch({ lat: 37.5, lng: 127 })).toEqual({ ok: true, value: { lat: 37.5, lng: 127 } });
    expect(parseClockGeoPatch({ lat: 37.5 }).ok).toBe(false); // 위도만 보내면 안 된다
    expect(parseClockGeoPatch({ radiusM: 250 }).ok).toBe(false); // 고를 수 있는 값만
    expect(parseClockGeoPatch({ enabled: "yes" }).ok).toBe(false);
    expect(parseClockGeoPatch({}).ok).toBe(false);
    expect(CLOCK_GEO_RADIUS_CHOICES).toContain(200);

    expect(normalizeClockGeo(null)).toEqual(DEFAULT_CLOCK_GEO);
    expect(normalizeClockGeo({ enabled: true, lat: 200, lng: 127, radiusM: 7 })).toMatchObject({ enabled: true, lat: null, lng: null, radiusM: 200 });
  });
});

const sub = (id: string, name: string): SubmissionRecord => ({
  id,
  configToken: "tok-" + id,
  configSnapshot: buildConfig(null, { type: "hourly", wage: "12000", label: "" }),
  name,
  phone: "010-1234-5678",
  address: "경기 파주시 광탄면 만장산로 1",
  sig: "data:image/png;base64," + "iVBORw0KGgo".repeat(30),
  signedAt: "2026-11-14T09:00:00.000Z",
  insForm: null,
  ownerSig: "data:image/png;base64," + "iVBORw0KGgo".repeat(30),
  countersignedAt: "2026-11-14T10:00:00.000Z",
  editedAt: null,
});

describe("출근 위치 확인: 출퇴근 기록", () => {
  let store: ContractStore;
  const T0 = new Date("2026-12-21T00:00:00.000Z");
  const at = (sec: number) => new Date(T0.getTime() + sec * 1000);
  beforeEach(async () => {
    store = createMemoryStore();
    await store.insertSubmission(sub("a", "홍길동"));
    await setPin(store, "a", "1234");
  });

  it("설정이 꺼져 있으면 위치 없이 출근할 수 있다(기존 동작 그대로)", async () => {
    expect((await punch(store, { id: "a", pin: "1234", kind: "in" }, at(0))).status).toBe(201);
  });

  it("켜면 위치 없는 출근은 422(geo-needed)로 막히고, 기록도 PIN 시도 횟수도 남지 않는다", async () => {
    await store.putClockGeo(on());
    const r = await punch(store, { id: "a", pin: "9999", kind: "in" }, at(0)); // PIN이 틀려도 위치 확인이 먼저
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ ok: false, code: "geo-needed" });
    expect(await store.getAttempt("clock:a")).toBeNull();
    expect(await store.lastClockEvents()).toEqual({});
  });

  it("매장 근처에서는 출근이 기록되고, 멀면 geo-far로 막힌다", async () => {
    await store.putClockGeo(on());
    const far = await punch(store, { id: "a", pin: "1234", kind: "in", geo: { ...north(900), accuracy: 15 } }, at(0));
    expect(far.status).toBe(422);
    expect(far.body).toMatchObject({ code: "geo-far" });
    expect((await store.lastClockEvents())["a"]).toBeUndefined();

    const near = await punch(store, { id: "a", pin: "1234", kind: "in", geo: { ...north(40), accuracy: 15 } }, at(60));
    expect(near.status).toBe(201);
    expect(JSON.stringify(await store.lastClockEvents())).not.toContain(String(SHOP.lat)); // 직원 위치는 저장하지 않는다
  });

  it("퇴근은 위치와 상관없이 된다", async () => {
    expect((await punch(store, { id: "a", pin: "1234", kind: "in" }, at(0))).status).toBe(201); // 아직 꺼져 있을 때 출근
    await store.putClockGeo(on());
    expect((await punch(store, { id: "a", pin: "1234", kind: "out" }, at(3600))).status).toBe(201);
  });

  it("엉뚱한 위치 값(문자·범위 밖)은 위치가 없는 것으로 본다", async () => {
    await store.putClockGeo(on());
    for (const geo of [{ lat: "37.5", lng: "127" }, { lat: 120, lng: 127 }, "근처", null]) {
      const r = await punch(store, { id: "a", pin: "1234", kind: "in", geo }, at(0));
      expect(r.status).toBe(422);
    }
  });
});

describe("출근 위치 확인: 관리자 설정·기기 API", () => {
  const ORIGIN = "http://localhost:4100";
  const PASSWORD = "correct-horse-battery";
  const SECRET = "s".repeat(40);
  const req = (p: string, o: { method?: string; body?: unknown; cookie?: string } = {}) => {
    const headers: Record<string, string> = { "content-type": "application/json", origin: ORIGIN };
    if (o.cookie) headers.cookie = o.cookie;
    return new Request(ORIGIN + p, { method: o.method ?? "GET", headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  };
  let store: ContractStore;
  beforeEach(() => {
    store = createMemoryStore();
    setStoreForTests(store);
    process.env.CONTRACT_ADMIN_PASSWORD = PASSWORD;
    process.env.CONTRACT_SESSION_SECRET = SECRET;
    delete process.env.DATABASE_URL;
  });
  const adminCookie = async () => (await login(req("/api/admin/login", { method: "POST", body: { password: PASSWORD } }))).headers.get("set-cookie")!.split(";")[0];

  it("로그인 없이는 설정을 읽거나 바꿀 수 없다", async () => {
    expect((await geoGet(req("/api/admin/clock/geo"))).status).toBe(401);
    expect((await geoPut(req("/api/admin/clock/geo", { method: "PUT", body: { enabled: true } }))).status).toBe(401);
  });

  it("매장 위치 없이 켤 수 없고, 위치를 저장한 뒤에는 켜고 끌 수 있다", async () => {
    const admin = await adminCookie();
    const put = (body: unknown) => geoPut(req("/api/admin/clock/geo", { method: "PUT", body, cookie: admin }));

    expect((await put({ enabled: true })).status).toBe(400);
    expect((await put({ lat: 999, lng: 127 })).status).toBe(400);

    expect((await put({ lat: SHOP.lat, lng: SHOP.lng, radiusM: 100 })).status).toBe(200);
    const on1 = await put({ enabled: true });
    expect(on1.status).toBe(200);
    const body = (await on1.json()) as { geo: ClockGeoSettings };
    expect(body.geo).toMatchObject({ enabled: true, ...SHOP, radiusM: 100 });

    const read = (await (await geoGet(req("/api/admin/clock/geo", { cookie: admin }))).json()) as { geo: ClockGeoSettings };
    expect(read.geo.enabled).toBe(true);
    expect((await put({ enabled: false })).status).toBe(200);
    expect((await store.getClockGeo()).enabled).toBe(false);
  });

  it("출퇴근 기기 화면은 위치 확인이 필요한지만 알 수 있고, 매장 좌표는 받지 못한다", async () => {
    const device = `${DEVICE_COOKIE}=${createDeviceToken(SECRET)}`;
    const get = async () => (await (await rosterGet(req("/api/clock/roster", { cookie: device }))).json()) as Record<string, unknown>;
    expect((await get()).geoRequired).toBe(false);
    await store.putClockGeo(on());
    const r = await get();
    expect(r.geoRequired).toBe(true);
    expect(JSON.stringify(r)).not.toContain(String(SHOP.lat));
  });

  it("출근 API: 켜진 상태에서 위치 없이는 422, 근처 위치로는 201", async () => {
    await store.insertSubmission(sub("a", "홍길동"));
    await setPin(store, "a", "1234");
    await store.putClockGeo(on());
    const device = `${DEVICE_COOKIE}=${createDeviceToken(SECRET)}`;
    const post = (body: unknown) => punchPost(req("/api/clock/punch", { method: "POST", body, cookie: device }));
    expect((await post({ id: "a", pin: "1234", kind: "in" })).status).toBe(422);
    expect((await post({ id: "a", pin: "1234", kind: "in", geo: { ...north(30), accuracy: 20 } })).status).toBe(201);
  });
});
