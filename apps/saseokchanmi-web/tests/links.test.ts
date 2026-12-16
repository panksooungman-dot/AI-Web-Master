import { describe, expect, it } from "vitest";
import { kakaoMapUrl, tmapUrl } from "@/lib/links";
import { GEO, SITE_NAME } from "@/lib/site-config";

describe("길찾기 링크", () => {
  it("카카오맵은 가게 이름과 좌표(위도, 경도 순)로 도착지를 지정한다", () => {
    const u = kakaoMapUrl();
    expect(u.startsWith("https://map.kakao.com/link/to/")).toBe(true);
    expect(decodeURIComponent(u)).toContain(`${SITE_NAME},${GEO.latitude},${GEO.longitude}`);
  });

  it("티맵은 경도(goalx)와 위도(goaly)를 올바른 자리에 넣는다", () => {
    const q = new URL(tmapUrl().replace("tmap://", "https://x/")).searchParams;
    expect(q.get("goalx")).toBe(String(GEO.longitude));
    expect(q.get("goaly")).toBe(String(GEO.latitude));
    expect(q.get("goalname")).toBe(SITE_NAME);
    expect(tmapUrl().startsWith("tmap://route?")).toBe(true);
  });
});
