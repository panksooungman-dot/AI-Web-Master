import { describe, expect, it } from "vitest";
import { ALERT_SOUNDS, ALERT_VOLUMES, DEFAULT_SOUND, DEFAULT_VOLUME, parseSoundId, parseVolume } from "@/lib/contract/alert-sound";

describe("입금 알림음", () => {
  it("알 수 없는 값은 기본값으로 되돌린다", () => {
    expect(parseSoundId("nope")).toBe(DEFAULT_SOUND);
    expect(parseSoundId(null)).toBe(DEFAULT_SOUND);
    expect(parseVolume("loud")).toBe(DEFAULT_VOLUME);
    expect(parseSoundId("bell")).toBe("bell");
    expect(parseVolume("high")).toBe("high");
  });

  it("모든 소리에 음이 있고 음량은 작은 값부터 커진다", () => {
    for (const s of ALERT_SOUNDS) expect(s.notes.length).toBeGreaterThan(0);
    const gains = ALERT_VOLUMES.map((v) => v.gain);
    expect([...gains].sort((a, b) => a - b)).toEqual(gains);
  });
});
