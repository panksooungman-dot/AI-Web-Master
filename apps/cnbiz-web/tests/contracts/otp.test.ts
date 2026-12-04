import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearOtp, isPhoneVerified, issueOtp, verifyOtp } from "@/lib/contracts/otp";

describe("lib/contracts/otp", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("verifies a correctly entered code and marks the phone as verified", () => {
    const contractId = `contract-${Math.random()}`;
    const code = issueOtp(contractId, "010-1111-2222");

    expect(isPhoneVerified(contractId, "010-1111-2222")).toBe(false);

    const result = verifyOtp(contractId, "010-1111-2222", code);
    expect(result.success).toBe(true);
    expect(isPhoneVerified(contractId, "010-1111-2222")).toBe(true);
  });

  it("rejects a wrong code without marking the phone verified", () => {
    const contractId = `contract-${Math.random()}`;
    issueOtp(contractId, "010-1111-2222");

    const result = verifyOtp(contractId, "010-1111-2222", "000000");
    expect(result.success).toBe(false);
    expect(isPhoneVerified(contractId, "010-1111-2222")).toBe(false);
  });

  it("rejects a mismatched phone number even with the right code", () => {
    const contractId = `contract-${Math.random()}`;
    const code = issueOtp(contractId, "010-1111-2222");

    const result = verifyOtp(contractId, "010-9999-8888", code);
    expect(result.success).toBe(false);
  });

  it("rejects verification when no OTP has been issued", () => {
    const result = verifyOtp(`contract-${Math.random()}`, "010-1111-2222", "123456");
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/먼저 요청/);
  });

  it("locks out after exceeding the max attempt count", () => {
    const contractId = `contract-${Math.random()}`;
    const code = issueOtp(contractId, "010-1111-2222");

    for (let i = 0; i < 5; i += 1) {
      verifyOtp(contractId, "010-1111-2222", "000000");
    }
    const result = verifyOtp(contractId, "010-1111-2222", code);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/시도 횟수/);
  });

  it("expires the code after the TTL window", () => {
    vi.useFakeTimers();
    const contractId = `contract-${Math.random()}`;
    const code = issueOtp(contractId, "010-1111-2222");

    vi.advanceTimersByTime(6 * 60 * 1000);
    const result = verifyOtp(contractId, "010-1111-2222", code);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/만료/);
    vi.useRealTimers();
  });

  it("re-issuing invalidates the previous code", () => {
    const contractId = `contract-${Math.random()}`;
    const firstCode = issueOtp(contractId, "010-1111-2222");
    issueOtp(contractId, "010-1111-2222");

    const result = verifyOtp(contractId, "010-1111-2222", firstCode);
    expect(result.success).toBe(false);
  });

  it("clearOtp() removes the entry so a later verify fails with 'request first'", () => {
    const contractId = `contract-${Math.random()}`;
    const code = issueOtp(contractId, "010-1111-2222");
    verifyOtp(contractId, "010-1111-2222", code);
    expect(isPhoneVerified(contractId, "010-1111-2222")).toBe(true);

    clearOtp(contractId);
    expect(isPhoneVerified(contractId, "010-1111-2222")).toBe(false);
    expect(verifyOtp(contractId, "010-1111-2222", code).error).toMatch(/먼저 요청/);
  });
});
