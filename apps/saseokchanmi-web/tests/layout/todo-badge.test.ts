import { afterEach, describe, expect, it, vi } from "vitest";
import { showTodoBadge } from "@/components/ui/TodoBadge";

describe("TodoBadge 노출 조건", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("배포 환경에서는 숨긴다", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SHOW_TODO_BADGE", "");
    expect(showTodoBadge()).toBe(false);
  });

  it("개발 중이거나 환경 변수가 1이면 보인다", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(showTodoBadge()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SHOW_TODO_BADGE", "1");
    expect(showTodoBadge()).toBe(true);
  });
});
