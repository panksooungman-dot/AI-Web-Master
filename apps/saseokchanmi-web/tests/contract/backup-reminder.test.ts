import { describe, expect, it } from "vitest";
import { BACKUP_STALE_DAYS, buildBackupReminder } from "@/lib/contract/backup-reminder";

const NOW = Date.parse("2026-12-06T03:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

describe("마지막 백업 안내", () => {
  it("기록이 없거나 값이 이상하면 경고한다", () => {
    expect(buildBackupReminder(null, NOW).tone).toBe("warn");
    expect(buildBackupReminder("not-a-date", NOW).tone).toBe("warn");
    expect(buildBackupReminder(null, NOW).value).toBe("기록 없음");
  });
  it("오늘 받았으면 '오늘', 며칠 전이면 'N일 전'으로 정상 표시한다", () => {
    expect(buildBackupReminder(daysAgo(0), NOW)).toMatchObject({ tone: "ok", value: "오늘" });
    expect(buildBackupReminder(daysAgo(12), NOW)).toMatchObject({ tone: "ok", value: "12일 전" });
  });
  it("기준 일수를 넘기면 경고하고, 하루 전까지는 정상이다", () => {
    expect(buildBackupReminder(daysAgo(BACKUP_STALE_DAYS - 1), NOW).tone).toBe("ok");
    expect(buildBackupReminder(daysAgo(BACKUP_STALE_DAYS), NOW).tone).toBe("warn");
  });
  it("미래 시각이 기록돼 있어도 음수가 되지 않는다", () => {
    expect(buildBackupReminder(new Date(NOW + 86_400_000).toISOString(), NOW).value).toBe("오늘");
  });
});
