import { describe, expect, it } from "vitest";
import { buildRaiseBat, buildRaisePs1, toUnicodeEscapes, RAISE_WINDOW_TITLE } from "@/lib/contract/server/raise-script";

const decode = (bat: string) => Buffer.from(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/.exec(bat)![1], "base64").toString("ascii");

describe("포스기 큰 알림 올리기 도우미", () => {
  it("한글을 \\uXXXX 로 바꾼다", () => {
    expect(toUnicodeEscapes("abc")).toBe("abc");
    expect(toUnicodeEscapes("입금")).toBe("\\uc785\\uae08");
  });

  it("배치 파일과 스크립트 모두 ASCII만 쓰고 CRLF 줄바꿈이다", () => {
    const bat = buildRaiseBat();
    expect(/[^\x00-\x7f]/.test(bat)).toBe(false);
    expect(bat.includes("\r\n")).toBe(true);
    expect(/[^\x00-\x7f]/.test(buildRaisePs1())).toBe(false);
  });

  it("스크립트는 '입금 알림' 제목 창을 맨 위(TOPMOST)로 올리고 중복 실행을 막는다", () => {
    const ps1 = decode(buildRaiseBat());
    expect(ps1).toContain("SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x53)");
    expect(ps1).toContain(`[regex]::Unescape('${toUnicodeEscapes(RAISE_WINDOW_TITLE)}')`);
    expect(ps1).toContain("System.Threading.Mutex");
    expect(ps1).toContain("Start-Sleep -Milliseconds 1000");
  });

  it("제목 줄 제거·둥근 모서리는 별도 블록이고, 그 블록이 실패해도 앞으로 올리기는 계속 돈다", () => {
    const ps1 = decode(buildRaiseBat());
    expect(ps1.match(/Add-Type @'/g)?.length).toBe(2); // 기본 기능(DepositWin)과 모양 기능(DepositFrame)이 따로 컴파일된다
    expect(ps1.indexOf("public class DepositWin")).toBeLessThan(ps1.indexOf("public class DepositFrame"));
    expect(ps1).toContain("GetWindowLong(h, -16)");
    expect(ps1).toContain("st & ~0xC40000"); // WS_CAPTION | WS_THICKFRAME 제거
    expect(ps1).toContain("CreateRoundRectRgn");
    expect(ps1).toContain("PSTypeName]'DepositFrame'"); // 컴파일에 실패하면 모양 기능만 건너뛴다
    expect(ps1).toContain("[void][DepositWin]::Raise($key)"); // 앞으로 올리기는 모양 기능과 상관없이 매번 실행된다
    expect(ps1).toContain("keep-frame.txt"); // 이 파일을 만들면 예전 모양으로 되돌린다
    expect(ps1).toContain("-not (Test-Path $off)");
  });

  it("설치 파일은 이미 돌고 있는 예전 도우미를 먼저 멈춰서 새 버전이 바로 적용되게 한다", () => {
    const bat = buildRaiseBat();
    expect(bat).toContain("Stop-Process");
    expect(bat).toContain("$_.ProcessId -ne $PID"); // 자기 자신은 멈추지 않는다
    expect(bat.indexOf("Stop-Process")).toBeLessThan(bat.indexOf("WriteAllBytes"));
  });

  it("창 제목이 입금 화면(입금 확인)과 겹치지 않는다", () => {
    expect("입금 확인".includes(RAISE_WINDOW_TITLE)).toBe(false);
    expect("(1) 확인 안 된 입금".includes(RAISE_WINDOW_TITLE)).toBe(false);
  });

  it("시작프로그램에 바로가기를 만들고 그 자리에서 바로 실행한다", () => {
    const bat = buildRaiseBat();
    expect(bat).toContain("GetFolderPath('Startup')");
    expect(bat).toContain("Deposit Raise.lnk");
    expect(bat).toContain('start "" powershell -WindowStyle Hidden');
  });

  it("외부로 연결하거나 다운로드하는 명령을 넣지 않는다", () => {
    const all = buildRaiseBat() + decode(buildRaiseBat());
    for (const word of ["http", "Invoke-WebRequest", "curl", "DownloadString", "WebClient"]) expect(all).not.toContain(word);
  });
});
