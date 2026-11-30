/**
 * 포스기(Windows)용 "입금 알림 큰 창을 포스 프로그램 위로 올려 주는" 도우미 설치 파일(.bat).
 * 포스 프로그램이 항상 맨 위에 고정된 전체 화면이라 크롬 창이 그 뒤에 가려지므로, 1초마다 제목이 "입금 알림"인 창을 찾아 맨 위로 올린다.
 * 하는 일은 그 창의 모양과 위치(맨 위 여부, 제목 줄 제거, 가운데 배치, 둥근 모서리) 변경뿐이다. 포스 프로그램은 건드리지 않고, 인터넷에 연결하지 않으며, 창 내용을 읽지 않는다.
 * - 한글이 코드페이지에 따라 깨지지 않도록 배치 파일은 ASCII만 쓴다. 스크립트는 base64로 넣고, 한글 제목은 \uXXXX 로 적는다.
 * - 창 제목은 DepositPopup의 POPUP_TITLE과 같아야 한다.
 * - 제목 줄 제거와 둥근 모서리는 "앞으로 올리기"와 별개의 두 번째 코드 블록(DepositFrame)이다. 이 블록이 컴파일에 실패해도 앞으로 올리기는 그대로 동작한다.
 */
export const RAISE_WINDOW_TITLE = "입금 알림";

/** 한글 등 ASCII가 아닌 글자를 \uXXXX 로 바꾼다(PowerShell의 [regex]::Unescape로 되돌린다). */
export function toUnicodeEscapes(text: string): string {
  return [...text].map((ch) => (ch.charCodeAt(0) > 127 ? "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0") : ch)).join("");
}

/** 포스기에서 계속 돌아가는 PowerShell 스크립트 본문(ASCII). */
export function buildRaisePs1(title: string = RAISE_WINDOW_TITLE): string {
  const lines = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$m = New-Object System.Threading.Mutex($false, 'Local\\DepositRaise')",
    "if (-not $m.WaitOne(0)) { exit }",
    // 1) 창을 맨 위로 올리는 기본 기능. 이 블록은 건드리지 않는다.
    "Add-Type @'",
    "using System;",
    "using System.Text;",
    "using System.Runtime.InteropServices;",
    "public class DepositWin {",
    "  public delegate bool EnumProc(IntPtr h, IntPtr l);",
    '  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);',
    '  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);',
    '  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
    '  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);',
    '  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);',
    "  public static int Raise(string key) {",
    "    int n = 0;",
    "    EnumWindows((h, l) => {",
    "      if (!IsWindowVisible(h)) return true;",
    "      StringBuilder s = new StringBuilder(256);",
    "      GetWindowText(h, s, 256);",
    "      if (s.ToString().Contains(key)) {",
    "        if (IsIconic(h)) ShowWindow(h, 9);",
    "        SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x53);", // TOPMOST, NOSIZE|NOMOVE|NOACTIVATE|SHOWWINDOW
    "        n++;",
    "      }",
    "      return true;",
    "    }, IntPtr.Zero);",
    "    return n;",
    "  }",
    "}",
    "'@",
    // 2) 제목 줄을 없애고 화면 가운데로 옮긴 뒤 모서리를 둥글게 깎는다. 창마다 한 번만 한다. 실패해도 위 기능에는 영향이 없다.
    "$frameOk = $false",
    "try {",
    "Add-Type @'",
    "using System;",
    "using System.Text;",
    "using System.Runtime.InteropServices;",
    "public class DepositFrame {",
    "  public delegate bool EnumProc(IntPtr h, IntPtr l);",
    "  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }",
    '  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);',
    '  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
    '  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);',
    '  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);',
    '  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);',
    '  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);',
    '  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);',
    '  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr r, bool redraw);',
    '  [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);',
    "  static System.Collections.Generic.HashSet<long> styled = new System.Collections.Generic.HashSet<long>();",
    "  static void Style(IntPtr h) {",
    "    long k = h.ToInt64();",
    "    if (styled.Contains(k)) return;",
    "    styled.Add(k);",
    "    int st = GetWindowLong(h, -16);",
    "    SetWindowLong(h, -16, st & ~0xC40000);", // WS_CAPTION(0xC00000) | WS_THICKFRAME(0x40000)
    "    SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x37);", // FRAMECHANGED|NOMOVE|NOSIZE|NOZORDER|NOACTIVATE
    "    RECT r;",
    "    GetWindowRect(h, out r);",
    "    int w = r.R - r.L;",
    "    int ht = r.B - r.T;",
    "    int x = (GetSystemMetrics(0) - w) / 2;",
    "    int y = (GetSystemMetrics(1) - ht) / 2;",
    "    SetWindowPos(h, IntPtr.Zero, x, y, 0, 0, 0x15);", // NOSIZE|NOZORDER|NOACTIVATE
    "    SetWindowRgn(h, CreateRoundRectRgn(0, 0, w + 1, ht + 1, 40, 40), true);",
    "  }",
    "  public static void Apply(string key) {",
    "    EnumWindows((h, l) => {",
    "      if (!IsWindowVisible(h)) return true;",
    "      StringBuilder s = new StringBuilder(256);",
    "      GetWindowText(h, s, 256);",
    "      if (s.ToString().Contains(key)) Style(h);",
    "      return true;",
    "    }, IntPtr.Zero);",
    "  }",
    "}",
    "'@",
    "} catch { }",
    "if (([System.Management.Automation.PSTypeName]'DepositFrame').Type) { $frameOk = $true }",
    `$key = [regex]::Unescape('${toUnicodeEscapes(title)}')`,
    // 같은 폴더에 keep-frame.txt 파일을 만들어 두면 제목 줄 제거와 둥근 모서리를 끄고 예전처럼 창 올리기만 한다.
    "$off = Join-Path $PSScriptRoot 'keep-frame.txt'",
    "while ($true) {",
    "  [void][DepositWin]::Raise($key)",
    "  if ($frameOk -and -not (Test-Path $off)) { try { [DepositFrame]::Apply($key) } catch { } }",
    "  Start-Sleep -Milliseconds 1000",
    "}",
  ];
  return lines.join("\r\n") + "\r\n";
}

