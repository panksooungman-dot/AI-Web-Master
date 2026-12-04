import { describe, expect, it } from "vitest";
import { getClientIp, isRateLimited } from "@/lib/contracts/spam";

describe("lib/contracts/spam", () => {
  it("allows requests under the limit", () => {
    const key = `test-${Math.random()}`;
    for (let i = 0; i < 5; i += 1) {
      expect(isRateLimited(key)).toBe(false);
    }
  });

  it("blocks once the limit is exceeded within the window", () => {
    const key = `test-${Math.random()}`;
    for (let i = 0; i < 5; i += 1) isRateLimited(key);
    expect(isRateLimited(key)).toBe(true);
  });

  it("tracks each key independently", () => {
    const keyA = `test-a-${Math.random()}`;
    const keyB = `test-b-${Math.random()}`;
    for (let i = 0; i < 5; i += 1) isRateLimited(keyA);
    expect(isRateLimited(keyA)).toBe(true);
    expect(isRateLimited(keyB)).toBe(false);
  });

  it("reads the first x-forwarded-for entry, falling back to unknown", () => {
    const withHeader = new Request("https://example.com", {
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    });
    expect(getClientIp(withHeader)).toBe("1.2.3.4");

    const withoutHeader = new Request("https://example.com");
    expect(getClientIp(withoutHeader)).toBe("unknown");
  });
});
