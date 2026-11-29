import { describe, expect, it } from "vitest";
import { buildPosSetupBat } from "@/lib/contract/server/pos-setup";

describe("포스기 통합 설정 파일", () => {
  it("자동 실행과 큰 알림 올리기 설정을 모두 담는다", () => {
    const bat = buildPosSetupBat("https://www.saseokchanmi.com")!;
    expect(bat).toContain('set "URL=https://www.saseokchanmi.com/deposits"');
    expect(bat).toContain("Deposit Check.lnk");
    expect(bat).toContain("Deposit Raise.lnk");
    expect(bat).toContain("raise.ps1");
    expect(bat.match(/@echo off/g)?.length).toBe(1);
    expect(bat.match(/setlocal/g)?.length).toBe(1);
    expect(bat.includes("\r\n")).toBe(true);
    expect(/[^\x00-\x7f]/.test(bat)).toBe(false);
  });

  it("배치 파일을 깨뜨릴 수 있는 주소는 거부한다", () => {
    expect(buildPosSetupBat('https://a.com" & calc')).toBeNull();
  });
});
