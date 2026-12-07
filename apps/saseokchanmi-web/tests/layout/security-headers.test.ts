import { describe, expect, it } from "vitest";
import nextConfig, { PRIVATE_PATH_PREFIXES } from "../../next.config";
import { isPlainPath } from "@/components/layout/SiteChrome";

type Rule = { source: string; headers: { key: string; value: string }[] };

describe("보안 헤더", () => {
  it("비공개 화면 목록이 사이트 틀을 숨기는 목록(SiteChrome)과 같다", () => {
    for (const prefix of PRIVATE_PATH_PREFIXES) expect(isPlainPath(`${prefix}/x`)).toBe(true);
    expect(isPlainPath("/menu")).toBe(false);
    expect(isPlainPath("/")).toBe(false);
  });

  it("모든 화면에 nosniff와 Referrer-Policy가 있다", async () => {
    const rules = (await nextConfig.headers!()) as Rule[];
    const all = rules.find((r) => r.source === "/:path*");
    expect(all?.headers).toEqual(
      expect.arrayContaining([
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ]),
    );
  });

  it("비공개 화면마다 프레임 삽입 금지와 Referrer 차단이 있다", async () => {
    const rules = (await nextConfig.headers!()) as Rule[];
    for (const prefix of PRIVATE_PATH_PREFIXES) {
      const rule = rules.find((r) => r.source === `${prefix}/:path*`);
      expect(rule, prefix).toBeTruthy();
      expect(rule!.headers).toEqual(
        expect.arrayContaining([
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ]),
      );
    }
  });
});