export function raiseSteps(): string[] {
  const b64 = Buffer.from(buildRaisePs1(), "ascii").toString("base64");
  const run = "-WindowStyle Hidden -NoProfile -ExecutionPolicy Bypass -File";
  const lines = [
    'set "DIR=%LocalAppData%\\DepositRaise"',
    'if not exist "%DIR%" mkdir "%DIR%"',
    // 이미 돌고 있는 예전 도우미가 있으면 먼저 멈춘다(중복 실행 방지 때문에 새 버전이 못 뜨는 것을 막는다).
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -like '*DepositRaise*raise.ps1*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"`,
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "[IO.File]::WriteAllBytes($env:DIR+'\\raise.ps1',[Convert]::FromBase64String('${b64}'))"`,
    "if errorlevel 1 (",
    "  echo Setup failed. Please ask the developer for help.",
    "  pause",
    "  exit /b 1",
    ")",
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "$q=[char]34; $s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\\Deposit Raise.lnk'); $s.TargetPath='powershell.exe'; $s.Arguments='${run} '+$q+$env:DIR+'\\raise.ps1'+$q; $s.WindowStyle=7; $s.Save()"`,
    "if errorlevel 1 (",
    "  echo Setup failed. Please ask the developer for help.",
    "  pause",
    "  exit /b 1",
    ")",
    `start "" powershell ${run} "%DIR%\\raise.ps1"`,
  ];
  return lines;
}

export function buildRaiseBat(): string {
  const lines = [
    "@echo off",
    "setlocal",
    ...raiseSteps(),
    "echo.",
    "echo Done. The deposit alert window will now appear above the POS program.",
    "echo It also starts automatically when this PC starts.",
    "echo To turn it off: press Win+R, type shell:startup, and delete 'Deposit Raise'.",
    "echo To keep the normal title bar on the alert window: create an empty file named keep-frame.txt in %LocalAppData%\\DepositRaise",
    "pause",
  ];
  return lines.join("\r\n") + "\r\n";
}
